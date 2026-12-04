using Profiled.Core.Displays;
using Profiled.Core.Profiles;
using Profiled.Core.Runtime;
using Profiled.Core.Settings;
using Profiled.Desktop.Displays;
using Profiled.Desktop.Hosting;
using Profiled.Desktop.Shortcuts;
using System.IO;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Windows;
using Microsoft.Extensions.Logging;
using Microsoft.Web.WebView2.Core;
using Profiled.Desktop.Updates;

namespace Profiled.Desktop.Bridge;

public sealed class WebViewBridge
{
    private CoreWebView2? _coreWebView;
    private readonly Lazy<AppAboutInfo> _aboutInfo = new(AppAboutInfo.Read);
    private DesktopUpdater? _updater;
    private readonly TaskCompletionSource _uiReady = new(TaskCreationOptions.RunContinuationsAsynchronously);
    private int _settingsWrites;
    private bool _validatingUpdate;

    internal Task UiReady => _uiReady.Task;

    internal void CompleteUpdateStartup() => _validatingUpdate = false;

    internal void AttachUpdater(DesktopUpdater updater, bool validatingUpdate)
    {
        _updater = updater;
        _validatingUpdate = validatingUpdate;
        updater.Changed += (_, _) =>
        {
            System.Windows.Application.Current?.Dispatcher.BeginInvoke(() =>
            {
                if (_coreWebView is not { } webView || !WebViewOriginPolicy.IsTrusted(webView.Source)) return;
                try
                {
                    webView.PostWebMessageAsJson(JsonSerializer.Serialize(new { type = "updateChanged", status = updater.Status }, JsonOptions));
                }
                catch (Exception ex) { _logger.LogDebug(ex, "Could not notify WebView of update status."); }
            });
        };
    }

    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        Converters = { new JsonStringEnumConverter() }
    };

    private readonly IModeCommandService _modeCommandService;
    private readonly ISettingsService _settingsService;
    private readonly IWindowsIntegrationService _windowsIntegrationService;
    private readonly DisplayDiscoveryCoordinator _displayDiscoveryCoordinator;
    private readonly ITransientOperationStateService _transientOperationStateService;
    private readonly IProfileSessionManager _profileSessionManager;
    private readonly WebViewDisplayCommandHandler _displayCommandHandler;
    private readonly WebViewCommandRouter _commandRouter;
    private readonly ILogger<WebViewBridge> _logger;
    private readonly Lock _controllerNotificationSync = new();
    private string[] _profilePickerSuggestionPaths = [];
    private readonly Queue<string[]> _profilePickerSearchBatches = new();
    private readonly HashSet<string> _validatedProfileFiles = new(StringComparer.OrdinalIgnoreCase);
    private SdlControllerShortcutService? _controllerShortcutService;
    private bool _hasControllerNotification;
    private bool _lastControllerConnected;
    private string? _lastControllerDeviceName;

    public WebViewBridge(
        IModeCommandService modeCommandService,
        ISettingsService settingsService,
        IDisplayQueryService displayQueryService,
        DisplayDiscoveryCoordinator displayDiscoveryCoordinator,
        IWindowsIntegrationService windowsIntegrationService,
        ITransientOperationStateService transientOperationStateService,
        IProfileSessionManager profileSessionManager,
        ILogger<WebViewBridge> logger,
        ILoggerFactory loggerFactory)
    {
        _modeCommandService = modeCommandService;
        _settingsService = settingsService;
        _windowsIntegrationService = windowsIntegrationService;
        _displayDiscoveryCoordinator = displayDiscoveryCoordinator;
        _transientOperationStateService = transientOperationStateService;
        _profileSessionManager = profileSessionManager;
        _displayCommandHandler = new WebViewDisplayCommandHandler(
            displayQueryService,
            displayDiscoveryCoordinator,
            loggerFactory.CreateLogger<WebViewDisplayCommandHandler>());
        _logger = logger;
        _commandRouter = new WebViewCommandRouter(CreateCommandHandlers());
        _displayDiscoveryCoordinator.StateChanged += OnDisplayDiscoveryStateChanged;
        _transientOperationStateService.Changed += OnTransientOperationChanged;
    }

    public void AttachControllerShortcutService(SdlControllerShortcutService controllerShortcutService)
    {
        _controllerShortcutService = controllerShortcutService;
    }

    public event EventHandler? SettingsSaved;
    public event EventHandler<bool>? HotkeyCaptureStateChanged;
    public event EventHandler<string>? AboutLabelChanged;
    public event EventHandler? AboutClosed;
    /// <summary>The web UI's current status notice (text and tone), shown in the middle of the window title bar.</summary>
    public event EventHandler<TitleNotice>? TitleNoticeChanged;

    public void ShowAbout()
    {
        if (_coreWebView is not { } webView || !WebViewOriginPolicy.IsTrusted(webView.Source)) return;
        webView.PostWebMessageAsJson(JsonSerializer.Serialize(new { type = "aboutRequested", info = _aboutInfo.Value }, JsonOptions));
    }

    public void Attach(CoreWebView2 coreWebView)
    {
        Detach();
        _coreWebView = coreWebView;
        coreWebView.WebMessageReceived += OnWebMessageReceived;
        coreWebView.NavigationStarting += OnNavigationStarting;
        coreWebView.FrameNavigationStarting += OnNavigationStarting;
        coreWebView.NewWindowRequested += OnNewWindowRequested;
        _profileSessionManager.StateChanged += OnProfileSessionStateChanged;
    }

    public void Detach()
    {
        if (_coreWebView is not null)
        {
            _coreWebView.WebMessageReceived -= OnWebMessageReceived;
            _coreWebView.NavigationStarting -= OnNavigationStarting;
            _coreWebView.NewWindowRequested -= OnNewWindowRequested;
            _profileSessionManager.StateChanged -= OnProfileSessionStateChanged;
            _coreWebView.FrameNavigationStarting -= OnNavigationStarting;
        }
        _coreWebView = null;
        _validatedProfileFiles.Clear();
    }

    private void OnNavigationStarting(object? sender, CoreWebView2NavigationStartingEventArgs e)
    {
        e.Cancel = !WebViewOriginPolicy.CanNavigate(e.Uri);
    }

    private void OnNewWindowRequested(object? sender, CoreWebView2NewWindowRequestedEventArgs e)
    {
        e.Handled = true;
    }

    private void OnDisplayDiscoveryStateChanged(object? sender, DisplayDiscoveryStateChangedEventArgs e)
    {
        var dispatcher = System.Windows.Application.Current?.Dispatcher;
        if (dispatcher is null)
        {
            return;
        }

        void Post()
        {
            try
            {
                _coreWebView?.PostWebMessageAsJson(JsonSerializer.Serialize(new
                {
                    type = "displayDiscoveryChanged",
                    state = e.NewState.ToString(),
                    reason = e.Reason,
                    durationMs = e.DurationMs
                }, JsonOptions));
            }
            catch (Exception ex)
            {
                _logger.LogDebug(ex, "Failed to notify WebView about display discovery state.");
            }
        }

        if (dispatcher.CheckAccess())
        {
            Post();
        }
        else
        {
            dispatcher.BeginInvoke((Action)Post);
        }

        NotifyStatusChanged();
    }

    private void OnTransientOperationChanged(object? sender, TransientOperationChangedEventArgs e)
    {
        NotifyStatusChanged(e.NewState.TransitionId ?? e.OldState.TransitionId);
    }

    private void OnProfileSessionStateChanged(object? sender, EventArgs e) => NotifyStatusChanged();

    public void NotifyStatusChanged(string? transitionId = null)
    {
        var dispatcher = System.Windows.Application.Current?.Dispatcher;
        if (dispatcher is null)
        {
            _logger.LogWarning("[STATUSCHANGED EMIT] Dispatcher unavailable. TransitionId={TransitionId}.", transitionId ?? "unknown");
            return;
        }

        void PostStatusChanged()
        {
            try
            {
                _logger.LogInformation(
                    "[STATUSCHANGED EMIT] Timestamp={Timestamp} TransitionId={TransitionId} ThreadId={ThreadId}.",
                    DateTimeOffset.Now.ToString("O"),
                    transitionId ?? "unknown",
                    Environment.CurrentManagedThreadId);
                _coreWebView?.PostWebMessageAsJson("""{"type":"statusChanged"}""");
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Failed to notify WebView about status change. TransitionId={TransitionId}.", transitionId ?? "unknown");
            }
        }

        try
        {
            if (dispatcher.CheckAccess())
            {
                PostStatusChanged();
            }
            else
            {
                dispatcher.BeginInvoke((Action)PostStatusChanged);
            }
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Failed to dispatch status change notification. TransitionId={TransitionId}.", transitionId ?? "unknown");
        }
    }

    public void NotifyControllerStatusChanged(long sequenceNumber, bool isConnected, string? deviceName)
    {
        lock (_controllerNotificationSync)
        {
            if (_hasControllerNotification
                && _lastControllerConnected == isConnected
                && string.Equals(_lastControllerDeviceName, deviceName, StringComparison.Ordinal))
            {
                return;
            }

            _hasControllerNotification = true;
            _lastControllerConnected = isConnected;
            _lastControllerDeviceName = deviceName;
        }

        var dispatcher = System.Windows.Application.Current?.Dispatcher;
        if (dispatcher is null)
        {
            _logger.LogError("Cannot send controllerStatusChanged #{SequenceNumber}: WPF dispatcher is unavailable.", sequenceNumber);
            return;
        }

        dispatcher.BeginInvoke(new Action(() =>
        {
            try
            {
                _logger.LogInformation(
                    "Bridge sending controllerStatusChanged #{SequenceNumber}. Connected={Connected}, Name={Name}, DispatcherThread={ThreadId}.",
                    sequenceNumber,
                    isConnected,
                    deviceName ?? "(none)",
                    Environment.CurrentManagedThreadId);
                _coreWebView?.PostWebMessageAsJson(JsonSerializer.Serialize(new
                {
                    type = "controllerStatusChanged",
                    sequenceNumber
                }, JsonOptions));
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Failed to notify WebView about controller status change #{SequenceNumber}.", sequenceNumber);
            }
        }));
    }

    private async void OnWebMessageReceived(object? sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        if (!WebViewOriginPolicy.IsTrusted(e.Source))
        {
            _logger.LogWarning("Rejected WebView message from an untrusted origin.");
            return;
        }
        if (sender is not CoreWebView2 coreWebView)
        {
            return;
        }

        WebViewBridgeMessage? message = null;

        try
        {
            message = JsonSerializer.Deserialize<WebViewBridgeMessage>(e.WebMessageAsJson, JsonOptions);

            if (message is null || string.IsNullOrWhiteSpace(message.RequestId))
            {
                await PostResponseAsync(coreWebView, string.Empty, false, null, "Invalid bridge message.");
                return;
            }

            if (!_commandRouter.IsSupported(message.Type))
            {
                _logger.LogWarning("Rejected WebView command: {Command}", message.Type);
                await PostResponseAsync(coreWebView, message.RequestId, false, null, "Command is not allowed.");
                return;
            }

            if (message.Type == "enterWorkMode")
            {
                _logger.LogInformation(
                    "[WORKMODE REQUEST] Timestamp={Timestamp} TransitionId={TransitionId}.",
                    DateTimeOffset.Now.ToString("O"),
                    message.RequestId);
            }

            var data = await _commandRouter.DispatchAsync(message.Type, message.Payload);

            if (message.Type == "getStatus" && data is AppStatus status)
            {
                _logger.LogInformation(
                    "[GETSTATUS RESPONSE] Timestamp={Timestamp} CurrentMode={CurrentMode} SessionState={SessionState} ActiveProfileName={ActiveProfileName} ActiveLauncher={ActiveLauncher} TransientKind={TransientKind} TransientPhase={TransientPhase} TransitionId={TransitionId}.",
                    DateTimeOffset.Now.ToString("O"),
                    status.CurrentMode ?? "null",
                    status.SessionState ?? "null",
                    status.ActiveProfileName ?? "null",
                    status.ActiveLauncher ?? "null",
                    status.TransientOperation.Kind,
                    status.TransientOperation.Phase,
                    status.TransientOperation.TransitionId ?? "null");
            }

                    if (message.Type == "enterWorkMode" && data is ModeResult { Success: true })
                    {
                    var committedStatus = await _modeCommandService.GetStatusAsync();
                    _logger.LogInformation(
                        "[WORKMODE BACKEND COMMIT] Timestamp={Timestamp} TransitionId={TransitionId} CurrentMode={CurrentMode} SessionState={SessionState} ActiveProfileName={ActiveProfileName} ActiveLauncher={ActiveLauncher}.",
                        DateTimeOffset.Now.ToString("O"),
                        message.RequestId,
                        committedStatus.CurrentMode ?? "null",
                        committedStatus.SessionState ?? "null",
                        committedStatus.ActiveProfileName ?? "null",
                        committedStatus.ActiveLauncher ?? "null");
                    }

            await PostResponseAsync(coreWebView, message.RequestId, true, data, null);
            if (message.Type is "activateSelectedProfile" or "activateProfile" or "enterWorkMode" or "saveSettings")
            {
                NotifyStatusChanged(message.RequestId);
            }
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "WebView command failed: {Command}", message?.Type);
            await PostResponseAsync(coreWebView, message?.RequestId ?? string.Empty, false, null, ex.Message);
        }
    }

    private IReadOnlyDictionary<string, Func<JsonElement?, Task<object>>> CreateCommandHandlers()
    {
        return new Dictionary<string, Func<JsonElement?, Task<object>>>(StringComparer.Ordinal)
        {
            ["getStatus"] = async _ => await _modeCommandService.GetStatusAsync(),
            ["getSettings"] = async _ => await _settingsService.LoadAsync(),
            ["setAboutLabel"] = payload =>
            {
                var label = WebViewPayloadReader.ReadOptionalString(payload, "label");
                if (!string.IsNullOrWhiteSpace(label)) AboutLabelChanged?.Invoke(this, label);
                return Task.FromResult<object>(true);
            },
            ["setTitleNotice"] = payload =>
            {
                var text = WebViewPayloadReader.ReadOptionalString(payload, "text") ?? string.Empty;
                var tone = WebViewPayloadReader.ReadOptionalString(payload, "tone") ?? "info";
                TitleNoticeChanged?.Invoke(this, new TitleNotice(text.Trim(), tone));
                return Task.FromResult<object>(true);
            },
            ["closeAbout"] = _ =>
            {
                AboutClosed?.Invoke(this, EventArgs.Empty);
                return Task.FromResult<object>(true);
            },
            ["openAboutRepository"] = _ => Task.FromResult<object>(_aboutInfo.Value.OpenRepository()),
            ["getUpdateStatus"] = _ => Task.FromResult<object>(_updater?.Status ?? new UpdateStatus("idle")),
            ["checkForUpdate"] = async _ => _updater is null ? new UpdateStatus("idle") : await _updater.CheckAsync(manual: true),
            ["downloadUpdate"] = async _ => _updater is null ? new UpdateStatus("idle") : await _updater.DownloadAsync(),
            ["installUpdate"] = async _ => _updater is null ? new UpdateStatus("idle") :
                _settingsWrites > 0 ? _updater.Status with { Error = "blocked" } : await _updater.InstallAsync(),
            ["updateUiReady"] = _ => Task.FromResult<object>(_uiReady.TrySetResult()),
            ["getProfileItemIcons"] = async payload => await GetProfileItemIconsAsync(payload),
            ["getProfilePickerIcons"] = async payload => await GetProfilePickerIconsAsync(payload),
            ["saveSettings"] = async payload =>
            {
                if (_validatingUpdate || _updater?.Status.Phase == "installing")
                    throw new InvalidOperationException("Profiled is installing an update.");
                ++_settingsWrites;
                try { return await SaveSettingsAsync(payload); }
                finally { --_settingsWrites; }
            },
            ["getDisplays"] = async _ => await _displayCommandHandler.GetDisplaysAsync(),
            ["getDisplayModes"] = async payload => await _displayCommandHandler.GetDisplayModesAsync(payload),
            ["captureDisplayLayout"] = async _ => await _displayCommandHandler.CaptureDisplayLayoutAsync(),
            ["selectProfileExecutable"] = _ => Task.FromResult<object>(SelectProfileExecutable() ?? ""),
            ["getProfileApplicationSuggestions"] = async _ =>
            {
                var settings = await _settingsService.LoadAsync();
                var suggestions = await Task.Run(() => ProfileApplicationSuggestions.Get(settings));
                _profilePickerSuggestionPaths = suggestions.Select(item => item.Path).ToArray();
                return suggestions;
            },
            ["searchProfileFiles"] = async payload =>
            {
                var query = WebViewPayloadReader.ReadOptionalString(payload, "query") ?? "";
                var result = await Task.Run(() => ProfileFileSearch.Search(query, null));
                // Keep recent results available for icon requests that overlap a new query.
                _profilePickerSearchBatches.Enqueue(result.Paths);
                if (_profilePickerSearchBatches.Count > 3) _profilePickerSearchBatches.Dequeue();
                return result;
            },
            ["validateProfileFile"] = payload => {
                var path = (WebViewPayloadReader.ReadOptionalString(payload, "path") ?? "").Trim().Trim('"');
                if (!Path.IsPathFullyQualified(path) || !File.Exists(path)) throw new FileNotFoundException("File does not exist.");
                var fullPath = Path.GetFullPath(path);
                _validatedProfileFiles.Add(fullPath);
                return Task.FromResult<object>(fullPath);
            },
            ["setHotkeyCaptureActive"] = payload => Task.FromResult<object>(SetHotkeyCaptureActive(payload)),
            ["startControllerShortcutCapture"] = payload => Task.FromResult<object>(StartControllerShortcutCapture(payload)),
            ["cancelControllerShortcutCapture"] = payload => Task.FromResult<object>(CancelControllerShortcutCapture(payload)),
            ["acknowledgeControllerShortcutCapture"] = payload => Task.FromResult<object>(AcknowledgeControllerShortcutCapture(payload)),
            ["getControllerStatus"] = _ => Task.FromResult<object>(GetControllerStatus()),
            ["activateSelectedProfile"] = async _ => await _modeCommandService.ActivateSelectedProfileAsync(),
            ["activateProfile"] = async payload => await _modeCommandService.ActivateProfileAsync(WebViewPayloadReader.ReadOptionalProfileName(payload) ?? string.Empty),
            ["enterWorkMode"] = async _ => await _modeCommandService.EnterWorkModeAsync()
        };
    }

    private async Task<Dictionary<string, string>> GetProfileItemIconsAsync(JsonElement? payload)
    {
        if (payload is not { ValueKind: JsonValueKind.Array } items
            || items.GetArrayLength() > ProfileFileIcons.BatchSize) return [];

        var settings = await _settingsService.LoadAsync();
        var allowedPaths = settings.Display.GamingProfileConfigurations
            .SelectMany(configuration => configuration.Applications)
            .Select(application => application.ExecutablePath)
            .ToHashSet(StringComparer.OrdinalIgnoreCase);
        allowedPaths.UnionWith(_validatedProfileFiles);
        return await ProfileFileIcons.GetAsync(ReadAllowedIconPaths(items, allowedPaths));
    }

    private Task<Dictionary<string, string>> GetProfilePickerIconsAsync(JsonElement? payload)
    {
        if (payload is not { ValueKind: JsonValueKind.Array } items
            || items.GetArrayLength() > ProfileFileIcons.BatchSize) return Task.FromResult<Dictionary<string, string>>([]);

        var offeredPaths = _profilePickerSuggestionPaths
            .Concat(_profilePickerSearchBatches.SelectMany(batch => batch))
            .ToHashSet(StringComparer.OrdinalIgnoreCase);
        return ProfileFileIcons.GetAsync(ReadAllowedIconPaths(items, offeredPaths));
    }

    private static string[] ReadAllowedIconPaths(JsonElement items, HashSet<string> allowedPaths) =>
        items.EnumerateArray()
            .Where(item => item.ValueKind == JsonValueKind.String)
            .Select(item => item.GetString()!)
            .Where(path => !string.IsNullOrWhiteSpace(path) && allowedPaths.Contains(path))
            .Distinct(StringComparer.Ordinal)
            .ToArray();

    private static Task PostResponseAsync(CoreWebView2 coreWebView, string requestId, bool success, object? data, string? error)
    {
        var response = new WebViewBridgeResponse
        {
            RequestId = requestId,
            Success = success,
            Data = data,
            Error = error
        };

        coreWebView.PostWebMessageAsJson(JsonSerializer.Serialize(response, JsonOptions));
        return Task.CompletedTask;
    }

    private async Task<AppSettings> SaveSettingsAsync(JsonElement? payload)
    {
        if (payload is null || payload.Value.ValueKind is JsonValueKind.Null or JsonValueKind.Undefined)
        {
            throw new InvalidOperationException("Settings payload is required.");
        }

        var settings = payload.Value.Deserialize<AppSettings>(JsonOptions)
            ?? throw new InvalidOperationException("Settings payload is invalid.");

        var persistedSettings = await _settingsService.LoadAsync();
        if (settings.Display.KnownPhysicalDisplays.Count == 0
            && persistedSettings.Display.KnownPhysicalDisplays.Count > 0)
        {
            settings.Display.KnownPhysicalDisplays = persistedSettings.Display.KnownPhysicalDisplays;
        }

        ProfileEditStamps.Apply(persistedSettings, settings, DateTimeOffset.Now);
        LogGamingProfileTopologies(settings);
        await SaveAndApplySettingsAsync(settings);
        var savedSettings = await _settingsService.LoadAsync();
        if (savedSettings.Ui.IsFirstRunCompleted)
        {
            await _modeCommandService.GetStatusAsync();
        }
        return savedSettings;
    }

    private void LogGamingProfileTopologies(AppSettings settings)
    {
        foreach (var profile in settings.Display.GamingProfiles.Where(profile => profile.DisplayTopology is not null))
        {
            var topology = profile.DisplayTopology!;
            _logger.LogInformation(
                "[GAMING PROFILE TOPOLOGY SAVED] ProfileId={ProfileId}, ProfileName={ProfileName}, DisplayCount={DisplayCount}",
                profile.Name,
                profile.Name,
                topology.Displays.Count);

            foreach (var display in topology.Displays)
            {
                _logger.LogInformation(
                    "[DISPLAY PROFILE REFERENCE] Profile={Profile}, KnownDisplayId={KnownDisplayId}, CanonicalName={CanonicalName}, Enabled={Enabled}, Primary={Primary}, Position={PositionX},{PositionY}, Resolution={Width}x{Height}, RefreshPolicy={RefreshPolicy}, FixedRefresh={FixedRefreshNumerator}/{FixedRefreshDenominator}",
                    profile.Name,
                    display.KnownPhysicalDisplayId,
                    display.Identity.FriendlyName,
                    display.Enabled,
                    display.IsPrimary,
                    display.PositionX,
                    display.PositionY,
                    display.Width,
                    display.Height,
                    display.EffectiveRefreshPolicy,
                    display.EffectiveFixedRefreshRateNumerator,
                    display.EffectiveFixedRefreshRateDenominator);
            }
        }
    }

    public void ApplyWindowsIntegrationForCurrentSettings(AppSettings settings)
    {
        _windowsIntegrationService.Apply(settings);
    }

    private object SetHotkeyCaptureActive(JsonElement? payload)
    {
        var isActive = WebViewPayloadReader.ReadHotkeyCaptureState(payload);
        HotkeyCaptureStateChanged?.Invoke(this, isActive);
        return new { active = isActive };
    }

    private object StartControllerShortcutCapture(JsonElement? payload)
    {
        var profileId = WebViewPayloadReader.ReadRequiredCaptureProfileId(payload);
        return _controllerShortcutService?.StartCapture(profileId) ?? throw new InvalidOperationException("Controller capture service is unavailable.");
    }

    private object CancelControllerShortcutCapture(JsonElement? payload)
    {
        var reason = WebViewPayloadReader.ReadOptionalString(payload, "reason") ?? "UserCancelled";
        return _controllerShortcutService?.CancelCapture(reason) ?? throw new InvalidOperationException("Controller capture service is unavailable.");
    }

    private object AcknowledgeControllerShortcutCapture(JsonElement? payload)
    {
        var sessionId = WebViewPayloadReader.ReadRequiredGuid(payload, "sessionId");
        return _controllerShortcutService?.AcknowledgeCapture(sessionId) ?? throw new InvalidOperationException("Controller capture service is unavailable.");
    }

    private object GetControllerStatus()
    {
        return _controllerShortcutService?.GetStatus() ?? new
        {
            isConnected = false,
            deviceName = (string?)null,
            isListening = false,
            capturePhase = "Idle",
            captureSessionId = (Guid?)null,
            profileId = (string?)null,
            startedAt = (DateTimeOffset?)null,
            capturedButtons = Array.Empty<string>(),
            completedCapture = (object?)null,
            inputSource = "SDL3",
            gamepadButtonCount = 0,
            joystickButtonCount = 0,
            rawPressedButtons = Array.Empty<int>(),
            backend = "SDL3",
            controllerCount = 0,
            controllerId = (string?)null,
            lastReadButtons = Array.Empty<string>(),
            lastReadAt = (DateTimeOffset?)null,
            diagnosticStatus = "Brak zgodnego kontrolera"
        };
    }

    private async Task SaveAndApplySettingsAsync(AppSettings settings)
    {
        GamingProfileTopologyValidator.EnsureValid(settings);
        await _settingsService.SaveAsync(settings);

        _windowsIntegrationService.Apply(settings);
        SettingsSaved?.Invoke(this, EventArgs.Empty);
        _logger.LogInformation("Settings saved from WebView. Path: {SettingsPath}", _settingsService.SettingsPath);
    }

    private static string? SelectProfileExecutable()
    {
        var dialog = new Microsoft.Win32.OpenFileDialog
        {
            Filter = "All files (*.*)|*.*|Applications (*.exe)|*.exe|Solutions (*.sln;*.slnx)|*.sln;*.slnx",
            CheckFileExists = true
        };
        return dialog.ShowDialog() == true ? dialog.FileName : null;
    }
}

/// <summary>A status notice from the web UI. Tone is "info", "progress" or "error"; empty text clears the notice.</summary>
public sealed record TitleNotice(string Text, string Tone);

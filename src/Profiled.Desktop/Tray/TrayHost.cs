using Profiled.Core.Displays;
using Profiled.Core.Runtime;
using Profiled.Core.Settings;
using Profiled.Desktop.Windowing;
using System.Drawing;
using System.Windows.Forms;
using Microsoft.Extensions.Logging;
using Microsoft.Win32;

namespace Profiled.Desktop.Tray;

internal sealed class TrayHost : IDisposable
{
    private readonly ISettingsService _settingsService;
    private readonly IModeCommandService _modeCommandService;
    private readonly IDisplayTransitionService _displayTransitionService;
    private readonly ILogger _logger;
    private readonly Action _showMainWindow;
    private readonly Func<string, Task> _enterProfileAsync;
    private readonly Func<Task> _enterWorkModeAsync;
    private readonly Action _requestExit;
    private readonly Font _menuFont = new("Segoe UI", 9F, FontStyle.Regular, GraphicsUnit.Point);

    private NotifyIcon? _notifyIcon;
    private Icon? _trayIcon;
    private Size _trayIconSize;
    private ContextMenuStrip? _menu;
    private AppSettings _settings = new();
    private AppStatus _status = new();
    private RuntimeState _runtimeState = new();
    private bool _disposed;

    public TrayHost(
        ISettingsService settingsService,
        IModeCommandService modeCommandService,
        IDisplayTransitionService displayTransitionService,
        ILogger logger,
        Action showMainWindow,
        Func<string, Task> enterProfileAsync,
        Func<Task> enterWorkModeAsync,
        Action requestExit)
    {
        _settingsService = settingsService;
        _modeCommandService = modeCommandService;
        _displayTransitionService = displayTransitionService;
        _logger = logger;
        _showMainWindow = showMainWindow;
        _enterProfileAsync = enterProfileAsync;
        _enterWorkModeAsync = enterWorkModeAsync;
        _requestExit = requestExit;
    }

    public void Start(AppSettings startupSettings)
    {
        ObjectDisposedException.ThrowIf(_disposed, this);
        _settings = startupSettings;
        _menu = new ContextMenuStrip { Font = _menuFont, ShowImageMargin = false, ShowCheckMargin = false };
        if (!SystemInformation.HighContrast)
        {
            _menu.Renderer = new SlateTrayRenderer();
            SlateTrayRenderer.ShapeDropDown(_menu);
        }
        _menu.Opening += (_, _) => RebuildMenu();
        RebuildMenu();

        _notifyIcon = new NotifyIcon
        {
            Text = "Profiled",
            ContextMenuStrip = _menu,
        };
        UpdateTrayIcon();
        _notifyIcon.Visible = true;
        _notifyIcon.DoubleClick += (_, _) => _showMainWindow();
        SystemEvents.DisplaySettingsChanged += OnDisplaySettingsChanged;
        _ = RefreshAsync();
    }

    public async Task RefreshAsync()
    {
        if (_disposed)
        {
            return;
        }

        try
        {
            var settingsTask = _settingsService.LoadAsync();
            var statusTask = _modeCommandService.GetStatusAsync();
            var runtimeStateTask = _displayTransitionService.LoadRuntimeStateAsync();
            await Task.WhenAll(settingsTask, statusTask, runtimeStateTask);
            _settings = settingsTask.Result;
            _status = statusTask.Result;
            _runtimeState = runtimeStateTask.Result;
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Failed to refresh tray menu state.");
        }
    }

    public void CloseMenu()
    {
        _menu?.Close();
    }

    public void Dispose()
    {
        if (_disposed)
        {
            return;
        }

        _disposed = true;
        SystemEvents.DisplaySettingsChanged -= OnDisplaySettingsChanged;
        if (_notifyIcon is not null)
        {
            _notifyIcon.Visible = false;
            _notifyIcon.ContextMenuStrip = null;
            _notifyIcon.Dispose();
            _notifyIcon = null;
        }

        _menu?.Dispose();
        _menu = null;
        _trayIcon?.Dispose();
        _menuFont.Dispose();
    }

    private void OnDisplaySettingsChanged(object? sender, EventArgs e) =>
        System.Windows.Application.Current?.Dispatcher.BeginInvoke(UpdateTrayIcon);

    private void UpdateTrayIcon()
    {
        if (_disposed || _notifyIcon is null) return;
        var size = AppIcons.GetTraySize();
        if (_trayIcon is not null && _trayIconSize == size) return;

        var icon = AppIcons.LoadTray(size);
        _notifyIcon.Icon = icon;
        _trayIcon?.Dispose();
        _trayIcon = icon;
        _trayIconSize = size;
    }

    private void RebuildMenu()
    {
        if (_menu is null || _disposed)
        {
            return;
        }

        var language = _settings.Ui.Language ?? "en";
        while (_menu.Items.Count > 0)
        {
            _menu.Items[0].Dispose();
        }
        if (!SystemInformation.HighContrast)
        {
            _menu.Items.Add(new TrayBrandItem());
        }

        var openItem = new ToolStripMenuItem(TrayMenuText.OpenApplication(language))
        {
            Enabled = true
        };
        openItem.Click += (_, _) =>
        {
            _logger.LogInformation("Tray click: Open Profiled");
            _showMainWindow();
        };
        _menu.Items.Add(openItem);
        _menu.Items.Add(new ToolStripSeparator());

        var currentMode = _status.CurrentMode ?? _runtimeState.CurrentMode?.ToString();
        var isWorkMode = string.Equals(currentMode, nameof(ProfiledMode.Work), StringComparison.OrdinalIgnoreCase);
        _menu.Items.Add(new ToolStripMenuItem(TrayMenuText.CurrentStatus(language, isWorkMode, _status.ActiveProfileName)) { Enabled = false });
        var profilesItem = CreateProfilesMenu(language);
        _menu.Items.Add(profilesItem);
        _menu.Items.Add(new ToolStripSeparator());

        var workModeItem = new ToolStripMenuItem(
            isWorkMode ? TrayMenuText.RestoreSavedLayout(language) : TrayMenuText.ReturnToWorkMode(language)) { Enabled = true };
        workModeItem.Click += async (_, _) =>
        {
            _logger.LogInformation("Tray click: Work Mode");
            await _enterWorkModeAsync();
        };
        _menu.Items.Add(workModeItem);
        _menu.Items.Add(new ToolStripSeparator());

        var exitItem = new ToolStripMenuItem(TrayMenuText.CloseApplication(language)) { Enabled = true };
        exitItem.Click += (_, _) => _requestExit();
        _menu.Items.Add(exitItem);
        ApplySpacing(_menu);
    }

    /// <summary>Gives the menu the roomier rows of the window, scaled to the menu's monitor.</summary>
    private static void ApplySpacing(ToolStripDropDown dropDown)
    {
        if (SystemInformation.HighContrast) return;
        var scale = dropDown.DeviceDpi / 96f;
        int Px(float value) => (int)Math.Round(value * scale);
        dropDown.Padding = new Padding(1, 1, 1, Px(4));
        foreach (ToolStripItem item in dropDown.Items)
        {
            switch (item)
            {
                case TrayBrandItem:
                    item.Margin = new Padding(0, 0, 0, Px(3));
                    break;
                case ToolStripSeparator:
                    item.Margin = new Padding(0, Px(1), 0, Px(1));
                    break;
                case ToolStripMenuItem menuItem:
                    menuItem.Padding = new Padding(0, Px(3), Px(4), Px(3));
                    if (menuItem.HasDropDownItems)
                    {
                        if (menuItem.DropDown.Tag is null)
                        {
                            menuItem.DropDown.Tag = nameof(SlateTrayRenderer);
                            SlateTrayRenderer.ShapeDropDown(menuItem.DropDown);
                        }

                        ((ToolStripDropDownMenu)menuItem.DropDown).ShowImageMargin = false;
                        ((ToolStripDropDownMenu)menuItem.DropDown).ShowCheckMargin = false;
                        ApplySpacing(menuItem.DropDown);
                    }

                    break;
            }
        }
    }

    private ToolStripMenuItem CreateProfilesMenu(string language)
    {
        var currentMode = _status.CurrentMode ?? _runtimeState.CurrentMode?.ToString();
        var isProfileMode = string.Equals(currentMode, ProfiledMode.GamingProfile.ToString(), StringComparison.OrdinalIgnoreCase)
            || string.Equals(currentMode, ProfiledMode.Console.ToString(), StringComparison.OrdinalIgnoreCase);
        var profilesItem = new ToolStripMenuItem(TrayMenuText.GamingProfiles(language)) { Enabled = true };
        if (_settings.Display.GamingProfiles.Count == 0)
        {
            profilesItem.DropDownItems.Add(new ToolStripMenuItem(TrayMenuText.NoGamingProfiles(language)) { Enabled = false });
            return profilesItem;
        }

        foreach (var profile in _settings.Display.GamingProfiles)
        {
            var profileName = profile.Name;
            var profileItem = new ToolStripMenuItem(profileName)
            {
                Enabled = true,
                Checked = isProfileMode && string.Equals(_status.ActiveProfileName, profileName, StringComparison.OrdinalIgnoreCase),
                CheckOnClick = false
            };
            _logger.LogInformation("Tray profile item: {ProfileName} enabled={Enabled}", profileName, profileItem.Enabled);
            profileItem.Click += async (_, _) =>
            {
                _logger.LogInformation("Tray click: Profile={ProfileName}", profileName);
                await _enterProfileAsync(profileName);
            };
            profilesItem.DropDownItems.Add(profileItem);
        }

        return profilesItem;
    }

}

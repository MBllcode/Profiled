using Profiled.Core.Settings;
using Profiled.Desktop.Bridge;
using Profiled.Desktop.Windowing;
using Profiled.Windows.Desktop;
using System.IO;
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Automation;
using System.Windows.Input;
using System.Windows.Shell;
using Microsoft.Web.WebView2.Core;
using Microsoft.Extensions.Logging;
using Application = System.Windows.Application;
using MessageBox = System.Windows.MessageBox;

namespace Profiled.Desktop;

public partial class MainWindow : Window
{
    private const int WmDpiChanged = 0x02E0;
    private const int WmNcHitTest = 0x0084;
    private const int HtMaxButton = 9;
    private const int WmNcMouseMove = 0x00A0;
    private const int WmNcLButtonDown = 0x00A1;
    private const int WmNcLButtonUp = 0x00A2;
    private const int WmNcMouseLeave = 0x02A2;
    // The title bar is a full band of its own: tall enough for the brand and the 34 DIP window keys with their drop.
    private const double CaptionHeightDip = 48;
    // Matches --pd-sidebar-width in the dashboard, so the caption continues the sidebar.
    private const double SidebarWidthDip = 256;
    // The web UI is laid out for about 1440 x 880 DIP. A larger window scales the content up in 5% steps, by the
    // smaller of its two ratios so a wide but short window keeps its proportions; a smaller one is never shrunk.
    private const double ComfortWidthDip = 1440;
    private const double ComfortHeightDip = 880;
    private const double MaxContentZoom = 1.3;
    private double _contentZoom = 1;
    private bool _restoreAboutKeyboardFocus;
    private const int WmSetIcon = 0x0080;
    private const int IconBig = 1;
    private readonly ILogger<MainWindow> _logger;
    private readonly WebViewBridge _webViewBridge;
    private readonly ISettingsService _settingsService;
    private readonly IWindowPlacementService _windowPlacementService;
    private readonly WindowChrome _windowChrome = new()
    {
        // Profiled draws its own caption buttons; the maximize button still reports
        // HTMAXBUTTON so Windows 11 shows snap layouts over it.
        UseAeroCaptionButtons = false,
        NonClientFrameEdges = NonClientFrameEdges.Left | NonClientFrameEdges.Right | NonClientFrameEdges.Bottom,
    };
    private bool _presentationPrepared;
    private bool _isExitRequested;
    private HwndSource? _hwndSource;
    private System.Drawing.Icon? _taskbarIcon;
    private bool _layoutLogScheduled;

    public MainWindow(
        ILogger<MainWindow> logger,
        WebViewBridge webViewBridge,
        ISettingsService settingsService,
        IWindowPlacementService windowPlacementService)
    {
        _logger = logger;
        _webViewBridge = webViewBridge;
        _settingsService = settingsService;
        _windowPlacementService = windowPlacementService;
        InitializeComponent();
        SourceInitialized += OnSourceInitialized;
        Loaded += OnLoaded;
        ContentRendered += OnContentRendered;
        StateChanged += OnStateChanged;
        Workspace.SizeChanged += (_, _) => UpdateContentZoom();
        Closing += OnClosing;
        Closed += OnClosed;
        _webViewBridge.AboutLabelChanged += OnAboutLabelChanged;
        _webViewBridge.AboutClosed += OnAboutClosed;
        _webViewBridge.TitleNoticeChanged += OnTitleNoticeChanged;
        _titleNoticeTimer.Tick += (_, _) => HideTitleNotice();
    }

    // Informational notices fade on their own; progress stays until the work ends and errors until the UI clears them.
    private static readonly TimeSpan TitleNoticeInfoDuration = TimeSpan.FromSeconds(4);
    private readonly System.Windows.Threading.DispatcherTimer _titleNoticeTimer = new();

    private void OnTitleNoticeChanged(object? sender, TitleNotice notice)
    {
        _titleNoticeTimer.Stop();
        if (string.IsNullOrEmpty(notice.Text))
        {
            HideTitleNotice();
            return;
        }

        var (mark, text) = notice.Tone switch
        {
            "error" => (System.Windows.Media.Color.FromRgb(0xDE, 0x8A, 0x6C), System.Windows.Media.Color.FromRgb(0xF0, 0xC4, 0xB2)),
            "progress" => (System.Windows.Media.Color.FromRgb(0x72, 0xA6, 0x8C), System.Windows.Media.Color.FromRgb(0xF1, 0xE5, 0xCD)),
            _ => (System.Windows.Media.Color.FromRgb(0xD0, 0x9A, 0x72), System.Windows.Media.Color.FromRgb(0xF1, 0xE5, 0xCD)),
        };
        TitleNoticeMark.Fill = new SolidColorBrush(mark);
        TitleNoticeText.Foreground = new SolidColorBrush(text);
        TitleNoticeText.Text = notice.Text;
        TitleNotice.ToolTip = notice.Text;
        TitleNotice.Visibility = Visibility.Visible;
        TitleNotice.BeginAnimation(OpacityProperty,
            new System.Windows.Media.Animation.DoubleAnimation(1, TimeSpan.FromMilliseconds(140)));
        if (notice.Tone == "info")
        {
            _titleNoticeTimer.Interval = TitleNoticeInfoDuration;
            _titleNoticeTimer.Start();
        }
    }

    private void HideTitleNotice()
    {
        _titleNoticeTimer.Stop();
        if (TitleNotice.Visibility != Visibility.Visible) return;
        var fade = new System.Windows.Media.Animation.DoubleAnimation(0, TimeSpan.FromMilliseconds(200));
        fade.Completed += (_, _) =>
        {
            if (TitleNotice.Opacity == 0) TitleNotice.Visibility = Visibility.Collapsed;
        };
        TitleNotice.BeginAnimation(OpacityProperty, fade);
    }

    // The plate is a chamfered polygon sized to its text, so the cut stays 5 DIP whatever the notice length.
    private void OnTitleNoticeSizeChanged(object sender, SizeChangedEventArgs e)
    {
        const double cut = 5;
        var width = Math.Max(2 * cut + 1, e.NewSize.Width - 1);
        var height = Math.Max(2 * cut + 1, e.NewSize.Height - 1);
        TitleNoticePlate.Points = new PointCollection
        {
            new(cut + .5, .5), new(width - cut + .5, .5), new(width + .5, cut + .5), new(width + .5, height - cut + .5),
            new(width - cut + .5, height + .5), new(cut + .5, height + .5), new(.5, height - cut + .5), new(.5, cut + .5),
        };
    }

    // The web UI names the About key in the current language; until it does, the key stays disabled.
    private void OnAboutLabelChanged(object? sender, string label)
    {
        AboutButton.ToolTip = label;
        AutomationProperties.SetName(AboutButton, label);
        AboutButton.IsEnabled = true;
    }

    // The plate under the brand follows its width with the same 5 DIP chamfer as the other keys of the bar.
    private void OnAboutButtonSizeChanged(object sender, SizeChangedEventArgs e)
    {
        const double cut = 5;
        var width = Math.Max(2 * cut + 1, e.NewSize.Width - 1);
        var height = Math.Max(2 * cut + 1, e.NewSize.Height - 1);
        System.Windows.Point[] points =
        [
            new(cut + .5, .5), new(width - cut + .5, .5), new(width + .5, cut + .5), new(width + .5, height - cut + .5),
            new(width - cut + .5, height + .5), new(cut + .5, height + .5), new(.5, height - cut + .5), new(.5, cut + .5),
        ];
        var figure = new PathFigure { StartPoint = points[0], IsClosed = true, IsFilled = true };
        figure.Segments.Add(new PolyLineSegment(points[1..], isStroked: true));
        var geometry = new PathGeometry([figure]);
        geometry.Freeze();
        AboutButton.Tag = geometry;
    }

    private void OnAboutClick(object sender, RoutedEventArgs e)
    {
        _restoreAboutKeyboardFocus = AboutButton.IsKeyboardFocused && InputManager.Current.MostRecentInputDevice is KeyboardDevice;
        if (IsActive) WebView.Focus();
        _webViewBridge.ShowAbout();
    }

    private void OnAboutClosed(object? sender, EventArgs e)
    {
        if (IsActive && _restoreAboutKeyboardFocus) AboutButton.Focus();
        _restoreAboutKeyboardFocus = false;
    }

    private async void OnLoaded(object sender, RoutedEventArgs e)
    {
        UpdateCaptionLayout();
        try
        {
            var userDataFolder = Path.Combine(AppDataDirectory.Root, "WebView2");
            Directory.CreateDirectory(userDataFolder);

            var webViewEnvironment = await CoreWebView2Environment.CreateAsync(null, userDataFolder);
                        _logger.LogInformation("WebView2 environment created");
            await WebView.EnsureCoreWebView2Async(webViewEnvironment);
            _logger.LogInformation("WebView2 initialized");
            ApplyCaptionTheme();
            // The window owns the content scale, so browser zoom keys and Ctrl+wheel do not fight it.
            WebView.CoreWebView2.Settings.IsZoomControlEnabled = false;
            UpdateContentZoom(force: true);
            _webViewBridge.Attach(WebView.CoreWebView2);
            var webRootPath = Path.Combine(AppContext.BaseDirectory, "wwwroot");
            var indexPath = Path.Combine(webRootPath, "index.html");

            if (File.Exists(indexPath))
            {
                WebView.CoreWebView2.SetVirtualHostNameToFolderMapping(
                    WebViewOriginPolicy.AppHost,
                    webRootPath,
                    CoreWebView2HostResourceAccessKind.Allow);

                WebView.Source = new Uri($"https://{WebViewOriginPolicy.AppHost}/index.html");
            }
            else
            {
                WebView.NavigateToString("""
                <!doctype html>
                <html lang="en">
                  <head>
                    <meta charset="utf-8">
                    <title>Profiled</title>
                    <style>
                      body {
                        margin: 0;
                        min-height: 100vh;
                        display: grid;
                        place-items: center;
                        background: #10141c;
                        color: #edf2fa;
                        font-family: "Segoe UI", sans-serif;
                      }
                    </style>
                  </head>
                  <body>
                    <main>
                      <h1>Profiled</h1>
                      <p>React UI has not been built yet. Run build.ps1.</p>
                    </main>
                  </body>
                </html>
                """);
                        }
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to initialize WebView2");
            MessageBox.Show("Profiled could not initialize WebView2.", "Profiled", MessageBoxButton.OK, MessageBoxImage.Error);
        }

    }

    public async Task PrepareForPresentationAsync(CancellationToken cancellationToken = default)
    {
        if (!_presentationPrepared)
        {
            await _windowPlacementService.PrepareForPresentationAsync(this, cancellationToken);
            _presentationPrepared = true;
            return;
        }

        await _windowPlacementService.ReconcileAsync(this, cancellationToken);
    }

    public async Task ReconcileWindowPlacementAsync(CancellationToken cancellationToken = default)
    {
        await _windowPlacementService.ReconcileAsync(this, cancellationToken);
        LogWebViewLayout("TopologySettled");
    }

    public Task SaveBoundsForApplicationExitAsync() => SaveWindowBoundsAsync();

    public void AllowApplicationExit()
    {
        _isExitRequested = true;
    }

    private async Task SaveWindowBoundsAsync()
    {
        if (WindowState is WindowState.Minimized)
        {
            return;
        }

        try
        {
            var settings = await _settingsService.LoadAsync();
            var bounds = RestoreBounds;
            settings.Ui.WindowLeft = bounds.Left;
            settings.Ui.WindowTop = bounds.Top;
            settings.Ui.WindowWidth = Math.Max(MinWidth, bounds.Width);
            settings.Ui.WindowHeight = Math.Max(MinHeight, bounds.Height);
            var dpi = GetDpiScale();
            settings.Ui.WindowDpiScaleX = dpi.X;
            settings.Ui.WindowDpiScaleY = dpi.Y;
            await _settingsService.SaveAsync(settings);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Failed to save window bounds.");
        }
    }

    private async void OnClosing(object? sender, System.ComponentModel.CancelEventArgs e)
    {
        if (_isExitRequested)
        {
            return;
        }

        e.Cancel = true;

        try
        {
            var settings = await _settingsService.LoadAsync();
            if (settings.Ui.CloseToTray)
            {
                await SaveWindowBoundsAsync();
                Hide();
                return;
            }

            _isExitRequested = true;
            await SaveWindowBoundsAsync();
            Close();
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to read close-to-tray setting. Hiding window.");
            await SaveWindowBoundsAsync();
            Hide();
        }
    }

    private void OnStateChanged(object? sender, EventArgs e)
    {
        UpdateCaptionLayout();
        // The maximized bounds can settle after the state change; measure the overhang again once they have.
        Dispatcher.BeginInvoke((Action)UpdateCaptionLayout, System.Windows.Threading.DispatcherPriority.Background);
    }

    /// <summary>How far the client area of a maximized window reaches past the monitor's work area, in DIP.</summary>
    private static Thickness MeasureMaximizedOverhang(IntPtr window, double scale)
    {
        if (!GetClientRect(window, out var client)) return default;
        var origin = new NativePoint();
        if (!ClientToScreen(window, ref origin)) return default;
        var info = new MonitorInfo { Size = Marshal.SizeOf<MonitorInfo>() };
        if (!GetMonitorInfo(MonitorFromWindow(window, MonitorDefaultToNearest), ref info)) return default;
        var work = info.WorkArea;
        return new Thickness(
            Math.Max(0, work.Left - origin.X) * scale,
            Math.Max(0, work.Top - origin.Y) * scale,
            Math.Max(0, origin.X + client.Right - work.Right) * scale,
            Math.Max(0, origin.Y + client.Bottom - work.Bottom) * scale);
    }

    private void OnSourceInitialized(object? sender, EventArgs e)
    {
        _hwndSource = HwndSource.FromHwnd(new WindowInteropHelper(this).Handle);
        _hwndSource?.AddHook(WindowMessageHook);
        UpdateCaptionLayout();
        WindowChrome.SetWindowChrome(this, _windowChrome);
    }

    private void UpdateCaptionLayout()
    {
        var window = new WindowInteropHelper(this).Handle;
        if (window == IntPtr.Zero) return;
        var dpi = GetDpiForWindow(window);
        if (dpi == 0) return;
        const int horizontalResizeFrame = 32;
        const int verticalResizeFrame = 33;
        const int paddedBorder = 92;
        var scale = 96d / dpi;
        var padding = GetSystemMetricsForDpi(paddedBorder, dpi) * scale;
        var horizontalFrame = GetSystemMetricsForDpi(horizontalResizeFrame, dpi) * scale;
        var verticalFrame = GetSystemMetricsForDpi(verticalResizeFrame, dpi) * scale;
        var frame = new Thickness(horizontalFrame + padding, verticalFrame + padding, horizontalFrame + padding, verticalFrame + padding);
        var caption = CaptionHeightDip;

        // The title bar spans the whole window and is exactly CaptionHeightDip tall, so its keys are centred in what is
        // visible. A maximized window overhangs the monitor's work area on every side (under the taskbar too); the
        // measured overhang becomes the workspace margin and the bar's top padding, so nothing is cut off.
        var maximized = WindowState == WindowState.Maximized;
        var overhang = maximized ? MeasureMaximizedOverhang(window, scale) : default;
        Workspace.Margin = maximized
            ? new Thickness(overhang.Left, 0, overhang.Right, overhang.Bottom)
            : new Thickness(horizontalFrame, 0, horizontalFrame, verticalFrame);
        TitleBar.Padding = new Thickness(0, maximized ? overhang.Top : 0, 0, 0);
        CaptionStrip.Height = caption;
        // The brand lines up with the sidebar content (14 DIP inside the sidebar).
        // The key's left padding (6 DIP) sits outside that edge, so the icon itself keeps it.
        AboutButton.Margin = new Thickness(Workspace.Margin.Left + 14 - AboutButton.Padding.Left, 0, 0, 0);
        // The window keys keep the same inset from the right edge as the brand keeps from the left.
        CaptionKeys.Margin = new Thickness(0, 0, Workspace.Margin.Right + 10, 0);
        _windowChrome.ResizeBorderThickness = frame;
        _windowChrome.CaptionHeight = caption;
        // A one-pixel glass edge keeps the DWM shadow without drawing the native caption buttons.
        _windowChrome.GlassFrameThickness = new Thickness(0, 1, 0, 0);
        UpdateCaptionBackground();
        UpdateMaximizeGlyph();
    }

    // The resize frame around the web content shares the sidebar colour up to the sidebar's edge
    // and the workspace colour after it, so the columns run to the window edges.
    private void UpdateCaptionBackground()
    {
        var edge = Workspace.Margin.Left + SidebarWidthDip * _contentZoom;
        var sidebar = ((SolidColorBrush)Resources["CaptionSidebar"]).Color;
        var workspace = ((SolidColorBrush)Resources["CaptionWorkspace"]).Color;
        var divider = System.Windows.Media.Color.FromRgb(0x1F, 0x36, 0x3F);
        var background = new LinearGradientBrush
        {
            MappingMode = BrushMappingMode.Absolute,
            StartPoint = new System.Windows.Point(0, 0),
            EndPoint = new System.Windows.Point(edge, 0),
            GradientStops =
            {
                new GradientStop(sidebar, 0),
                new GradientStop(sidebar, (edge - 1) / edge),
                new GradientStop(divider, (edge - 1) / edge),
                new GradientStop(divider, 1),
                new GradientStop(workspace, 1)
            }
        };
        background.Freeze();
        FrameInsets.Background = background;
    }

    private void UpdateContentZoom(bool force = false)
    {
        var width = Workspace.ActualWidth;
        var height = Workspace.ActualHeight;
        if (width <= 0 || height <= 0 || WebView.CoreWebView2 is null) return;
        var zoom = Math.Clamp(Math.Min(width / ComfortWidthDip, height / ComfortHeightDip), 1, MaxContentZoom);
        zoom = Math.Floor(zoom * 20) / 20;
        if (!force && Math.Abs(zoom - _contentZoom) < 0.001) return;
        _contentZoom = zoom;
        WebView.ZoomFactor = zoom;
        UpdateCaptionBackground();
    }

    private void UpdateMaximizeGlyph()
    {
        var maximized = WindowState == WindowState.Maximized;
        // Segoe Fluent Icons: ChromeRestore and ChromeMaximize.
        MaximizeGlyph.Text = maximized ? "\uE923" : "\uE922";
        AutomationProperties.SetName(MaximizeButton, maximized ? "Restore" : "Maximize");
    }

    private void OnMinimizeClick(object sender, RoutedEventArgs e) => SystemCommands.MinimizeWindow(this);

    // Mouse clicks on the maximize button arrive as non-client messages; this handles UI Automation invokes.
    private void OnMaximizeClick(object sender, RoutedEventArgs e) => ToggleMaximized();

    private void OnCloseClick(object sender, RoutedEventArgs e) => SystemCommands.CloseWindow(this);

    private void ToggleMaximized()
    {
        if (WindowState == WindowState.Maximized) SystemCommands.RestoreWindow(this);
        else SystemCommands.MaximizeWindow(this);
    }

    private bool IsOverMaximizeButton(IntPtr lParam)
    {
        if (!MaximizeButton.IsVisible) return false;
        var position = lParam.ToInt64();
        var point = MaximizeButton.PointFromScreen(new System.Windows.Point((short)position, (short)(position >> 16)));
        return new Rect(MaximizeButton.RenderSize).Contains(point);
    }

    private void SetMaximizeButtonState(string? state)
    {
        if (!Equals(MaximizeButton.Tag, state)) MaximizeButton.Tag = state;
    }

    private void ApplyCaptionTheme()
    {
        var window = new WindowInteropHelper(this).Handle;
        if (window == IntPtr.Zero || SystemParameters.HighContrast) return;

        const int useImmersiveDarkMode = 20;
        const int captionColor = 35;
        const int textColor = 36;
        // Unsupported attributes are ignored by Windows. Colors use 0x00BBGGRR.
        var darkMode = 1;
        var caption = ToColorRef(((SolidColorBrush)Resources["AppSurface"]).Color);
        var text = ToColorRef(((SolidColorBrush)Resources["AppText"]).Color);
        DwmSetWindowAttribute(window, useImmersiveDarkMode, ref darkMode, sizeof(int));
        DwmSetWindowAttribute(window, captionColor, ref caption, sizeof(int));
        DwmSetWindowAttribute(window, textColor, ref text, sizeof(int));
    }

    private static int ToColorRef(System.Windows.Media.Color color) => color.R | (color.G << 8) | (color.B << 16);

    [DllImport("dwmapi.dll")]
    private static extern int DwmSetWindowAttribute(IntPtr window, int attribute, ref int value, int valueSize);

    private void OnContentRendered(object? sender, EventArgs e)
    {
        ApplyTaskbarIcon();
        LogWebViewLayout("Shown");
    }

    private void ApplyTaskbarIcon()
    {
        if (_hwndSource?.Handle is not { } window || window == IntPtr.Zero) return;

        var dpi = VisualTreeHelper.GetDpi(this);
        var width = (int)Math.Round(32 * dpi.DpiScaleX);
        var height = (int)Math.Round(32 * dpi.DpiScaleY);
        var icon = AppIcons.LoadTaskbar(width, height);
        // WPF supplies the small caption icon through Window.Icon.
        SendMessage(window, WmSetIcon, IconBig, icon.Handle);
        _taskbarIcon?.Dispose();
        _taskbarIcon = icon;
        ApplyCaptionTheme();
    }

    [DllImport("user32", EntryPoint = "SendMessageW")]
    private static extern IntPtr SendMessage(IntPtr window, int message, IntPtr wParam, IntPtr lParam);

    [DllImport("user32.dll")]
    private static extern uint GetDpiForWindow(IntPtr window);

    [DllImport("user32.dll")]
    private static extern int GetSystemMetricsForDpi(int index, uint dpi);

    private IntPtr WindowMessageHook(
        IntPtr hwnd,
        int message,
        IntPtr wParam,
        IntPtr lParam,
        ref bool handled)
    {
        if (message == WmDpiChanged)
        {
            Dispatcher.BeginInvoke((Action)(() =>
            {
                UpdateCaptionLayout();
                ApplyTaskbarIcon();
            }), System.Windows.Threading.DispatcherPriority.Background);
            ScheduleLayoutLog("DpiChanged");
        }
        else if (message == WmNcHitTest && IsOverMaximizeButton(lParam))
        {
            handled = true;
            return new IntPtr(HtMaxButton);
        }
        else if (message == WmNcMouseMove)
        {
            var overMaximize = wParam.ToInt64() == HtMaxButton;
            if (!overMaximize) SetMaximizeButtonState(null);
            else if (!Equals(MaximizeButton.Tag, "pressed")) SetMaximizeButtonState("hover");
        }
        else if (message == WmNcMouseLeave)
        {
            SetMaximizeButtonState(null);
        }
        else if (message == WmNcLButtonDown && wParam.ToInt64() == HtMaxButton)
        {
            handled = true;
            SetMaximizeButtonState("pressed");
            return IntPtr.Zero;
        }
        else if (message == WmNcLButtonUp && wParam.ToInt64() == HtMaxButton)
        {
            handled = true;
            var wasPressed = Equals(MaximizeButton.Tag, "pressed");
            SetMaximizeButtonState("hover");
            if (wasPressed) ToggleMaximized();
            return IntPtr.Zero;
        }

        return IntPtr.Zero;
    }

    private void ScheduleLayoutLog(string reason)
    {
        if (_layoutLogScheduled)
        {
            return;
        }

        _layoutLogScheduled = true;
        Dispatcher.BeginInvoke(new Action(() =>
        {
            _layoutLogScheduled = false;
            LogWebViewLayout(reason);
        }), System.Windows.Threading.DispatcherPriority.Background);
    }

    private void LogWebViewLayout(string reason)
    {
        if (!IsLoaded || !IsVisible)
        {
            return;
        }

        var dpi = GetDpiScale();
        var clientPixelSize = "-";
        var handle = new WindowInteropHelper(this).Handle;
        if (handle != IntPtr.Zero && GetClientRect(handle, out var clientRect))
        {
            clientPixelSize = $"{clientRect.Right - clientRect.Left}x{clientRect.Bottom - clientRect.Top}";
        }

        _logger.LogInformation(
            "[WEBVIEW LAYOUT] Reason={Reason} WindowDipSize={WindowDipSize} ClientPixelSize={ClientPixelSize} WebViewDipSize={WebViewDipSize} DpiScale={DpiScale}",
            reason,
            $"{ActualWidth:F1}x{ActualHeight:F1}",
            clientPixelSize,
            $"{WebView.ActualWidth:F1}x{WebView.ActualHeight:F1}",
            $"{dpi.X:F2}x{dpi.Y:F2}");
    }

    private DpiScaleFactor GetDpiScale()
    {
        var source = PresentationSource.FromVisual(this);
        var transform = source?.CompositionTarget?.TransformToDevice;
        if (transform is Matrix matrix && matrix.M11 > 0 && matrix.M22 > 0)
        {
            return new DpiScaleFactor(matrix.M11, matrix.M22);
        }

        var dpi = VisualTreeHelper.GetDpi(this);
        return new DpiScaleFactor(dpi.DpiScaleX, dpi.DpiScaleY);
    }

    private async void OnClosed(object? sender, EventArgs e)
    {
        _hwndSource?.RemoveHook(WindowMessageHook);
        _hwndSource = null;
        _taskbarIcon?.Dispose();
        _webViewBridge.AboutLabelChanged -= OnAboutLabelChanged;
        _webViewBridge.TitleNoticeChanged -= OnTitleNoticeChanged;
        _titleNoticeTimer.Stop();
        _webViewBridge.AboutClosed -= OnAboutClosed;
        _webViewBridge.Detach();
        if (_isExitRequested)
        {
            return;
        }

        await SaveWindowBoundsAsync();
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct NativeRect
    {
        public int Left;
        public int Top;
        public int Right;
        public int Bottom;
    }

    [DllImport("user32.dll")]
    private static extern bool GetClientRect(IntPtr windowHandle, out NativeRect rectangle);

    private const uint MonitorDefaultToNearest = 2;

    [StructLayout(LayoutKind.Sequential)]
    private struct NativePoint
    {
        public int X;
        public int Y;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct MonitorInfo
    {
        public int Size;
        public NativeRect Monitor;
        public NativeRect WorkArea;
        public uint Flags;
    }

    [DllImport("user32.dll")]
    private static extern bool ClientToScreen(IntPtr windowHandle, ref NativePoint point);

    [DllImport("user32.dll")]
    private static extern IntPtr MonitorFromWindow(IntPtr windowHandle, uint flags);

    [DllImport("user32.dll", EntryPoint = "GetMonitorInfoW")]
    private static extern bool GetMonitorInfo(IntPtr monitor, ref MonitorInfo info);
}

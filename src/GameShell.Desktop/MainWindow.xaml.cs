using GameShell.Core.Settings;
using GameShell.Desktop.Bridge;
using GameShell.Desktop.Windowing;
using GameShell.Windows.Desktop;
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

namespace GameShell.Desktop;

public partial class MainWindow : Window
{
    private const int WmDpiChanged = 0x02E0;
    private const int WmNcHitTest = 0x0084;
    private const int HtSysMenu = 3;
    private const int WmSetIcon = 0x0080;
    private const int IconBig = 1;
    private readonly ILogger<MainWindow> _logger;
    private readonly WebViewBridge _webViewBridge;
    private readonly ISettingsService _settingsService;
    private readonly IWindowPlacementService _windowPlacementService;
    private readonly WindowChrome _windowChrome = new()
    {
        UseAeroCaptionButtons = true,
        NonClientFrameEdges = NonClientFrameEdges.Left | NonClientFrameEdges.Right | NonClientFrameEdges.Bottom,
    };
    private bool _presentationPrepared;
    private bool _isExitRequested;
    private HwndSource? _hwndSource;
    private System.Drawing.Icon? _taskbarIcon;
    private bool _layoutLogScheduled;
    private bool _restoreAboutKeyboardFocus;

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
        _webViewBridge.AboutLabelChanged += OnAboutLabelChanged;
        _webViewBridge.AboutClosed += OnAboutClosed;
        SourceInitialized += OnSourceInitialized;
        Loaded += OnLoaded;
        ContentRendered += OnContentRendered;
        StateChanged += OnStateChanged;
        Closing += OnClosing;
        Closed += OnClosed;
    }

    private async void OnLoaded(object sender, RoutedEventArgs e)
    {
        UpdateCaptionLayout();
        try
        {
            var userDataFolder = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "GameShell",
                "WebView2");
            Directory.CreateDirectory(userDataFolder);

            var webViewEnvironment = await CoreWebView2Environment.CreateAsync(null, userDataFolder);
                        _logger.LogInformation("WebView2 environment created");
            await WebView.EnsureCoreWebView2Async(webViewEnvironment);
            _logger.LogInformation("WebView2 initialized");
            ApplyCaptionTheme();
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
        const int captionHeight = 4;
        const int horizontalResizeFrame = 32;
        const int verticalResizeFrame = 33;
        const int paddedBorder = 92;
        var scale = 96d / dpi;
        var padding = GetSystemMetricsForDpi(paddedBorder, dpi) * scale;
        var horizontalFrame = GetSystemMetricsForDpi(horizontalResizeFrame, dpi) * scale;
        var verticalFrame = GetSystemMetricsForDpi(verticalResizeFrame, dpi) * scale;
        var frame = new Thickness(horizontalFrame + padding, verticalFrame + padding, horizontalFrame + padding, verticalFrame + padding);
        var caption = GetSystemMetricsForDpi(captionHeight, dpi) * scale;

        // The caption needs the padded top border. In a maximized window
        // Windows clips the resize edges outside the visible workspace.
        FrameInsets.Padding = new Thickness(0, frame.Top, 0, 0);
        CaptionStrip.Margin = new Thickness(horizontalFrame, 0, horizontalFrame, 0);
        Workspace.Margin = WindowState == WindowState.Maximized
            ? default
            : new Thickness(horizontalFrame, 0, horizontalFrame, verticalFrame);
        CaptionStrip.Height = caption;
        _windowChrome.ResizeBorderThickness = frame;
        _windowChrome.CaptionHeight = caption;
        _windowChrome.GlassFrameThickness = new Thickness(0, frame.Top + caption, 0, 0);
    }

    private void OnAboutLabelChanged(object? sender, string label)
    {
        AboutButton.ToolTip = label;
        AutomationProperties.SetName(AboutButton, label);
        AboutButton.IsEnabled = true;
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
        else if (message == WmNcHitTest && CaptionIcon.IsVisible)
        {
            // Keep the system menu on the application icon. WindowChrome handles
            // the rest of the caption, including the client-only About button.
            var position = lParam.ToInt64();
            var point = CaptionIcon.PointFromScreen(new System.Windows.Point((short)position, (short)(position >> 16)));
            if (new Rect(CaptionIcon.RenderSize).Contains(point))
            {
                handled = true;
                return new IntPtr(HtSysMenu);
            }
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
}

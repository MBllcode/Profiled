using GameShell.Windows.Displays;
using Microsoft.Extensions.Logging;
using System.Runtime.InteropServices;

namespace GameShell.Windows.Desktop;

public sealed partial class WindowsWindowManagementService
{
    private const int ExtendedWindowStyle = -20;
    private const int ToolWindow = 0x80;
    private const int NoActivateWindow = 0x08000000;
    private const int DwmCloaked = 14;
    private const int ShowNormal = 1;
    private const int ShowWithoutActivation = 4;
    private const int ShowMaximized = 3;
    private const uint AsyncWindowPlacement = 4;
    private const uint GetMonitorInterfaceName = 1;
    private const uint AsyncWindowPosition = 0x4000;
    private readonly ILogger<WindowsWindowManagementService> _logger;

    public WindowsWindowManagementService(ILogger<WindowsWindowManagementService> logger)
    {
        _logger = logger;
    }

    // The mode orchestrator serializes transitions. Keep the original desktop through profile switches.
    private List<SavedWindowPlacement>? _openWindowPlacements;
    private readonly HashSet<string> _unavailableWindowMonitors = new(StringComparer.OrdinalIgnoreCase);

    public void CaptureOpenWindowPlacements()
    {
        if (_openWindowPlacements is not null)
        {
            return;
        }

        var windows = new List<SavedWindowPlacement>();
        var monitors = ReadWindowMonitors();
        EnumWindows((window, _) =>
        {
            if (!IsWindowVisible(window) || IsIconicProfileWindow(window))
            {
                return true;
            }

            var threadId = GetWindowThreadProcessId(window, out var processId);
            if (threadId == 0 || processId == 0 || processId == Environment.ProcessId
                || (GetApplicationWindowStyle(window, ExtendedWindowStyle) & (ToolWindow | NoActivateWindow)) != 0
                || GetWindowClassName(window) is "Progman" or "WorkerW" or "Shell_TrayWnd" or "Shell_SecondaryTrayWnd"
                || IsCloaked(window))
            {
                return true;
            }

            var placement = new WindowPlacement { Length = Marshal.SizeOf<WindowPlacement>() };
            if (GetWindowPlacement(window, ref placement) && placement.ShowCommand is ShowNormal or ShowMaximized)
            {
                monitors.TryGetValue(MonitorFromWindow(window, 0), out var monitor);
                Rect? screenBounds = placement.ShowCommand == ShowNormal && GetWindowRect(window, out var bounds) ? bounds : null;
                windows.Add(new SavedWindowPlacement(window, threadId, processId, placement, monitor, screenBounds));
            }

            return true;
        }, IntPtr.Zero);
        _openWindowPlacements = windows;
        _logger.LogInformation("Window restore baseline: {Windows} windows, {MappedWindows} with a physical monitor.",
            windows.Count, windows.Count(window => window.Monitor is not null));
    }

    public void RecordUnavailableWindowMonitors()
    {
        if (_openWindowPlacements is not { Count: > 0 } windows)
        {
            return;
        }

        var monitors = ReadWindowMonitors();
        if (monitors.Count == 0 || monitors.Values.Any(monitor => monitor is null))
        {
            return;
        }

        var activeIds = monitors.Values.Select(monitor => monitor!.Id).ToHashSet(StringComparer.OrdinalIgnoreCase);
        foreach (var saved in windows)
        {
            if (saved.Monitor is { } monitor && !activeIds.Contains(monitor.Id))
            {
                _unavailableWindowMonitors.Add(monitor.Id);
                _logger.LogInformation("Saved window on unavailable monitor: PID={ProcessId} HWND={Window}, Monitor={Monitor}.",
                    saved.ProcessId, saved.Handle, monitor.DeviceName);
            }
        }

        _logger.LogInformation("Window restore monitor check: {Monitors} active, {Unavailable} original monitors unavailable.",
            monitors.Count, _unavailableWindowMonitors.Count);
    }

    public async Task CompleteWindowPlacementRestoreAsync(bool restore, CancellationToken cancellationToken)
    {
        var windows = _openWindowPlacements;
        _openWindowPlacements = null;
        try
        {
            if (restore && windows is { Count: > 0 })
            {
                await RestoreWindowPlacementsAsync(windows, cancellationToken);
            }
        }
        finally
        {
            _unavailableWindowMonitors.Clear();
        }
    }

    private async Task RestoreWindowPlacementsAsync(List<SavedWindowPlacement> windows, CancellationToken cancellationToken)
    {
        var monitors = ReadWindowMonitors();
        var monitorsById = monitors.Where(entry => entry.Value is not null)
            .ToLookup(entry => entry.Value!.Id, StringComparer.OrdinalIgnoreCase);
        var corrections = new List<SavedWindowPlacement>();
        // EnumWindows visits higher windows first. Restore in reverse order to limit changes in stacking.
        for (var index = windows.Count - 1; index >= 0; index--)
        {
            var saved = windows[index];
            if (!IsSameVisibleWindow(saved))
            {
                continue;
            }

            var minimized = IsIconicProfileWindow(saved.Handle);
            var placement = saved.Placement;
            if (saved.Monitor is { } original)
            {
                var matchingMonitors = monitorsById[original.Id];
                if (matchingMonitors.Count() != 1)
                {
                    // Keep the position chosen by Windows when the original monitor has not returned.
                    if (minimized)
                    {
                        ShowWindowAsync(saved.Handle, SwRestore);
                    }

                    continue;
                }

                var target = matchingMonitors.First();
                var originalWasUnavailable = _unavailableWindowMonitors.Contains(original.Id);
                if (originalWasUnavailable && (minimized || MonitorFromWindow(saved.Handle, 0) != target.Key))
                {
                    PlaceNormalWindowOnSavedMonitor(saved, target.Value!, minimized);
                    corrections.Add(saved);
                    continue;
                }

                if (!minimized)
                {
                    continue;
                }

                var current = target.Value!;
                placement.NormalPosition = RebaseWindowPlacement(placement.NormalPosition, original.Bounds, current.Bounds);
                if (placement.MaxPositionX != -1 && placement.MaxPositionY != -1)
                {
                    placement.MaxPositionX += current.Bounds.Left - original.Bounds.Left;
                    placement.MaxPositionY += current.Bounds.Top - original.Bounds.Top;
                }
            }
            else if (!minimized)
            {
                continue;
            }

            placement.Flags = AsyncWindowPlacement;
            if (placement.ShowCommand == ShowNormal)
            {
                placement.ShowCommand = ShowWithoutActivation;
            }

            SetWindowPlacement(saved.Handle, in placement);
        }

        if (corrections.Count == 0)
        {
            _logger.LogInformation("Window restore did not require repositioning any windows on a reconnected monitor.");
            return;
        }

        // Windows and the target window apply placement asynchronously after a display change.
        var retry = await VerifyWindowCorrectionsAsync(corrections, allowRetry: true, cancellationToken);
        if (retry.Count > 0)
        {
            await VerifyWindowCorrectionsAsync(retry, allowRetry: false, cancellationToken);
        }
    }

    private async Task<List<SavedWindowPlacement>> VerifyWindowCorrectionsAsync(
        List<SavedWindowPlacement> corrections, bool allowRetry, CancellationToken cancellationToken)
    {
        await Task.Delay(120, cancellationToken);
        var activeMonitors = ReadWindowMonitors().Where(entry => entry.Value is not null)
            .ToLookup(entry => entry.Value!.Id, StringComparer.OrdinalIgnoreCase);
        var retry = new List<SavedWindowPlacement>();
        foreach (var saved in corrections)
        {
            if (!IsSameVisibleWindow(saved)) continue;

            var matchingMonitors = activeMonitors[saved.Monitor!.Id];
            var target = matchingMonitors.Count() == 1 ? matchingMonitors.First() : default;
            var minimized = IsIconicProfileWindow(saved.Handle);
            var maximized = IsZoomed(saved.Handle);
            var onTarget = target.Key != IntPtr.Zero && MonitorFromWindow(saved.Handle, 0) == target.Key;
            var needsMove = minimized || maximized || !onTarget;
            _logger.LogInformation("Window restore verification: PID={ProcessId} HWND={Window}, OnOriginalMonitor={OnTarget}, Minimized={Minimized}, Maximized={Maximized}, CanRetry={CanRetry}.",
                saved.ProcessId, saved.Handle, onTarget, minimized, maximized, allowRetry);
            if (needsMove && allowRetry && target.Value is { } monitor)
            {
                PlaceNormalWindowOnSavedMonitor(saved, monitor, minimized);
                retry.Add(saved);
                continue;
            }

            // Maximize from the current monitor only after the placement request has settled.
            // If the monitor disappeared or both moves failed, preserve the original show state in place.
            if (saved.Placement.ShowCommand == ShowMaximized && !maximized)
            {
                var accepted = ShowWindowAsync(saved.Handle, ShowMaximized);
                _logger.LogInformation("Window restore maximize: PID={ProcessId} HWND={Window}, OnOriginalMonitor={OnTarget}, Accepted={Accepted}.",
                    saved.ProcessId, saved.Handle, onTarget, accepted);
            }
        }

        return retry;
    }

    private static bool IsSameVisibleWindow(SavedWindowPlacement saved) =>
        IsWindowVisible(saved.Handle) && !IsCloaked(saved.Handle)
        && GetWindowThreadProcessId(saved.Handle, out var processId) == saved.ThreadId && processId == saved.ProcessId;

    private void PlaceNormalWindowOnSavedMonitor(SavedWindowPlacement saved, WindowMonitor target, bool minimized)
    {
        var original = saved.Monitor!;
        var placement = saved.Placement;
        var intendedBounds = saved.ScreenBounds is { } screenBounds
            ? RebaseWindowPlacement(screenBounds, original.WorkArea, target.WorkArea)
            : RebaseWindowPlacement(placement.NormalPosition, original.Bounds, target.WorkArea);
        var bounds = KeepWindowOnMonitor(intendedBounds, target.WorkArea);
        bool accepted;
        if (!minimized && !IsZoomed(saved.Handle))
        {
            accepted = SetWindowPos(saved.Handle, IntPtr.Zero, bounds.Left, bounds.Top, bounds.Width, bounds.Height,
                SwpNoActivate | SwpNoZOrder | AsyncWindowPosition);
        }
        else
        {
            placement.Flags = AsyncWindowPlacement;
            placement.NormalPosition = RebaseWindowPlacement(bounds, target.WorkArea, target.Bounds);
            placement.MaxPositionX = placement.MaxPositionY = -1;
            placement.ShowCommand = ShowWithoutActivation;

            accepted = SetWindowPlacement(saved.Handle, in placement);
        }

        _logger.LogInformation("Window restore request: PID={ProcessId} HWND={Window}, Monitor={Monitor}, Minimized={Minimized}, Accepted={Accepted}.",
            saved.ProcessId, saved.Handle, target.DeviceName, minimized, accepted);
    }

    internal static Rect KeepWindowOnMonitor(Rect bounds, Rect workArea)
    {
        var centerX = bounds.Left + bounds.Width / 2;
        var centerY = bounds.Top + bounds.Height / 2;
        if (centerX >= workArea.Left && centerX < workArea.Right && centerY >= workArea.Top && centerY < workArea.Bottom)
        {
            return bounds;
        }

        var width = Math.Min(Math.Max(1, bounds.Width), workArea.Width);
        var height = Math.Min(Math.Max(1, bounds.Height), workArea.Height);
        var left = Math.Clamp(bounds.Left, workArea.Left, workArea.Right - width);
        var top = Math.Clamp(bounds.Top, workArea.Top, workArea.Bottom - height);
        return new Rect { Left = left, Top = top, Right = left + width, Bottom = top + height };
    }

    // WINDOWPLACEMENT coordinates exclude the work-area inset. Rebasing the monitor
    // origin in those coordinates preserves the position relative to its work area.
    internal static Rect RebaseWindowPlacement(Rect position, Rect previousMonitor, Rect currentMonitor)
    {
        var dx = currentMonitor.Left - previousMonitor.Left;
        var dy = currentMonitor.Top - previousMonitor.Top;
        return new Rect
        {
            Left = position.Left + dx,
            Top = position.Top + dy,
            Right = position.Right + dx,
            Bottom = position.Bottom + dy
        };
    }

    private static Dictionary<IntPtr, WindowMonitor?> ReadWindowMonitors()
    {
        var monitors = new Dictionary<IntPtr, WindowMonitor?>();
        EnumDisplayMonitors(IntPtr.Zero, IntPtr.Zero, (monitor, _, _, _) =>
        {
            var info = new WindowMonitorInfo { Size = Marshal.SizeOf<WindowMonitorInfo>() };
            monitors[monitor] = GetWindowMonitorInfo(monitor, ref info) && TryGetMonitorId(info.DeviceName) is { } id
                ? new WindowMonitor(id, info.DeviceName, info.MonitorArea, info.WorkArea)
                : null;
            return true;
        }, IntPtr.Zero);
        return monitors;
    }

    private static string? TryGetMonitorId(string deviceName)
    {
        string? id = null;
        for (uint index = 0; ; index++)
        {
            var device = DisplayDevice.Create();
            if (!DisplayConfigNative.EnumDisplayDevices(deviceName, index, ref device, GetMonitorInterfaceName))
            {
                return id;
            }

            if ((device.StateFlags & DisplayDeviceStateFlags.AttachedToDesktop) == 0 || string.IsNullOrWhiteSpace(device.DeviceId))
            {
                continue;
            }

            // A cloned GDI source can point to more than one physical monitor.
            if (id is not null && !string.Equals(id, device.DeviceId, StringComparison.OrdinalIgnoreCase))
            {
                return null;
            }

            id = device.DeviceId;
        }
    }

    private static bool IsCloaked(IntPtr window) =>
        DwmGetWindowAttribute(window, DwmCloaked, out var cloaked, sizeof(int)) == 0 && cloaked != 0;

    private sealed record WindowMonitor(string Id, string DeviceName, Rect Bounds, Rect WorkArea);

    private readonly record struct SavedWindowPlacement(IntPtr Handle, uint ThreadId, int ProcessId, WindowPlacement Placement, WindowMonitor? Monitor, Rect? ScreenBounds);

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    private struct WindowMonitorInfo
    {
        public int Size;
        public Rect MonitorArea;
        public Rect WorkArea;
        public uint Flags;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)]
        public string DeviceName;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct WindowPlacement
    {
        public int Length;
        public uint Flags;
        public int ShowCommand;
        public int MinPositionX;
        public int MinPositionY;
        public int MaxPositionX;
        public int MaxPositionY;
        public Rect NormalPosition;
    }

    [DllImport("user32.dll")]
    private static extern bool GetWindowPlacement(IntPtr window, ref WindowPlacement placement);

    [DllImport("user32.dll")]
    private static extern bool SetWindowPlacement(IntPtr window, in WindowPlacement placement);

    [DllImport("user32.dll", EntryPoint = "GetMonitorInfoW")]
    private static extern bool GetWindowMonitorInfo(IntPtr monitor, ref WindowMonitorInfo info);

    [DllImport("user32.dll")]
    private static extern IntPtr MonitorFromWindow(IntPtr window, uint flags);

    [DllImport("user32.dll")]
    private static extern bool IsZoomed(IntPtr window);

    [DllImport("user32.dll")]
    private static extern bool ShowWindowAsync(IntPtr window, int command);

    [DllImport("dwmapi.dll")]
    private static extern int DwmGetWindowAttribute(IntPtr window, int attribute, out int value, int valueSize);
}

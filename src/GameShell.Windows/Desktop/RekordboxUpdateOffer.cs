using System.ComponentModel;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Windows.Automation;
using Microsoft.Win32.SafeHandles;
using Microsoft.Extensions.Logging;

namespace GameShell.Windows.Desktop;

internal static class RekordboxUpdateOffer
{
    private const string UpdaterName = "Upmgr rekordbox.exe";
    private const string UpdaterTitle = "rekordbox update manager";
    private const uint ProcessSnapshot = 2;

    internal static bool TryDismiss(int parentId, DateTime parentStartedAtUtc, string rekordboxPath,
        CancellationToken cancellationToken, ILogger logger)
    {
        var directory = Path.GetDirectoryName(rekordboxPath);
        if (directory is null || cancellationToken.IsCancellationRequested) return false;
        var updaterPath = Path.Combine(directory, UpdaterName);

        foreach (var processId in FindUpdaters(parentId))
        {
            try
            {
                using var updater = Process.GetProcessById(processId);
                if (updater.StartTime.ToUniversalTime() < parentStartedAtUtc
                    || !string.Equals(updater.MainModule?.FileName, updaterPath, StringComparison.OrdinalIgnoreCase)
                    || !string.Equals(updater.MainWindowTitle, UpdaterTitle, StringComparison.OrdinalIgnoreCase))
                    continue;

                var window = AutomationElement.FromHandle(updater.MainWindowHandle);
                if (window.Current.ProcessId != processId || cancellationToken.IsCancellationRequested
                    || FindOfferCloseAction(window) is not { } closeAction || cancellationToken.IsCancellationRequested)
                    continue;

                closeAction.Invoke();
                logger.LogInformation("Dismissed the rekordbox update offer. PID={UpdaterPid} ParentPID={ParentPid}.", processId, parentId);
                return true;
            }
            catch (Exception exception) when (exception is ArgumentException or InvalidOperationException or Win32Exception
                or ElementNotAvailableException or ElementNotEnabledException or COMException)
            {
                logger.LogDebug(exception, "Could not dismiss the rekordbox update offer. PID={ProcessId}.", processId);
            }
        }

        return false;
    }

    internal static InvokePattern? FindOfferCloseAction(AutomationElement window)
    {
        if (FindVisibleControl(window, ControlType.Header, "Current Version") is null
            || FindVisibleControl(window, ControlType.Header, "Update Version") is null
            || window.FindFirst(TreeScope.Descendants, new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.ProgressBar)) is not null)
            return null;

        var start = FindVisibleControl(window, ControlType.Button, "Start");
        var close = FindVisibleControl(window, ControlType.Button, "Close");
        if (start is null || close is null || !close.TryGetCurrentPattern(InvokePattern.Pattern, out var pattern)
            || !start.Current.IsEnabled || !close.Current.IsEnabled)
            return null;

        return (InvokePattern)pattern;
    }

    private static AutomationElement? FindVisibleControl(AutomationElement window, ControlType type, string name) =>
        window.FindFirst(TreeScope.Descendants, new AndCondition(
            new PropertyCondition(AutomationElement.ControlTypeProperty, type),
            new PropertyCondition(AutomationElement.NameProperty, name),
            new PropertyCondition(AutomationElement.IsOffscreenProperty, false)));

    private static IEnumerable<int> FindUpdaters(int parentId)
    {
        using var snapshot = CreateToolhelp32Snapshot(ProcessSnapshot, 0);
        if (snapshot.IsInvalid) yield break;
        var entry = new ProcessEntry { Size = (uint)Marshal.SizeOf<ProcessEntry>() };
        if (!Process32First(snapshot, ref entry)) yield break;
        do
        {
            if (entry.ParentProcessId == (uint)parentId && string.Equals(entry.FileName, UpdaterName, StringComparison.OrdinalIgnoreCase))
                yield return (int)entry.ProcessId;
        } while (Process32Next(snapshot, ref entry));
    }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    private struct ProcessEntry
    {
        public uint Size, UsageCount, ProcessId;
        public UIntPtr DefaultHeapId;
        public uint ModuleId, ThreadCount, ParentProcessId;
        public int BasePriority;
        public uint Flags;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)] public string? FileName;
    }

    [DllImport("kernel32.dll")]
    private static extern SafeFileHandle CreateToolhelp32Snapshot(uint flags, uint processId);

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, EntryPoint = "Process32FirstW")]
    private static extern bool Process32First(SafeFileHandle snapshot, ref ProcessEntry entry);

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, EntryPoint = "Process32NextW")]
    private static extern bool Process32Next(SafeFileHandle snapshot, ref ProcessEntry entry);
}

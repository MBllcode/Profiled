using Profiled.Core.Settings;

namespace Profiled.Windows.Desktop;

public interface IWindowsWindowManagementService
{
    void CaptureOpenWindowPlacements();

    void RecordUnavailableWindowMonitors();

    Task CompleteWindowPlacementRestoreAsync(bool restore, CancellationToken cancellationToken);

    bool SetDesktopIconsVisible(bool visible);

    bool SetTaskbarsVisible(bool visible);

    void CloseVisibleWindows(DesktopActionSettings behaviour);

    void MinimizeRemainingWindows(DesktopActionSettings behaviour);

    void MinimizeCurrentWindow();

    void CloseExplorerWindows(DesktopActionSettings behaviour);

    void MinimizeExplorerWindows();

    void RestoreAndFocus(IntPtr windowHandle);

    bool MoveWindowToPrimaryDisplay(IntPtr windowHandle);
}

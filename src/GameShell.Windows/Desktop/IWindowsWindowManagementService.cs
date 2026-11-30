using GameShell.Core.Settings;

namespace GameShell.Windows.Desktop;

public interface IWindowsWindowManagementService
{
    void CaptureOpenWindowPlacements();

    void RecordUnavailableWindowMonitors();

    Task CompleteWindowPlacementRestoreAsync(bool restore, CancellationToken cancellationToken);

    bool SetDesktopIconsVisible(bool visible);

    bool SetTaskbarsVisible(bool visible);

    void CloseVisibleWindows(GameShellSettings behaviour);

    void MinimizeRemainingWindows(GameShellSettings behaviour);

    void MinimizeCurrentWindow();

    void CloseExplorerWindows(GameShellSettings behaviour);

    void MinimizeExplorerWindows();

    void RestoreAndFocus(IntPtr windowHandle);

    bool MoveWindowToPrimaryDisplay(IntPtr windowHandle);
}

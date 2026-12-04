using Profiled.Core.Settings;

namespace Profiled.Desktop.Hosting;

public interface IWindowsIntegrationService
{
    void Apply(AppSettings settings);

    /// <summary>Asks Explorer to redraw shortcut icons once after the application icon changed.</summary>
    void RefreshShellIconIfChanged();
}

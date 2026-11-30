using Profiled.Core.Settings;

namespace Profiled.Desktop.Hosting;

public interface IWindowsIntegrationService
{
    void Apply(AppSettings settings);
}

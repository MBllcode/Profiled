using Profiled.Core.Settings;

namespace Profiled.Core.Applications;

public interface ILauncherProcessService
{
    ExternalProcessLaunchResult StartStandardUser(LauncherSettings launcher);

    ExternalProcessLaunchResult StartCurrentContext(LauncherSettings launcher);
}


namespace Profiled.Core.Runtime;

public interface IModeCommandService
{
    Task<AppStatus> GetStatusAsync(CancellationToken cancellationToken = default);
    Task<ModeResult> ActivateSelectedProfileAsync(CancellationToken cancellationToken = default);
    Task<ModeResult> ActivateProfileAsync(string profileName, CancellationToken cancellationToken = default);
    Task<ModeResult> EnterWorkModeAsync(CancellationToken cancellationToken = default);
}

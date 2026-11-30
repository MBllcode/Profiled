using Profiled.Core.Applications;
using Profiled.Core.Displays;
using Profiled.Core.Profiles;
using Profiled.Core.Runtime;
using Profiled.Core.Settings;
using Profiled.Desktop.Bridge;
using Profiled.Desktop.Displays;
using Profiled.Desktop.RemoteControl;
using Profiled.Desktop.Shortcuts;
using Profiled.Desktop.Windowing;
using Profiled.Windows.Applications;
using Profiled.Windows.Desktop;
using Profiled.Desktop.Logging;
using Profiled.Windows.Displays;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace Profiled.Desktop.Hosting;

internal static class ServiceRegistration
{
    public static void ConfigureServices(IServiceCollection services)
    {
        services.AddLogging(builder =>
        {
            builder.ClearProviders();
            builder.AddProvider(new FileLoggerProvider());
        });

        services.AddSingleton<ISettingsService, SettingsService>();
        services.AddSingleton<IExternalProcessLauncher, WindowsExternalProcessLauncher>();
        services.AddSingleton<ILauncherProcessService, LauncherProcessService>();
        services.AddSingleton<IWindowsCursorService, WindowsCursorService>();
        services.AddSingleton<IWindowsWindowManagementService, WindowsWindowManagementService>();
        services.AddSingleton<LegacySettingsPropertyMigrator>();
        services.AddSingleton<IModeWorkflowService, NativeModeWorkflowService>();
        services.AddSingleton<IRuntimeStateService, RuntimeStateService>();
        services.AddSingleton<StartupTargetResolver>();
        services.AddSingleton<ConsoleDisplayLayoutBuilder>();
        services.AddSingleton<ProfileSettingsResolver>();
        services.AddSingleton<GamingProfileTopologyReadinessEvaluator>();
        services.AddSingleton<IGamingProfileTopologyReadinessEvaluator>(provider => provider.GetRequiredService<GamingProfileTopologyReadinessEvaluator>());
        services.AddSingleton<WindowsDisplayConfigurationService>();
        services.AddSingleton<WindowsDisplayTopologyReader>();
        services.AddSingleton<IDisplayQueryService>(provider => provider.GetRequiredService<WindowsDisplayConfigurationService>());
        services.AddSingleton<DisplayDiscoveryCoordinator>();
        services.AddSingleton<IDisplayDiscoveryStabilizationService>(provider => provider.GetRequiredService<DisplayDiscoveryCoordinator>());
        services.AddSingleton<ITransientOperationStateService, TransientOperationStateService>();
        services.AddSingleton<IDisplayConfigurationService>(provider => provider.GetRequiredService<WindowsDisplayConfigurationService>());
        services.AddSingleton<IDisplayLayoutApplicationService>(provider => provider.GetRequiredService<WindowsDisplayConfigurationService>());
        services.AddSingleton<IDisplayCapabilityDiagnostic, DisplayCapabilityDiagnostic>();
        services.AddSingleton<DisplayTransitionService>();
        services.AddSingleton<IDisplayTransitionService>(provider => provider.GetRequiredService<DisplayTransitionService>());
        services.AddSingleton<IDisplayTransitionStabilityGuard>(provider => provider.GetRequiredService<DisplayTransitionService>());
        services.AddSingleton<IModeOrchestrator, ModeOrchestrator>();
        services.AddSingleton<IGameSessionMonitor, WindowsGameSessionMonitor>();
        services.AddSingleton<ILauncherRecoveryStrategy, WindowsLauncherRecoveryStrategy>();
        services.AddSingleton<ProfileSessionManager>();
        services.AddSingleton<IProfileSessionManager>(provider => provider.GetRequiredService<ProfileSessionManager>());
        services.AddSingleton<IModeCommandService, ModeCommandService>();
        services.AddSingleton<StartupReconciliationService>();
        services.AddSingleton<RemoteControlHost>();
        services.AddSingleton<IWindowsIntegrationService, WindowsIntegrationService>();
        services.AddSingleton<SdlControllerShortcutService>();
        services.AddSingleton<WebViewBridge>();
        services.AddSingleton<IWindowPlacementService, WindowsWindowPlacementService>();
        services.AddTransient<MainWindow>();
    }
}

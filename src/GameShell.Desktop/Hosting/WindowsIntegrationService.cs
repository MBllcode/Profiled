using GameShell.Core.Settings;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using Microsoft.Win32;
using Microsoft.Extensions.Logging;

namespace GameShell.Desktop.Hosting;

/// <summary>
/// Owns Windows startup registration and shortcut side effects.
/// </summary>
public sealed class WindowsIntegrationService : IWindowsIntegrationService
{
    private const string RunKeyPath = @"Software\Microsoft\Windows\CurrentVersion\Run";
    // Retain the Run value so upgrades preserve Windows' Startup Apps approval state.
    private const string RunValueName = "GameShell";

    private readonly ILogger<WindowsIntegrationService> _logger;

    public WindowsIntegrationService(ILogger<WindowsIntegrationService> logger)
    {
        _logger = logger;
    }

    public void Apply(AppSettings settings)
    {
        var startupRegistration = ResolveStartupRegistration();

        ApplyStartup(
            settings.Startup.StartWithWindows,
            startupRegistration.ShortcutTargetPath,
            startupRegistration.ShortcutArguments);
        _logger.LogInformation(
            "Windows integration applied. StartWithWindows={StartWithWindows}, RunCommand={RunCommand}, BaseDirectory={BaseDirectory}.",
            settings.Startup.StartWithWindows,
            startupRegistration.RunCommand,
            AppContext.BaseDirectory);

        TryApplyShortcut(
            Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory),
            "Profiled.lnk",
            settings.Startup.CreateDesktopShortcut,
            startupRegistration.ShortcutTargetPath,
            startupRegistration.ShortcutArguments);
        TryApplyShortcut(
            Environment.GetFolderPath(Environment.SpecialFolder.StartMenu),
            Path.Combine("Programs", "Profiled.lnk"),
            settings.Startup.CreateStartMenuShortcut,
            startupRegistration.ShortcutTargetPath,
            startupRegistration.ShortcutArguments);
    }

    private void TryApplyShortcut(
        string baseDirectory,
        string relativeShortcutPath,
        bool enabled,
        string targetPath,
        string arguments)
    {
        try
        {
            ApplyShortcut(baseDirectory, relativeShortcutPath, enabled, targetPath, arguments);
        }
        catch (UnauthorizedAccessException ex)
        {
            _logger.LogWarning(
                ex,
                "Windows shortcut could not be updated without elevation. Path={ShortcutPath}. Startup registration remains active.",
                Path.Combine(baseDirectory, relativeShortcutPath));
        }
        catch (IOException ex)
        {
            _logger.LogWarning(
                ex,
                "Windows shortcut could not be updated. Path={ShortcutPath}. Startup registration remains active.",
                Path.Combine(baseDirectory, relativeShortcutPath));
        }
        catch (COMException ex)
        {
            _logger.LogWarning(
                ex,
                "Windows shortcut COM update failed. Path={ShortcutPath}. Startup registration remains active.",
                Path.Combine(baseDirectory, relativeShortcutPath));
        }
    }

    private void ApplyStartup(bool enabled, string targetPath, string arguments)
    {
        try
        {
            if (enabled)
            {
                RegisterRunValue(targetPath, arguments);
                return;
            }

            RemoveRunValue();
        }
        catch (Exception exception)
        {
            _logger.LogError(
                exception,
                "Windows startup integration could not be updated for the current user."
            );
        }
    }

    private void RegisterRunValue(string targetPath, string arguments)
    {
        using var runKey = Registry.CurrentUser.CreateSubKey(RunKeyPath, writable: true)
            ?? throw new InvalidOperationException("The current-user startup registry key could not be opened.");
        var command = string.IsNullOrWhiteSpace(arguments)
            ? $"\"{targetPath}\""
            : $"\"{targetPath}\" {arguments}";
        runKey.SetValue(RunValueName, command, RegistryValueKind.String);
        _logger.LogInformation(
            "Windows startup registered in HKCU Run. ValueName={ValueName}, Command={Command}.",
            RunValueName,
            command);
    }



    private static void RemoveRunValue()
    {
        using var runKey = Registry.CurrentUser.OpenSubKey(RunKeyPath, writable: true);
        runKey?.DeleteValue(RunValueName, throwOnMissingValue: false);
    }

    private static void ApplyShortcut(
        string baseDirectory,
        string relativeShortcutPath,
        bool enabled,
        string targetPath,
        string arguments)
    {
        var shortcutPath = Path.Combine(baseDirectory, relativeShortcutPath);
        if (enabled)
        {
            Directory.CreateDirectory(Path.GetDirectoryName(shortcutPath)!);
            CreateShortcut(shortcutPath, targetPath, arguments);
        }
        else
        {
            File.Delete(shortcutPath);
        }

        var legacyPath = Path.Combine(Path.GetDirectoryName(shortcutPath)!, "GameShell.lnk");
        if (!File.Exists(legacyPath)) return;
        dynamic legacyShortcut = OpenShortcut(legacyPath);
        string legacyTarget = legacyShortcut.TargetPath;
        var legacyProduct = File.Exists(legacyTarget) ? FileVersionInfo.GetVersionInfo(legacyTarget).ProductName : null;
        if (string.Equals(legacyProduct, "GameShell", StringComparison.OrdinalIgnoreCase))
        {
            File.Delete(legacyPath);
        }
    }

    private static void CreateShortcut(string shortcutPath, string targetPath, string arguments)
    {
        dynamic shortcut = OpenShortcut(shortcutPath);
        shortcut.TargetPath = targetPath;
        shortcut.Arguments = arguments;
        shortcut.WorkingDirectory = Path.GetDirectoryName(targetPath);
        shortcut.Description = "Profiled";
        shortcut.IconLocation = $"{targetPath},0";
        shortcut.Save();
    }

    private static object OpenShortcut(string shortcutPath)
    {
        var shellType = Type.GetTypeFromProgID("WScript.Shell")
            ?? throw new InvalidOperationException("Windows shortcut service is not available.");

        dynamic shell = Activator.CreateInstance(shellType)
            ?? throw new InvalidOperationException("Windows shortcut service could not be created.");
        return shell.CreateShortcut(shortcutPath);
    }

    private static StartupRegistration ResolveStartupRegistration()
    {
        var processPath = Environment.ProcessPath
            ?? Process.GetCurrentProcess().MainModule?.FileName
            ?? throw new InvalidOperationException("Profiled executable path is not available.");

        var entryAssemblyPath = Assembly.GetEntryAssembly()?.Location;
        var processFileName = Path.GetFileName(processPath);
        var isDotnetHost = string.Equals(processFileName, "dotnet", StringComparison.OrdinalIgnoreCase)
            || string.Equals(processFileName, "dotnet.exe", StringComparison.OrdinalIgnoreCase);
        var appHostPath = Path.Combine(AppContext.BaseDirectory, "Profiled.exe");
        if (isDotnetHost && File.Exists(appHostPath))
        {
            return new StartupRegistration(appHostPath, string.Empty, $"\"{appHostPath}\"");
        }

        if (isDotnetHost
            && !string.IsNullOrWhiteSpace(entryAssemblyPath)
            && entryAssemblyPath.EndsWith(".dll", StringComparison.OrdinalIgnoreCase))
        {
            var arguments = $"\"{entryAssemblyPath}\"";
            return new StartupRegistration(processPath, arguments, $"\"{processPath}\" {arguments}");
        }

        return new StartupRegistration(processPath, string.Empty, $"\"{processPath}\"");
    }

    private sealed record StartupRegistration(string ShortcutTargetPath, string ShortcutArguments, string RunCommand);
}

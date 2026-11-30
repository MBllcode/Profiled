using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Security;
using GameShell.Core.Settings;
using Microsoft.Win32;

namespace GameShell.Desktop.Bridge;

internal static class ProfileApplicationSuggestions
{
    private const string AppPaths = @"SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths";
    private const int DwmCloaked = 14;
    private static readonly string SystemAppsDirectory = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.Windows), "SystemApps") + Path.DirectorySeparatorChar;
    private static readonly HashSet<string> ExcludedExecutables = new(StringComparer.OrdinalIgnoreCase)
    {
        "explorer.exe", "ApplicationFrameHost.exe", "BackgroundTaskHost.exe", "RuntimeBroker.exe",
        "SearchHost.exe", "SearchApp.exe", "SearchUI.exe", "ShellExperienceHost.exe",
        "StartMenuExperienceHost.exe", "TextInputHost.exe", "LockApp.exe",
        "GetHelp.exe", "GetStarted.exe", "msedgewebview2.exe", "steamwebhelper.exe"
    };

    internal sealed record Suggestion(string Name, string Path);

    internal static Suggestion[] Get(AppSettings settings)
    {
        var usedByProfiles = settings.Display.GamingProfileConfigurations
            .SelectMany(profile => profile.Applications.Select(app => app.ExecutablePath).Append(profile.Launcher.ExecutablePath));
        return Merge(RunningApplications(), usedByProfiles, RegisteredApplications());
    }

    internal static Suggestion[] Merge(
        IEnumerable<Suggestion> running,
        IEnumerable<string> usedByProfiles,
        IEnumerable<string> registered)
    {
        return running
            .Concat(usedByProfiles.Select(path => new Suggestion(string.Empty, path)))
            .Concat(registered.Select(path => new Suggestion(string.Empty, path)))
            .Select(item => item with { Path = Environment.ExpandEnvironmentVariables((item.Path ?? string.Empty).Trim().Trim('"')) })
            .Where(item => IsSuggestedApplication(item.Path))
            .DistinctBy(item => item.Path, StringComparer.OrdinalIgnoreCase)
            .Take(40)
            .Select(item => string.IsNullOrWhiteSpace(item.Name) ? item with { Name = Path.GetFileNameWithoutExtension(item.Path) } : item)
            .ToArray();
    }

    private static bool IsSuggestedApplication(string path) =>
        path.Length > 3 && char.IsAsciiLetter(path[0]) && path[1] == ':'
        && Path.IsPathFullyQualified(path)
        && Path.GetExtension(path).Equals(".exe", StringComparison.OrdinalIgnoreCase)
        && !ExcludedExecutables.Contains(Path.GetFileName(path))
        && !path.Replace(Path.AltDirectorySeparatorChar, Path.DirectorySeparatorChar)
            .StartsWith(SystemAppsDirectory, StringComparison.OrdinalIgnoreCase);

    private static List<Suggestion> RunningApplications()
    {
        using var current = Process.GetCurrentProcess();
        var sessionId = current.SessionId;
        var applications = new List<Suggestion>();
        foreach (var process in Process.GetProcesses())
        {
            using (process)
            {
                try
                {
                    if (process.Id == current.Id || process.SessionId != sessionId)
                        continue;
                    var window = process.MainWindowHandle;
                    if (window == IntPtr.Zero || IsCloaked(window))
                        continue;
                    var module = process.MainModule;
                    if (module is null || !IsSuggestedApplication(module.FileName)) continue;
                    var name = module.FileVersionInfo.ProductName?.Trim() ?? string.Empty;
                    applications.Add(new(name, module.FileName));
                }
                catch (Exception ex) when (ex is Win32Exception or InvalidOperationException or IOException or UnauthorizedAccessException)
                {
                    // Some applications exit or deny process inspection between calls.
                }
            }
        }
        return applications;
    }

    private static bool IsCloaked(IntPtr window) =>
        DwmGetWindowAttribute(window, DwmCloaked, out var cloaked, sizeof(int)) == 0 && cloaked != 0;

    [DllImport("dwmapi.dll")]
    private static extern int DwmGetWindowAttribute(IntPtr window, int attribute, out int value, int valueSize);

    private static List<string> RegisteredApplications()
    {
        var applications = new List<string>();
        foreach (var (hive, view) in new[] {
            (RegistryHive.CurrentUser, RegistryView.Default),
            (RegistryHive.LocalMachine, RegistryView.Registry64),
            (RegistryHive.LocalMachine, RegistryView.Registry32)
        })
        {
            try
            {
                using var root = RegistryKey.OpenBaseKey(hive, view);
                using var appPaths = root.OpenSubKey(AppPaths);
                if (appPaths is null) continue;
                foreach (var name in appPaths.GetSubKeyNames().Order(StringComparer.OrdinalIgnoreCase))
                {
                    using var registration = appPaths.OpenSubKey(name);
                    if (registration?.GetValue(null) is string path) applications.Add(path);
                }
            }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or SecurityException)
            {
                // Entries from the other sources are still available.
            }
        }
        return applications;
    }
}

namespace Profiled.Core.Settings;

public static class AppDataDirectory
{
    public static string Root { get; } = Resolve(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData));

    internal static string Resolve(string localAppData)
    {
        var current = Path.Combine(localAppData, "Profiled");
        var legacy = Path.Combine(localAppData, "GameShell");
        // Keep all data together on upgrade, including backups and WebView data.
        return !HasSavedData(current) && HasSavedData(legacy) ? legacy : current;
    }

    private static bool HasSavedData(string directory) =>
        File.Exists(Path.Combine(directory, "settings.json"))
        || File.Exists(Path.Combine(directory, "settings.json.bak"))
        || File.Exists(Path.Combine(directory, "state.json"))
        || File.Exists(Path.Combine(directory, "state.json.bak"));
}

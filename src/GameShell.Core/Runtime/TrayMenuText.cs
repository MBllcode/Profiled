namespace GameShell.Core.Runtime;

public static class TrayMenuText
{
    public static string OpenApplication(string? language) => Translate(language, "Otwórz Profiled", "Open Profiled");

    public static string CurrentStatus(string? language, bool isWorkMode, string? activeProfileName)
    {
        if (isWorkMode)
        {
            return Translate(language, "Brak aktywnego profilu", "No active profile");
        }

        if (!string.IsNullOrWhiteSpace(activeProfileName))
        {
            return Translate(language, $"Aktywny profil: {activeProfileName}", $"Active profile: {activeProfileName}");
        }

        return Translate(language, "Aktualnie: Nieznany tryb", "Currently: Unknown mode");
    }

    public static string GamingProfiles(string? language) => Translate(language, "Uruchom profil", "Run profile");

    public static string NoGamingProfiles(string? language) => Translate(language, "Brak profili", "No profiles");

    public static string ReturnToWorkMode(string? language) => Translate(language, "Zakończ profil", "End profile");

    public static string RestoreSavedLayout(string? language) => Translate(language, "Przywróć zapisany układ ekranów", "Restore saved display layout");

    public static string CloseApplication(string? language) => Translate(language, "Zamknij Profiled", "Close Profiled");

    public static bool ShowRestorePreviousLayout(string? language) => false;

    private static string Translate(string? language, string polish, string english)
    {
        return string.Equals(language, "pl", StringComparison.OrdinalIgnoreCase) ? polish : english;
    }
}

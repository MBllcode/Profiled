using GameShell.Core.Runtime;
using Xunit;

namespace GameShell.Core.Tests;

public sealed class TrayMenuTextTests
{
    [Fact]
    public void Labels_UseEnglishWhenLanguageIsEnglish()
    {
        Assert.Equal("Open Profiled", TrayMenuText.OpenApplication("en"));
        Assert.Equal("Run profile", TrayMenuText.GamingProfiles("en"));
        Assert.Equal("End profile", TrayMenuText.ReturnToWorkMode("en"));
        Assert.Equal("No active profile", TrayMenuText.CurrentStatus("en", true, "DJSET"));
        Assert.Equal("Restore saved display layout", TrayMenuText.RestoreSavedLayout("en"));
        Assert.Equal("Close Profiled", TrayMenuText.CloseApplication("en"));
        Assert.False(TrayMenuText.ShowRestorePreviousLayout("en"));
    }

    [Fact]
    public void Labels_UsePolishWhenLanguageIsPolish()
    {
        Assert.Equal("Otwórz Profiled", TrayMenuText.OpenApplication("pl"));
        Assert.Equal("Uruchom profil", TrayMenuText.GamingProfiles("pl"));
        Assert.Equal("Zakończ profil", TrayMenuText.ReturnToWorkMode("pl"));
        Assert.Equal("Aktywny profil: DJSET", TrayMenuText.CurrentStatus("pl", false, "DJSET"));
        Assert.Equal("Brak aktywnego profilu", TrayMenuText.CurrentStatus("pl", true, null));
        Assert.Equal("Zamknij Profiled", TrayMenuText.CloseApplication("pl"));
        Assert.False(TrayMenuText.ShowRestorePreviousLayout("pl"));
    }
}

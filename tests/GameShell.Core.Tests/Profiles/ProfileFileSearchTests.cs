using GameShell.Core.Displays;
using GameShell.Core.Settings;
using GameShell.Desktop.Bridge;
using Xunit;

namespace GameShell.Core.Tests;

public sealed class ProfileFileSearchTests
{
    [Theory]
    [InlineData("Chrome.EXE", true)]
    [InlineData("Work.slnx", true)]
    [InlineData("Budget.xlsm", true)]
    [InlineData("Report.pdf", true)]
    [InlineData("debug.log", false)]
    [InlineData("cache.tmp", false)]
    [InlineData("library.dll", false)]
    public void FiltersSearchIndexByUsefulFileTypes(string path, bool expected)
    {
        Assert.Equal(expected, ProfileFileSearch.IsSearchableFile(path));
    }

    [Fact]
    public void EmptyAndSingleCharacterQueriesDoNotStartIndexing()
    {
        var absentFolder = Path.Combine(Path.GetTempPath(), Guid.NewGuid().ToString("N"));

        Assert.False(ProfileFileSearch.Search("", absentFolder).Scanning);
        Assert.False(ProfileFileSearch.Search("a", absentFolder).Scanning);
    }

    [Fact]
    public void RankPrefersExactNamesAndMatchesSeparateWords()
    {
        var exact = @"C:\Library\Chrome.exe";
        var prefix = @"C:\Tools\ChromePortable.exe";
        var contains = @"C:\Tools\UpdateChrome.exe";
        var multiWord = @"C:\Library\Design-2026-Brief.pdf";

        Assert.Equal(new[] { exact, prefix, contains }, ProfileFileSearch.Rank([contains, prefix, exact], "chrome"));
        Assert.Equal(new[] { multiWord }, ProfileFileSearch.Rank([exact, multiWord], "brief design"));
    }

    [Fact]
    public void SuggestionsPrioritizeRunningAndSavedAppsAndSkipDuplicatesAndFiles()
    {
        var chrome = @"C:\Apps\Chrome.exe";
        var audacity = @"D:\Apps\Audacity.exe";
        var steam = @"C:\Apps\Steam.exe";

        var results = ProfileApplicationSuggestions.Merge(
            [new("Google Chrome", chrome)],
            [@"c:\apps\chrome.EXE", @"D:\Documents\Notes.txt", audacity, "steam://open/bigpicture"],
            [@"C:\Windows\explorer.exe", steam]);

        Assert.Equal(new[] { chrome, audacity, steam }, results.Select(app => app.Path));
        Assert.Equal("Google Chrome", results[0].Name);
    }

    [Fact]
    public void SuggestionsExcludeSystemAndBackgroundAppsButKeepUserApplications()
    {
        var chrome = @"C:\Program Files\Google\Chrome\Application\chrome.exe";
        var battleNet = @"C:\Program Files (x86)\Battle.net\Battle.net.exe";
        var wow = @"D:\World of Warcraft\_retail_\Wow.exe";
        var playnite = @"C:\Users\User\AppData\Local\Playnite\Playnite.FullscreenApp.exe";
        var storeApp = @"C:\Program Files\WindowsApps\Example.App_1_x64__publisher\Example.exe";
        var windows = Environment.GetFolderPath(Environment.SpecialFolder.Windows);
        var systemApp = Path.Combine(windows, "SystemApps", "Microsoft.Windows.Example", "MiscHost.exe");
        var getHelp = @"C:\Program Files\WindowsApps\Microsoft.GetHelp_10_x64__8wekyb3d8bbwe\GetHelp.exe";

        var results = ProfileApplicationSuggestions.Merge(
            [
                new("Microsoft Windows Operating System", Path.Combine(windows, "SystemApps", "MicrosoftWindows.Client.CBS", "TextInputHost.exe")),
                new("GetHelp", getHelp),
                new("Google Chrome", chrome),
                new("World of Warcraft", wow),
                new("Microsoft Edge WebView2", @"C:\Program Files (x86)\Microsoft\EdgeWebView\msedgewebview2.exe")
            ],
            [systemApp, playnite],
            [getHelp.ToUpperInvariant(), @"C:\Apps\Steam\steamwebhelper.exe", battleNet, storeApp]);

        Assert.Equal(new[] { chrome, wow, playnite, battleNet, storeApp }, results.Select(app => app.Path));
    }

    [Fact]
    public async Task SearchFindsSolutionsCaseInsensitivelyAndSkipsDependencies()
    {
        var root = Path.Combine(Path.GetTempPath(), "gameshell-search-" + Guid.NewGuid());
        Directory.CreateDirectory(Path.Combine(root, "node_modules"));
        try
        {
            var solution = Path.Combine(root, "Coding.slnx");
            File.WriteAllText(solution, "");
            File.WriteAllText(Path.Combine(root, "node_modules", "CodingHidden.slnx"), "");
            var result = ProfileFileSearch.Search("CODING", root);
            for (var attempt = 0; result.Scanning && attempt < 100; attempt++)
            {
                await Task.Delay(30);
                result = ProfileFileSearch.Search("CODING", root);
            }
            Assert.False(result.Scanning);
            Assert.Equal(new[] { solution }, result.Paths);
            Assert.Empty(ProfileFileSearch.Search("absent", root).Paths);
        }
        finally { Directory.Delete(root, true); }
    }

    [Fact]
    public void ValidationPreservesNonExecutableFiles()
    {
        var settings = new AppSettings();
        settings.Display.GamingProfiles = [new DisplayLayoutProfile { Name = "Coding" }];
        settings.Display.GamingProfileConfigurations = [new GamingProfileConfiguration {
            ProfileName = "Coding", Applications = [new ProfileApplication(@"C:\projects\Coding.slnx", "screen", false)]
        }];
        var validated = AppSettingsValidator.Validate(settings);
        Assert.EndsWith("Coding.slnx", Assert.Single(validated.Display.GamingProfileConfigurations[0].Applications).ExecutablePath);
    }
}

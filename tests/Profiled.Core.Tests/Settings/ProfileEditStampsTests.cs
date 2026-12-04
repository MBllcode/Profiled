using Profiled.Core.Settings;
using Xunit;

namespace Profiled.Core.Tests;

public sealed class ProfileEditStampsTests
{
    private static readonly DateTimeOffset Earlier = new(2026, 11, 1, 10, 0, 0, TimeSpan.Zero);
    private static readonly DateTimeOffset Now = new(2026, 12, 2, 14, 27, 0, TimeSpan.Zero);

    [Fact]
    public void Apply_KeepsTimestampWhenProfileIsUnchanged()
    {
        var persisted = CreateSettings(Earlier);
        var incoming = CreateSettings(Earlier);
        incoming.Display.ActiveGamingProfileName = "PCGAMING";

        ProfileEditStamps.Apply(persisted, incoming, Now);

        Assert.Equal(Earlier, Configuration(incoming).LastEditedAt);
    }

    [Fact]
    public void Apply_StampsChangedRenamedAndNewProfiles()
    {
        var persisted = CreateSettings(Earlier);
        var changed = CreateSettings(Earlier);
        Configuration(changed).Hotkeys.EnterProfile = "Ctrl+Alt+P";
        var renamed = CreateSettings(Earlier);
        renamed.Display.GamingProfiles[0].Name = "CONSOLE";
        Configuration(renamed).ProfileName = "CONSOLE";
        var added = CreateSettings(null);
        added.Display.GamingProfiles.Add(new DisplayLayoutProfile { Id = "new-id", Name = "DJSET" });
        added.Display.GamingProfileConfigurations.Add(new GamingProfileConfiguration { ProfileName = "DJSET", Kind = ProfileKinds.Work });

        ProfileEditStamps.Apply(persisted, changed, Now);
        ProfileEditStamps.Apply(persisted, renamed, Now);
        ProfileEditStamps.Apply(persisted, added, Now);

        Assert.Equal(Now, Configuration(changed).LastEditedAt);
        Assert.Equal(Now, Configuration(renamed).LastEditedAt);
        Assert.Equal(Now, added.Display.GamingProfileConfigurations.Single(item => item.ProfileName == "DJSET").LastEditedAt);
    }

    [Fact]
    public void Apply_IgnoresTimestampSentByTheClient()
    {
        var persisted = CreateSettings(Earlier);
        var incoming = CreateSettings(Now.AddDays(5));

        ProfileEditStamps.Apply(persisted, incoming, Now);

        Assert.Equal(Earlier, Configuration(incoming).LastEditedAt);
    }

    [Fact]
    public void Validate_PreservesKindAndEditTimeAndDefaultsOlderProfilesToGaming()
    {
        var settings = CreateSettings(Earlier);
        Configuration(settings).Kind = "work";
        settings.Display.GamingProfiles.Add(new DisplayLayoutProfile { Id = "legacy", Name = "LEGACY" });
        settings.Display.GamingProfileConfigurations.Add(new GamingProfileConfiguration { ProfileName = "LEGACY", Kind = null! });

        var validated = AppSettingsValidator.Validate(settings);

        Assert.Equal(ProfileKinds.Work, Configuration(validated).Kind);
        Assert.Equal(Earlier, Configuration(validated).LastEditedAt);
        Assert.Equal(ProfileKinds.Gaming, validated.Display.GamingProfileConfigurations.Single(item => item.ProfileName == "LEGACY").Kind);
    }

    private static AppSettings CreateSettings(DateTimeOffset? lastEditedAt)
    {
        var settings = new AppSettings();
        settings.Display.GamingProfiles = [new DisplayLayoutProfile { Id = "pc-id", Name = "PCGAMING" }];
        settings.Display.GamingProfileConfigurations =
        [
            new GamingProfileConfiguration
            {
                ProfileName = "PCGAMING",
                Kind = ProfileKinds.Gaming,
                LastEditedAt = lastEditedAt,
                Launcher = new LauncherSettings { Type = "None" }
            }
        ];
        return settings;
    }

    private static GamingProfileConfiguration Configuration(AppSettings settings) =>
        settings.Display.GamingProfileConfigurations.First();
}

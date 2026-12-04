using System.Text.Json;
using System.Text.Json.Serialization;

namespace Profiled.Core.Settings;

/// <summary>
/// Sets <see cref="GamingProfileConfiguration.LastEditedAt"/> on profiles that a user save changed.
/// Both sides are compared after validation, so a save that only round-trips a profile
/// (for example after activating it) keeps its previous timestamp.
/// </summary>
public static class ProfileEditStamps
{
    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        Converters = { new JsonStringEnumConverter() }
    };

    public static void Apply(AppSettings persisted, AppSettings incoming, DateTimeOffset now)
    {
        var validatedIncoming = AppSettingsValidator.Validate(Clone(incoming));
        var validatedPersisted = AppSettingsValidator.Validate(Clone(persisted));

        foreach (var configuration in incoming.Display.GamingProfileConfigurations ?? [])
        {
            var profile = FindProfileByName(validatedIncoming.Display, configuration.ProfileName);
            var previousProfile = profile is null ? null : FindPreviousProfile(validatedPersisted.Display, profile);
            var previousConfiguration = previousProfile is null
                ? null
                : FindConfiguration(validatedPersisted.Display, previousProfile.Name);

            if (profile is null || previousProfile is null || previousConfiguration is null)
            {
                configuration.LastEditedAt = now;
                continue;
            }

            var currentConfiguration = FindConfiguration(validatedIncoming.Display, profile.Name);
            configuration.LastEditedAt = Fingerprint(profile, currentConfiguration) == Fingerprint(previousProfile, previousConfiguration)
                ? previousConfiguration.LastEditedAt
                : now;
        }
    }

    private static DisplayLayoutProfile? FindProfileByName(DisplaySettings display, string name) =>
        display.GamingProfiles.FirstOrDefault(profile => string.Equals(profile.Name, name, StringComparison.OrdinalIgnoreCase));

    private static DisplayLayoutProfile? FindPreviousProfile(DisplaySettings display, DisplayLayoutProfile profile) =>
        (string.IsNullOrWhiteSpace(profile.Id)
            ? null
            : display.GamingProfiles.FirstOrDefault(candidate => string.Equals(candidate.Id, profile.Id, StringComparison.OrdinalIgnoreCase)))
        ?? FindProfileByName(display, profile.Name);

    private static GamingProfileConfiguration? FindConfiguration(DisplaySettings display, string profileName) =>
        display.GamingProfileConfigurations.FirstOrDefault(configuration =>
            string.Equals(configuration.ProfileName, profileName, StringComparison.OrdinalIgnoreCase));

    private static string Fingerprint(DisplayLayoutProfile profile, GamingProfileConfiguration? configuration)
    {
        var comparable = configuration is null ? null : JsonSerializer.Deserialize<GamingProfileConfiguration>(
            JsonSerializer.Serialize(configuration, JsonOptions), JsonOptions);
        if (comparable is not null) comparable.LastEditedAt = null;
        // Identity is matched separately; generated IDs and capture times must not count as edits.
        var layout = new { profile.Name, displays = profile.Layout?.Displays, profile.DisplayTopology };
        return JsonSerializer.Serialize(new { profile = layout, configuration = comparable }, JsonOptions);
    }

    private static AppSettings Clone(AppSettings settings) =>
        JsonSerializer.Deserialize<AppSettings>(JsonSerializer.Serialize(settings, JsonOptions), JsonOptions)
        ?? throw new InvalidOperationException("Settings could not be copied.");
}

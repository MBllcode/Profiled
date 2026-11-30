using System.IO;
using System.Reflection;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;

namespace Profiled.Desktop.Updates;

internal sealed record UpdateManifest(int Schema, string Repository, string Version, string Asset, long Size, string Sha256);

internal static partial class UpdateTrust
{
    internal const string Repository = "MBllcode/Profiled";
    internal const string Executable = "Profiled.exe";
    internal const string ManifestFile = "Profiled-update.json";
    internal const string SignatureFile = "Profiled-update.sig";
    internal const long MaximumSize = 256 * 1024 * 1024;
    internal const int MaximumManifestSize = 8192;
    internal const int MaximumSignatureSize = 512;
    internal static string? PublicKey => typeof(UpdateTrust).Assembly.GetCustomAttributes<AssemblyMetadataAttribute>()
        .FirstOrDefault(attribute => attribute.Key == "UpdatePublicKey")?.Value;

    [GeneratedRegex(@"\A(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?\z", RegexOptions.CultureInvariant)]
    private static partial Regex Semver();

    internal static bool IsNewerStable(string candidate, string installed)
    {
        if (candidate.Length > 128 || installed.Length > 128) return false;
        var next = Semver().Match(candidate);
        var current = Semver().Match(installed);
        if (!next.Success || !current.Success || next.Groups[4].Success ||
            current.Groups[4].Value.Split('.').Any(identifier =>
                identifier.Length > 1 && identifier[0] == '0' && identifier.All(char.IsAsciiDigit)))
            return false;

        for (var i = 1; i <= 3; i++)
        {
            var a = next.Groups[i].Value;
            var b = current.Groups[i].Value;
            var comparison = a.Length.CompareTo(b.Length);
            if (comparison == 0) comparison = string.CompareOrdinal(a, b);
            if (comparison != 0) return comparison > 0;
        }
        return current.Groups[4].Success;
    }

    internal static UpdateManifest VerifyManifest(byte[] json, byte[] signature, string publicKey, string installed, string? releaseVersion = null)
    {
        if (json.Length is 0 or > MaximumManifestSize || signature.Length is 0 or > MaximumSignatureSize)
            throw new UpdateVerificationException();

        using var key = RSA.Create();
        var encodedKey = Convert.FromBase64String(publicKey);
        key.ImportSubjectPublicKeyInfo(encodedKey, out var consumed);
        if (consumed != encodedKey.Length || key.KeySize is < 3072 or > 4096 ||
            !key.VerifyData(json, signature, HashAlgorithmName.SHA256, RSASignaturePadding.Pss))
            throw new UpdateVerificationException();

        var manifest = JsonSerializer.Deserialize<UpdateManifest>(json, new JsonSerializerOptions
        {
            PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
            UnmappedMemberHandling = JsonUnmappedMemberHandling.Disallow,
            AllowDuplicateProperties = false
        });
        if (manifest is null || manifest.Schema != 1 || manifest.Repository != Repository ||
            manifest.Asset != Executable || manifest.Size is <= 0 or > MaximumSize ||
            manifest.Version is null || !IsNewerStable(manifest.Version, installed) ||
            (releaseVersion is not null && manifest.Version != releaseVersion) ||
            manifest.Sha256 is not { Length: 64 } || !manifest.Sha256.All(Uri.IsHexDigit))
            throw new UpdateVerificationException();

        return manifest;
    }

    internal static async Task VerifyArtifactAsync(string path, UpdateManifest manifest, CancellationToken cancellationToken = default)
    {
        await using var file = File.OpenRead(path);
        if (file.Length != manifest.Size ||
            !CryptographicOperations.FixedTimeEquals(await SHA256.HashDataAsync(file, cancellationToken), Convert.FromHexString(manifest.Sha256)))
            throw new UpdateVerificationException();
    }
}

internal sealed class UpdateVerificationException : Exception;

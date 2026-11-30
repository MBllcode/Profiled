using System.IO;
using System.Security.Cryptography;
using System.Text.Json;
using Profiled.Core.Runtime;
using Profiled.Desktop.Updates;
using Xunit;

namespace Profiled.Core.Tests;

public sealed class UpdateTests
{
    [Theory]
    [InlineData("0.3.10", "0.3.9", true)]
    [InlineData("1.0.0", "0.999.999", true)]
    [InlineData("0.4.0", "0.4.0-rc.2+git", true)]
    [InlineData("0.4.0-rc.3", "0.3.0", false)]
    [InlineData("0.4.0+new", "0.4.0+old", false)]
    [InlineData("0.4.0", "0.5.0", false)]
    [InlineData("0.04.0", "0.3.0", false)]
    [InlineData("0.4.0", "0.4.0-rc.02", false)]
    public void StableVersionOrdering(string candidate, string installed, bool accepted) =>
        Assert.Equal(accepted, UpdateTrust.IsNewerStable(candidate, installed));

    [Fact]
    public async Task SignedManifestBindsReleaseAndExactBinary()
    {
        using var key = RSA.Create(3072);
        using var other = RSA.Create(3072);
        var publicKey = Convert.ToBase64String(key.ExportSubjectPublicKeyInfo());
        var payload = new byte[] { 1, 2, 3 };
        var digest = Convert.ToHexString(SHA256.HashData(payload));
        var json = Manifest(digest);
        var signature = Sign(key, json);
        var manifest = UpdateTrust.VerifyManifest(json, signature, publicKey, "0.3.0", "0.4.0");
        Assert.Throws<UpdateVerificationException>(() => UpdateTrust.VerifyManifest(json, signature, publicKey, "0.3.0", "0.5.0"));
        Assert.Throws<UpdateVerificationException>(() => UpdateTrust.VerifyManifest(json, signature, publicKey, "0.4.0"));
        Assert.Throws<UpdateVerificationException>(() => UpdateTrust.VerifyManifest(json, signature, Convert.ToBase64String(other.ExportSubjectPublicKeyInfo()), "0.3.0"));
        Assert.Throws<UpdateVerificationException>(() => UpdateTrust.VerifyManifest(Manifest(digest, asset: "other.exe"), signature, publicKey, "0.3.0"));
        var wrongRepo = Manifest(digest, repository: "fake/Profiled");
        Assert.Throws<UpdateVerificationException>(() => UpdateTrust.VerifyManifest(wrongRepo, Sign(key, wrongRepo), publicKey, "0.3.0"));
        var badDigest = Manifest(new string('x', 64));
        Assert.Throws<UpdateVerificationException>(() => UpdateTrust.VerifyManifest(badDigest, Sign(key, badDigest), publicKey, "0.3.0"));
        var duplicateKey = System.Text.Encoding.UTF8.GetBytes(System.Text.Encoding.UTF8.GetString(json)
            .Replace("\"schema\":1", "\"schema\":1,\"schema\":1", StringComparison.Ordinal));
        Assert.Throws<JsonException>(() => UpdateTrust.VerifyManifest(duplicateKey, Sign(key, duplicateKey), publicKey, "0.3.0"));

        using var scope = new TempDirectory();
        var file = Path.Combine(scope.Path, "download");
        await File.WriteAllBytesAsync(file, payload);
        await UpdateTrust.VerifyArtifactAsync(file, manifest);
        await File.WriteAllBytesAsync(file, [1, 2]);
        await Assert.ThrowsAsync<UpdateVerificationException>(() => UpdateTrust.VerifyArtifactAsync(file, manifest));
        await File.WriteAllBytesAsync(file, [1, 2, 4]);
        await Assert.ThrowsAsync<UpdateVerificationException>(() => UpdateTrust.VerifyArtifactAsync(file, manifest));
    }

    [Theory]
    [InlineData(false, null, "Idle", ModeState.WorkMode, true)]
    [InlineData(true, null, "Idle", ModeState.WorkMode, false)]
    [InlineData(false, "Studio", "Idle", ModeState.WorkMode, false)]
    [InlineData(false, null, "EnteringProfile", ModeState.WorkMode, false)]
    [InlineData(false, null, "Idle", ModeState.Unknown, false)]
    public void InstallationRequiresAnIdleDesktop(bool busy, string? profile, string session, ModeState state, bool allowed) =>
        Assert.Equal(allowed, DesktopUpdater.CanInstall(new AppStatus
        {
            State = state, IsBusy = busy, ActiveProfileName = profile, SessionState = session
        }));

    [Fact]
    public void AConfigurationTransitionBlocksInstallationEvenWhenTheSessionIsIdle() =>
        Assert.False(DesktopUpdater.CanInstall(new AppStatus
        {
            State = ModeState.WorkMode,
            SessionState = "Idle",
            TransientOperation = new TransientOperationState { Kind = TransientOperationKind.DisplayTransition }
        }));

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task ConfirmationKeepsUpdateAndFailureRestoresOriginal(bool confirmed)
    {
        using var scope = new TempDirectory();
        var installed = Path.Combine(scope.Path, "renamed Profiled.exe");
        var candidate = Path.Combine(scope.Path, "candidate.exe");
        var backup = Path.Combine(scope.Path, "backup.exe");
        await File.WriteAllTextAsync(installed, "original");
        await File.WriteAllTextAsync(candidate, "new");
        var applied = await UpdateInstaller.ReplaceAndConfirmAsync(installed, candidate, backup, async () =>
        {
            Assert.Equal("new", await File.ReadAllTextAsync(installed));
            Assert.Equal("original", await File.ReadAllTextAsync(backup));
            return confirmed;
        });
        Assert.Equal(confirmed, applied);
        Assert.Equal(confirmed ? "new" : "original", await File.ReadAllTextAsync(installed));
        Assert.Equal(confirmed, File.Exists(backup));
    }

    [Fact]
    public async Task MissingCandidateLeavesOriginalUntouched()
    {
        using var scope = new TempDirectory();
        var installed = Path.Combine(scope.Path, "Profiled.exe");
        var candidate = Path.Combine(scope.Path, "missing.exe");
        var backup = Path.Combine(scope.Path, "backup.exe");
        await File.WriteAllTextAsync(installed, "original");
        var applied = await UpdateInstaller.ReplaceAndConfirmAsync(installed, candidate, backup,
            () => throw new Xunit.Sdk.XunitException("A failed replacement must not start the candidate."));
        Assert.False(applied);
        Assert.Equal("original", await File.ReadAllTextAsync(installed));
    }

    [Fact]
    public async Task FailureLaunchingTheVerifiedFileRestoresOriginal()
    {
        using var scope = new TempDirectory();
        var installed = Path.Combine(scope.Path, "Profiled.exe");
        var candidate = Path.Combine(scope.Path, "candidate.exe");
        var backup = Path.Combine(scope.Path, "backup.exe");
        await File.WriteAllTextAsync(installed, "original");
        await File.WriteAllTextAsync(candidate, "new");

        var applied = await UpdateInstaller.ReplaceAndConfirmAsync(installed, candidate, backup,
            () => throw new System.ComponentModel.Win32Exception(193));

        Assert.False(applied);
        Assert.Equal("original", await File.ReadAllTextAsync(installed));
    }

    private static byte[] Manifest(string sha, string repository = UpdateTrust.Repository, string asset = UpdateTrust.Executable) =>
        JsonSerializer.SerializeToUtf8Bytes(new { schema = 1, repository, version = "0.4.0", asset, size = 3, sha256 = sha });

    private static byte[] Sign(RSA key, byte[] bytes) => key.SignData(bytes, HashAlgorithmName.SHA256, RSASignaturePadding.Pss);

    private sealed class TempDirectory : IDisposable
    {
        public string Path { get; } = Directory.CreateTempSubdirectory("Profiled-update-tests-").FullName;
        public void Dispose() => Directory.Delete(Path, recursive: true);
    }
}

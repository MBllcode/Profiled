using System.Diagnostics;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Text.Json;
using Microsoft.Extensions.Logging;
using Profiled.Core.Runtime;
using Profiled.Desktop.Bridge;

namespace Profiled.Desktop.Updates;

internal sealed record UpdateStatus(string Phase, string? Version = null, string? Notes = null, int Progress = 0, string? Error = null);

internal sealed class DesktopUpdater(IModeCommandService modes, ILogger logger, Func<bool> reserveInstall, Action releaseInstall, Action shutdown)
    : IDisposable
{
    private const string Latest = "https://api.github.com/repos/" + UpdateTrust.Repository + "/releases/latest";
    private const string Downloads = "https://github.com/" + UpdateTrust.Repository + "/releases/download/";
    private readonly CancellationTokenSource _stop = new();
    private readonly HttpClient _http = new(new HttpClientHandler { AllowAutoRedirect = false })
    {
        Timeout = Timeout.InfiniteTimeSpan
    };
    private readonly string _installed = AppAboutInfo.Read().Version;
    private string? _downloadDirectory;
    private int _busy;
    private UpdateStatus _status = new("idle");
    private Uri? _releaseBase;

    internal event EventHandler? Changed;
    internal UpdateStatus Status => Volatile.Read(ref _status);

    internal async Task RunAsync(bool delayFirst = false)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromHours(6));
        try
        {
            if (!delayFirst) await CheckAsync(manual: false);
            while (await timer.WaitForNextTickAsync(_stop.Token))
                await CheckAsync(manual: false);
        }
        catch (OperationCanceledException) when (_stop.IsCancellationRequested) { }
    }

    internal async Task<UpdateStatus> CheckAsync(bool manual)
    {
        if (!TryBegin()) return Status;
        var previous = Status;
        try
        {
            if (string.IsNullOrWhiteSpace(UpdateTrust.PublicKey) || !UpdateInstaller.IsPortable)
            {
                if (manual) Set(new("idle", Error: "unconfigured"));
                return Status;
            }
            if (previous.Phase == "installing") return previous;
            if (manual) Set(previous with { Phase = "checking", Error = null });
            using var timeout = TimeoutToken(TimeSpan.FromSeconds(25));
            using var response = await GetAsync(new Uri(Latest), timeout.Token);
            if (response.StatusCode == HttpStatusCode.NotFound)
            {
                if (previous.Phase == "ready") { Set(previous); return Status; }
                _releaseBase = null;
                Set(new("current"));
                return Status;
            }
            response.EnsureSuccessStatusCode();
            var bytes = await ReadLimitedAsync(response, 1024 * 1024, timeout.Token);
            using var data = JsonDocument.Parse(bytes);
            var release = data.RootElement;
            var tag = release.GetProperty("tag_name").GetString();
            if (release.GetProperty("draft").GetBoolean() || release.GetProperty("prerelease").GetBoolean() ||
                tag is null || !tag.StartsWith('v') || !UpdateTrust.IsNewerStable(tag[1..], _installed))
            {
                if (previous.Phase == "ready") { Set(previous); return Status; }
                _releaseBase = null;
                Set(new("current"));
                return Status;
            }

            var names = release.GetProperty("assets").EnumerateArray()
                .Select(asset => asset.GetProperty("name").GetString()).ToHashSet(StringComparer.Ordinal);
            var notes = release.GetProperty("body").GetString() ?? "";
            var signed = new[] { UpdateTrust.Executable, UpdateTrust.ManifestFile, UpdateTrust.SignatureFile }.All(names.Contains);
            if (!signed)
            {
                if (previous.Phase == "ready") { Set(previous); return Status; }
                _releaseBase = null;
                Set(new("idle", Error: manual ? "unsigned" : null));
                return Status;
            }
            var downloadBase = new Uri(Downloads + Uri.EscapeDataString(tag) + "/");
            var (json, signature) = await ReadMetadataAsync(downloadBase, timeout.Token);
            UpdateTrust.VerifyManifest(json, signature, UpdateTrust.PublicKey!, _installed, tag[1..]);
            if (previous.Phase == "ready" && !UpdateTrust.IsNewerStable(tag[1..], previous.Version!))
            {
                Set(previous with { Error = null });
                return Status;
            }
            UpdateInstaller.TryClean(_downloadDirectory);
            _downloadDirectory = null;
            _releaseBase = downloadBase;
            Set(new("available", tag[1..], notes[..Math.Min(notes.Length, 16000)]));
        }
        catch (Exception ex)
        {
            if (!_stop.IsCancellationRequested)
            {
                logger.LogDebug(ex, "Profiled update check failed.");
                Set(previous with { Error = manual ? ErrorCode(ex, "network") : previous.Error });
            }
        }
        finally { End(); }
        return Status;
    }

    internal async Task<UpdateStatus> DownloadAsync()
    {
        if (!TryBegin()) return Status;
        string? directory = null;
        var previous = Status;
        try
        {
            if (previous.Phase != "available" || _releaseBase is null || UpdateTrust.PublicKey is not { } key)
                return previous;

            Set(previous with { Phase = "downloading", Progress = 0, Error = null });
            using var timeout = TimeoutToken(TimeSpan.FromMinutes(12));
            var (json, signature) = await ReadMetadataAsync(_releaseBase, timeout.Token);
            var manifest = UpdateTrust.VerifyManifest(json, signature, key, _installed, previous.Version);

            directory = Directory.CreateTempSubdirectory("Profiled-update-").FullName;
            await File.WriteAllBytesAsync(Path.Combine(directory, UpdateTrust.ManifestFile), json, timeout.Token);
            await File.WriteAllBytesAsync(Path.Combine(directory, UpdateTrust.SignatureFile), signature, timeout.Token);
            using var response = await GetAsync(new Uri(_releaseBase, UpdateTrust.Executable), timeout.Token);
            response.EnsureSuccessStatusCode();
            if (response.Content.Headers.ContentLength is long size && size != manifest.Size) throw new UpdateVerificationException();

            var path = Path.Combine(directory, UpdateTrust.Executable);
            await using (var output = new FileStream(path, FileMode.CreateNew, FileAccess.Write, FileShare.None, 65536, useAsync: true))
            await using (var input = await response.Content.ReadAsStreamAsync(timeout.Token))
            {
                var buffer = new byte[65536];
                long total = 0;
                var progress = 0;
                int read;
                while ((read = await input.ReadAsync(buffer, timeout.Token)) != 0)
                {
                    total += read;
                    if (total > manifest.Size) throw new UpdateVerificationException();
                    await output.WriteAsync(buffer.AsMemory(0, read), timeout.Token);
                    var next = (int)(total * 100 / manifest.Size);
                    if (next == progress) continue;
                    progress = next;
                    Set(Status with { Progress = progress });
                }
            }
            await UpdateTrust.VerifyArtifactAsync(path, manifest, timeout.Token);
            _downloadDirectory = directory;
            directory = null;
            Set(previous with { Phase = "ready", Progress = 100, Error = null });
        }
        catch (Exception ex)
        {
            if (!_stop.IsCancellationRequested)
            {
                logger.LogWarning(ex, "Profiled update download failed.");
                Set(previous with { Error = ErrorCode(ex, "network") });
            }
        }
        finally
        {
            UpdateInstaller.TryClean(directory);
            End();
        }
        return Status;
    }

    internal async Task<UpdateStatus> InstallAsync()
    {
        if (!TryBegin()) return Status;
        var previous = Status;
        var reserved = false;
        var handedOff = false;
        try
        {
            if (previous.Phase != "ready" || _downloadDirectory is null) return previous;

            reserved = reserveInstall();
            if (reserved) Set(previous with { Phase = "installing", Error = null });
            if (!reserved || !CanInstall(await modes.GetStatusAsync(_stop.Token)))
            {
                Set(previous with { Error = "blocked" });
                return Status;
            }

            await UpdateInstaller.PrepareAsync(_downloadDirectory, _stop.Token);
            handedOff = true;
            shutdown();
        }
        catch (Exception ex)
        {
            logger.LogWarning(ex, "Profiled update handoff failed.");
            Set(previous with { Error = ErrorCode(ex, "installFailed") });
        }
        finally
        {
            if (!handedOff && reserved) releaseInstall();
            End();
        }
        return Status;
    }

    internal void ReportRecoveryFailure() => Set(new("idle", Error: "rolledBack"));

    internal static bool CanInstall(AppStatus status) =>
        !status.IsBusy && !status.TransientOperation.IsActive && status.ActiveProfileName is null &&
        status.SessionState == "Idle" && status.State == ModeState.WorkMode;

    private static string ErrorCode(Exception exception, string fallback) => exception switch
    {
        UpdateVerificationException or System.Security.Cryptography.CryptographicException or JsonException or FormatException => "verification",
        UnauthorizedAccessException or System.ComponentModel.Win32Exception { NativeErrorCode: 5 } => "permissions",
        _ => fallback
    };

    private void Set(UpdateStatus status)
    {
        Volatile.Write(ref _status, status);
        Changed?.Invoke(this, EventArgs.Empty);
    }

    private bool TryBegin() => Interlocked.CompareExchange(ref _busy, 1, 0) == 0;
    private void End() => Interlocked.Exchange(ref _busy, 0);

    private CancellationTokenSource TimeoutToken(TimeSpan duration)
    {
        var token = CancellationTokenSource.CreateLinkedTokenSource(_stop.Token);
        token.CancelAfter(duration);
        return token;
    }

    private async Task<HttpResponseMessage> GetAsync(Uri uri, CancellationToken cancellationToken)
    {
        for (var i = 0; i < 4; i++)
        {
            if (uri.Scheme != Uri.UriSchemeHttps || !uri.IsDefaultPort || uri.UserInfo.Length != 0 ||
                uri.Host is not ("api.github.com" or "github.com" or "release-assets.githubusercontent.com" or "objects.githubusercontent.com"))
                throw new UpdateVerificationException();

            using var request = new HttpRequestMessage(HttpMethod.Get, uri);
            request.Headers.UserAgent.ParseAdd("Profiled/" + _installed);
            request.Headers.Accept.ParseAdd(uri.Host == "api.github.com" ? "application/vnd.github+json" : "application/octet-stream");
            var response = await _http.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, cancellationToken);
            if ((int)response.StatusCode is not (301 or 302 or 303 or 307 or 308)) return response;
            var location = response.Headers.Location;
            response.Dispose();
            if (location is null) throw new HttpRequestException("GitHub returned a redirect without a location.");
            uri = new Uri(uri, location);
        }
        throw new HttpRequestException("Too many GitHub redirects.");
    }

    private async Task<(byte[] Manifest, byte[] Signature)> ReadMetadataAsync(Uri downloadBase, CancellationToken cancellationToken)
    {
        using var meta = await GetAsync(new Uri(downloadBase, UpdateTrust.ManifestFile), cancellationToken);
        meta.EnsureSuccessStatusCode();
        var manifest = await ReadLimitedAsync(meta, UpdateTrust.MaximumManifestSize, cancellationToken);
        using var sig = await GetAsync(new Uri(downloadBase, UpdateTrust.SignatureFile), cancellationToken);
        sig.EnsureSuccessStatusCode();
        return (manifest, await ReadLimitedAsync(sig, UpdateTrust.MaximumSignatureSize, cancellationToken));
    }

    private static async Task<byte[]> ReadLimitedAsync(HttpResponseMessage response, int limit, CancellationToken cancellationToken)
    {
        await using var input = await response.Content.ReadAsStreamAsync(cancellationToken);
        var buffer = new byte[limit + 1];
        var count = await input.ReadAtLeastAsync(buffer.AsMemory(), buffer.Length, false, cancellationToken);
        if (count > limit) throw new UpdateVerificationException();
        return buffer[..count];
    }

    public void Dispose()
    {
        _stop.Cancel();
        _http.Dispose();
        UpdateInstaller.TryClean(_downloadDirectory);
    }
}

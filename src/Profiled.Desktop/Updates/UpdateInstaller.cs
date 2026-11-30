using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Security.Cryptography;
using Profiled.Desktop.Bridge;

namespace Profiled.Desktop.Updates;

internal static class UpdateInstaller
{
    private const string Prefix = ".profiled-update-";
    private const string Worker = "Profiled-update-worker.exe";
    private const string Candidate = "candidate.exe";
    private const string Backup = "original.exe";
    private const string Completed = "completed";
    private const string Guard = @"Local\Profiled.Update.InProgress";

    internal static bool IsPortable => OperatingSystem.IsWindows() &&
        typeof(UpdateInstaller).Assembly.GetCustomAttributes<AssemblyMetadataAttribute>()
            .Any(attribute => attribute.Key == "PortableUpdateHost" && attribute.Value == "true") &&
        string.Equals(Path.GetExtension(Environment.ProcessPath), ".exe", StringComparison.OrdinalIgnoreCase);

    internal static bool InProgress => TryOpen(Guard, out var handle) && Close(handle);

    internal static async Task PrepareAsync(string download, CancellationToken cancellationToken)
    {
        var target = Environment.ProcessPath ?? throw new IOException("The running executable path is unavailable.");
        var token = Guid.NewGuid().ToString("N");
        var stage = StagePath(target, token);
        var workerPath = Path.Combine(stage, Worker);
        var committed = false;

        using var guard = new EventWaitHandle(false, EventResetMode.ManualReset, Guard, out var created);
        if (!created) throw new IOException("Another update is installing.");
        using var accepted = NewSignal(token, "accepted");
        using var authorized = NewSignal(token, "authorized");
        using var ready = NewSignal(token, "ready");
        Process? worker = null;
        try
        {
            RejectReparsePoint(target);
            Directory.CreateDirectory(stage);
            RejectReparsePoint(stage);
            await Task.Run(() =>
            {
                File.Copy(target, workerPath);
                File.Copy(Path.Combine(download, UpdateTrust.Executable), Path.Combine(stage, Candidate));
                foreach (var asset in new[] { UpdateTrust.ManifestFile, UpdateTrust.SignatureFile })
                    File.Copy(Path.Combine(download, asset), Path.Combine(stage, asset));
            }, cancellationToken);

            worker = Start(workerPath, "--update", Environment.ProcessId.ToString(), Path.GetFileName(target));
            var acceptedIndex = await Task.Run(() => WaitHandle.WaitAny(
                [accepted, cancellationToken.WaitHandle], TimeSpan.FromSeconds(25)));
            if (acceptedIndex != 0 || worker.HasExited) throw new IOException("The update worker did not validate the package.");
            authorized.Set();
            committed = true;
        }
        finally
        {
            if (!committed && worker is not null)
            {
                if (!worker.HasExited) worker.Kill();
                await worker.WaitForExitAsync();
            }
            worker?.Dispose();
            if (!committed) TryClean(stage);
        }
    }

    internal static async Task RunWorkerAsync(string[] args)
    {
        if (!IsPortable || args is not ["--update", var parentId, var filename] ||
            !int.TryParse(parentId, out var pid) || pid <= 0 ||
            filename != Path.GetFileName(filename) || !Path.GetExtension(filename).Equals(".exe", StringComparison.OrdinalIgnoreCase) ||
            UpdateTrust.PublicKey is not { } key) return;

        var self = Environment.ProcessPath!;
        var stage = Path.GetDirectoryName(self)!;
        var directory = Path.GetDirectoryName(stage);
        var stageName = Path.GetFileName(stage);
        if (directory is null || !Path.GetFileName(self).Equals(Worker, StringComparison.OrdinalIgnoreCase) ||
            !stageName.StartsWith(Prefix, StringComparison.Ordinal) ||
            !Guid.TryParseExact(stageName[Prefix.Length..], "N", out var tokenGuid)) return;

        var token = tokenGuid.ToString("N");
        if (!TryOpen(Guard, out var guard)) return;
        using (guard)
        {
            using var accepted = EventWaitHandle.OpenExisting(SignalName(token, "accepted"));
            using var authorized = EventWaitHandle.OpenExisting(SignalName(token, "authorized"));
            using var ready = EventWaitHandle.OpenExisting(SignalName(token, "ready"));
            using var original = Process.GetProcessById(pid);
            var target = Path.Combine(directory, filename);
            if (!string.Equals(original.MainModule?.FileName, target, StringComparison.OrdinalIgnoreCase)) return;

            RejectReparsePoint(stage);
            RejectReparsePoint(target);
            var manifestPath = Path.Combine(stage, UpdateTrust.ManifestFile);
            var signaturePath = Path.Combine(stage, UpdateTrust.SignatureFile);
            var candidate = Path.Combine(stage, Candidate);
            foreach (var path in new[] { manifestPath, signaturePath, candidate }) RejectReparsePoint(path);
            if (new FileInfo(manifestPath).Length > UpdateTrust.MaximumManifestSize ||
                new FileInfo(signaturePath).Length > UpdateTrust.MaximumSignatureSize) return;
            var manifest = UpdateTrust.VerifyManifest(await File.ReadAllBytesAsync(manifestPath),
                await File.ReadAllBytesAsync(signaturePath), key, AppAboutInfo.Read().Version);
            await UpdateTrust.VerifyArtifactAsync(candidate, manifest);
            var productVersion = FileVersionInfo.GetVersionInfo(candidate).ProductVersion?.Split('+', 2)[0];
            if (productVersion != manifest.Version) throw new UpdateVerificationException();
            await using (var expected = File.OpenRead(target))
            await using (var worker = File.OpenRead(self))
            {
                var expectedHash = await SHA256.HashDataAsync(expected);
                var workerHash = await SHA256.HashDataAsync(worker);
                if (!CryptographicOperations.FixedTimeEquals(expectedHash, workerHash))
                    return;
            }

            accepted.Set();
            if (!authorized.WaitOne(TimeSpan.FromSeconds(10)) || !original.WaitForExit(45000)) return;
            var backup = Path.Combine(stage, Backup);
            var verified = false;
            try
            {
                await UpdateTrust.VerifyArtifactAsync(candidate, manifest);
                verified = true;
            }
            catch (Exception ex) when (ex is UpdateVerificationException or IOException or UnauthorizedAccessException)
            {
                // The original executable is still installed.
            }
            var applied = verified && await ReplaceAndConfirmAsync(target, candidate, backup, async () =>
            {
                using var next = Start(target, "--update-start", token, Environment.ProcessId.ToString());
                var acknowledged = false;
                try
                {
                    acknowledged = await Task.Run(() =>
                    {
                        var until = Stopwatch.StartNew();
                        while (until.Elapsed < TimeSpan.FromSeconds(60) && !next.HasExited)
                        {
                            if (ready.WaitOne(TimeSpan.FromMilliseconds(250))) return !next.HasExited;
                        }
                        return false;
                    });
                    return acknowledged;
                }
                finally
                {
                    if (!acknowledged && !next.HasExited)
                    {
                        next.Kill();
                        await next.WaitForExitAsync();
                    }
                }
            });

            try { File.WriteAllText(Path.Combine(stage, Completed), string.Empty); }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException) { }
            if (!applied)
            {
                ready.Reset();
                using var restored = Start(target, "--update-start", token, Environment.ProcessId.ToString(), "recovered");
                // Keep the guard open until the restored copy has claimed the normal instance mutex.
                ready.WaitOne(TimeSpan.FromSeconds(60));
            }
        }
    }

    internal static async Task<bool> ReplaceAndConfirmAsync(string target, string candidate, string backup, Func<Task<bool>> confirm)
    {
        try
        {
            File.Replace(candidate, target, backup);
            if (await confirm()) return true;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or System.ComponentModel.Win32Exception or InvalidOperationException)
        {
            // Restore the last working executable below.
        }

        if (File.Exists(backup))
        {
            if (File.Exists(target)) File.Replace(backup, target, null);
            else File.Move(backup, target);
        }
        return false;
    }

    internal static StartupTicket? ReadStartup(string[] args)
    {
        if (args.Length is not (3 or 4) || args[0] != "--update-start" ||
            !Guid.TryParseExact(args[1], "N", out var token) ||
            !int.TryParse(args[2], out var workerId) || workerId <= 0 ||
            (args.Length == 4 && args[3] != "recovered") || !InProgress ||
            !TryOpen(SignalName(args[1], "ready"), out var signal))
            return null;

        var stage = StagePath(Environment.ProcessPath!, token.ToString("N"));
        return new StartupTicket(signal!, stage, workerId, args.Length == 4);
    }

    internal sealed class StartupTicket(EventWaitHandle signal, string stage, int workerId, bool recovered) : IDisposable
    {
        internal bool Recovered => recovered;

        internal void Confirm()
        {
            signal.Set();
            _ = Task.Run(async () =>
            {
                try
                {
                    using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(75));
                    using var process = Process.GetProcessById(workerId);
                    if (string.Equals(process.MainModule?.FileName, Path.Combine(stage, Worker), StringComparison.OrdinalIgnoreCase))
                        await process.WaitForExitAsync(timeout.Token);
                }
                catch (ArgumentException) { } // The worker already exited.
                catch (Exception) { return; }
                if (File.Exists(Path.Combine(stage, Completed))) TryClean(stage);
            });
        }

        public void Dispose() => signal.Dispose();
    }

    private static bool Close(EventWaitHandle? handle) { handle?.Dispose(); return true; }

    private static bool TryOpen(string name, out EventWaitHandle? handle)
    {
        try { return EventWaitHandle.TryOpenExisting(name, out handle); }
        catch (WaitHandleCannotBeOpenedException) { handle = null; return false; }
    }

    private static string StagePath(string target, string token) => Path.Combine(Path.GetDirectoryName(target)!, Prefix + token);
    private static string SignalName(string token, string suffix) => $@"Local\Profiled.Update.{token}.{suffix}";
    private static EventWaitHandle NewSignal(string token, string suffix) => new(false, EventResetMode.ManualReset, SignalName(token, suffix));

    private static Process Start(string path, params string[] args)
    {
        var start = new ProcessStartInfo(path) { UseShellExecute = false, WorkingDirectory = Path.GetDirectoryName(path)! };
        foreach (var arg in args) start.ArgumentList.Add(arg);
        return Process.Start(start) ?? throw new IOException("Profiled could not start.");
    }

    private static void RejectReparsePoint(string path)
    {
        if ((File.GetAttributes(path) & FileAttributes.ReparsePoint) != 0)
            throw new IOException("The update path must not be a symbolic link or reparse point.");
    }

    internal static void TryClean(string? directory)
    {
        if (directory is null || !Directory.Exists(directory)) return;
        try
        {
            RejectReparsePoint(directory);
            Directory.Delete(directory, recursive: true);
        }
        catch (IOException) { }
        catch (UnauthorizedAccessException) { }
    }
}

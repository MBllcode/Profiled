using System.ComponentModel;
using System.Diagnostics;
using Microsoft.Extensions.Logging;

namespace GameShell.Windows.Desktop;

internal sealed class SessionApplicationProcesses(ILogger logger)
{
    private readonly Dictionary<int, (DateTime StartedAtUtc, string ExecutablePath, IntPtr Window)> _startedProcesses = [];
    private readonly Lock _closeLock = new();
    private readonly Dictionary<CancellationTokenSource, string> _closeRequests = [];

    internal void CancelPendingCloseFor(string executablePath)
    {
        lock (_closeLock)
        {
            var requests = _closeRequests
                .Where(entry => string.Equals(entry.Value, executablePath, StringComparison.OrdinalIgnoreCase))
                .Select(entry => entry.Key)
                .ToArray();
            foreach (var request in requests) request.Cancel();
        }
    }

    private static bool IsRekordbox(string executablePath) =>
        Path.GetFileName(executablePath).Equals("rekordbox.exe", StringComparison.OrdinalIgnoreCase);

    internal static HashSet<int> CaptureExistingProcesses(string executablePath)
    {
        var ids = new HashSet<int>();
        CaptureExecutable(executablePath);
        if (PlayniteSessionApplication.GetAlternateExecutable(executablePath) is { } alternate)
        {
            CaptureExecutable(alternate);
        }

        return ids;

        void CaptureExecutable(string path)
        {
            foreach (var process in Process.GetProcessesByName(Path.GetFileNameWithoutExtension(path)))
            {
                using (process) ids.Add(process.Id);
            }
        }
    }

    internal bool Track(Process process, string executablePath, IReadOnlySet<int> existingProcessIds, IntPtr window = default)
    {
        if (!Path.IsPathFullyQualified(executablePath)
            || process.Id == Environment.ProcessId
            || existingProcessIds.Contains(process.Id)
            || Path.GetFileNameWithoutExtension(executablePath).Equals("explorer", StringComparison.OrdinalIgnoreCase)
            || Path.GetFileNameWithoutExtension(executablePath).Equals("ApplicationFrameHost", StringComparison.OrdinalIgnoreCase))
        {
            return false;
        }

        try
        {
            _startedProcesses[process.Id] = (process.StartTime.ToUniversalTime(), executablePath, window);
            return true;
        }
        catch (Exception exception) when (exception is InvalidOperationException or Win32Exception)
        {
            logger.LogDebug(exception, "Could not verify ownership of session application PID={ProcessId}.", process.Id);
            return false;
        }
    }

    internal void EndSession(bool closeApplications, CancellationToken cancellationToken, Func<Process, IntPtr, bool>? requestClose = null)
    {
        if (!closeApplications)
        {
            _startedProcesses.Clear();
            return;
        }

        // Let the app handle WM_CLOSE, including prompts to save unsaved files.
        foreach (var (processId, started) in _startedProcesses.ToArray())
        {
            cancellationToken.ThrowIfCancellationRequested();
            try
            {
                using var process = Process.GetProcessById(processId);
                if (process.StartTime.ToUniversalTime() == started.StartedAtUtc
                    && string.Equals(process.MainModule?.FileName, started.ExecutablePath, StringComparison.OrdinalIgnoreCase))
                {
                    if (requestClose is null)
                    {
                        _ = CloseApplicationWhenReadyAsync(processId, started.StartedAtUtc, started.ExecutablePath, started.Window);
                    }
                    else
                    {
                        requestClose(process, started.Window);
                    }
                }
            }
            catch (Exception exception) when (exception is ArgumentException or InvalidOperationException or Win32Exception)
            {
                logger.LogDebug(exception, "Could not close session application PID={ProcessId}.", processId);
            }

            _startedProcesses.Remove(processId);
        }
    }

    private async Task CloseApplicationWhenReadyAsync(int processId, DateTime startedAtUtc, string executablePath, IntPtr window)
    {
        using var request = new CancellationTokenSource();
        var requestToken = request.Token;
        var application = Path.GetFileName(executablePath);
        lock (_closeLock) _closeRequests.Add(request, executablePath);

        try
        {
            using var process = Process.GetProcessById(processId);
            if (process.StartTime.ToUniversalTime() != startedAtUtc) return;

            var elapsed = Stopwatch.StartNew();
            var isRekordbox = IsRekordbox(executablePath);
            Task<bool> CheckForUpdateOfferAsync() =>
                Task.Run(() => RekordboxUpdateOffer.TryDismiss(processId, startedAtUtc, executablePath, requestToken, logger));

            bool TryClose()
            {
                lock (_closeLock)
                {
                    if (request.IsCancellationRequested || process.HasExited) return false;
                    return isRekordbox
                        ? WindowsWindowManagementService.RequestRekordboxClose(process, () => !request.IsCancellationRequested)
                        : WindowsWindowManagementService.RequestSessionApplicationClose(process, ref window);
                }
            }

            var offerCheck = isRekordbox ? CheckForUpdateOfferAsync() : Task.FromResult(false);
            var sent = PlayniteSessionApplication.TryShutdown(process, executablePath) || TryClose();
            var exited = process.WaitForExitAsync(request.Token);
            var waitedForWindow = !sent;
            if (!sent)
            {
                logger.LogInformation("Session application awaiting a closable window. App={Application} PID={ProcessId}.",
                    application, processId);
                using var watching = CancellationTokenSource.CreateLinkedTokenSource(request.Token);
                var windowReady = ApplicationWindowEvents.WhenReadyAsync(processId, TryClose, watching.Token);
                if (await Task.WhenAny(windowReady, exited).ConfigureAwait(false) == exited)
                    watching.Cancel();
                sent = await windowReady.ConfigureAwait(false);
            }

            if (!sent)
            {
                if (exited.IsCompleted) await exited.ConfigureAwait(false);
                return;
            }
            logger.LogInformation("Session application close requested. App={Application} PID={ProcessId} WindowWaitMs={WindowWaitMs}.",
                application, processId, elapsed.ElapsedMilliseconds);
            if (isRekordbox && waitedForWindow && !await offerCheck.ConfigureAwait(false))
                offerCheck = CheckForUpdateOfferAsync();
            await exited.ConfigureAwait(false);
            logger.LogInformation("Session application exited after close request. App={Application} PID={ProcessId}.", application, processId);
            await offerCheck.ConfigureAwait(false);
        }
        catch (ArgumentException)
        {
            logger.LogInformation("Session application was no longer running. App={Application} PID={ProcessId}.", application, processId);
        }
        catch (OperationCanceledException) when (request.IsCancellationRequested) { }
        catch (Exception exception) when (exception is InvalidOperationException or Win32Exception)
        {
            logger.LogWarning(exception, "Could not close session application or observe its exit. App={Application} PID={ProcessId}.",
                application, processId);
        }
        finally
        {
            lock (_closeLock) _closeRequests.Remove(request);
            request.Cancel();
        }
    }
}

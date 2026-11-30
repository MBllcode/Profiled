using System.ComponentModel;
using System.Runtime.InteropServices;

namespace GameShell.Windows.Desktop;

internal static class ApplicationWindowEvents
{
    private const uint SystemForeground = 0x0003;
    private const uint SystemDialogEnd = 0x0011;
    private const uint ObjectDestroy = 0x8001;
    private const uint ObjectShow = 0x8002;
    private const uint ObjectHide = 0x8003;
    private const uint ObjectFocus = 0x8005;
    private const uint ObjectStateChange = 0x800A;
    private const uint ObjectNameChange = 0x800C;
    private const uint ObjectUncloaked = 0x8018;
    private const uint WindowChanged = 0x8000;
    private const uint Quit = 0x0012;

    internal static Task<bool> WhenReadyAsync(int processId, Func<bool> tryClose, CancellationToken cancellationToken)
    {
        var completed = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
        var thread = new Thread(() =>
        {
            try { completed.SetResult(Watch(processId, tryClose, cancellationToken)); }
            catch (Exception exception) { completed.SetException(exception); }
        })
        {
            IsBackground = true,
            Name = "Profiled application window events"
        };
        thread.Start();
        return completed.Task;
    }

    private static bool Watch(int processId, Func<bool> tryClose, CancellationToken cancellationToken)
    {
        var threadId = GetCurrentThreadId();
        // Create the queue before another thread can post the cancellation message.
        PeekMessage(out _, IntPtr.Zero, 0, 0, 0);
        using var cancellation = cancellationToken.Register(() => PostThreadMessage(threadId, Quit, IntPtr.Zero, IntPtr.Zero));
        if (cancellationToken.IsCancellationRequested) return false;

        var pending = false;
        WinEventProc onWindowEvent = (_, eventId, window, objectId, childId, _, _) =>
        {
            if (!pending && window != IntPtr.Zero
                && (eventId is SystemForeground or SystemDialogEnd or ObjectFocus
                    || (objectId is 0 or -4 && childId == 0
                        && eventId is ObjectDestroy or ObjectShow or ObjectHide or ObjectStateChange or ObjectNameChange or ObjectUncloaked)))
            {
                // Do the window lookup in the message loop, outside the native callback.
                pending = PostThreadMessage(threadId, WindowChanged, IntPtr.Zero, IntPtr.Zero);
            }
        };
        var hook = SetWinEventHook(SystemForeground, ObjectUncloaked, IntPtr.Zero, onWindowEvent, (uint)processId, 0, 0);
        if (hook == IntPtr.Zero) throw new Win32Exception(Marshal.GetLastWin32Error());

        try
        {
            // Cover a window that became ready before the hook was installed.
            if (tryClose()) return true;
            while (!cancellationToken.IsCancellationRequested)
            {
                var result = GetMessage(out var message, IntPtr.Zero, 0, 0);
                if (result == -1) throw new Win32Exception(Marshal.GetLastWin32Error());
                if (result == 0) return false;
                if (message.Id != WindowChanged)
                {
                    DispatchMessage(in message);
                    continue;
                }

                pending = false;
                if (tryClose()) return true;
            }

            return false;
        }
        finally
        {
            UnhookWinEvent(hook);
            GC.KeepAlive(onWindowEvent);
        }
    }

    private delegate void WinEventProc(IntPtr hook, uint eventId, IntPtr window, int objectId, int childId, uint threadId, uint timestamp);

    [StructLayout(LayoutKind.Sequential)]
    private struct Message
    {
        public IntPtr Window;
        public uint Id;
        public UIntPtr WParam;
        public IntPtr LParam;
        public uint Time;
        public int X, Y;
        public uint Private;
    }

    [DllImport("kernel32.dll")]
    private static extern uint GetCurrentThreadId();

    [DllImport("user32.dll", SetLastError = true)]
    private static extern IntPtr SetWinEventHook(uint eventMin, uint eventMax, IntPtr module,
        WinEventProc callback, uint processId, uint threadId, uint flags);

    [DllImport("user32.dll")]
    private static extern bool UnhookWinEvent(IntPtr hook);

    [DllImport("user32.dll", EntryPoint = "PeekMessageW")]
    private static extern bool PeekMessage(out Message message, IntPtr window, uint first, uint last, uint operation);

    [DllImport("user32.dll", SetLastError = true, EntryPoint = "GetMessageW")]
    private static extern int GetMessage(out Message message, IntPtr window, uint first, uint last);

    [DllImport("user32.dll", EntryPoint = "PostThreadMessageW")]
    private static extern bool PostThreadMessage(uint threadId, uint message, IntPtr wParam, IntPtr lParam);

    [DllImport("user32.dll", EntryPoint = "DispatchMessageW")]
    private static extern IntPtr DispatchMessage(in Message message);
}

using System;
using System.Globalization;
using System.Runtime.InteropServices;
using System.Threading;

internal static class WindowState
{
    private const uint ForegroundEvent = 0x0003;
    private const uint DestroyEvent = 0x8001;

    private delegate void WinEventCallback(IntPtr hook, uint eventId, IntPtr window,
        int objectId, int childId, uint thread, uint time);

    [StructLayout(LayoutKind.Sequential)]
    private struct Message
    {
        public IntPtr Window;
        public uint Id;
        public UIntPtr WParam;
        public IntPtr LParam;
        public uint Time;
        public int X;
        public int Y;
        public uint Private;
    }

    [DllImport("user32.dll")]
    private static extern bool IsWindow(IntPtr window);

    [DllImport("user32.dll")]
    private static extern bool IsWindowVisible(IntPtr window);

    [DllImport("user32.dll")]
    private static extern bool IsIconic(IntPtr window);

    [DllImport("user32.dll")]
    internal static extern IntPtr GetForegroundWindow();

    [DllImport("user32.dll")]
    private static extern uint GetWindowThreadProcessId(IntPtr window, out uint processId);

    [DllImport("user32.dll")]
    private static extern IntPtr SetWinEventHook(uint min, uint max, IntPtr module,
        WinEventCallback callback, uint process, uint thread, uint flags);

    [DllImport("user32.dll")]
    private static extern bool UnhookWinEvent(IntPtr hook);

    [DllImport("user32.dll", EntryPoint = "GetMessageW")]
    private static extern int GetMessage(out Message message, IntPtr window, uint min, uint max);

    [DllImport("user32.dll")]
    private static extern void PostQuitMessage(int exitCode);

    [DllImport("user32.dll", EntryPoint = "PeekMessageW")]
    private static extern bool PeekMessage(out Message message, IntPtr window, uint min, uint max, uint remove);

    [DllImport("user32.dll", EntryPoint = "PostThreadMessageW")]
    private static extern bool PostThreadMessage(uint thread, uint message, UIntPtr wParam, IntPtr lParam);

    [DllImport("kernel32.dll")]
    private static extern uint GetCurrentThreadId();

    private static void Main(string[] args)
    {
        bool watch = args.Length == 2 && args[0] == "--watch";
        long handle;
        if ((!watch && args.Length != 1) ||
            !long.TryParse(args[watch ? 1 : 0], NumberStyles.Integer,
                CultureInfo.InvariantCulture, out handle))
        {
            Console.WriteLine("unavailable");
            return;
        }

        var window = new IntPtr(handle);
        uint process;
        uint thread;
        string state = CheckWindow(window, out process, out thread);
        if (state != "ready")
        {
            Console.WriteLine(state);
            return;
        }

        if (watch)
        {
            Watch(window, process, thread);
            return;
        }

        Console.WriteLine("ready:{0}:{1}:{2}", process, thread,
            GetForegroundWindow() == window ? "foreground" : "background");
    }

    internal static string CheckWindow(IntPtr window, out uint process, out uint thread)
    {
        process = 0;
        thread = 0;
        if (!IsWindow(window)) return "closed";
        if (IsIconic(window)) return "minimized";
        if (!IsWindowVisible(window)) return "unavailable";
        thread = GetWindowThreadProcessId(window, out process);
        return thread == 0 || process == 0 ? "closed" : "ready";
    }

    private static void WriteFocus(bool foreground)
    {
        Console.WriteLine(foreground ? "foreground" : "background");
        Console.Out.Flush();
    }

    private static void Watch(IntPtr target, uint process, uint thread)
    {
        WinEventCallback callback = delegate(IntPtr hook, uint eventId, IntPtr window,
            int objectId, int childId, uint eventThread, uint time)
        {
            if (eventId == ForegroundEvent)
            {
                WriteFocus(window == target);
            }
            else if (window == target && objectId == 0 && childId == 0)
            {
                Console.WriteLine("closed");
                Console.Out.Flush();
                PostQuitMessage(0);
            }
        };

        const uint outOfContext = 0;
        IntPtr foreground = SetWinEventHook(ForegroundEvent, ForegroundEvent,
            IntPtr.Zero, callback, 0, 0, outOfContext);
        IntPtr destroyed = SetWinEventHook(DestroyEvent, DestroyEvent,
            IntPtr.Zero, callback, process, 0, outOfContext);
        try
        {
            if (foreground == IntPtr.Zero || destroyed == IntPtr.Zero)
            {
                Console.WriteLine("unavailable");
                return;
            }

            uint currentProcess;
            if (GetWindowThreadProcessId(target, out currentProcess) != thread || currentProcess != process)
            {
                Console.WriteLine("closed");
                return;
            }

            Message message;
            PeekMessage(out message, IntPtr.Zero, 0, 0, 0);
            uint watcherThread = GetCurrentThreadId();
            var parent = new Thread(delegate()
            {
                Console.Read();
                PostThreadMessage(watcherThread, 0x0012, UIntPtr.Zero, IntPtr.Zero);
            });
            parent.IsBackground = true;
            parent.Start();

            WriteFocus(GetForegroundWindow() == target);
            while (GetMessage(out message, IntPtr.Zero, 0, 0) > 0) { }
        }
        finally
        {
            if (foreground != IntPtr.Zero) UnhookWinEvent(foreground);
            if (destroyed != IntPtr.Zero) UnhookWinEvent(destroyed);
            GC.KeepAlive(callback);
        }
    }
}

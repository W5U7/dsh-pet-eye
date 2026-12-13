using System;
using System.Globalization;
using System.Runtime.InteropServices;
using System.Threading;

internal static class WindowState
{
    private const uint ForegroundEvent = 0x0003;
    private const uint DestroyEvent = 0x8001;
    private const uint TimerMessage = 0x0113;
    private const uint CheckMessage = 0x8001;
    private const uint WindowCheckIntervalMs = 1000;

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
    private static extern UIntPtr SetTimer(IntPtr window, UIntPtr id, uint interval, IntPtr callback);

    [DllImport("user32.dll")]
    private static extern bool KillTimer(IntPtr window, UIntPtr id);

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
        if (args.Length == 1 && args[0] == "--follow")
        {
            Watch(IntPtr.Zero, 0, 0);
            return;
        }

        bool watch = args.Length == 3 && args[0] == "--watch";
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
        if (state == "closed")
        {
            Console.WriteLine(state);
            return;
        }

        if (watch)
        {
            string owner = string.Format(CultureInfo.InvariantCulture, "{0}:{1}", process, thread);
            if (args[2] != owner)
            {
                Console.WriteLine("closed");
                return;
            }
            Watch(window, process, thread);
            return;
        }

        Console.WriteLine("{0}:{1}:{2}:{3}", state, process, thread,
            state == "ready" && GetForegroundWindow() == window ? "foreground" : "background");
    }

    internal static string CheckWindow(IntPtr window, out uint process, out uint thread)
    {
        process = 0;
        thread = 0;
        if (!IsWindow(window)) return "closed";
        thread = GetWindowThreadProcessId(window, out process);
        if (thread == 0 || process == 0) return "closed";
        if (IsIconic(window)) return "minimized";
        return IsWindowVisible(window) ? "ready" : "unavailable";
    }

    private static void WriteFocus(bool foreground)
    {
        Console.WriteLine(foreground ? "foreground" : "background");
        Console.Out.Flush();
    }

    private static bool HasWindowOwner(IntPtr window, uint process, uint thread)
    {
        uint currentProcess;
        return GetWindowThreadProcessId(window, out currentProcess) == thread && currentProcess == process;
    }

    // Only the foreground handle and owner go over the pipe. Do not log titles or executable names.
    private static string ActiveIdentity()
    {
        IntPtr window = GetForegroundWindow();
        uint process, thread;
        if (window == IntPtr.Zero || CheckWindow(window, out process, out thread) != "ready")
            return "none";
        try
        {
            using (var app = System.Diagnostics.Process.GetProcessById((int)process))
            {
                switch (app.ProcessName.ToLowerInvariant())
                {
                    case "deepseek harness": case "dsh": case "dsh-pet":
                    case "credentialuibroker": case "consent": case "lockapp": case "logonui":
                    case "1password": case "keepass": case "keepassxc": case "bitwarden":
                        return "none";
                }
            }
        }
        catch (Exception) { return "none"; }
        return string.Format(CultureInfo.InvariantCulture, "{0}:{1}:{2}", window.ToInt64(), process, thread);
    }

    private static void Watch(IntPtr target, uint process, uint thread)
    {
        bool follow = target == IntPtr.Zero;
        string last = null;
        Action publish = delegate()
        {
            string active = ActiveIdentity();
            if (active == last) return;
            last = active;
            Console.WriteLine("active:" + active);
            Console.Out.Flush();
        };
        WinEventCallback callback = delegate(IntPtr hook, uint eventId, IntPtr window,
            int objectId, int childId, uint eventThread, uint time)
        {
            if (eventId == ForegroundEvent)
            {
                if (follow) publish();
                else WriteFocus(window == target);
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
        IntPtr destroyed = follow ? IntPtr.Zero : SetWinEventHook(DestroyEvent, DestroyEvent,
            IntPtr.Zero, callback, process, 0, outOfContext);
        UIntPtr timer = UIntPtr.Zero;
        try
        {
            if (foreground == IntPtr.Zero || (!follow && destroyed == IntPtr.Zero))
            {
                Console.WriteLine("unavailable");
                return;
            }

            if (!follow && !HasWindowOwner(target, process, thread))
            {
                Console.WriteLine("closed");
                return;
            }

            Message message;
            PeekMessage(out message, IntPtr.Zero, 0, 0, 0);
            timer = SetTimer(IntPtr.Zero, UIntPtr.Zero, WindowCheckIntervalMs, IntPtr.Zero);
            if (timer == UIntPtr.Zero)
            {
                Console.WriteLine("unavailable");
                return;
            }
            uint watcherThread = GetCurrentThreadId();
            var parent = new Thread(delegate()
            {
                string line;
                while ((line = Console.ReadLine()) != null)
                {
                    uint request;
                    if (uint.TryParse(line, NumberStyles.None, CultureInfo.InvariantCulture, out request))
                        PostThreadMessage(watcherThread, CheckMessage, new UIntPtr(request), IntPtr.Zero);
                }
                PostThreadMessage(watcherThread, 0x0012, UIntPtr.Zero, IntPtr.Zero);
            });
            parent.IsBackground = true;
            parent.Start();

            if (follow) publish();
            else WriteFocus(!IsIconic(target) && GetForegroundWindow() == target);
            while (GetMessage(out message, IntPtr.Zero, 0, 0) > 0)
            {
                if (follow)
                {
                    if (message.Id == TimerMessage || message.Id == CheckMessage) publish();
                    if (message.Id == CheckMessage)
                    {
                        Console.WriteLine("check:{0}:{1}", message.WParam.ToUInt32(), last);
                        Console.Out.Flush();
                    }
                    continue;
                }
                if (message.Id == CheckMessage)
                {
                    uint currentProcess;
                    uint currentThread;
                    string state = CheckWindow(target, out currentProcess, out currentThread);
                    if (state == "closed" || currentProcess != process || currentThread != thread)
                    {
                        Console.WriteLine("closed");
                        return;
                    }
                    Console.WriteLine("check:{0}:{1}:{2}", message.WParam.ToUInt32(), state,
                        state == "ready" && GetForegroundWindow() == target ? "foreground" : "background");
                    Console.Out.Flush();
                }
                // The target process can exit without delivering its window's destroy event.
                if (message.Id == TimerMessage && message.WParam == timer
                    && !HasWindowOwner(target, process, thread))
                {
                    Console.WriteLine("closed");
                    return;
                }
            }
        }
        finally
        {
            if (timer != UIntPtr.Zero) KillTimer(IntPtr.Zero, timer);
            if (foreground != IntPtr.Zero) UnhookWinEvent(foreground);
            if (destroyed != IntPtr.Zero) UnhookWinEvent(destroyed);
            GC.KeepAlive(callback);
        }
    }
}

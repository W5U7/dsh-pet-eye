using System;
using System.Collections.Generic;
using System.Globalization;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

internal static class WindowState
{
    private const uint ForegroundEvent = 0x0003;
    private const uint DestroyEvent = 0x8001;
    private const uint TimerMessage = 0x0113;
    private const uint WindowCheckIntervalMs = 1000;
    private const uint QueryLimitedInformation = 0x1000;

    private delegate bool EnumWindowCallback(IntPtr window, IntPtr parameter);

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

    [DllImport("user32.dll")]
    private static extern bool EnumWindows(EnumWindowCallback callback, IntPtr parameter);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern int GetWindowText(IntPtr window, StringBuilder title, int capacity);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern int GetClassName(IntPtr window, StringBuilder className, int capacity);

    [DllImport("kernel32.dll")]
    private static extern IntPtr OpenProcess(uint access, bool inheritHandle, uint processId);

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
    private static extern bool QueryFullProcessImageName(IntPtr process, uint flags,
        StringBuilder path, ref int length);

    [DllImport("kernel32.dll")]
    private static extern bool CloseHandle(IntPtr handle);

    [DllImport("kernel32.dll")]
    private static extern uint GetCurrentThreadId();

    private static void Main(string[] args)
    {
        if (args.Length == 5 && args[0] == "--matches" && (args[4] == "app" || args[4] == "workspace"))
        {
            FindMatches(args[1], args[2], args[3], args[4]);
            return;
        }
        bool watch = (args.Length == 2 || args.Length == 3) && args[0] == "--watch";
        bool identify = args.Length == 2 && args[0] == "--identify";
        long handle;
        if ((!watch && !identify && args.Length != 1) ||
            !long.TryParse(args[watch || identify ? 1 : 0], NumberStyles.Integer,
                CultureInfo.InvariantCulture, out handle))
        {
            Console.WriteLine("unavailable");
            return;
        }

        var window = new IntPtr(handle);
        if (identify)
        {
            Identify(window);
            return;
        }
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
            string owner = string.Format(CultureInfo.InvariantCulture, "{0}:{1}", process, thread);
            if (args.Length == 3 && args[2] != owner)
            {
                Console.WriteLine("closed");
                return;
            }
            Watch(window, process, thread);
            return;
        }

        Console.WriteLine("ready:{0}:{1}:{2}", process, thread,
            GetForegroundWindow() == window ? "foreground" : "background");
    }

    private static string ReadTitle(IntPtr window, StringBuilder buffer)
    {
        int length = GetWindowText(window, buffer, buffer.Capacity);
        return length > 0 && length < buffer.Capacity - 1 ? buffer.ToString().Trim() : null;
    }

    private static string ReadClass(IntPtr window, StringBuilder buffer)
    {
        int length = GetClassName(window, buffer, buffer.Capacity);
        return length > 0 && length < buffer.Capacity - 1 ? buffer.ToString() : null;
    }

    private static string ReadExecutable(IntPtr window, out string owner)
    {
        owner = null;
        uint processId;
        uint thread = GetWindowThreadProcessId(window, out processId);
        if (thread == 0 || processId == 0) return null;

        IntPtr process = OpenProcess(QueryLimitedInformation, false, processId);
        if (process == IntPtr.Zero) return null;
        try
        {
            var path = new StringBuilder(32768);
            int length = path.Capacity;
            if (!QueryFullProcessImageName(process, 0, path, ref length)) return null;

            uint currentProcess;
            if (GetWindowThreadProcessId(window, out currentProcess) != thread || currentProcess != processId) return null;
            owner = string.Format(CultureInfo.InvariantCulture, "{0}:{1}", processId, thread);
            return path.ToString();
        }
        finally
        {
            CloseHandle(process);
        }
    }

    private static string Encode(string value)
    {
        return Convert.ToBase64String(Encoding.UTF8.GetBytes(value));
    }

    private static void Identify(IntPtr window)
    {
        string title = ReadTitle(window, new StringBuilder(4096));
        string windowClass = ReadClass(window, new StringBuilder(256));
        if (string.IsNullOrEmpty(title) || windowClass == null) return;

        string owner;
        string executable = ReadExecutable(window, out owner);
        if (executable == null) return;
        Console.WriteLine("{0}\t{1}\t{2}\t{3}", owner, Encode(executable), Encode(windowClass), Encode(title));
    }

    private static void FindMatches(string title, string executable, string windowClass, string mode)
    {
        var titleBuffer = new StringBuilder(4096);
        var classBuffer = new StringBuilder(256);
        var exact = new List<string>();
        var sameApp = new List<string>();
        bool foundApp = false;
        bool includeTitles = mode == "workspace";
        bool success = EnumWindows(delegate(IntPtr window, IntPtr parameter)
        {
            if (!IsWindowVisible(window) || ReadClass(window, classBuffer) != windowClass) return true;
            string currentTitle = ReadTitle(window, titleBuffer);
            if (string.IsNullOrEmpty(currentTitle)) return true;

            string owner;
            string path = ReadExecutable(window, out owner);
            if (path != null && !string.Equals(path, executable, StringComparison.OrdinalIgnoreCase)) return true;
            string match = path == null ? "unknown"
                : window.ToInt64().ToString(CultureInfo.InvariantCulture) + "\t" + owner;
            if (path != null)
            {
                foundApp = true;
                if (includeTitles) match += "\t" + Encode(currentTitle);
            }
            if (currentTitle == title) exact.Add(match);
            sameApp.Add(match);
            return true;
        }, IntPtr.Zero);
        if (!success) return;

        if (!includeTitles && exact.Count > 0)
        {
            foreach (string match in exact) Console.WriteLine(match);
        }
        else if (foundApp || includeTitles)
        {
            foreach (string match in sameApp) Console.WriteLine(match);
        }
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

    private static bool HasWindowOwner(IntPtr window, uint process, uint thread)
    {
        uint currentProcess;
        return GetWindowThreadProcessId(window, out currentProcess) == thread && currentProcess == process;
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
        UIntPtr timer = UIntPtr.Zero;
        try
        {
            if (foreground == IntPtr.Zero || destroyed == IntPtr.Zero)
            {
                Console.WriteLine("unavailable");
                return;
            }

            if (!HasWindowOwner(target, process, thread))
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
                Console.Read();
                PostThreadMessage(watcherThread, 0x0012, UIntPtr.Zero, IntPtr.Zero);
            });
            parent.IsBackground = true;
            parent.Start();

            WriteFocus(GetForegroundWindow() == target);
            while (GetMessage(out message, IntPtr.Zero, 0, 0) > 0)
            {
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

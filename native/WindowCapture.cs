using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;

internal static class WindowCapture
{
    private const uint RenderFullContent = 2;
    private const int MaxSourceEdge = 8192;
    private const long MaxSourcePixels = 32L * 1024 * 1024;
    private const string CaptureUnavailable = "capture-unavailable";

    [StructLayout(LayoutKind.Sequential)]
    private struct Rect
    {
        public int Left;
        public int Top;
        public int Right;
        public int Bottom;
    }

    [DllImport("user32.dll")]
    private static extern bool SetProcessDpiAwarenessContext(IntPtr value);

    [DllImport("user32.dll")]
    private static extern bool GetWindowRect(IntPtr window, out Rect rect);

    [DllImport("user32.dll")]
    private static extern bool PrintWindow(IntPtr window, IntPtr destination, uint flags);

    private static void Main(string[] args)
    {
        long handle;
        int maxEdge;
        if (args.Length != 4 ||
            !long.TryParse(args[0], NumberStyles.Integer, CultureInfo.InvariantCulture, out handle) ||
            !int.TryParse(args[2], NumberStyles.None, CultureInfo.InvariantCulture, out maxEdge) ||
            (maxEdge != 1280 && maxEdge != 1600) ||
            (args[3] != "foreground" && args[3] != "window"))
        {
            Console.WriteLine(CaptureUnavailable);
            return;
        }

        var window = new IntPtr(handle);
        string owner = args[1];
        bool requireForeground = args[3] == "foreground";
        try
        {
            SetProcessDpiAwarenessContext(new IntPtr(-4));
            string state = CheckTarget(window, owner, requireForeground);
            if (state == "ready") state = Capture(window, owner, maxEdge, requireForeground);
            if (state != "ready") Console.WriteLine(state);
        }
        catch (Exception)
        {
            Console.WriteLine(CaptureUnavailable);
        }
    }

    private static string CheckTarget(IntPtr window, string owner, bool requireForeground)
    {
        uint process;
        uint thread;
        string state = WindowState.CheckWindow(window, out process, out thread);
        if (state != "ready") return state;
        string currentOwner = process.ToString(CultureInfo.InvariantCulture) + ":" +
            thread.ToString(CultureInfo.InvariantCulture);
        if (currentOwner != owner) return "closed";
        return requireForeground && WindowState.GetForegroundWindow() != window ? "paused" : "ready";
    }

    private static string Capture(IntPtr window, string owner, int maxEdge, bool requireForeground)
    {
        Rect rect;
        if (!GetWindowRect(window, out rect)) return CaptureUnavailable;
        int width = rect.Right - rect.Left;
        int height = rect.Bottom - rect.Top;
        if (width < 1 || height < 1 || width > MaxSourceEdge || height > MaxSourceEdge ||
            (long)width * height > MaxSourcePixels) return CaptureUnavailable;

        using (var bitmap = new Bitmap(width, height, PixelFormat.Format24bppRgb))
        {
            bool rendered;
            using (var graphics = Graphics.FromImage(bitmap))
            {
                IntPtr dc = graphics.GetHdc();
                try
                {
                    rendered = PrintWindow(window, dc, RenderFullContent);
                }
                finally
                {
                    graphics.ReleaseHdc(dc);
                }
            }

            string state = CheckTarget(window, owner, requireForeground);
            if (state != "ready") return state;
            if (!rendered || !HasPicture(bitmap)) return CaptureUnavailable;

            double scale = Math.Min(1.0, (double)maxEdge / Math.Max(width, height));
            using (var output = new MemoryStream())
            {
                if (scale < 1.0)
                {
                    int scaledWidth = Math.Max(1, (int)Math.Round(width * scale));
                    int scaledHeight = Math.Max(1, (int)Math.Round(height * scale));
                    using (var scaled = new Bitmap(scaledWidth, scaledHeight, PixelFormat.Format24bppRgb))
                    using (var graphics = Graphics.FromImage(scaled))
                    {
                        graphics.InterpolationMode = InterpolationMode.HighQualityBilinear;
                        graphics.DrawImage(bitmap, 0, 0, scaledWidth, scaledHeight);
                        scaled.Save(output, ImageFormat.Png);
                    }
                }
                else
                {
                    bitmap.Save(output, ImageFormat.Png);
                }

                state = CheckTarget(window, owner, requireForeground);
                if (state != "ready") return state;
                output.Position = 0;
                output.CopyTo(Console.OpenStandardOutput());
            }
        }
        return "ready";
    }

    private static bool HasPicture(Bitmap bitmap)
    {
        var bounds = new Rectangle(0, 0, bitmap.Width, bitmap.Height);
        var data = bitmap.LockBits(bounds, ImageLockMode.ReadOnly, PixelFormat.Format24bppRgb);
        try
        {
            var row = new byte[bitmap.Width * 3];
            Marshal.Copy(data.Scan0, row, 0, row.Length);
            byte blue = row[0];
            byte green = row[1];
            byte red = row[2];
            for (int y = 0; y < bitmap.Height; y++)
            {
                if (y > 0) Marshal.Copy(IntPtr.Add(data.Scan0, y * data.Stride), row, 0, row.Length);
                for (int x = 0; x < row.Length; x += 3)
                {
                    if (row[x] != blue || row[x + 1] != green || row[x + 2] != red)
                        return true;
                }
            }
            return false;
        }
        finally
        {
            bitmap.UnlockBits(data);
        }
    }
}

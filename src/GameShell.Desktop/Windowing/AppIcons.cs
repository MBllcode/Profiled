using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.Runtime.InteropServices;

namespace GameShell.Desktop.Windowing;

internal static class AppIcons
{
    internal static Icon LoadTaskbar(int width, int height) =>
        LoadForShell("Profiled.DesktopIcon", new Size(width, height), 1.32f);

    internal static Icon LoadTray(Size size) => LoadForShell("Profiled.TrayIcon", size, 1.20f);

    private static Icon LoadForShell(string resource, Size size, float scale)
    {
        using var source = Load(resource, size);
        using var artwork = source.ToBitmap();
        using var target = new Bitmap(size.Width, size.Height);
        // Keep the OS slot fixed and use some of the supplied artwork's transparent padding.
        var width = size.Width * scale;
        var height = size.Height * scale;
        using (var graphics = Graphics.FromImage(target))
        {
            graphics.InterpolationMode = InterpolationMode.HighQualityBicubic;
            graphics.PixelOffsetMode = PixelOffsetMode.Half;
            graphics.DrawImage(artwork, new RectangleF((size.Width - width) / 2, (size.Height - height) / 2, width, height));
        }

        var handle = target.GetHicon();
        try
        {
            using var icon = Icon.FromHandle(handle);
            return (Icon)icon.Clone();
        }
        finally
        {
            DestroyIcon(handle);
        }
    }

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool DestroyIcon(nint icon);

    private static Icon Load(string resource, Size size)
    {
        using var stream = typeof(AppIcons).Assembly.GetManifestResourceStream(resource);
        if (stream is null) return (Icon)SystemIcons.Application.Clone();

        // Prefer an exact frame or the next larger one at intermediate DPIs.
        using var directory = new BinaryReader(stream, System.Text.Encoding.UTF8, leaveOpen: true);
        stream.Position = 4;
        var count = directory.ReadUInt16();
        var frameSize = int.MaxValue;
        for (var index = 0; index < count; index++)
        {
            stream.Position = 6 + 16 * index;
            var width = directory.ReadByte();
            var height = directory.ReadByte();
            var dimension = width == 0 ? 256 : width;
            if (width == height && dimension >= Math.Max(size.Width, size.Height))
            {
                frameSize = Math.Min(frameSize, dimension);
            }
        }

        stream.Position = 0;
        using var icon = frameSize == int.MaxValue ? new Icon(stream, size) : new Icon(stream, frameSize, frameSize);
        return (Icon)icon.Clone();
    }

    internal static Size GetTraySize()
    {
        const int smallIconWidth = 49;
        const int smallIconHeight = 50;
        var taskbar = FindWindow("Shell_TrayWnd", null);
        var dpi = GetDpiForWindow(taskbar);
        if (dpi == 0) return System.Windows.Forms.SystemInformation.SmallIconSize;

        return new Size(GetSystemMetricsForDpi(smallIconWidth, dpi), GetSystemMetricsForDpi(smallIconHeight, dpi));
    }

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern nint FindWindow(string className, string? windowName);

    [DllImport("user32.dll")]
    private static extern uint GetDpiForWindow(nint window);

    [DllImport("user32.dll")]
    private static extern int GetSystemMetricsForDpi(int index, uint dpi);

}

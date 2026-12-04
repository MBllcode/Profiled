using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.Runtime.InteropServices;

namespace Profiled.Desktop.Windowing;

internal static class AppIcons
{
    // The EXE, window, taskbar and tray all show the same embedded application icon.
    private const string AppIconResource = "Profiled.AppIcon";

    internal static Icon LoadTaskbar(int width, int height) => LoadForShell(new Size(width, height));

    internal static Icon LoadTray(Size size) => LoadForShell(size);

    /// <summary>A short fingerprint of the embedded application icon, so the shell is told only when the artwork changes.</summary>
    internal static string GetIconStamp()
    {
        using var stream = typeof(AppIcons).Assembly.GetManifestResourceStream(AppIconResource);
        if (stream is null) return string.Empty;
        return Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(stream))[..16];
    }

    private static Icon LoadForShell(Size size)
    {
        using var source = Load(AppIconResource, size);
        using var artwork = source.ToBitmap();
        using var target = new Bitmap(size.Width, size.Height);
        // The artwork already fills its square, so it is only resampled to the exact slot size the shell asks for.
        using (var graphics = Graphics.FromImage(target))
        {
            graphics.InterpolationMode = InterpolationMode.HighQualityBicubic;
            graphics.PixelOffsetMode = PixelOffsetMode.Half;
            graphics.DrawImage(artwork, new Rectangle(0, 0, size.Width, size.Height));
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

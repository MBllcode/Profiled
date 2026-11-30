using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;

namespace GameShell.Desktop.Bridge;

internal static class ProfileFileIcons
{
    internal const int BatchSize = 24;

    internal static async Task<Dictionary<string, string>> GetAsync(string[] paths)
    {
        if (paths.Length == 0) return [];

        // Shell icon handlers can be slow. Keep them off the dispatcher.
        return await Task.Run(() =>
        {
            var initialized = CoInitializeEx(IntPtr.Zero, 0) >= 0;
            try
            {
                var icons = new Dictionary<string, string>(StringComparer.Ordinal);
                var byType = new Dictionary<string, string?>(StringComparer.OrdinalIgnoreCase);
                foreach (var path in paths)
                {
                    var extension = Path.GetExtension(path);
                    var icon = extension.Equals(".exe", StringComparison.OrdinalIgnoreCase) ? TryReadExecutableIcon(path) : null;
                    if (icon is null && extension.Length > 1 && extension.Length <= 32)
                    {
                        if (!byType.TryGetValue(extension, out icon))
                        {
                            icon = ReadTypeIcon(extension);
                            byType.Add(extension, icon);
                        }
                    }
                    if (icon is not null) icons.Add(path, icon);
                }
                return icons;
            }
            finally
            {
                if (initialized) CoUninitialize();
            }
        });
    }

    private static string? TryReadExecutableIcon(string path)
    {
        // The real icon is only read from local executables. Documents and network
        // paths use an icon for their extension without opening the file.
        if (path.Length < 4 || !char.IsAsciiLetter(path[0]) || path[1] != ':' || !Path.IsPathFullyQualified(path))
            return null;

        try
        {
            if (new DriveInfo(Path.GetPathRoot(path)!).DriveType != DriveType.Fixed) return null;
            ExtractIconEx(path, 0, out var icon, IntPtr.Zero, 1);
            return EncodeIcon(icon);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or ArgumentException)
        {
            return null;
        }
    }

    private static string? ReadTypeIcon(string extension)
    {
        const uint fileAttributeNormal = 0x80;
        const uint iconAndUseFileAttributes = 0x110;
        var info = new ShellFileInfo();
        SHGetFileInfo(extension, fileAttributeNormal, ref info, (uint)Marshal.SizeOf<ShellFileInfo>(), iconAndUseFileAttributes);
        return EncodeIcon(info.Icon);
    }

    private static string? EncodeIcon(IntPtr handle)
    {
        if (handle == IntPtr.Zero) return null;
        try
        {
            using var icon = Icon.FromHandle(handle);
            using var image = icon.ToBitmap();
            using var png = new MemoryStream();
            image.Save(png, ImageFormat.Png);
            return $"data:image/png;base64,{Convert.ToBase64String(png.ToArray())}";
        }
        catch (Exception ex) when (ex is ArgumentException or ExternalException)
        {
            return null;
        }
        finally
        {
            DestroyIcon(handle);
        }
    }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    private struct ShellFileInfo
    {
        public IntPtr Icon;
        public int IconIndex;
        public uint Attributes;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)] public string? DisplayName;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 80)] public string? TypeName;
    }

    [DllImport("ole32.dll")]
    private static extern int CoInitializeEx(IntPtr reserved, uint concurrency);

    [DllImport("ole32.dll")]
    private static extern void CoUninitialize();

    [DllImport("shell32.dll", CharSet = CharSet.Unicode, EntryPoint = "SHGetFileInfoW")]
    private static extern IntPtr SHGetFileInfo(string path, uint attributes, ref ShellFileInfo info, uint size, uint flags);

    [DllImport("shell32.dll", CharSet = CharSet.Unicode, EntryPoint = "ExtractIconExW")]
    private static extern uint ExtractIconEx(string path, int iconIndex, out IntPtr largeIcon, IntPtr smallIcon, uint iconCount);

    [DllImport("user32.dll")]
    private static extern bool DestroyIcon(IntPtr icon);
}

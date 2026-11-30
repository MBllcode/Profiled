using System.Diagnostics;
using System.IO;
using System.Reflection;

namespace GameShell.Desktop.Bridge;

internal sealed record AppAboutInfo(string Name, string Version, string? RepositoryUrl, string License, string Copyright)
{
    public static AppAboutInfo Read()
    {
        var assembly = typeof(AppAboutInfo).Assembly;
        var metadata = assembly.GetCustomAttributes<AssemblyMetadataAttribute>().ToDictionary(attribute => attribute.Key, attribute => attribute.Value);
        var version = assembly.GetCustomAttribute<AssemblyInformationalVersionAttribute>()?.InformationalVersion.Split('+', 2)[0]
            ?? assembly.GetName().Version?.ToString()
            ?? "";
        return new AppAboutInfo(
            assembly.GetCustomAttribute<AssemblyProductAttribute>()?.Product ?? assembly.GetName().Name!,
            version,
            GetGitHubRepository(metadata.GetValueOrDefault("RepositoryUrl")),
            metadata.GetValueOrDefault("License") ?? "",
            ReadCopyright(assembly));
    }

    public bool OpenRepository()
    {
        if (RepositoryUrl is null) return false;
        using var browser = Process.Start(new ProcessStartInfo(RepositoryUrl) { UseShellExecute = true });
        return true;
    }

    private static string? GetGitHubRepository(string? url)
    {
        const string sshPrefix = "git@github.com:";
        if (url?.StartsWith(sshPrefix, StringComparison.OrdinalIgnoreCase) == true)
            url = "https://github.com/" + url[sshPrefix.Length..];

        if (!Uri.TryCreate(url, UriKind.Absolute, out var uri)
            || !string.Equals(uri.Host, "github.com", StringComparison.OrdinalIgnoreCase)
            || (uri.Scheme != Uri.UriSchemeHttps && uri.Scheme != "ssh")
            || !uri.IsDefaultPort
            || (uri.Scheme == Uri.UriSchemeHttps && uri.UserInfo.Length > 0)
            || uri.Query.Length > 0 || uri.Fragment.Length > 0)
        {
            return null;
        }

        var path = uri.AbsolutePath.Trim('/');
        if (path.EndsWith(".git", StringComparison.OrdinalIgnoreCase)) path = path[..^4];
        return path.Split('/').Length == 2 ? "https://github.com/" + path : null;
    }

    private static string ReadCopyright(Assembly assembly)
    {
        using var license = assembly.GetManifestResourceStream("Profiled.License");
        if (license is null) return "";
        using var reader = new StreamReader(license);
        while (reader.ReadLine() is { } line)
        {
            if (line.StartsWith("Copyright ", StringComparison.Ordinal)) return line.Trim();
        }
        return "";
    }
}

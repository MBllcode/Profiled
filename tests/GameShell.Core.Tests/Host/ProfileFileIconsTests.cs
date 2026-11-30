using GameShell.Desktop.Bridge;
using Xunit;

namespace GameShell.Core.Tests.Host;

public sealed class ProfileFileIconsTests
{
    [Fact]
    public async Task ReadIconForMissingDocumentAndLocalExecutable()
    {
        var document = Path.Combine(Path.GetTempPath(), $"{Guid.NewGuid():N}.txt");
        var executable = Path.Combine(Environment.SystemDirectory, "cmd.exe");

        var icons = await ProfileFileIcons.GetAsync([document, executable]);

        Assert.False(File.Exists(document));
        Assert.StartsWith("data:image/png;base64,iVBORw0KGgo", icons[document]);
        Assert.StartsWith("data:image/png;base64,iVBORw0KGgo", icons[executable]);
    }
}

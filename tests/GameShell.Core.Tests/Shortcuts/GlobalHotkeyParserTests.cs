using GameShell.Desktop.Shortcuts;
using Xunit;

namespace GameShell.Core.Tests;

public sealed class GlobalHotkeyParserTests
{
    [Fact]
    public void TryParse_ConvertsModifiersAndLetterKey()
    {
        var result = GlobalHotkeyParser.TryParse("Ctrl+Alt+A", out var modifiers, out var virtualKey);

        Assert.True(result);
        Assert.Equal(0x0003u, modifiers);
        Assert.NotEqual(0u, virtualKey);
    }

    [Theory]
    [InlineData("Ctrl+1", 0x31u)]
    [InlineData("Ctrl+NUMPAD1", 0x61u)]
    [InlineData("Ctrl+END", 0x23u)]
    [InlineData("Ctrl+SPACE", 0x20u)]
    [InlineData("Ctrl+OEMPLUS", 0xBBu)]
    [InlineData("Ctrl+ADD", 0x6Bu)]
    [InlineData("Ctrl+SUBTRACT", 0x6Du)]
    [InlineData("Ctrl+MULTIPLY", 0x6Au)]
    [InlineData("Ctrl+DIVIDE", 0x6Fu)]
    [InlineData("Ctrl+DECIMAL", 0x6Eu)]
    public void TryParse_ConvertsDistinctKeysToNativeVirtualKeys(string hotkey, uint expectedVirtualKey)
    {
        Assert.True(GlobalHotkeyParser.TryParse(hotkey, out var modifiers, out var virtualKey));
        Assert.Equal(0x0002u, modifiers);
        Assert.Equal(expectedVirtualKey, virtualKey);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("A")]
    [InlineData("Ctrl+UnknownKey")]
    [InlineData("UnknownModifier+A")]
    public void TryParse_RejectsInvalidInput(string? value)
    {
        Assert.False(GlobalHotkeyParser.TryParse(value, out _, out _));
    }
}

using Profiled.Desktop.Bridge;
using Xunit;

namespace Profiled.Core.Tests;

public sealed class WebViewOriginPolicyTests
{
    [Theory]
    [InlineData("https://app.profiled.local/index.html", true)]
    [InlineData("https://app.profiled.local:443/index.html#settings", true)]
    [InlineData("https://APP.PROFILED.LOCAL/", true)]
    [InlineData("https://app.gameshell.local/", false)]
    [InlineData("http://app.profiled.local/", false)]
    [InlineData("https://app.profiled.local:8443/", false)]
    [InlineData("https://app.profiled.local.evil.example/", false)]
    [InlineData("https://app.profiled.local@evil.example/", false)]
    [InlineData("https://user@app.profiled.local/", false)]
    [InlineData("file:///C:/index.html", false)]
    [InlineData("data:text/html,test", false)]
    [InlineData("javascript:alert(1)", false)]
    [InlineData("about:blank", false)]
    [InlineData(null, false)]
    public void MessagesRequireExactAppOrigin(string? source, bool trusted)
    {
        Assert.Equal(trusted, WebViewOriginPolicy.IsTrusted(source));
        Assert.Equal(trusted || source == "about:blank", WebViewOriginPolicy.CanNavigate(source));
    }
}

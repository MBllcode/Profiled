using GameShell.Core.Displays;
using GameShell.Desktop.Displays;
using System.Text.Json;
using Microsoft.Extensions.Logging;

namespace GameShell.Desktop.Bridge;

internal sealed class WebViewDisplayCommandHandler
{
    private readonly IDisplayQueryService _displayQueryService;
    private readonly DisplayDiscoveryCoordinator _displayDiscoveryCoordinator;
    private readonly ILogger<WebViewDisplayCommandHandler> _logger;

    public WebViewDisplayCommandHandler(
        IDisplayQueryService displayQueryService,
        DisplayDiscoveryCoordinator displayDiscoveryCoordinator,
        ILogger<WebViewDisplayCommandHandler> logger)
    {
        _displayQueryService = displayQueryService;
        _displayDiscoveryCoordinator = displayDiscoveryCoordinator;
        _logger = logger;
    }

    public async Task<IReadOnlyList<DisplayDeviceInfo>> GetDisplaysAsync()
    {
        try
        {
            return await _displayDiscoveryCoordinator.GetDisplaysAsync();
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to read active displays.");
            throw new InvalidOperationException("Nie udało się odczytać konfiguracji ekranów.");
        }
    }

    public async Task<DisplayModeQueryResult> GetDisplayModesAsync(JsonElement? payload)
    {
        var identity = WebViewPayloadReader.ReadDisplayIdentity(payload);
        return await _displayQueryService.GetAvailableDisplayModesAsync(identity);
    }

    public async Task<DisplayLayoutSnapshot> CaptureDisplayLayoutAsync()
    {
        try
        {
            return await _displayQueryService.CaptureCurrentLayoutAsync();
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to capture display layout snapshot.");
            throw new InvalidOperationException("Nie udało się odczytać konfiguracji ekranów.");
        }
    }
}

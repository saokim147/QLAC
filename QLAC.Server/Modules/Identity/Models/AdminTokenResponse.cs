using System.Text.Json.Serialization;

namespace QLAC.Server.Modules.Identity.Models;

public sealed record AdminTokenResponse(
    [property: JsonPropertyName("access_token")] string? AccessToken);

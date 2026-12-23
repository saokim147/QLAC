using System.Text.Json.Serialization;

namespace QLAC.Server.Modules.Identity.Models;

public sealed record ServiceAccountTokenResponse(
    [property: JsonPropertyName("access_token")] string? AccessToken,
    [property: JsonPropertyName("expires_in")] long ExpiresIn);

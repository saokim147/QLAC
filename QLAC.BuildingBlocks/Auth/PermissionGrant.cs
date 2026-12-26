using System.Text.Json.Serialization;

namespace QLAC.BuildingBlocks.Auth;

[JsonConverter(typeof(JsonStringEnumConverter<Reach>))]
public enum Reach
{
    [JsonStringEnumMemberName("OWN")]
    Own,

    [JsonStringEnumMemberName("BELOW")]
    Below,

    [JsonStringEnumMemberName("ALL")]
    All,
}

public sealed record PermissionGrant(string Permission, Reach Reach);

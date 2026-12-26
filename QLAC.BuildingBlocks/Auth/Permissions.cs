namespace QLAC.BuildingBlocks.Auth;

public static class Permissions
{
    public const string CatalogWrite = "catalog.write";
    public const string CustodyWrite = "custody.write";

    public static IReadOnlyList<string> All { get; } = [CatalogWrite, CustodyWrite];
}

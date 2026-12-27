using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Metadata;
using QLAC.BuildingBlocks.Auth;
using QLAC.Server.Modules.Custody.Data;

namespace QLAC.Server.Tests;

internal static class TestUnits
{
    private static readonly Dictionary<long, long?> Parents = ReadSeededUnits();
    private static readonly long[] CompaniesWithDepartment =
        [.. ChildrenOf(Headquarters).Where(id => ChildrenOf(id).Length > 0)];

    public static UnitTree Tree { get; } = new(Parents);

    public static long[] All { get; } = [.. Parents.Keys.Order()];

    public static long Headquarters => Parents.Single(unit => unit.Value is null).Key;

    public static long CompanyA => CompaniesWithDepartment[0];

    public static long CompanyB => CompaniesWithDepartment[1];

    public static long CompanyC { get; } = ChildrenOf(Headquarters).First(id => ChildrenOf(id).Length == 0);

    public static long DepartmentA { get; } = ChildrenOf(CompanyA)[0];

    public static long DepartmentB { get; } = ChildrenOf(CompanyB)[0];

    private static long[] ChildrenOf(long parentId) =>
        [.. Parents.Where(unit => unit.Value == parentId).Select(unit => unit.Key).Order()];

    private static Dictionary<long, long?> ReadSeededUnits()
    {
        using var db = new CustodyDbContext(new DbContextOptionsBuilder<CustodyDbContext>().UseNpgsql().Options);
        return db.GetService<IDesignTimeModel>().Model
            .FindEntityType(typeof(Custodian))!
            .GetSeedData()
            .ToDictionary(
                unit => (long)unit[nameof(Custodian.Id)]!,
                unit => (long?)unit[nameof(Custodian.ParentId)]);
    }
}

internal static class TestIds
{
    public const long Missing = long.MaxValue;
}

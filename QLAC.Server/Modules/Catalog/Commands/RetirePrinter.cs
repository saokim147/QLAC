using QLAC.BuildingBlocks.Auth;
using QLAC.Server.Modules.Catalog.Data;

namespace QLAC.Server.Modules.Catalog.Commands;

public sealed record RetirePrinter(long Id);

public static class RetirePrinterHandler
{
    public static async Task<bool> Handle(
        RetirePrinter command,
        CatalogDbContext db,
        ICurrentActorAccessor actorAccessor,
        CancellationToken ct)
    {
        CatalogCommandRules.EnsureActorCanMutatePrinter(actorAccessor.Current);

        var printer = await db.Printers.FindAsync([command.Id], ct);
        if (printer is null)
        {
            return false;
        }

        printer.Status = "RETIRED";
        await db.SaveChangesAsync(ct);
        return true;
    }
}

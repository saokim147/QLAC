using QLAC.Server.Modules.Catalog.Data;

namespace QLAC.Server.Modules.Catalog.Commands;

public sealed record DeletePrintBatch(long Id);

public static class DeletePrintBatchHandler
{
    public static async Task<bool> Handle(
        DeletePrintBatch command,
        CatalogDbContext db,
        CancellationToken ct)
    {
        var batch = await db.PrintBatches.FindAsync([command.Id], ct);
        if (batch is null)
        {
            return false;
        }

        db.PrintBatches.Remove(batch);
        await db.SaveChangesAsync(ct);
        return true;
    }
}

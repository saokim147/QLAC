using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;

namespace QLAC.Server.Modules.Catalog.Data;

internal static class PrintBatchLock
{
    public static Task ForChangeAsync(DatabaseFacade database, long id, CancellationToken ct) =>
        database.ExecuteSqlAsync($"SELECT 1 FROM print_batch WHERE id = {id} FOR UPDATE", ct);

    public static Task ForReceiptAsync(DatabaseFacade database, long id, CancellationToken ct) =>
        database.ExecuteSqlAsync($"SELECT 1 FROM print_batch WHERE id = {id} FOR UPDATE", ct);
}

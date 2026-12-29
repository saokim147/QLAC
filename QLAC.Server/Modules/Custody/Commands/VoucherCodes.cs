using Microsoft.EntityFrameworkCore;
using QLAC.Server.Modules.Custody.Data;

namespace QLAC.Server.Modules.Custody.Commands;

internal static class VoucherCodes
{
    public const string StockReceipt = "PN";
    public const string Allocation = "CP";
    public const string AllocationRequest = "DN";
    public const string Recall = "TH";
    public const string AgentTransfer = "GDL";
    public const string LossReport = "BM";

    public static async Task<string> NextAsync(
        CustodyDbContext db,
        string prefix,
        IQueryable<string> usedCodes,
        CancellationToken ct)
    {
        while (true)
        {
            var code = await TakeNumberAsync(db, prefix, VietnamTime.Today.Year, ct);
            if (!await usedCodes.AnyAsync(c => c == code, ct))
            {
                return code;
            }
        }
    }

    private static async Task<string> TakeNumberAsync(CustodyDbContext db, string prefix, int year, CancellationToken ct)
    {
        var numbers = await db.Database
            .SqlQuery<int>($"""
                INSERT INTO voucher_code_counter (prefix, year, last_number) VALUES ({prefix}, {year}, 1)
                ON CONFLICT (prefix, year) DO UPDATE SET last_number = voucher_code_counter.last_number + 1
                RETURNING last_number AS "Value"
                """)
            .ToListAsync(ct);
        return $"{prefix}{year % 100:00}{numbers.Single():0000}";
    }
}

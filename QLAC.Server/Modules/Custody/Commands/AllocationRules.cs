using Microsoft.EntityFrameworkCore;
using QLAC.Server.Modules.Catalog;
using QLAC.Server.Modules.Catalog.Queries;
using QLAC.Server.Modules.Custody.Data;
using Wolverine;

namespace QLAC.Server.Modules.Custody.Commands;

/// <summary>Checks and lookups shared by the allocation commands.</summary>
internal static class AllocationRules
{
    /// <summary>
    /// Loads an allocation and locks it until the transaction ends, so a confirmation and an adjustment
    /// queue up instead of each working on what the other is about to change.
    /// </summary>
    public static async Task<Allocation?> LoadLockedAsync(CustodyDbContext db, long id, CancellationToken ct)
    {
        await db.Database.ExecuteSqlAsync($"SELECT 1 FROM allocation WHERE id = {id} FOR UPDATE", ct);
        return await db.Allocations
            .Include(a => a.Lines)
            .Include(a => a.Adjustments)
            .AsSplitQuery()
            .SingleOrDefaultAsync(a => a.Id == id, ct);
    }

    /// <summary>
    /// Checks who the stock goes to and every line, and fills in the lines' sequences.
    /// Returns the catalog's view of each template, by id.
    /// </summary>
    /// <param name="allocation">The allocation as it should become.</param>
    /// <param name="db">Read for the custodian hierarchy.</param>
    /// <param name="bus">Used to read the catalog.</param>
    /// <param name="alreadyAllocated">Templates this allocation holds already; these may be retired by now.</param>
    /// <param name="ct">Cancels the checks.</param>
    public static async Task<Dictionary<long, CatalogTemplateSnapshot>> CheckAsync(
        Allocation allocation,
        CustodyDbContext db,
        IMessageBus bus,
        IReadOnlySet<long> alreadyAllocated,
        CancellationToken ct)
    {
        var hierarchy = await CustodianHierarchy.LoadAsync(db, ct);
        if (!hierarchy.Contains(allocation.FromCustodianId))
        {
            throw VoucherLineRules.Invalid(nameof(allocation.FromCustodianId), "Unknown custodian.");
        }

        if (!hierarchy.Contains(allocation.ToCustodianId))
        {
            throw VoucherLineRules.Invalid(nameof(allocation.ToCustodianId), "Unknown custodian.");
        }

        if (!hierarchy.IsDirectSuperior(allocation.FromCustodianId, allocation.ToCustodianId))
        {
            throw new CustodyConflictException("Stock can only be allocated to a direct subordinate.");
        }

        var templates = new Dictionary<long, CatalogTemplateSnapshot>();

        foreach (var (index, line) in allocation.Lines.Index())
        {
            if (line.Quantity <= 0)
            {
                throw VoucherLineRules.Invalid(nameof(line.Quantity), "Quantity must be greater than zero.");
            }

            if (!await bus.InvokeAsync<bool>(new CheckPackagingUnitExists(line.PackagingUnitId), ct))
            {
                throw VoucherLineRules.Invalid(nameof(line.PackagingUnitId), "Unknown packaging unit.");
            }

            var snapshot = await bus.InvokeAsync<CatalogTemplateSnapshot?>(new GetTemplateSnapshot(line.TemplateId), ct)
                ?? throw VoucherLineRules.Invalid(nameof(line.TemplateId), "Unknown template.");
            var template = snapshot.Template;
            templates[line.TemplateId] = snapshot;

            if (template.Status != "ACTIVE" && !alreadyAllocated.Contains(line.TemplateId))
            {
                throw new CustodyConflictException("Stock of a retired template cannot be allocated.");
            }

            if (template.OwnershipScope == "BRANCH_LOCKED" &&
                !hierarchy.IsWithin(allocation.ToCustodianId, template.OwnerUnitId))
            {
                throw new CustodyConflictException(
                    $"Line {index + 1}: branch-locked stock can only go to its owner unit and the units below it.");
            }

            if (VoucherLineRules.IsSerialized(template))
            {
                var schema = snapshot.SerialSchema
                    ?? throw new InvalidOperationException($"Serialized template {template.Id} is missing its serial schema.");

                var (seqFrom, seqTo, count) = VoucherLineRules.ParseValidatedRange(
                    line.SerialFrom, line.SerialTo, line.Quantity, schema);
                line.SeqFrom = seqFrom;
                line.SeqTo = seqTo;
                line.SerialCount = count;
                line.SerialFrom = SerialNumberCodec.Format(seqFrom, schema);
                line.SerialTo = SerialNumberCodec.Format(seqTo, schema);
            }
            else
            {
                if (line.SerialFrom is not null || line.SerialTo is not null)
                {
                    throw VoucherLineRules.Invalid(nameof(line.SerialFrom), "Unserialized templates must not include a serial range.");
                }

                if (line.PackagingUnitId != template.ManagementUnitId)
                {
                    throw VoucherLineRules.Invalid(nameof(line.PackagingUnitId), "Quantity-tracked items must use the template's management unit.");
                }

                line.SeqFrom = null;
                line.SeqTo = null;
                line.SerialCount = null;
            }
        }

        VoucherLineRules.EnsureNoInternalSerialOverlaps(
            allocation.Lines.Where(l => l.SeqFrom is not null).Select(l => (l.TemplateId, l.SeqFrom!.Value, l.SeqTo!.Value)),
            "Allocation contains overlapping serial ranges.");

        return templates;
    }
}

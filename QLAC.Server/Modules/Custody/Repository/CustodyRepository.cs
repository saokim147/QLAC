using System.Data;
using FluentValidation;
using FluentValidation.Results;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using QLAC.Server.Modules.Catalog;
using QLAC.Server.Modules.Catalog.Data;
using QLAC.Server.Modules.Catalog.Repository;
using QLAC.Server.Modules.Custody.Data;

namespace QLAC.Server.Modules.Custody.Repository;

public sealed class CustodyRepository(CustodyDbContext db, ICatalogRepository catalog) : ICustodyRepository
{
    public async Task<long> RecordStockReceiptAsync(StockReceipt receipt, CancellationToken ct = default)
    {
        ArgumentNullException.ThrowIfNull(receipt);
        if (receipt.Lines.Count == 0)
        {
            throw Invalid(nameof(receipt.Lines), "At least one stock receipt line is required.");
        }

        var schemas = new Dictionary<long, SerialSchema>();
        var templates = new Dictionary<long, PublicationTemplate>();
        var batchQuantities = new Dictionary<long, int>();

        foreach (var line in receipt.Lines)
        {
            if (line.Quantity <= 0)
            {
                throw Invalid(nameof(line.Quantity), "Quantity must be greater than zero.");
            }

            if (!await catalog.PackagingUnitExistsAsync(line.PackagingUnitId, ct))
            {
                throw Invalid(nameof(line.PackagingUnitId), "Unknown packaging unit.");
            }

            var snapshot = await catalog.GetTemplateSnapshotAsync(line.TemplateId, ct)
                ?? throw Invalid(nameof(line.TemplateId), "Unknown template.");
            var template = snapshot.Template;
            templates[line.TemplateId] = template;

            if (template.Status != "ACTIVE")
            {
                throw new CustodyConflictException("Stock cannot be received for a retired template.");
            }

            if (template.OwnershipScope == "BRANCH_LOCKED" && template.OwnerUnitId != receipt.ReceivingCustodianId)
            {
                throw new CustodyConflictException("Branch-locked template stock can only be received by its owner unit.");
            }

            PrintBatch? batch = null;
            if (line.PrintBatchId is { } batchId)
            {
                batch = await catalog.GetPrintBatchAsync(batchId, ct)
                    ?? throw Invalid(nameof(line.PrintBatchId), "Unknown print batch.");
                if (batch.TemplateId != line.TemplateId)
                {
                    throw new CustodyConflictException("Print batch belongs to a different template.");
                }

                batchQuantities[batchId] = batch.Quantity;
            }

            if (IsSerialized(template))
            {
                var schema = snapshot.SerialSchema
                    ?? throw new InvalidOperationException($"Serialized template {template.Id} is missing its serial schema.");
                schemas[line.TemplateId] = schema;

                var (seqFrom, seqTo, count) = ParseValidatedRange(line.SerialFrom, line.SerialTo, line.Quantity, schema);
                if (batch is not null)
                {
                    if (!SerialNumberCodec.TryParseSequence(batch.SerialFrom, schema, out var batchFrom) ||
                        !SerialNumberCodec.TryParseSequence(batch.SerialTo, schema, out var batchTo) ||
                        seqFrom < batchFrom ||
                        seqTo > batchTo)
                    {
                        throw new CustodyConflictException("Receipt serial range falls outside the print batch serial range.");
                    }
                }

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
                    throw Invalid(nameof(line.SerialFrom), "Unserialized templates must not include a serial range.");
                }

                if (line.PackagingUnitId != template.ManagementUnitId)
                {
                    throw Invalid(nameof(line.PackagingUnitId), "Quantity-tracked items must use the template's management unit.");
                }

                line.SeqFrom = null;
                line.SeqTo = null;
                line.SerialCount = null;
            }
        }

        EnsureNoInternalSerialOverlaps(
            receipt.Lines.Where(l => l.SeqFrom is not null).Select(l => (l.TemplateId, l.SeqFrom!.Value, l.SeqTo!.Value)),
            "Receipt contains overlapping serial ranges.");

        await using var tx = await BeginWriteTransactionAsync(ct);
        try
        {
            if (await db.StockReceipts.AnyAsync(r => r.Code == receipt.Code, ct))
            {
                throw new CustodyConflictException($"Stock receipt code '{receipt.Code}' is already in use.");
            }

            foreach (var line in receipt.Lines)
            {
                if (line.SeqFrom is { } seqFrom && line.SeqTo is { } seqTo)
                {
                    var overlaps = await db.StockReceiptLines.AnyAsync(x =>
                        x.TemplateId == line.TemplateId &&
                        x.SeqFrom != null &&
                        x.SeqTo != null &&
                        x.SeqFrom <= seqTo &&
                        x.SeqTo >= seqFrom, ct);
                    if (overlaps)
                    {
                        throw new CustodyConflictException("The serial range overlaps an existing stock receipt for this template.");
                    }
                }
                else if (line.PrintBatchId is { } batchId)
                {
                    var alreadyReceived = await db.StockReceiptLines
                        .Where(x => x.PrintBatchId == batchId)
                        .SumAsync(x => (int?)x.Quantity, ct) ?? 0;
                    var requestedInReceipt = receipt.Lines
                        .Where(x => x.PrintBatchId == batchId)
                        .Sum(x => x.Quantity);
                    if (alreadyReceived + requestedInReceipt > batchQuantities[batchId])
                    {
                        throw new CustodyConflictException("Received quantity exceeds the print batch quantity.");
                    }
                }
            }

            db.StockReceipts.Add(receipt);

            var balances = new Dictionary<long, QuantityBalance>();
            foreach (var line in receipt.Lines)
            {
                if (line.SeqFrom is { } seqFrom && line.SeqTo is { } seqTo)
                {
                    await AddAndMergeAvailableRangeAsync(
                        line.TemplateId,
                        receipt.ReceivingCustodianId,
                        seqFrom,
                        seqTo,
                        schemas[line.TemplateId],
                        ct);
                }
                else
                {
                    var balance = await GetOrCreateBalanceAsync(
                        balances,
                        line.TemplateId,
                        receipt.ReceivingCustodianId,
                        templates[line.TemplateId].ManagementUnitId,
                        ct);
                    balance.AvailableQuantity += line.Quantity;
                }
            }

            await db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
            return receipt.Id;
        }
        catch
        {
            db.ChangeTracker.Clear();
            throw;
        }
    }

    public Task<StockReceipt[]> ListStockReceiptsAsync(CancellationToken ct = default) =>
        db.StockReceipts.AsNoTracking()
            .Include(r => r.Lines)
            .OrderBy(r => r.Id)
            .ToArrayAsync(ct);

    public Task<StockReceipt?> GetStockReceiptAsync(long id, CancellationToken ct = default) =>
        db.StockReceipts.AsNoTracking()
            .Include(r => r.Lines)
            .SingleOrDefaultAsync(r => r.Id == id, ct);

    public async Task<long> CreateAllocationAsync(Allocation allocation, CancellationToken ct = default)
    {
        ArgumentNullException.ThrowIfNull(allocation);
        if (allocation.FromCustodianId == allocation.ToCustodianId)
        {
            throw Invalid(nameof(allocation.ToCustodianId), "Recipient custodian must differ from sender custodian.");
        }

        if (allocation.Lines.Count == 0)
        {
            throw Invalid(nameof(allocation.Lines), "At least one allocation line is required.");
        }

        var schemas = new Dictionary<long, SerialSchema>();
        var templates = new Dictionary<long, PublicationTemplate>();

        foreach (var line in allocation.Lines)
        {
            if (line.Quantity <= 0)
            {
                throw Invalid(nameof(line.Quantity), "Quantity must be greater than zero.");
            }

            if (!await catalog.PackagingUnitExistsAsync(line.PackagingUnitId, ct))
            {
                throw Invalid(nameof(line.PackagingUnitId), "Unknown packaging unit.");
            }

            var snapshot = await catalog.GetTemplateSnapshotAsync(line.TemplateId, ct)
                ?? throw Invalid(nameof(line.TemplateId), "Unknown template.");
            var template = snapshot.Template;
            templates[line.TemplateId] = template;

            if (template.Status != "ACTIVE")
            {
                throw new CustodyConflictException("Stock of a retired template cannot be allocated.");
            }

            if (IsSerialized(template))
            {
                var schema = snapshot.SerialSchema
                    ?? throw new InvalidOperationException($"Serialized template {template.Id} is missing its serial schema.");
                schemas[line.TemplateId] = schema;

                var (seqFrom, seqTo, count) = ParseValidatedRange(line.SerialFrom, line.SerialTo, line.Quantity, schema);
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
                    throw Invalid(nameof(line.SerialFrom), "Unserialized templates must not include a serial range.");
                }

                if (line.PackagingUnitId != template.ManagementUnitId)
                {
                    throw Invalid(nameof(line.PackagingUnitId), "Quantity-tracked items must use the template's management unit.");
                }

                line.SeqFrom = null;
                line.SeqTo = null;
                line.SerialCount = null;
            }
        }

        EnsureNoInternalSerialOverlaps(
            allocation.Lines.Where(l => l.SeqFrom is not null).Select(l => (l.TemplateId, l.SeqFrom!.Value, l.SeqTo!.Value)),
            "Allocation contains overlapping serial ranges.");

        await using var tx = await BeginWriteTransactionAsync(ct);
        try
        {
            if (await db.Allocations.AnyAsync(a => a.Code == allocation.Code, ct))
            {
                throw new CustodyConflictException($"Allocation code '{allocation.Code}' is already in use.");
            }

            var holdingsByTemplate = new Dictionary<long, List<SerialHolding>>();
            var balancesByTemplate = new Dictionary<long, QuantityBalance>();
            var lockedRanges = new List<(long TemplateId, long ReqFrom, long ReqTo)>();

            foreach (var line in allocation.Lines)
            {
                if (line.SeqFrom is { } reqFrom && line.SeqTo is { } reqTo)
                {
                    if (!holdingsByTemplate.TryGetValue(line.TemplateId, out var holdings))
                    {
                        holdings = await db.SerialHoldings
                            .Where(h => h.TemplateId == line.TemplateId &&
                                h.CustodianId == allocation.FromCustodianId &&
                                h.Status == "AVAILABLE")
                            .OrderBy(h => h.SeqFrom)
                            .ToListAsync(ct);
                        holdingsByTemplate[line.TemplateId] = holdings;
                    }

                    var source = holdings.SingleOrDefault(h => h.SeqFrom <= reqFrom && reqTo <= h.SeqTo)
                        ?? throw new CustodyConflictException("Requested serial range is not available in the sender's stock.");

                    var schema = schemas[line.TemplateId];
                    var origFrom = source.SeqFrom;
                    var origTo = source.SeqTo;

                    holdings.Remove(source);
                    db.SerialHoldings.Remove(source);

                    if (origFrom < reqFrom)
                    {
                        var left = CreateHolding(line.TemplateId, allocation.FromCustodianId, origFrom, reqFrom - 1, schema, "AVAILABLE", null);
                        db.SerialHoldings.Add(left);
                        holdings.Add(left);
                    }

                    if (reqTo < origTo)
                    {
                        var right = CreateHolding(line.TemplateId, allocation.FromCustodianId, reqTo + 1, origTo, schema, "AVAILABLE", null);
                        db.SerialHoldings.Add(right);
                        holdings.Add(right);
                    }

                    lockedRanges.Add((line.TemplateId, reqFrom, reqTo));
                }
                else
                {
                    if (!balancesByTemplate.TryGetValue(line.TemplateId, out var balance))
                    {
                        balance = await db.QuantityBalances.SingleOrDefaultAsync(
                            b => b.TemplateId == line.TemplateId && b.CustodianId == allocation.FromCustodianId, ct)
                            ?? throw new CustodyConflictException("Insufficient available stock quantity for allocation.");
                        balancesByTemplate[line.TemplateId] = balance;
                    }

                    if (balance.AvailableQuantity < line.Quantity)
                    {
                        throw new CustodyConflictException("Insufficient available stock quantity for allocation.");
                    }

                    balance.AvailableQuantity -= line.Quantity;
                    balance.InTransitQuantity += line.Quantity;
                }
            }

            allocation.Status = "PENDING_CONFIRMATION";
            allocation.ConfirmedBy = null;
            allocation.ConfirmedAt = null;
            db.Allocations.Add(allocation);
            await db.SaveChangesAsync(ct);

            foreach (var (templateId, reqFrom, reqTo) in lockedRanges)
            {
                db.SerialHoldings.Add(CreateHolding(
                    templateId,
                    allocation.FromCustodianId,
                    reqFrom,
                    reqTo,
                    schemas[templateId],
                    "IN_TRANSIT",
                    allocation.Id));
            }

            if (lockedRanges.Count > 0)
            {
                await db.SaveChangesAsync(ct);
            }

            await tx.CommitAsync(ct);
            return allocation.Id;
        }
        catch
        {
            allocation.Id = 0;
            db.ChangeTracker.Clear();
            throw;
        }
    }

    public async Task<bool> ConfirmAllocationReceiptAsync(
        long allocationId,
        long confirmedByCustodianId,
        string confirmedBy,
        CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(confirmedBy))
        {
            throw Invalid(nameof(confirmedBy), "ConfirmedBy is required.");
        }

        await using var tx = await BeginWriteTransactionAsync(ct);
        try
        {
            var allocation = await db.Allocations
                .Include(a => a.Lines)
                .SingleOrDefaultAsync(a => a.Id == allocationId, ct);
            if (allocation is null)
            {
                return false;
            }

            if (allocation.Status == "CONFIRMED")
            {
                throw new CustodyConflictException("Allocation receipt has already been confirmed.");
            }

            if (allocation.ToCustodianId != confirmedByCustodianId)
            {
                throw new CustodyConflictException("Only the designated recipient custodian can confirm this allocation.");
            }

            var schemas = new Dictionary<long, SerialSchema>();
            var templates = new Dictionary<long, PublicationTemplate>();
            foreach (var templateId in allocation.Lines.Select(l => l.TemplateId).Distinct())
            {
                var snapshot = await catalog.GetTemplateSnapshotAsync(templateId, ct)
                    ?? throw new InvalidOperationException($"Template {templateId} referenced by allocation {allocation.Id} was not found.");
                templates[templateId] = snapshot.Template;
                if (snapshot.SerialSchema is { } schema)
                {
                    schemas[templateId] = schema;
                }
            }

            var lockedHoldings = await db.SerialHoldings
                .Where(h => h.LockedByAllocationId == allocation.Id)
                .OrderBy(h => h.TemplateId)
                .ThenBy(h => h.SeqFrom)
                .ToListAsync(ct);

            foreach (var locked in lockedHoldings)
            {
                db.SerialHoldings.Remove(locked);
                await AddAndMergeAvailableRangeAsync(
                    locked.TemplateId,
                    allocation.ToCustodianId,
                    locked.SeqFrom,
                    locked.SeqTo,
                    schemas[locked.TemplateId],
                    ct);
            }

            var senderBalances = new Dictionary<long, QuantityBalance>();
            var recipientBalances = new Dictionary<long, QuantityBalance>();

            foreach (var line in allocation.Lines.Where(l => l.SeqFrom is null))
            {
                if (!senderBalances.TryGetValue(line.TemplateId, out var senderBalance))
                {
                    senderBalance = await db.QuantityBalances.SingleOrDefaultAsync(
                        b => b.TemplateId == line.TemplateId && b.CustodianId == allocation.FromCustodianId, ct)
                        ?? throw new InvalidOperationException($"Missing sender in-transit balance for template {line.TemplateId}.");
                    senderBalances[line.TemplateId] = senderBalance;
                }

                if (senderBalance.InTransitQuantity < line.Quantity)
                {
                    throw new InvalidOperationException($"In-transit balance underflow for template {line.TemplateId}.");
                }

                senderBalance.InTransitQuantity -= line.Quantity;

                var recipientBalance = await GetOrCreateBalanceAsync(
                    recipientBalances,
                    line.TemplateId,
                    allocation.ToCustodianId,
                    templates[line.TemplateId].ManagementUnitId,
                    ct);
                recipientBalance.AvailableQuantity += line.Quantity;
            }

            allocation.Status = "CONFIRMED";
            allocation.ConfirmedBy = confirmedBy;
            allocation.ConfirmedAt = DateTimeOffset.UtcNow;

            await db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
            return true;
        }
        catch
        {
            db.ChangeTracker.Clear();
            throw;
        }
    }

    public Task<Allocation[]> ListAllocationsAsync(AllocationFilter? filter = null, CancellationToken ct = default)
    {
        IQueryable<Allocation> query = db.Allocations.AsNoTracking().Include(a => a.Lines);
        if (filter?.FromCustodianId is { } fromId)
        {
            query = query.Where(a => a.FromCustodianId == fromId);
        }

        if (filter?.ToCustodianId is { } toId)
        {
            query = query.Where(a => a.ToCustodianId == toId);
        }

        if (!string.IsNullOrWhiteSpace(filter?.Status))
        {
            query = query.Where(a => a.Status == filter.Status);
        }

        return query.OrderBy(a => a.Id).ToArrayAsync(ct);
    }

    public Task<Allocation?> GetAllocationAsync(long id, CancellationToken ct = default) =>
        db.Allocations.AsNoTracking()
            .Include(a => a.Lines)
            .SingleOrDefaultAsync(a => a.Id == id, ct);

    public async Task<CustodianStock> GetCustodianStockAsync(long custodianId, CancellationToken ct = default)
    {
        var holdings = await db.SerialHoldings.AsNoTracking()
            .Where(h => h.CustodianId == custodianId)
            .OrderBy(h => h.TemplateId)
            .ThenBy(h => h.SeqFrom)
            .ToArrayAsync(ct);

        var balances = await db.QuantityBalances.AsNoTracking()
            .Where(b => b.CustodianId == custodianId)
            .OrderBy(b => b.TemplateId)
            .ToArrayAsync(ct);

        return new CustodianStock(custodianId, holdings, balances);
    }

    private async Task AddAndMergeAvailableRangeAsync(
        long templateId,
        long custodianId,
        long seqFrom,
        long seqTo,
        SerialSchema schema,
        CancellationToken ct)
    {
        var dbNeighbors = await db.SerialHoldings
            .Where(h => h.TemplateId == templateId &&
                h.CustodianId == custodianId &&
                h.Status == "AVAILABLE" &&
                ((seqFrom > 0 && h.SeqTo == seqFrom - 1) || (seqTo < long.MaxValue && h.SeqFrom == seqTo + 1)))
            .ToListAsync(ct);

        var trackedNeighbors = db.ChangeTracker.Entries<SerialHolding>()
            .Where(e => e.State is EntityState.Added or EntityState.Modified or EntityState.Unchanged)
            .Select(e => e.Entity)
            .Where(h => h.TemplateId == templateId &&
                h.CustodianId == custodianId &&
                h.Status == "AVAILABLE" &&
                ((seqFrom > 0 && h.SeqTo == seqFrom - 1) || (seqTo < long.MaxValue && h.SeqFrom == seqTo + 1)));

        var neighbors = dbNeighbors
            .Where(h => db.Entry(h).State != EntityState.Deleted)
            .Concat(trackedNeighbors)
            .Distinct()
            .ToList();

        foreach (var neighbor in neighbors)
        {
            seqFrom = Math.Min(seqFrom, neighbor.SeqFrom);
            seqTo = Math.Max(seqTo, neighbor.SeqTo);
        }

        if (neighbors.Count == 0)
        {
            db.SerialHoldings.Add(CreateHolding(templateId, custodianId, seqFrom, seqTo, schema, "AVAILABLE", null));
            return;
        }

        var keeper = neighbors[0];
        keeper.SeqFrom = seqFrom;
        keeper.SeqTo = seqTo;
        keeper.SerialFrom = SerialNumberCodec.Format(seqFrom, schema);
        keeper.SerialTo = SerialNumberCodec.Format(seqTo, schema);

        for (var i = 1; i < neighbors.Count; i++)
        {
            db.SerialHoldings.Remove(neighbors[i]);
        }
    }

    private async Task<QuantityBalance> GetOrCreateBalanceAsync(
        Dictionary<long, QuantityBalance> cache,
        long templateId,
        long custodianId,
        long managementUnitId,
        CancellationToken ct)
    {
        if (cache.TryGetValue(templateId, out var cached))
        {
            return cached;
        }

        var existing = await db.QuantityBalances.SingleOrDefaultAsync(
            b => b.TemplateId == templateId && b.CustodianId == custodianId, ct);
        if (existing is null)
        {
            existing = new QuantityBalance
            {
                TemplateId = templateId,
                CustodianId = custodianId,
                ManagementUnitId = managementUnitId
            };
            db.QuantityBalances.Add(existing);
        }

        cache[templateId] = existing;
        return existing;
    }

    private static SerialHolding CreateHolding(
        long templateId,
        long custodianId,
        long seqFrom,
        long seqTo,
        SerialSchema schema,
        string status,
        long? lockedByAllocationId) => new()
    {
        TemplateId = templateId,
        CustodianId = custodianId,
        SeqFrom = seqFrom,
        SeqTo = seqTo,
        SerialFrom = SerialNumberCodec.Format(seqFrom, schema),
        SerialTo = SerialNumberCodec.Format(seqTo, schema),
        Status = status,
        LockedByAllocationId = lockedByAllocationId
    };

    private static bool IsSerialized(PublicationTemplate template) =>
        template.CertificateDetail?.TrackingMode == "SERIALIZED";

    private static (long SeqFrom, long SeqTo, int Count) ParseValidatedRange(
        string? serialFrom,
        string? serialTo,
        int quantity,
        SerialSchema schema)
    {
        if (!SerialNumberCodec.TryParseSequence(serialFrom, schema, out var seqFrom) ||
            !SerialNumberCodec.TryParseSequence(serialTo, schema, out var seqTo) ||
            seqFrom > seqTo)
        {
            throw Invalid("SerialFrom", "Provide an ordered serial range matching the template's serial schema.");
        }

        var countLong = seqTo - seqFrom + 1;
        if (countLong > int.MaxValue || countLong < quantity || countLong % quantity != 0)
        {
            throw Invalid("Quantity", "Serial range count must be a positive multiple of quantity.");
        }

        return (seqFrom, seqTo, (int)countLong);
    }

    private static void EnsureNoInternalSerialOverlaps(
        IEnumerable<(long TemplateId, long SeqFrom, long SeqTo)> ranges,
        string conflictMessage)
    {
        foreach (var group in ranges.GroupBy(r => r.TemplateId))
        {
            var ordered = group.OrderBy(r => r.SeqFrom).ToArray();
            for (var i = 1; i < ordered.Length; i++)
            {
                if (ordered[i - 1].SeqTo >= ordered[i].SeqFrom)
                {
                    throw new CustodyConflictException(conflictMessage);
                }
            }
        }
    }

    private static ValidationException Invalid(string field, string message) =>
        new([new ValidationFailure(field, message)]);

    private async Task<CustodyWriteTransaction> BeginWriteTransactionAsync(CancellationToken ct)
    {
        if (db.Database.GetDbConnection() is SqliteConnection sqliteConnection)
        {
            var closeOnDispose = sqliteConnection.State != ConnectionState.Open;
            if (closeOnDispose)
            {
                await sqliteConnection.OpenAsync(ct);
            }

            var sqliteTx = sqliteConnection.BeginTransaction(deferred: false);
            var efTx = await db.Database.UseTransactionAsync(sqliteTx, ct)
                ?? throw new InvalidOperationException("Failed to attach SQLite transaction.");
            return new CustodyWriteTransaction(sqliteConnection, sqliteTx, efTx, closeOnDispose);
        }

        return new CustodyWriteTransaction(null, null, await db.Database.BeginTransactionAsync(ct), false);
    }

    private sealed class CustodyWriteTransaction(
        SqliteConnection? connection,
        SqliteTransaction? sqliteTx,
        IDbContextTransaction efTx,
        bool closeConnection) : IAsyncDisposable
    {
        public Task CommitAsync(CancellationToken ct) => efTx.CommitAsync(ct);

        public async ValueTask DisposeAsync()
        {
            await efTx.DisposeAsync();
            if (sqliteTx is not null)
            {
                await sqliteTx.DisposeAsync();
            }

            if (closeConnection && connection is not null)
            {
                await connection.CloseAsync();
            }
        }
    }
}

internal sealed class CustodyConflictException(string message) : Exception(message);

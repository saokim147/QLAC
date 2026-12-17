using FluentValidation;
using QLAC.Server.BuildingBlocks.Auth;
using QLAC.Server.Modules.Catalog.Data;

namespace QLAC.Server.Modules.Catalog.Commands;

public sealed record WritePrintBatchRequest(
    long PrinterId, DateOnly PrintedOn, int Quantity, long QuantityUnitId, decimal UnitCost,
    string Currency, long? TemplateId = null, string? SerialFrom = null, string? SerialTo = null)
{
    internal PrintBatch ToBatch() => new()
    {
        PrinterId = PrinterId,
        PrintedOn = PrintedOn,
        Quantity = Quantity,
        QuantityUnitId = QuantityUnitId,
        UnitCost = UnitCost,
        Currency = Currency,
        TemplateId = TemplateId,
        SerialFrom = SerialFrom,
        SerialTo = SerialTo,
        Status = "COMPLETED"
    };
}

public sealed class WritePrintBatchValidator : AbstractValidator<WritePrintBatchRequest>
{
    public WritePrintBatchValidator()
    {
        RuleFor(x => x.PrinterId).GreaterThan(0);
        RuleFor(x => x.PrintedOn).NotEmpty();
        RuleFor(x => x.Quantity).GreaterThan(0);
        RuleFor(x => x.QuantityUnitId).GreaterThan(0);
        RuleFor(x => x.UnitCost).GreaterThanOrEqualTo(0);
        RuleFor(x => x.Currency).NotEmpty().Length(3);
        RuleFor(x => x.TemplateId).GreaterThan(0);
    }
}

public static class RecordPrintBatchHandler
{
    public static async Task<long> Handle(
        WritePrintBatchRequest command,
        CatalogDbContext db,
        ICurrentActorAccessor actorAccessor,
        CancellationToken ct)
    {
        var batch = command.ToBatch();
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        await CatalogCommandRules.ValidateBatchTemplateAsync(db, batch, null, actorAccessor.Current, ct);
        batch.Status = "COMPLETED";
        db.PrintBatches.Add(batch);
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        return batch.Id;
    }
}

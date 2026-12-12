using FluentValidation;
using QLAC.Server.Modules.Catalog.Data;
using QLAC.Server.Modules.Catalog.Repository;

namespace QLAC.Server.Modules.Catalog.Handlers;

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
    public static Task<long> Handle(WritePrintBatchRequest command, ICatalogRepository repository, CancellationToken ct) =>
        repository.RecordCompletedPrintBatchAsync(command.ToBatch(), ct);
}

public sealed record UpdatePrintBatch(long Id, WritePrintBatchRequest Batch);

public sealed class UpdatePrintBatchValidator : AbstractValidator<UpdatePrintBatch>
{
    public UpdatePrintBatchValidator() => RuleFor(x => x.Batch).SetValidator(new WritePrintBatchValidator());
}

public static class UpdatePrintBatchHandler
{
    public static Task<bool> Handle(UpdatePrintBatch command, ICatalogRepository repository, CancellationToken ct) =>
        repository.UpdatePrintBatchAsync(command.Id, command.Batch.ToBatch(), ct);
}

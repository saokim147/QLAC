using FluentValidation;
using QLAC.Server.Modules.Custody.Data;
using QLAC.Server.Modules.Custody.Repository;

namespace QLAC.Server.Modules.Custody.Handlers;

public sealed record StockReceiptLineInput(
    long TemplateId,
    int Quantity,
    long PackagingUnitId,
    decimal UnitPrice,
    long? PrintBatchId = null,
    string? SerialFrom = null,
    string? SerialTo = null);

public sealed record RecordStockReceiptRequest(
    string Code,
    long ReceivingCustodianId,
    DateOnly ReceivedOn,
    string RecordedBy,
    IReadOnlyList<StockReceiptLineInput> Lines,
    string? AttachmentRef = null)
{
    internal StockReceipt ToReceipt() => new()
    {
        Code = Code,
        ReceivingCustodianId = ReceivingCustodianId,
        ReceivedOn = ReceivedOn,
        RecordedBy = RecordedBy,
        AttachmentRef = AttachmentRef,
        Lines = [.. Lines.Select(l => new StockReceiptLine
        {
            TemplateId = l.TemplateId,
            Quantity = l.Quantity,
            PackagingUnitId = l.PackagingUnitId,
            UnitPrice = l.UnitPrice,
            PrintBatchId = l.PrintBatchId,
            SerialFrom = l.SerialFrom,
            SerialTo = l.SerialTo
        })]
    };
}

public sealed class StockReceiptLineInputValidator : AbstractValidator<StockReceiptLineInput>
{
    public StockReceiptLineInputValidator()
    {
        RuleFor(x => x.TemplateId).GreaterThan(0);
        RuleFor(x => x.Quantity).GreaterThan(0);
        RuleFor(x => x.PackagingUnitId).GreaterThan(0);
        RuleFor(x => x.UnitPrice).GreaterThanOrEqualTo(0);
        RuleFor(x => x.PrintBatchId).GreaterThan(0).When(x => x.PrintBatchId is not null);
        RuleFor(x => x)
            .Must(x => (x.SerialFrom is null) == (x.SerialTo is null))
            .WithName(nameof(StockReceiptLineInput.SerialFrom))
            .WithMessage("Provide both SerialFrom and SerialTo or omit both.");
    }
}

public sealed class RecordStockReceiptValidator : AbstractValidator<RecordStockReceiptRequest>
{
    public RecordStockReceiptValidator()
    {
        RuleFor(x => x.Code).NotEmpty();
        RuleFor(x => x.ReceivingCustodianId).GreaterThan(0);
        RuleFor(x => x.ReceivedOn).NotEmpty();
        RuleFor(x => x.RecordedBy).NotEmpty();
        RuleFor(x => x.Lines).NotEmpty();
        RuleForEach(x => x.Lines).SetValidator(new StockReceiptLineInputValidator());
    }
}

public static class RecordStockReceiptHandler
{
    public static Task<long> Handle(RecordStockReceiptRequest command, ICustodyRepository repository, CancellationToken ct) =>
        repository.RecordStockReceiptAsync(command.ToReceipt(), ct);
}

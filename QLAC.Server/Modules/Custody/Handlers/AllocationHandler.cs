using FluentValidation;
using QLAC.Server.Modules.Custody.Data;
using QLAC.Server.Modules.Custody.Repository;

namespace QLAC.Server.Modules.Custody.Handlers;

public sealed record AllocationLineInput(
    long TemplateId,
    int Quantity,
    long PackagingUnitId,
    string? SerialFrom = null,
    string? SerialTo = null);

public sealed record CreateAllocationRequest(
    string Code,
    long FromCustodianId,
    long ToCustodianId,
    DateOnly AllocatedOn,
    string RecordedBy,
    IReadOnlyList<AllocationLineInput> Lines,
    string? ReceivingAgentCode = null)
{
    internal Allocation ToAllocation() => new()
    {
        Code = Code,
        FromCustodianId = FromCustodianId,
        ToCustodianId = ToCustodianId,
        ReceivingAgentCode = ReceivingAgentCode,
        AllocatedOn = AllocatedOn,
        Status = "PENDING_CONFIRMATION",
        RecordedBy = RecordedBy,
        Lines = [.. Lines.Select(l => new AllocationLine
        {
            TemplateId = l.TemplateId,
            Quantity = l.Quantity,
            PackagingUnitId = l.PackagingUnitId,
            SerialFrom = l.SerialFrom,
            SerialTo = l.SerialTo
        })]
    };
}

public sealed class AllocationLineInputValidator : AbstractValidator<AllocationLineInput>
{
    public AllocationLineInputValidator()
    {
        RuleFor(x => x.TemplateId).GreaterThan(0);
        RuleFor(x => x.Quantity).GreaterThan(0);
        RuleFor(x => x.PackagingUnitId).GreaterThan(0);
        RuleFor(x => x)
            .Must(x => (x.SerialFrom is null) == (x.SerialTo is null))
            .WithName(nameof(AllocationLineInput.SerialFrom))
            .WithMessage("Provide both SerialFrom and SerialTo or omit both.");
    }
}

public sealed class CreateAllocationValidator : AbstractValidator<CreateAllocationRequest>
{
    public CreateAllocationValidator()
    {
        RuleFor(x => x.Code).NotEmpty();
        RuleFor(x => x.FromCustodianId).GreaterThan(0);
        RuleFor(x => x.ToCustodianId)
            .GreaterThan(0)
            .NotEqual(x => x.FromCustodianId)
            .WithMessage("Recipient custodian must differ from sender custodian.");
        RuleFor(x => x.AllocatedOn).NotEmpty();
        RuleFor(x => x.RecordedBy).NotEmpty();
        RuleFor(x => x.Lines).NotEmpty();
        RuleForEach(x => x.Lines).SetValidator(new AllocationLineInputValidator());
    }
}

public static class CreateAllocationHandler
{
    public static Task<long> Handle(CreateAllocationRequest command, ICustodyRepository repository, CancellationToken ct) =>
        repository.CreateAllocationAsync(command.ToAllocation(), ct);
}

public sealed record ConfirmAllocationReceiptRequest(
    long ConfirmedByCustodianId,
    string ConfirmedBy);

public sealed record ConfirmAllocationReceipt(
    long AllocationId,
    long ConfirmedByCustodianId,
    string ConfirmedBy);

public sealed class ConfirmAllocationReceiptValidator : AbstractValidator<ConfirmAllocationReceipt>
{
    public ConfirmAllocationReceiptValidator()
    {
        RuleFor(x => x.AllocationId).GreaterThan(0);
        RuleFor(x => x.ConfirmedByCustodianId).GreaterThan(0);
        RuleFor(x => x.ConfirmedBy).NotEmpty();
    }
}

public static class ConfirmAllocationReceiptHandler
{
    public static Task<bool> Handle(ConfirmAllocationReceipt command, ICustodyRepository repository, CancellationToken ct) =>
        repository.ConfirmAllocationReceiptAsync(
            command.AllocationId,
            command.ConfirmedByCustodianId,
            command.ConfirmedBy,
            ct);
}

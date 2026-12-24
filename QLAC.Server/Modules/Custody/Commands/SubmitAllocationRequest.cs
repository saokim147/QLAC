using FluentValidation;
using Microsoft.EntityFrameworkCore;
using QLAC.BuildingBlocks.Auth;
using QLAC.Server.Modules.Catalog.Queries;
using QLAC.Server.Modules.Custody.Data;
using Wolverine;

namespace QLAC.Server.Modules.Custody.Commands;

/// <summary>Quantity counts serials for serialized templates and management units otherwise.</summary>
public sealed record AllocationRequestLineInput(long TemplateId, int Quantity);

/// <summary>A subordinate asks its direct superior for stock (AC01.01-02).</summary>
public sealed record SubmitAllocationRequest(
    string Code,
    long RequestingCustodianId,
    DateOnly RequestedOn,
    IReadOnlyList<AllocationRequestLineInput> Lines,
    string? ReceivingAgentCode = null,
    string? Note = null);

public sealed class SubmitAllocationRequestValidator : AbstractValidator<SubmitAllocationRequest>
{
    public SubmitAllocationRequestValidator()
    {
        RuleFor(x => x.Code).NotEmpty();
        RuleFor(x => x.RequestingCustodianId).GreaterThan(0);
        RuleFor(x => x.RequestedOn).NotEmpty();
        RuleFor(x => x.Lines).NotEmpty();
        RuleFor(x => x.Lines)
            .Must(lines => lines.Select(l => l.TemplateId).Distinct().Count() == lines.Count)
            .When(x => x.Lines is not null)
            .WithMessage("Use one line per template.");
        RuleForEach(x => x.Lines).ChildRules(line =>
        {
            line.RuleFor(x => x.TemplateId).GreaterThan(0);
            line.RuleFor(x => x.Quantity).GreaterThan(0);
        });
    }
}

public static class SubmitAllocationRequestHandler
{
    public static async Task<long> Handle(
        SubmitAllocationRequest command,
        CustodyDbContext db,
        IMessageBus bus,
        ICurrentActorAccessor actorAccessor,
        CancellationToken ct)
    {
        var actor = actorAccessor.Current;
        if (!actor.CanOperateCustody)
        {
            throw new ForbiddenAccessException("Custody operator permission is required.");
        }

        if (!actor.CanAccessCustodian(command.RequestingCustodianId))
        {
            throw new ForbiddenAccessException("You can only request stock for your assigned custodian.");
        }

        var requestedBy = actor.RequireUsername();
        var requester = await db.Custodians.AsNoTracking().SingleOrDefaultAsync(c => c.Id == command.RequestingCustodianId, ct)
            ?? throw VoucherLineRules.Invalid(nameof(command.RequestingCustodianId), "Unknown custodian.");
        if (requester.ParentId is not { } superiorId)
        {
            throw new CustodyConflictException("This custodian has no superior to request stock from.");
        }

        var hierarchy = await CustodianHierarchy.LoadAsync(db, ct);
        foreach (var (index, line) in command.Lines.Index())
        {
            var template = (await bus.InvokeAsync<CatalogTemplateSnapshot?>(new GetTemplateSnapshot(line.TemplateId), ct)
                ?? throw VoucherLineRules.Invalid($"Lines[{index}].TemplateId", "Unknown template.")).Template;
            if (template.Status != "ACTIVE")
            {
                throw new CustodyConflictException($"Line {index + 1}: stock of a retired template cannot be requested.");
            }

            if (template.OwnershipScope == "BRANCH_LOCKED" && !hierarchy.IsWithin(requester.Id, template.OwnerUnitId))
            {
                throw new CustodyConflictException(
                    $"Line {index + 1}: branch-locked stock can only go to its owner unit and the units below it.");
            }
        }

        if (await db.AllocationRequests.AnyAsync(r => r.Code == command.Code, ct))
        {
            throw new CustodyConflictException($"Allocation request code '{command.Code}' is already in use.");
        }

        var request = new AllocationRequest
        {
            Code = command.Code,
            RequestingCustodianId = requester.Id,
            SuperiorCustodianId = superiorId,
            ReceivingAgentCode = command.ReceivingAgentCode,
            RequestedOn = command.RequestedOn,
            Note = command.Note,
            Status = AllocationRequestStatus.Requested,
            RequestedBy = requestedBy,
            RequestedAt = DateTimeOffset.UtcNow,
            Lines = [.. command.Lines.Select(l => new AllocationRequestLine { TemplateId = l.TemplateId, Quantity = l.Quantity })]
        };
        db.AllocationRequests.Add(request);
        await db.SaveChangesAsync(ct);
        return request.Id;
    }
}

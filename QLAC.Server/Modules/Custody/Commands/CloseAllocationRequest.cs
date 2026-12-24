using FluentValidation;
using QLAC.BuildingBlocks.Auth;
using QLAC.Server.Modules.Custody.Data;

namespace QLAC.Server.Modules.Custody.Commands;

/// <summary>Body of the steps that close a request without an allocation: reject and withdraw.</summary>
public sealed record CloseAllocationRequestBody(long ActingCustodianId, string Reason);

/// <summary>The superior refuses an open request (AC01.04).</summary>
public sealed record RejectAllocationRequest(long RequestId, long ActingCustodianId, string Reason);

/// <summary>The subordinate takes back a request that is still open.</summary>
public sealed record WithdrawAllocationRequest(long RequestId, long ActingCustodianId, string Reason);

public sealed class RejectAllocationRequestValidator : AbstractValidator<RejectAllocationRequest>
{
    public RejectAllocationRequestValidator()
    {
        RuleFor(x => x.ActingCustodianId).GreaterThan(0);
        RuleFor(x => x.Reason).NotEmpty();
    }
}

public sealed class WithdrawAllocationRequestValidator : AbstractValidator<WithdrawAllocationRequest>
{
    public WithdrawAllocationRequestValidator()
    {
        RuleFor(x => x.ActingCustodianId).GreaterThan(0);
        RuleFor(x => x.Reason).NotEmpty();
    }
}

public static class CloseAllocationRequestHandler
{
    public static Task<bool> Handle(
        RejectAllocationRequest command, CustodyDbContext db, ICurrentActorAccessor actorAccessor, CancellationToken ct) =>
        CloseAsync(command.RequestId, AllocationRequestStatus.Rejected, command.Reason, db, actorAccessor.Current, request =>
        {
            if (request.SuperiorCustodianId != command.ActingCustodianId)
            {
                throw new CustodyConflictException("Only the superior this request was sent to can reject it.");
            }
        }, ct);

    public static Task<bool> Handle(
        WithdrawAllocationRequest command, CustodyDbContext db, ICurrentActorAccessor actorAccessor, CancellationToken ct) =>
        CloseAsync(command.RequestId, AllocationRequestStatus.Withdrawn, command.Reason, db, actorAccessor.Current, request =>
        {
            if (request.RequestingCustodianId != command.ActingCustodianId)
            {
                throw new CustodyConflictException("Only the custodian that made this request can withdraw it.");
            }
        }, ct);

    private static async Task<bool> CloseAsync(
        long requestId,
        string status,
        string reason,
        CustodyDbContext db,
        ActorContext actor,
        Action<AllocationRequest> ensureActor,
        CancellationToken ct)
    {
        if (!actor.CanOperateCustody)
        {
            throw new ForbiddenAccessException("Custody operator permission is required.");
        }

        var closedBy = actor.RequireUsername();
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        try
        {
            var request = await AllocationRequestRules.LoadLockedAsync(db, requestId, ct);
            if (request is null)
            {
                return false;
            }

            ensureActor(request);
            AllocationRequestRules.Close(request, status, closedBy, reason);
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
}

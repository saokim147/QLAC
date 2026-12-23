using FluentValidation;
using QLAC.BuildingBlocks.Auth;
using QLAC.Server.Modules.Custody.Data;

namespace QLAC.Server.Modules.Custody.Commands;

/// <summary>Body of the recall steps that need a reason: cancel, reject and send back.</summary>
public sealed record RecallReasonRequest(long ActingCustodianId, string Reason);

/// <summary>The superior withdraws a recall that has not been returned yet.</summary>
public sealed record CancelRecall(long RecallId, long ActingCustodianId, string Reason);

public sealed class CancelRecallValidator : AbstractValidator<CancelRecall>
{
    public CancelRecallValidator()
    {
        RuleFor(x => x.ActingCustodianId).GreaterThan(0);
        RuleFor(x => x.Reason).NotEmpty();
    }
}

public static class CancelRecallHandler
{
    public static async Task<bool> Handle(
        CancelRecall command,
        CustodyDbContext db,
        ICurrentActorAccessor actorAccessor,
        CancellationToken ct)
    {
        var username = RecallRules.RequireOperator(actorAccessor.Current);
        try
        {
            var recall = await RecallRules.LoadAsync(db, command.RecallId, ct);
            if (recall is null)
            {
                return false;
            }

            RecallRules.EnsureSuperior(recall, command.ActingCustodianId);
            RecallRules.EnsureStatus(recall, RecallStatus.Requested);
            RecallRules.Close(recall, RecallStatus.Cancelled, username, command.Reason);
            await db.SaveChangesAsync(ct);
            return true;
        }
        catch
        {
            db.ChangeTracker.Clear();
            throw;
        }
    }
}

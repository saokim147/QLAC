using FluentValidation;
using QLAC.BuildingBlocks.Auth;
using QLAC.Server.Modules.Custody.Data;

namespace QLAC.Server.Modules.Custody.Commands;

/// <summary>The subordinate refuses a recall it has not returned yet.</summary>
public sealed record RejectRecall(long RecallId, long ActingCustodianId, string Reason);

public sealed class RejectRecallValidator : AbstractValidator<RejectRecall>
{
    public RejectRecallValidator()
    {
        RuleFor(x => x.ActingCustodianId).GreaterThan(0);
        RuleFor(x => x.Reason).NotEmpty();
    }
}

public static class RejectRecallHandler
{
    public static async Task<bool> Handle(
        RejectRecall command,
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

            RecallRules.EnsureSubordinate(recall, command.ActingCustodianId);
            RecallRules.EnsureStatus(recall, RecallStatus.Requested);
            RecallRules.Close(recall, RecallStatus.Rejected, username, command.Reason);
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

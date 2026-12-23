using FluentValidation;
using QLAC.BuildingBlocks.Auth;
using QLAC.Server.Modules.Custody.Data;
using Wolverine;

namespace QLAC.Server.Modules.Custody.Commands;

public sealed record ConfirmRecallRequest(long ActingCustodianId);

/// <summary>The superior confirms the returned stock arrived and takes custody of it.</summary>
public sealed record ConfirmRecall(long RecallId, long ActingCustodianId);

public sealed class ConfirmRecallValidator : AbstractValidator<ConfirmRecall>
{
    public ConfirmRecallValidator()
    {
        RuleFor(x => x.ActingCustodianId).GreaterThan(0);
    }
}

public static class ConfirmRecallHandler
{
    public static async Task<bool> Handle(
        ConfirmRecall command,
        CustodyDbContext db,
        IMessageBus bus,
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
            RecallRules.EnsureStatus(recall, RecallStatus.Returned);
            await RecallRules.ReleaseReturnedStockAsync(db, bus, recall, recall.SuperiorCustodianId, ct);
            RecallRules.Close(recall, RecallStatus.Confirmed, username, null);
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

using FluentValidation;
using QLAC.BuildingBlocks.Auth;
using QLAC.Server.Modules.Custody.Data;
using QLAC.Server.Modules.Custody.Stock;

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
            await new CustodyStock(db).ReleaseAsync(
                StockVoucher.Of(recall), recall.SuperiorCustodianId, recall.Returns[^1].ToStockLines(), ct);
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

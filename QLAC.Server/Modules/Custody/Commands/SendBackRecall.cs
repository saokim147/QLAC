using FluentValidation;
using QLAC.BuildingBlocks.Auth;
using QLAC.Server.Modules.Custody.Data;
using QLAC.Server.Modules.Custody.Stock;

namespace QLAC.Server.Modules.Custody.Commands;

public sealed record SendBackRecall(long RecallId, long ActingCustodianId, string Reason);

public sealed class SendBackRecallValidator : AbstractValidator<SendBackRecall>
{
    public SendBackRecallValidator()
    {
        RuleFor(x => x.ActingCustodianId).GreaterThan(0);
        RuleFor(x => x.Reason).NotEmpty();
    }
}

public static class SendBackRecallHandler
{
    public static async Task<bool> Handle(
        SendBackRecall command,
        CustodyDbContext db,
        ICurrentActorAccessor actorAccessor,
        CancellationToken ct)
    {
        var username = actorAccessor.Current.Require(Permissions.StockRecall, command.ActingCustodianId);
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
                StockVoucher.Of(recall), recall.SubordinateCustodianId, recall.Returns[^1].ToStockLines(), ct);

            var attempt = recall.Returns[^1];
            attempt.SentBackBy = username;
            attempt.SentBackAt = DateTimeOffset.UtcNow;
            attempt.SentBackReason = command.Reason;
            recall.Status = RecallStatus.Requested;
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

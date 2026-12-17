using FluentValidation;
using QLAC.Server.BuildingBlocks.Auth;
using QLAC.Server.Modules.Catalog.Data;

namespace QLAC.Server.Modules.Catalog.Commands;

public sealed record UpdatePrintBatch(long Id, WritePrintBatchRequest Batch);

public sealed class UpdatePrintBatchValidator : AbstractValidator<UpdatePrintBatch>
{
    public UpdatePrintBatchValidator() => RuleFor(x => x.Batch).SetValidator(new WritePrintBatchValidator());
}

public static class UpdatePrintBatchHandler
{
    public static async Task<bool> Handle(
        UpdatePrintBatch command,
        CatalogDbContext db,
        ICurrentActorAccessor actorAccessor,
        CancellationToken ct)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        var batch = await db.PrintBatches.FindAsync([command.Id], ct);
        if (batch is null)
        {
            return false;
        }

        var replacement = command.Batch.ToBatch();
        await CatalogCommandRules.ValidateBatchTemplateAsync(db, replacement, batch, actorAccessor.Current, ct);
        replacement.Id = command.Id;
        replacement.Status = batch.Status;
        db.Entry(batch).CurrentValues.SetValues(replacement);
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        return true;
    }
}

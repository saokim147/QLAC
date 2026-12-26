using FluentValidation;
using Microsoft.EntityFrameworkCore;
using QLAC.BuildingBlocks.Auth;
using QLAC.Server.Modules.Custody.Data;
using QLAC.Server.Modules.Custody.Stock;

namespace QLAC.Server.Modules.Custody.Commands;

public sealed record CancelTemporaryDeclarationRequest(long ActingCustodianId, string Reason);

public sealed record CancelTemporaryDeclaration(long DeclarationId, long ActingCustodianId, string Reason);

public sealed class CancelTemporaryDeclarationValidator : AbstractValidator<CancelTemporaryDeclaration>
{
    public CancelTemporaryDeclarationValidator()
    {
        RuleFor(x => x.ActingCustodianId).GreaterThan(0);
        RuleFor(x => x.Reason).NotEmpty();
    }
}

public static class CancelTemporaryDeclarationHandler
{
    public static async Task<bool> Handle(
        CancelTemporaryDeclaration command,
        CustodyDbContext db,
        ICurrentActorAccessor actorAccessor,
        CancellationToken ct)
    {
        var username = actorAccessor.Current.Require(Permissions.SalesDeclare, command.ActingCustodianId);
        try
        {
            var declaration = await db.TemporaryDeclarations
                .Include(d => d.Lines)
                .SingleOrDefaultAsync(d => d.Id == command.DeclarationId, ct);
            if (declaration is null)
            {
                return false;
            }

            if (declaration.DeclaringCustodianId != command.ActingCustodianId)
            {
                throw new CustodyConflictException("Only the unit that recorded the declaration can cancel it.");
            }

            if (declaration.Status != TemporaryDeclarationStatus.Recorded)
            {
                throw new CustodyConflictException("This declaration is already cancelled.");
            }

            await new CustodyStock(db).ReleaseAsync(
                StockVoucher.Of(declaration), declaration.HolderCustodianId, declaration.ToStockLines(), ct);
            declaration.Status = TemporaryDeclarationStatus.Cancelled;
            declaration.CancelledBy = username;
            declaration.CancelledAt = DateTimeOffset.UtcNow;
            declaration.CancelReason = command.Reason;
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

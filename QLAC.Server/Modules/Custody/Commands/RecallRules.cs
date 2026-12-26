using Microsoft.EntityFrameworkCore;
using QLAC.BuildingBlocks.Auth;
using QLAC.Server.Modules.Catalog.Queries;
using QLAC.Server.Modules.Custody.Data;
using Wolverine;

namespace QLAC.Server.Modules.Custody.Commands;

internal static class RecallRules
{
    public static string RequireOperator(ActorContext actor) =>
        actor.CanOperateCustody
            ? actor.RequireUsername()
            : throw new ForbiddenAccessException("Custody operator permission is required.");

    public static string RequireOperatorOf(ActorContext actor, long custodianId)
    {
        var username = RequireOperator(actor);
        return actor.CanActForCustodian(custodianId)
            ? username
            : throw new ForbiddenAccessException("You can only act for your assigned custodian.");
    }

    public static Task<Recall?> LoadAsync(CustodyDbContext db, long id, CancellationToken ct) =>
        db.Recalls
            .Include(r => r.Lines)
            .Include(r => r.Returns.OrderBy(x => x.Id)).ThenInclude(x => x.Lines)
            .AsSplitQuery()
            .SingleOrDefaultAsync(r => r.Id == id, ct);

    public static void EnsureStatus(Recall recall, string expected)
    {
        if (recall.Status != expected)
        {
            throw new CustodyConflictException($"This step needs a recall in status {expected}, but it is {recall.Status}.");
        }
    }

    public static void EnsureSuperior(Recall recall, long custodianId)
    {
        if (recall.SuperiorCustodianId != custodianId)
        {
            throw new CustodyConflictException("Only the recalling superior can do this step.");
        }
    }

    public static void EnsureSubordinate(Recall recall, long custodianId)
    {
        if (recall.SubordinateCustodianId != custodianId)
        {
            throw new CustodyConflictException("Only the subordinate being recalled can do this step.");
        }
    }

    public static void Close(Recall recall, string status, string closedBy, string? reason)
    {
        recall.Status = status;
        recall.ClosedBy = closedBy;
        recall.ClosedAt = DateTimeOffset.UtcNow;
        recall.CloseReason = reason;
    }

    public static async Task<CatalogTemplateSnapshot> GetTemplateAsync(
        IMessageBus bus, long templateId, string field, CancellationToken ct) =>
        await bus.InvokeAsync<CatalogTemplateSnapshot?>(new GetTemplateSnapshot(templateId), ct)
            ?? throw VoucherLineRules.Invalid(field, "Unknown template.");
}

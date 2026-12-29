using Microsoft.EntityFrameworkCore;
using QLAC.BuildingBlocks.Auth;
using QLAC.Server.Modules.Catalog.Queries;
using QLAC.Server.Modules.Custody.Data;
using Wolverine;

namespace QLAC.Server.Modules.Custody.Queries;

public sealed record SerialMatch(string Serial, SerialHolding Holding, TemporaryDeclaration? Declaration, RetailAgent? Agent = null, LossReport? LossReport = null);

public sealed record FindSerial(string Serial);

public static class FindSerialHandler
{
    public static async Task<SerialMatch[]> Handle(
        FindSerial query,
        CustodyDbContext db,
        IMessageBus bus,
        ICurrentActorAccessor actorAccessor,
        CancellationToken ct)
    {
        var actor = actorAccessor.Current;
        if (!actor.IsOnboarded)
        {
            throw new ForbiddenAccessException("Unit assignment is required to look up serials.");
        }

        var serial = query.Serial.Trim();
        var candidates = await bus.InvokeAsync<TemplateSerial[]>(new FindTemplatesBySerial(serial), ct);
        var matches = new List<SerialMatch>();
        foreach (var (templateId, sequence) in candidates)
        {
            var holding = await db.SerialHoldings.AsNoTracking().SingleOrDefaultAsync(
                h => h.TemplateId == templateId && h.SeqFrom <= sequence && h.SeqTo >= sequence, ct);
            if (holding is null || !actor.CanViewCustodian(holding.CustodianId))
            {
                continue;
            }

            var declaration = holding.TemporaryDeclarationId is { } declarationId
                ? await db.TemporaryDeclarations.AsNoTracking()
                    .Include(d => d.Lines)
                    .SingleAsync(d => d.Id == declarationId, ct)
                : null;
            var agent = holding.RetailAgentId is { } agentId
                ? await db.RetailAgents.AsNoTracking().SingleAsync(a => a.Id == agentId, ct)
                : null;
            var lossReport = holding.LossReportId is { } lossReportId
                ? await db.LossReports.AsNoTracking()
                    .Include(r => r.Lines)
                    .SingleAsync(r => r.Id == lossReportId, ct)
                : null;
            matches.Add(new SerialMatch(serial, holding, declaration, agent, lossReport));
        }

        return [.. matches];
    }
}

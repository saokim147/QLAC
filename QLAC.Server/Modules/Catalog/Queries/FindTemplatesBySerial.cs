using Microsoft.EntityFrameworkCore;
using QLAC.Server.Modules.Catalog.Data;

namespace QLAC.Server.Modules.Catalog.Queries;

public sealed record TemplateSerial(long TemplateId, long Sequence);

public sealed record FindTemplatesBySerial(string Serial);

public static class FindTemplatesBySerialHandler
{
    public static async Task<TemplateSerial[]> Handle(
        FindTemplatesBySerial query,
        CatalogDbContext db,
        CancellationToken ct)
    {
        var sequenceBySchema = new Dictionary<long, long>();
        foreach (var schema in await db.SerialSchemas.AsNoTracking().ToListAsync(ct))
        {
            if (SerialNumberCodec.TryParseSequence(query.Serial, schema, out var sequence))
            {
                sequenceBySchema[schema.Id] = sequence;
            }
        }

        var templates = await db.PublicationTemplates.AsNoTracking()
            .Where(t => t.CertificateDetail!.SerialSchemaId != null &&
                sequenceBySchema.Keys.Contains(t.CertificateDetail.SerialSchemaId.Value))
            .OrderBy(t => t.Id)
            .Select(t => new { t.Id, SchemaId = t.CertificateDetail!.SerialSchemaId!.Value })
            .ToListAsync(ct);
        return [.. templates.Select(t => new TemplateSerial(t.Id, sequenceBySchema[t.SchemaId]))];
    }
}

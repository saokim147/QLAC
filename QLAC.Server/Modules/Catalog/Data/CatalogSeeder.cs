using Bogus;
using Microsoft.EntityFrameworkCore;

namespace QLAC.Server.Modules.Catalog.Data;

/// <summary>
/// Seeds an empty catalog: the shared reference rows (packaging units, printers, serial schemas — the same
/// statements ops can run by hand from <c>scripts/seed-catalog-refs.sql</c>) and deterministic demo data
/// (Bogus, fixed seed). Idempotent: existing reference rows are kept; demo data is only added when no template exists.
/// </summary>
public static class CatalogSeeder
{
    private const int RandomSeed = 20261215;
    private const string ReferenceScriptResource = "QLAC.Server.Modules.Catalog.Data.seed-catalog-refs.sql";

    // Reference ids fixed by the script; the frontend resolves them statically (frontend/src/lib/reference-data.ts).
    private const long BookUnitId = 1; // Quyển
    private const long SheetUnitId = 3; // Tờ
    private const long BoxUnitId = 4; // Thùng

    /// <summary>
    /// Demo products, each with the serial schema it prints under or null for quantity tracking.
    /// Schemas #1, #6 and #7 stay unused so new serialized templates can be created.
    /// </summary>
    private static readonly (string Line, string InsuredObject, int? SerialSchemaId)[] Products =
    [
        ("Bảo hiểm xe cơ giới", "Xe ô tô", 2),
        ("Bảo hiểm xe cơ giới", "Xe mô tô, xe máy", 5),
        ("Bảo hiểm sức khỏe", "Sức khỏe cá nhân", null),
        ("Bảo hiểm du lịch", "Hành khách du lịch", 3),
        ("Bảo hiểm tai nạn", "Tai nạn con người", 4),
        ("Bảo hiểm tài sản", "Nhà tư nhân", null),
        ("Bảo hiểm hàng hóa", "Hàng hóa vận chuyển", null),
        ("Bảo hiểm cháy nổ", "Tài sản cháy nổ bắt buộc", null),
    ];

    public static async Task SeedAsync(CatalogDbContext db, CancellationToken ct = default)
    {
        await db.Database.ExecuteSqlRawAsync(await ReadReferenceScriptAsync(ct), ct);
        if (await db.PublicationTemplates.AnyAsync(ct))
            return;

        var faker = new Faker("vi")
        {
            Random = new Randomizer(RandomSeed)
        };
        var printerIds = await db.Printers.Select(p => p.Id).ToListAsync(ct);
        var schemas = await db.SerialSchemas.ToDictionaryAsync(s => s.Id, ct);

        var templates = new List<(PublicationTemplate Template, SerialSchema? Schema)>();
        for (var i = 0; i < Products.Length; i++)
        {
            var (line, insuredObject, schemaId) = Products[i];
            var schema = schemaId is { } id ? schemas[id] : null;
            var hq = i % 2 == 0;
            var lineCode = line.Split(' ').Last()[..Math.Min(3, line.Split(' ').Last().Length)].ToUpperInvariant();

            templates.Add((new PublicationTemplate
            {
                Code = $"GCN-{lineCode}-{i + 1:00}",
                Version = 1,
                Name = $"Giấy chứng nhận {line.ToLowerInvariant()} - {insuredObject}",
                ItemKind = "CERTIFICATE",
                LineOfBusiness = line,
                InsuredObject = insuredObject,
                InsuranceProductRef = 1000 + i,
                PromulgationDecision = $"QĐ-{faker.Random.Int(100, 999)}/{faker.Date.Past(2).Year}/BH",
                ApprovedAt = DateOnly.FromDateTime(faker.Date.Past(2)),
                ApprovedBy = faker.Name.FullName(),
                Status = "ACTIVE",
                OwnershipScope = hq ? "HQ_SHARED" : "BRANCH_LOCKED",
                OwnerUnitId = hq ? null : faker.Random.Long(1, 20),
                DistributionUnitId = schema is null ? BoxUnitId : BookUnitId,
                ManagementUnitId = SheetUnitId,
            }, schema));
        }

        foreach (var (template, _) in templates)
            db.PublicationTemplates.Add(template);
        await db.SaveChangesAsync(ct);

        foreach (var (template, schema) in templates)
        {
            db.CertificateTemplateDetails.Add(new CertificateTemplateDetail
            {
                TemplateId = template.Id,
                TrackingMode = schema is null ? "QUANTITY" : "SERIALIZED",
                SerialSchemaId = schema?.Id,
                PlyCount = faker.Random.Int(1, 3),
                ContentMode = faker.PickRandom("WITH_CONTENT", "BLANK"),
            });
        }
        await db.SaveChangesAsync(ct);

        // Print batches: contiguous, non-overlapping serial ranges per serialized template.
        foreach (var (template, schema) in templates)
        {
            long nextSequence = 1;
            var batchCount = faker.Random.Int(2, 4);
            for (var b = 0; b < batchCount; b++)
            {
                var quantity = faker.Random.Int(5, 50) * 100;
                var batch = new PrintBatch
                {
                    TemplateId = template.Id,
                    PrinterId = faker.PickRandom(printerIds),
                    PrintedOn = DateOnly.FromDateTime(faker.Date.Past(1)),
                    Quantity = quantity,
                    QuantityUnitId = template.DistributionUnitId,
                    UnitCost = Math.Round(faker.Random.Decimal(300, 2500), 0),
                    Currency = "VND",
                    Status = "COMPLETED",
                };
                if (schema is not null)
                {
                    batch.SerialFrom = SerialNumberCodec.Format(nextSequence, schema);
                    batch.SerialTo = SerialNumberCodec.Format(nextSequence + quantity - 1, schema);
                    nextSequence += quantity;
                }
                db.PrintBatches.Add(batch);
            }
        }
        await db.SaveChangesAsync(ct);
    }

    private static async Task<string> ReadReferenceScriptAsync(CancellationToken ct)
    {
        await using var stream = typeof(CatalogSeeder).Assembly.GetManifestResourceStream(ReferenceScriptResource)
            ?? throw new InvalidOperationException($"{ReferenceScriptResource} is not embedded in the server assembly.");
        using var reader = new StreamReader(stream);
        return await reader.ReadToEndAsync(ct);
    }
}

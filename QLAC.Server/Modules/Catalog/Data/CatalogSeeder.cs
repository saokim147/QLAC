using Bogus;
using Microsoft.EntityFrameworkCore;

namespace QLAC.Server.Modules.Catalog.Data;

/// <summary>
/// Seeds realistic, deterministic demo data (Bogus, fixed seed) for the Catalog module.
/// Idempotent: does nothing when packaging units already exist.
/// </summary>
public static class CatalogSeeder
{
    private const int RandomSeed = 20261215;

    private static readonly string[] UnitNames = ["Tờ", "Cuốn", "Tập", "Hộp", "Thùng", "Bộ"];

    private static readonly (string Line, string Object)[] Products =
    [
        ("Bảo hiểm xe cơ giới", "Xe ô tô"),
        ("Bảo hiểm xe cơ giới", "Xe mô tô, xe máy"),
        ("Bảo hiểm sức khỏe", "Sức khỏe cá nhân"),
        ("Bảo hiểm du lịch", "Hành khách du lịch"),
        ("Bảo hiểm tai nạn", "Tai nạn con người"),
        ("Bảo hiểm tài sản", "Nhà tư nhân"),
        ("Bảo hiểm hàng hóa", "Hàng hóa vận chuyển"),
        ("Bảo hiểm cháy nổ", "Tài sản cháy nổ bắt buộc"),
    ];

    public static async Task SeedAsync(CatalogDbContext db, CancellationToken ct = default)
    {
        if (await db.PackagingUnits.AnyAsync(ct))
            return;

        Randomizer.Seed = new Random(RandomSeed);
        var faker = new Faker("vi");

        var units = UnitNames.Select(n => new PackagingUnit { Name = n }).ToList();
        db.PackagingUnits.AddRange(units);

        var printers = new Faker<Printer>("vi")
            .RuleFor(p => p.Name, f => $"Công ty In {f.Company.CompanyName()}")
            .RuleFor(p => p.TaxCode, f => f.Random.Replace("##########"))
            .RuleFor(p => p.Address, f => f.Address.FullAddress())
            .RuleFor(p => p.BusinessLine, _ => "In ấn chứng từ, ấn chỉ bảo hiểm")
            .Generate(5);
        printers = [.. printers.DistinctBy(p => p.TaxCode)];
        db.Printers.AddRange(printers);
        await db.SaveChangesAsync(ct);

        var sheet = units.First(u => u.Name == "Tờ");
        var book = units.First(u => u.Name == "Cuốn");
        var box = units.First(u => u.Name == "Hộp");

        var templates = new List<(PublicationTemplate Template, SerialSchema? Schema)>();
        for (var i = 0; i < Products.Length; i++)
        {
            var (line, insuredObject) = Products[i];
            var serialized = i % 3 != 2;
            var hq = i % 2 == 0;
            var code = $"GCN-{line.Split(' ').Last()[..Math.Min(3, line.Split(' ').Last().Length)].ToUpperInvariant()}-{i + 1:00}";

            SerialSchema? schema = null;
            if (serialized)
            {
                var prefix = $"{(char)('A' + i)}{faker.Random.String2(1, "ABCDEFGHJKLMNPQRSTUVWXYZ")}";
                schema = new SerialSchema
                {
                    Kind = "PREFIXED",
                    Prefix = prefix,
                    SequenceLength = 8,
                    BarcodeType = faker.PickRandom("CODE128", "QR"),
                    HasVoluntarySerial = false,
                };
            }

            var template = new PublicationTemplate
            {
                Code = code,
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
                DistributionUnitId = (serialized ? sheet : box).Id,
                ManagementUnitId = (serialized ? book : box).Id,
            };
            templates.Add((template, schema));
        }

        foreach (var (_, schema) in templates.Where(t => t.Schema is not null))
            db.SerialSchemas.Add(schema!);
        await db.SaveChangesAsync(ct);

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
                    PrinterId = faker.PickRandom(printers).Id,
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
}

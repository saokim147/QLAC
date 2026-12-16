using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using QLAC.Server.Modules.Catalog.Commands;
using QLAC.Server.Modules.Catalog.Data;
using Xunit;

namespace QLAC.Server.Tests.Catalog;

public class TemplateImageStorageAndMigrationTests(ModuleTestHost host) : IClassFixture<ModuleTestHost>, IAsyncLifetime
{
    private static readonly byte[] SamplePngBytes =
    [
        0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A,
        0x00, 0x00, 0x00, 0x0D, 0x49, 0x48, 0x44, 0x52,
        0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
        0x08, 0x06, 0x00, 0x00, 0x00, 0x1F, 0x15, 0xC4,
        0x89, 0x00, 0x00, 0x00, 0x0A, 0x49, 0x44, 0x41,
        0x54, 0x78, 0x9C, 0x63, 0x00, 0x01, 0x00, 0x00,
        0x05, 0x00, 0x01, 0x0D, 0x0A, 0x2D, 0xB4, 0x00,
        0x00, 0x00, 0x00, 0x49, 0x45, 0x4E, 0x44, 0xAE,
        0x42, 0x60, 0x82
    ];

    private MinioTestStorage _minio = null!;
    private ModuleTestDatabase _database = null!;
    private long _templateId;

    public async Task InitializeAsync()
    {
        _minio = await MinioTestStorage.CreateAsync();
        _database = await host.CreateDatabaseAsync(_minio.Storage);

        var unit = new PackagingUnit { Name = "Sheet" };
        var schema = new SerialSchema { Kind = "PREFIXED", Prefix = "IMG-", SequenceLength = 4 };
        await _database.SeedCatalogAsync(unit, schema);

        await using var scope = _database.CreateScope();
        _templateId = await scope.InvokeAsync<long>(new CreateCertificateTemplateRequest(
            Code: "AC-IMG-01",
            Version: 1,
            Name: "Ấn chỉ kiểm thử hình ảnh",
            PromulgationDecision: "QD-IMG-01",
            ApprovedAt: new DateOnly(2026, 12, 16),
            OwnershipScope: "HQ_SHARED",
            DistributionUnitId: unit.Id,
            ManagementUnitId: unit.Id,
            TrackingMode: "SERIALIZED",
            PlyCount: 3,
            ContentMode: "WITH_CONTENT",
            SerialSchemaId: schema.Id));
    }

    public async Task DisposeAsync()
    {
        if (_database is not null)
        {
            await _database.DisposeAsync();
        }

        if (_minio is not null)
        {
            await _minio.DisposeAsync();
        }
    }

    [Fact]
    public async Task Object_storage_returns_null_when_bucket_or_object_does_not_exist()
    {
        Assert.False(await _minio.Storage.ExistsAsync("templates/1/missing.png"));
        Assert.Null(await _minio.Storage.GetAsync("templates/1/missing.png"));
    }

    [Fact]
    public async Task Object_storage_creates_bucket_and_roundtrips_image_bytes_in_minio()
    {
        const string key = "templates/1/front-specimen.png";

        await using (var input = new MemoryStream(SamplePngBytes, writable: false))
        {
            await _minio.Storage.PutAsync(key, input, "image/png");
        }

        Assert.True(await _minio.Storage.ExistsAsync(key));

        await using (var stored = await _minio.Storage.GetAsync(key))
        {
            Assert.NotNull(stored);
            Assert.Equal("image/png", stored!.ContentType);
            Assert.Equal(SamplePngBytes.Length, stored.ContentLength);
            Assert.False(string.IsNullOrWhiteSpace(stored.ETag));

            using var downloaded = new MemoryStream();
            await stored.Content.CopyToAsync(downloaded);
            Assert.Equal(SamplePngBytes, downloaded.ToArray());
        }

        await _minio.Storage.DeleteAsync(key);

        Assert.False(await _minio.Storage.ExistsAsync(key));
        Assert.Null(await _minio.Storage.GetAsync(key));

        // Repeated delete must be idempotent.
        await _minio.Storage.DeleteAsync(key);
    }

    [Fact]
    public async Task Migration_persists_template_images_hides_storage_key_in_json_and_cascades_on_delete()
    {
        var uploadedAt = new DateTimeOffset(2026, 12, 16, 7, 0, 0, TimeSpan.Zero);

        await using (var writer = _database.CreateCatalogContext())
        {
            writer.PublicationTemplateImages.AddRange(
                new PublicationTemplateImage
                {
                    TemplateId = _templateId,
                    Kind = "FRONT",
                    Caption = "Mặt trước",
                    StorageKey = $"templates/{_templateId}/front.png",
                    FileName = "front.png",
                    ContentType = "image/png",
                    ByteSize = SamplePngBytes.Length,
                    Sha256Hash = "abc123front",
                    SortOrder = 1,
                    UploadedAt = uploadedAt
                },
                new PublicationTemplateImage
                {
                    TemplateId = _templateId,
                    Kind = "PLY",
                    PlyNumber = 2,
                    Caption = "Liên 2 giao khách hàng",
                    StorageKey = $"templates/{_templateId}/ply-2.png",
                    FileName = "ply-2.png",
                    ContentType = "image/png",
                    ByteSize = SamplePngBytes.Length,
                    Sha256Hash = "abc123ply2",
                    SortOrder = 2,
                    UploadedAt = uploadedAt
                });
            await writer.SaveChangesAsync();
        }

        await using (var reader = _database.CreateCatalogContext())
        {
            var template = await reader.PublicationTemplates
                .AsNoTracking()
                .Include(t => t.Images.OrderBy(i => i.SortOrder))
                .SingleAsync(t => t.Id == _templateId);

            Assert.Equal(2, template.Images.Count);
            Assert.Equal(("FRONT", (int?)null, $"templates/{_templateId}/front.png"),
                (template.Images[0].Kind, template.Images[0].PlyNumber, template.Images[0].StorageKey));
            Assert.Equal(("PLY", 2, "Liên 2 giao khách hàng"),
                (template.Images[1].Kind, template.Images[1].PlyNumber, template.Images[1].Caption));

            using var json = JsonDocument.Parse(JsonSerializer.Serialize(template.Images[0], JsonSerializerOptions.Web));
            Assert.False(json.RootElement.TryGetProperty("storageKey", out _));
            Assert.Equal("FRONT", json.RootElement.GetProperty("kind").GetString());
        }

        await using (var deleter = _database.CreateCatalogContext())
        {
            var template = await deleter.PublicationTemplates.SingleAsync(t => t.Id == _templateId);
            deleter.PublicationTemplates.Remove(template);
            await deleter.SaveChangesAsync();
        }

        await using (var verifier = _database.CreateCatalogContext())
        {
            Assert.Empty(await verifier.PublicationTemplateImages.ToListAsync());
        }
    }

    [Theory]
    [InlineData("UNKNOWN", null, 100, "templates/invalid-kind.png")]
    [InlineData("PLY", null, 100, "templates/ply-missing-number.png")]
    [InlineData("PLY", 0, 100, "templates/ply-zero.png")]
    [InlineData("FRONT", 1, 100, "templates/front-with-ply.png")]
    [InlineData("BACK", null, 0, "templates/zero-bytes.png")]
    public async Task Database_check_constraints_reject_invalid_image_rows(
        string kind,
        int? plyNumber,
        long byteSize,
        string storageKey)
    {
        await using var db = _database.CreateCatalogContext();
        db.PublicationTemplateImages.Add(new PublicationTemplateImage
        {
            TemplateId = _templateId,
            Kind = kind,
            PlyNumber = plyNumber,
            StorageKey = storageKey,
            FileName = "sample.png",
            ContentType = "image/png",
            ByteSize = byteSize,
            Sha256Hash = "sha256",
            SortOrder = 0,
            UploadedAt = DateTimeOffset.UtcNow
        });

        var ex = await Assert.ThrowsAsync<DbUpdateException>(() => db.SaveChangesAsync());
        var pg = Assert.IsType<PostgresException>(ex.InnerException);
        Assert.Equal(PostgresErrorCodes.CheckViolation, pg.SqlState);
    }

    [Fact]
    public async Task Database_unique_index_rejects_duplicate_storage_key()
    {
        const string duplicateKey = "templates/shared/duplicate-key.png";

        await using (var first = _database.CreateCatalogContext())
        {
            first.PublicationTemplateImages.Add(new PublicationTemplateImage
            {
                TemplateId = _templateId,
                Kind = "FRONT",
                StorageKey = duplicateKey,
                FileName = "first.png",
                ContentType = "image/png",
                ByteSize = 128,
                Sha256Hash = "hash1",
                SortOrder = 0,
                UploadedAt = DateTimeOffset.UtcNow
            });
            await first.SaveChangesAsync();
        }

        await using (var second = _database.CreateCatalogContext())
        {
            second.PublicationTemplateImages.Add(new PublicationTemplateImage
            {
                TemplateId = _templateId,
                Kind = "BACK",
                StorageKey = duplicateKey,
                FileName = "second.png",
                ContentType = "image/png",
                ByteSize = 128,
                Sha256Hash = "hash2",
                SortOrder = 1,
                UploadedAt = DateTimeOffset.UtcNow
            });

            var ex = await Assert.ThrowsAsync<DbUpdateException>(() => second.SaveChangesAsync());
            var pg = Assert.IsType<PostgresException>(ex.InnerException);
            Assert.Equal(PostgresErrorCodes.UniqueViolation, pg.SqlState);
        }
    }
}

using System.Net;
using QLAC.Server.Modules.Catalog.Commands;
using QLAC.Server.Modules.Catalog.Data;
using QLAC.Server.Tests.TypedClient;
using Xunit;

namespace QLAC.Server.Tests.Catalog;

public class CertificateTemplateImageApiTests(ApiTestHost host) : IClassFixture<ApiTestHost>, IAsyncLifetime
{
    private static readonly byte[] ValidPng =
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

    private static readonly byte[] ValidJpeg =
    [
        0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10, 0x4A, 0x46,
        0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01,
        0x00, 0x01, 0x00, 0x00, 0xFF, 0xD9
    ];

    private static readonly byte[] ValidWebp =
    [
        (byte)'R', (byte)'I', (byte)'F', (byte)'F',
        0x10, 0x00, 0x00, 0x00,
        (byte)'W', (byte)'E', (byte)'B', (byte)'P',
        (byte)'V', (byte)'P', (byte)'8', (byte)' ',
        0x04, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00
    ];

    private PostgresTestDatabase _testDb = null!;
    private MinioTestStorage _minio = null!;
    private HttpClient _http = null!;
    private CatalogApiClient _catalog = null!;
    private long _unitId;
    private long _printerId;

    public async Task InitializeAsync()
    {
        _testDb = await PostgresTestDatabase.CreateSeededAsync();
        _minio = await MinioTestStorage.CreateAsync();
        _http = host.UseDatabase(_testDb, _minio.Storage);
        _catalog = new CatalogApiClient(_http);
        var unit = new PackagingUnit { Name = "Image unit" };
        var printer = new Printer { Name = "Image printer", TaxCode = "0300111222" };
        await _testDb.SeedCatalogAsync(unit, printer);
        (_unitId, _printerId) = (unit.Id, printer.Id);
    }

    public async Task DisposeAsync()
    {
        _http?.Dispose();

        if (_minio is not null)
        {
            await _minio.DisposeAsync();
        }

        if (_testDb is not null)
        {
            await _testDb.DisposeAsync();
        }
    }

    [Fact]
    public async Task Upload_list_stream_etag_and_delete_roundtrip_template_images()
    {
        var templateId = await CreateTemplateAsync("IMG-API-01", plyCount: 3);

        var back = await UploadImageAsync(templateId, "BACK", "mat-sau.jpg", ValidJpeg, caption: "Mặt sau quy tắc");
        var ply2 = await UploadImageAsync(templateId, "PLY", "lien-2.webp", ValidWebp, plyNumber: 2, caption: "Liên 2 khách hàng");
        var front = await UploadImageAsync(templateId, "FRONT", "mat-truoc.png", ValidPng, caption: "Mặt trước ấn chỉ");

        var fetched = (await _catalog.GetTemplateAsync(templateId)).Data;
        Assert.Equal([front.Id, back.Id, ply2.Id], fetched.Images.Select(i => i.Id));
        Assert.Equal(["FRONT", "BACK", "PLY"], fetched.Images.Select(i => i.Kind));
        Assert.Equal(2, fetched.Images[2].PlyNumber);

        var content = await _catalog.GetTemplateImageContentAsync(templateId, front.Id);
        Assert.Equal(HttpStatusCode.OK, content.Status);
        Assert.Equal("image/png", content.ContentType);
        Assert.Equal(ValidPng, content.Bytes);
        Assert.NotNull(content.ETag);

        var cached = await _catalog.GetTemplateImageContentAsync(templateId, front.Id, content.ETag);
        Assert.Equal(HttpStatusCode.NotModified, cached.Status);

        Assert.Equal(HttpStatusCode.NoContent, await _catalog.DeleteTemplateImageAsync(templateId, front.Id));

        var afterDelete = await _catalog.GetTemplateImageContentAsync(templateId, front.Id);
        Assert.Equal(HttpStatusCode.NotFound, afterDelete.Status);

        var replacementFront = await UploadImageAsync(templateId, "FRONT", "mat-truoc-v2.png", ValidPng);
        Assert.NotEqual(front.Id, replacementFront.Id);
    }

    [Fact]
    public async Task Upload_rejects_disguised_non_image_duplicate_front_and_out_of_range_ply()
    {
        var templateId = await CreateTemplateAsync("IMG-API-02", plyCount: 2);

        var fakeResponse = await _catalog.UploadTemplateImageAsync(templateId, "FRONT", "fake.png", "not-an-image"u8.ToArray());
        Assert.Equal(HttpStatusCode.BadRequest, fakeResponse.Status);

        await UploadImageAsync(templateId, "FRONT", "front.png", ValidPng);

        var duplicateResponse = await _catalog.UploadTemplateImageAsync(templateId, "FRONT", "front-2.png", ValidPng);
        Assert.Equal(HttpStatusCode.Conflict, duplicateResponse.Status);

        var invalidPlyResponse = await _catalog.UploadTemplateImageAsync(templateId, "PLY", "ply-3.png", ValidPng, plyNumber: 3);
        Assert.Equal(HttpStatusCode.Conflict, invalidPlyResponse.Status);
    }

    [Fact]
    public async Task Images_are_locked_against_upload_and_delete_once_print_batch_exists()
    {
        var templateId = await CreateTemplateAsync("IMG-API-03", plyCount: 2);
        var front = await UploadImageAsync(templateId, "FRONT", "front.png", ValidPng);

        var batchResponse = await _catalog.RecordPrintBatchAsync(new WritePrintBatchRequest(
            PrinterId: _printerId,
            PrintedOn: new DateOnly(2026, 12, 16),
            Quantity: 100,
            QuantityUnitId: _unitId,
            UnitCost: 1500m,
            Currency: "VND",
            TemplateId: templateId));
        Assert.Equal(HttpStatusCode.Created, batchResponse.Status);

        var uploadAfterPrint = await _catalog.UploadTemplateImageAsync(templateId, "BACK", "back.jpg", ValidJpeg);
        Assert.Equal(HttpStatusCode.Conflict, uploadAfterPrint.Status);

        Assert.Equal(HttpStatusCode.Conflict, await _catalog.DeleteTemplateImageAsync(templateId, front.Id));

        var readResponse = await _catalog.GetTemplateImageContentAsync(templateId, front.Id);
        Assert.Equal(HttpStatusCode.OK, readResponse.Status);
    }

    [Fact]
    public async Task Images_are_locked_when_template_is_retired_but_remain_viewable()
    {
        var templateId = await CreateTemplateAsync("IMG-API-04", plyCount: 2);
        var front = await UploadImageAsync(templateId, "FRONT", "front.png", ValidPng);

        Assert.Equal(HttpStatusCode.NoContent, await _catalog.RetireTemplateAsync(templateId));

        var uploadRetired = await _catalog.UploadTemplateImageAsync(templateId, "BACK", "back.jpg", ValidJpeg);
        Assert.Equal(HttpStatusCode.Conflict, uploadRetired.Status);

        Assert.Equal(HttpStatusCode.Conflict, await _catalog.DeleteTemplateImageAsync(templateId, front.Id));

        var readResponse = await _catalog.GetTemplateImageContentAsync(templateId, front.Id);
        Assert.Equal(HttpStatusCode.OK, readResponse.Status);
    }

    private async Task<long> CreateTemplateAsync(string code, int plyCount)
    {
        var result = await _catalog.CreateTemplateAsync(new CreateCertificateTemplateRequest(
            Code: code,
            Version: 1,
            Name: $"Mẫu {code}",
            PromulgationDecision: $"QD-{code}",
            ApprovedAt: new DateOnly(2026, 12, 16),
            OwnershipScope: "HQ_SHARED",
            DistributionUnitId: _unitId,
            ManagementUnitId: _unitId,
            TrackingMode: "QUANTITY",
            PlyCount: plyCount,
            ContentMode: "WITH_CONTENT"));
        Assert.Equal(HttpStatusCode.Created, result.Status);
        return result.Data;
    }

    private async Task<PublicationTemplateImage> UploadImageAsync(
        long templateId,
        string kind,
        string fileName,
        byte[] content,
        int? plyNumber = null,
        string? caption = null)
    {
        var result = await _catalog.UploadTemplateImageAsync(templateId, kind, fileName, content, plyNumber, caption);
        Assert.Equal(HttpStatusCode.Created, result.Status);
        return result.Data;
    }
}

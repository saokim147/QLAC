using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using QLAC.Server.BuildingBlocks.Endpoint;
using QLAC.Server.Modules.Catalog.Commands;
using QLAC.Server.Modules.Catalog.Data;
using Xunit;

namespace QLAC.Server.Tests.Catalog;

public class CertificateTemplateImageApiTests : IAsyncLifetime
{
    private const string TemplatesUrl = "/api/catalog/certificate-templates";
    private const string BatchesUrl = "/api/catalog/print-batches";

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
    private WebApplicationFactory<Program> _factory = null!;
    private HttpClient _client = null!;

    public async Task InitializeAsync()
    {
        _testDb = await PostgresTestDatabase.CreateAsync();
        _minio = await MinioTestStorage.CreateAsync();
        _factory = ApiTestFactory.Create(_testDb.ConnectionString, _minio.Options);
        _client = _factory.CreateClient();
    }

    public async Task DisposeAsync()
    {
        _client?.Dispose();
        if (_factory is not null)
        {
            await _factory.DisposeAsync();
        }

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

        var fetched = (await _client.GetFromJsonAsync<ApiResponse<PublicationTemplate>>($"{TemplatesUrl}/{templateId}"))!.Data!;
        Assert.Equal([front.Id, back.Id, ply2.Id], fetched.Images.Select(i => i.Id));
        Assert.Equal(["FRONT", "BACK", "PLY"], fetched.Images.Select(i => i.Kind));
        Assert.Equal(2, fetched.Images[2].PlyNumber);

        var contentUrl = $"{TemplatesUrl}/{templateId}/images/{front.Id}/content";
        var contentResponse = await _client.GetAsync(contentUrl);
        Assert.Equal(HttpStatusCode.OK, contentResponse.StatusCode);
        Assert.Equal("image/png", contentResponse.Content.Headers.ContentType?.MediaType);
        Assert.Equal(ValidPng, await contentResponse.Content.ReadAsByteArrayAsync());
        Assert.NotNull(contentResponse.Headers.ETag);

        using var cachedRequest = new HttpRequestMessage(HttpMethod.Get, contentUrl);
        cachedRequest.Headers.IfNoneMatch.Add(contentResponse.Headers.ETag!);
        var cachedResponse = await _client.SendAsync(cachedRequest);
        Assert.Equal(HttpStatusCode.NotModified, cachedResponse.StatusCode);

        var deleteResponse = await _client.DeleteAsync($"{TemplatesUrl}/{templateId}/images/{front.Id}");
        Assert.Equal(HttpStatusCode.NoContent, deleteResponse.StatusCode);

        var afterDelete = await _client.GetAsync(contentUrl);
        Assert.Equal(HttpStatusCode.NotFound, afterDelete.StatusCode);

        // Replacing FRONT after deleting the previous one succeeds.
        var replacementFront = await UploadImageAsync(templateId, "FRONT", "mat-truoc-v2.png", ValidPng);
        Assert.NotEqual(front.Id, replacementFront.Id);
    }

    [Fact]
    public async Task Upload_rejects_disguised_non_image_duplicate_front_and_out_of_range_ply()
    {
        var templateId = await CreateTemplateAsync("IMG-API-02", plyCount: 2);

        using (var fakeForm = BuildMultipart("FRONT", "fake.png", "not-an-image"u8.ToArray()))
        {
            var fakeResponse = await _client.PostAsync($"{TemplatesUrl}/{templateId}/images", fakeForm);
            Assert.Equal(HttpStatusCode.BadRequest, fakeResponse.StatusCode);
        }

        await UploadImageAsync(templateId, "FRONT", "front.png", ValidPng);

        using (var duplicateForm = BuildMultipart("FRONT", "front-2.png", ValidPng))
        {
            var duplicateResponse = await _client.PostAsync($"{TemplatesUrl}/{templateId}/images", duplicateForm);
            Assert.Equal(HttpStatusCode.Conflict, duplicateResponse.StatusCode);
        }

        using (var invalidPlyForm = BuildMultipart("PLY", "ply-3.png", ValidPng, plyNumber: 3))
        {
            var invalidPlyResponse = await _client.PostAsync($"{TemplatesUrl}/{templateId}/images", invalidPlyForm);
            Assert.Equal(HttpStatusCode.Conflict, invalidPlyResponse.StatusCode);
        }
    }

    [Fact]
    public async Task Images_are_locked_against_upload_and_delete_once_print_batch_exists()
    {
        var templateId = await CreateTemplateAsync("IMG-API-03", plyCount: 2);
        var front = await UploadImageAsync(templateId, "FRONT", "front.png", ValidPng);

        var batchResponse = await _client.PostAsJsonAsync(BatchesUrl, new WritePrintBatchRequest(
            PrinterId: 1,
            PrintedOn: new DateOnly(2026, 12, 16),
            Quantity: 100,
            QuantityUnitId: 1,
            UnitCost: 1500m,
            Currency: "VND",
            TemplateId: templateId));
        Assert.Equal(HttpStatusCode.Created, batchResponse.StatusCode);

        using (var backForm = BuildMultipart("BACK", "back.jpg", ValidJpeg))
        {
            var uploadAfterPrint = await _client.PostAsync($"{TemplatesUrl}/{templateId}/images", backForm);
            Assert.Equal(HttpStatusCode.Conflict, uploadAfterPrint.StatusCode);
        }

        var deleteAfterPrint = await _client.DeleteAsync($"{TemplatesUrl}/{templateId}/images/{front.Id}");
        Assert.Equal(HttpStatusCode.Conflict, deleteAfterPrint.StatusCode);

        // Existing image remains readable after lock.
        var readResponse = await _client.GetAsync($"{TemplatesUrl}/{templateId}/images/{front.Id}/content");
        Assert.Equal(HttpStatusCode.OK, readResponse.StatusCode);
    }

    [Fact]
    public async Task Images_are_locked_when_template_is_retired_but_remain_viewable()
    {
        var templateId = await CreateTemplateAsync("IMG-API-04", plyCount: 2);
        var front = await UploadImageAsync(templateId, "FRONT", "front.png", ValidPng);

        var retireResponse = await _client.DeleteAsync($"{TemplatesUrl}/{templateId}");
        Assert.Equal(HttpStatusCode.NoContent, retireResponse.StatusCode);

        using (var backForm = BuildMultipart("BACK", "back.jpg", ValidJpeg))
        {
            var uploadRetired = await _client.PostAsync($"{TemplatesUrl}/{templateId}/images", backForm);
            Assert.Equal(HttpStatusCode.Conflict, uploadRetired.StatusCode);
        }

        var deleteRetired = await _client.DeleteAsync($"{TemplatesUrl}/{templateId}/images/{front.Id}");
        Assert.Equal(HttpStatusCode.Conflict, deleteRetired.StatusCode);

        var readResponse = await _client.GetAsync($"{TemplatesUrl}/{templateId}/images/{front.Id}/content");
        Assert.Equal(HttpStatusCode.OK, readResponse.StatusCode);
    }

    private async Task<long> CreateTemplateAsync(string code, int plyCount)
    {
        var response = await _client.PostAsJsonAsync(TemplatesUrl, new CreateCertificateTemplateRequest(
            Code: code,
            Version: 1,
            Name: $"Mẫu {code}",
            PromulgationDecision: $"QD-{code}",
            ApprovedAt: new DateOnly(2026, 12, 16),
            OwnershipScope: "HQ_SHARED",
            DistributionUnitId: 1,
            ManagementUnitId: 1,
            TrackingMode: "QUANTITY",
            PlyCount: plyCount,
            ContentMode: "WITH_CONTENT"));
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<ApiResponse<long>>())!.Data;
    }

    private async Task<PublicationTemplateImage> UploadImageAsync(
        long templateId,
        string kind,
        string fileName,
        byte[] content,
        int? plyNumber = null,
        string? caption = null)
    {
        using var form = BuildMultipart(kind, fileName, content, plyNumber, caption);
        var response = await _client.PostAsync($"{TemplatesUrl}/{templateId}/images", form);
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        return (await response.Content.ReadFromJsonAsync<ApiResponse<PublicationTemplateImage>>())!.Data!;
    }

    private static MultipartFormDataContent BuildMultipart(
        string kind,
        string fileName,
        byte[] content,
        int? plyNumber = null,
        string? caption = null)
    {
        var form = new MultipartFormDataContent();
        var fileContent = new ByteArrayContent(content);
        fileContent.Headers.ContentType = new MediaTypeHeaderValue("application/octet-stream");
        form.Add(fileContent, "file", fileName);
        form.Add(new StringContent(kind), "kind");
        if (plyNumber.HasValue)
        {
            form.Add(new StringContent(plyNumber.Value.ToString()), "plyNumber");
        }

        if (!string.IsNullOrWhiteSpace(caption))
        {
            form.Add(new StringContent(caption), "caption");
        }

        return form;
    }
}

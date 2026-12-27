using System.Net;
using System.Net.Http.Headers;
using Microsoft.AspNetCore.WebUtilities;
using QLAC.BuildingBlocks.Pagination;
using QLAC.Server.Modules.Catalog.Commands;
using QLAC.Server.Modules.Catalog.Data;
using QLAC.Server.Modules.Catalog.Queries;

namespace QLAC.Server.Tests.TypedClient;

internal sealed class CatalogApiClient : TypedApiClient
{
    internal const string TemplatesUrl = "/api/v1/catalog/certificate-templates";
    internal const string BatchesUrl = "/api/v1/catalog/print-batches";
    internal const string PrintersUrl = "/api/v1/catalog/printers";

    public CatalogApiClient(HttpClient http)
        : base(http)
    {
    }

    public Task<ApiResult<long>> CreateTemplateAsync(CreateCertificateTemplateRequest request) =>
        PostAsync<long>(TemplatesUrl, request);

    public Task<ApiResult<PagedList<PublicationTemplate>>> GetTemplatesPageAsync(CertificateTemplateQuery query) =>
        GetAsync<PagedList<PublicationTemplate>>(QueryHelpers.AddQueryString(TemplatesUrl, new Dictionary<string, string?>
        {
            ["page"] = query.Page?.ToString(),
            ["pageSize"] = query.PageSize?.ToString(),
            ["search"] = query.Search,
            ["lineOfBusiness"] = query.LineOfBusiness,
            ["trackingMode"] = query.TrackingMode,
            ["ownershipScope"] = query.OwnershipScope,
            ["status"] = query.Status,
            ["sort"] = query.Sort,
            ["desc"] = query.Desc?.ToString().ToLowerInvariant(),
        }));

    public Task<ApiResult<PublicationTemplate[]>> ListAllTemplatesAsync() =>
        GetAsync<PublicationTemplate[]>(TemplatesUrl + "/all");

    public Task<ApiResult<PublicationTemplate>> GetTemplateAsync(long id) =>
        GetAsync<PublicationTemplate>($"{TemplatesUrl}/{id}");

    public Task<HttpStatusCode> UpdateTemplateAsync(long id, CreateCertificateTemplateRequest request) =>
        PutForStatusAsync($"{TemplatesUrl}/{id}", request);

    public Task<HttpStatusCode> RetireTemplateAsync(long id) =>
        DeleteForStatusAsync($"{TemplatesUrl}/{id}");

    public async Task<ApiResult<PublicationTemplateImage>> UploadTemplateImageAsync(
        long templateId,
        string kind,
        string fileName,
        byte[] content,
        int? plyNumber = null,
        string? caption = null)
    {
        using var form = new MultipartFormDataContent();
        var file = new ByteArrayContent(content);
        file.Headers.ContentType = new MediaTypeHeaderValue("application/octet-stream");
        form.Add(file, "file", fileName);
        form.Add(new StringContent(kind), "kind");
        if (plyNumber.HasValue)
        {
            form.Add(new StringContent(plyNumber.Value.ToString()), "plyNumber");
        }

        if (!string.IsNullOrWhiteSpace(caption))
        {
            form.Add(new StringContent(caption), "caption");
        }

        return await ReadEnvelopeAsync<PublicationTemplateImage>(
            await Http.PostAsync($"{TemplatesUrl}/{templateId}/images", form));
    }

    public async Task<FileResult> GetTemplateImageContentAsync(
        long templateId,
        long imageId,
        EntityTagHeaderValue? ifNoneMatch = null)
    {
        using var request = new HttpRequestMessage(
            HttpMethod.Get,
            $"{TemplatesUrl}/{templateId}/images/{imageId}/content");
        if (ifNoneMatch is not null)
        {
            request.Headers.IfNoneMatch.Add(ifNoneMatch);
        }

        using var response = await Http.SendAsync(request);
        var bytes = await response.Content.ReadAsByteArrayAsync();
        return new FileResult(
            response.StatusCode,
            response.Content.Headers.ContentType?.MediaType,
            bytes,
            response.Headers.ETag);
    }

    public Task<HttpStatusCode> DeleteTemplateImageAsync(long templateId, long imageId) =>
        DeleteForStatusAsync($"{TemplatesUrl}/{templateId}/images/{imageId}");

    public Task<ApiResult<long>> RecordPrintBatchAsync(WritePrintBatchRequest request) =>
        PostAsync<long>(BatchesUrl, request);

    public Task<ApiResult<PrintBatchPage>> GetPrintBatchesPageAsync(PrintBatchQuery query) =>
        GetAsync<PrintBatchPage>(QueryHelpers.AddQueryString(BatchesUrl, new Dictionary<string, string?>
        {
            ["page"] = query.Page?.ToString(),
            ["pageSize"] = query.PageSize?.ToString(),
            ["templateId"] = query.TemplateId?.ToString(),
            ["printerId"] = query.PrinterId?.ToString(),
            ["printedFrom"] = query.PrintedFrom?.ToString("O"),
            ["printedTo"] = query.PrintedTo?.ToString("O"),
        }));

    public Task<ApiResult<PrintBatch[]>> ListAllPrintBatchesAsync() =>
        GetAsync<PrintBatch[]>(BatchesUrl + "/all");

    public Task<ApiResult<PrintBatch>> GetPrintBatchAsync(long id) =>
        GetAsync<PrintBatch>($"{BatchesUrl}/{id}");

    public Task<HttpStatusCode> UpdatePrintBatchAsync(long id, WritePrintBatchRequest request) =>
        PutForStatusAsync($"{BatchesUrl}/{id}", request);

    public Task<HttpStatusCode> DeletePrintBatchAsync(long id) =>
        DeleteForStatusAsync($"{BatchesUrl}/{id}");

    public Task<ApiResult<long>> CreatePrinterAsync(WritePrinterRequest request) =>
        PostAsync<long>(PrintersUrl, request);

    public Task<ApiResult<PagedList<Printer>>> GetPrintersPageAsync(PrinterQuery query) =>
        GetAsync<PagedList<Printer>>(QueryHelpers.AddQueryString(PrintersUrl, new Dictionary<string, string?>
        {
            ["page"] = query.Page?.ToString(),
            ["pageSize"] = query.PageSize?.ToString(),
            ["search"] = query.Search,
            ["status"] = query.Status,
            ["sort"] = query.Sort,
            ["desc"] = query.Desc?.ToString().ToLowerInvariant(),
        }));

    public Task<ApiResult<Printer[]>> ListAllPrintersAsync() =>
        GetAsync<Printer[]>(PrintersUrl + "/all");

    public Task<ApiResult<Printer>> GetPrinterAsync(long id) =>
        GetAsync<Printer>($"{PrintersUrl}/{id}");

    public Task<HttpStatusCode> UpdatePrinterAsync(long id, WritePrinterRequest request) =>
        PutForStatusAsync($"{PrintersUrl}/{id}", request);

    public Task<HttpStatusCode> RetirePrinterAsync(long id) =>
        DeleteForStatusAsync($"{PrintersUrl}/{id}");
}

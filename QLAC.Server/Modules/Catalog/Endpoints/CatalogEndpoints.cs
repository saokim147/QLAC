using FluentValidation;
using Microsoft.EntityFrameworkCore;
using Microsoft.Net.Http.Headers;
using Npgsql;
using QLAC.BuildingBlocks.Auth;
using QLAC.BuildingBlocks.Endpoint;
using QLAC.BuildingBlocks.Pagination;
using QLAC.Server.Modules.Catalog.Commands;
using QLAC.Server.Modules.Catalog.Data;
using QLAC.Server.Modules.Catalog.Queries;
using Wolverine;

namespace QLAC.Server.Modules.Catalog.Endpoints;

public class CatalogEndpoints : IEndpoint
{
    public void MapEndpoint(IEndpointRouteBuilder app)
    {
        var catalog = app.MapGroup("/catalog")
            .RequireAuthorization(AuthPolicies.OnboardedUser)
            .AddEndpointFilter(MapCatalogErrors);

        var templates = catalog.MapGroup("/certificate-templates");
        templates.MapPost("", CreateCertificateTemplate)
            .RequireAuthorization(Permissions.CatalogWrite)
            .Produces<ApiResponse<long>>(StatusCodes.Status201Created);
        templates.MapGet("", GetCertificateTemplatesPage)
            .Produces<ApiResponse<PagedList<PublicationTemplate>>>();
        templates.MapGet("/all", ListCertificateTemplates)
            .Produces<ApiResponse<PublicationTemplate[]>>();
        templates.MapGet("/{id:long}", GetCertificateTemplate);
        templates.MapPut("/{id:long}", UpdateCertificateTemplate)
            .RequireAuthorization(Permissions.CatalogWrite);
        templates.MapDelete("/{id:long}", RetireCertificateTemplate)
            .RequireAuthorization(Permissions.CatalogWrite);
        templates.MapPost("/{id:long}/images", UploadCertificateTemplateImage)
            .RequireAuthorization(Permissions.CatalogWrite)
            .DisableAntiforgery()
            .Produces<ApiResponse<PublicationTemplateImage>>(StatusCodes.Status201Created);
        templates.MapGet("/{id:long}/images/{imageId:long}/content", GetCertificateTemplateImageContent);
        templates.MapDelete("/{id:long}/images/{imageId:long}", DeleteCertificateTemplateImage)
            .RequireAuthorization(Permissions.CatalogWrite);

        var batches = catalog.MapGroup("/print-batches");
        batches.MapPost("", RecordPrintBatch)
            .RequireAuthorization(Permissions.CatalogWrite)
            .Produces<ApiResponse<long>>(StatusCodes.Status201Created);
        batches.MapGet("", GetPrintBatchesPage)
            .Produces<ApiResponse<PrintBatchPage>>();
        batches.MapGet("/all", ListPrintBatches)
            .Produces<ApiResponse<PrintBatch[]>>();
        batches.MapGet("/{id:long}", GetPrintBatch);
        batches.MapPut("/{id:long}", UpdatePrintBatch)
            .RequireAuthorization(Permissions.CatalogWrite);
        batches.MapDelete("/{id:long}", DeletePrintBatch)
            .RequireAuthorization(Permissions.CatalogWrite);

        var printers = catalog.MapGroup("/printers");
        printers.MapPost("", CreatePrinter)
            .RequireAuthorization(Permissions.CatalogWrite)
            .Produces<ApiResponse<long>>(StatusCodes.Status201Created);
        printers.MapGet("", GetPrintersPage)
            .Produces<ApiResponse<PagedList<Printer>>>();
        printers.MapGet("/all", ListPrinters)
            .Produces<ApiResponse<Printer[]>>();
        printers.MapGet("/{id:long}", GetPrinter);
        printers.MapPut("/{id:long}", UpdatePrinter)
            .RequireAuthorization(Permissions.CatalogWrite);
        printers.MapDelete("/{id:long}", RetirePrinter)
            .RequireAuthorization(Permissions.CatalogWrite);
    }

    private static async Task<IResult> CreateCertificateTemplate(
        CreateCertificateTemplateRequest request,
        IMessageBus bus,
        CancellationToken ct)
    {
        var id = await bus.InvokeAsync<long>(request, ct);
        return ApiResponses.Created($"/api/v1/catalog/certificate-templates/{id}", id, "Certificate template created.");
    }

    private static async Task<IResult> GetCertificateTemplatesPage(
        [AsParameters] CertificateTemplateQuery query,
        IMessageBus bus,
        CancellationToken ct)
    {
        var page = await bus.InvokeAsync<PagedList<PublicationTemplate>>(query, ct);
        return ApiResponses.Ok(page);
    }

    private static async Task<IResult> ListCertificateTemplates(
        IMessageBus bus,
        CancellationToken ct)
    {
        var items = await bus.InvokeAsync<PublicationTemplate[]>(new ListCertificateTemplates(), ct);
        return ApiResponses.Ok(items);
    }

    private static async Task<IResult> GetCertificateTemplate(
        long id,
        IMessageBus bus,
        CancellationToken ct)
    {
        var template = await bus.InvokeAsync<PublicationTemplate?>(new GetCertificateTemplate(id), ct);
        return ApiResponses.Found(template, "Certificate template");
    }

    private static async Task<IResult> UpdateCertificateTemplate(
        long id,
        CreateCertificateTemplateRequest request,
        IMessageBus bus,
        CancellationToken ct)
    {
        var updated = await bus.InvokeAsync<bool>(new UpdateCertificateTemplate(id, request), ct);
        return ApiResponses.Changed(updated, "Certificate template");
    }

    private static async Task<IResult> RetireCertificateTemplate(
        long id,
        IMessageBus bus,
        CancellationToken ct)
    {
        var retired = await bus.InvokeAsync<bool>(new RetireCertificateTemplate(id), ct);
        return ApiResponses.Changed(retired, "Certificate template");
    }

    private static async Task<IResult> UploadCertificateTemplateImage(
        long id,
        HttpRequest request,
        IMessageBus bus,
        CancellationToken ct)
    {
        if (!request.HasFormContentType)
        {
            return ApiResponses.Error(StatusCodes.Status400BadRequest, "Multipart form-data request is required.");
        }

        var form = await request.ReadFormAsync(ct);
        var file = form.Files.GetFile("file");
        if (file is null || file.Length == 0)
        {
            return ApiResponses.Error(
                StatusCodes.Status400BadRequest,
                "Validation failed.",
                [new ApiError("File", "NotEmptyValidator", "An image file is required.")]);
        }

        if (file.Length > TemplateImageFormat.MaxImageBytes)
        {
            return ApiResponses.Error(
                StatusCodes.Status400BadRequest,
                "Validation failed.",
                [new ApiError("Content", "MaxFileSize", "Image size must not exceed 5 MB.")]);
        }

        var kind = form["kind"].ToString().Trim().ToUpperInvariant();
        var caption = form.TryGetValue("caption", out var captionValue) ? captionValue.ToString() : null;

        int? plyNumber = null;
        if (form.TryGetValue("plyNumber", out var plyRaw) && !string.IsNullOrWhiteSpace(plyRaw))
        {
            if (!int.TryParse(plyRaw, out var parsedPly))
            {
                return ApiResponses.Error(
                    StatusCodes.Status400BadRequest,
                    "Validation failed.",
                    [new ApiError("PlyNumber", "InvalidInteger", "Ply number must be an integer.")]);
            }

            plyNumber = parsedPly;
        }

        int? sortOrder = null;
        if (form.TryGetValue("sortOrder", out var sortRaw) && !string.IsNullOrWhiteSpace(sortRaw))
        {
            if (!int.TryParse(sortRaw, out var parsedSort))
            {
                return ApiResponses.Error(
                    StatusCodes.Status400BadRequest,
                    "Validation failed.",
                    [new ApiError("SortOrder", "InvalidInteger", "Sort order must be an integer.")]);
            }

            sortOrder = parsedSort;
        }

        byte[] bytes;
        await using (var input = file.OpenReadStream())
        using (var buffer = new MemoryStream((int)file.Length))
        {
            await input.CopyToAsync(buffer, ct);
            bytes = buffer.ToArray();
        }

        var created = await bus.InvokeAsync<PublicationTemplateImage?>(
            new UploadCertificateTemplateImage(
                TemplateId: id,
                Kind: kind,
                FileName: file.FileName,
                Content: bytes,
                PlyNumber: plyNumber,
                Caption: caption,
                SortOrder: sortOrder),
            ct);

        return created is null
            ? ApiResponses.NotFound("Certificate template")
            : ApiResponses.Created(
                $"/api/v1/catalog/certificate-templates/{id}/images/{created.Id}/content",
                created,
                "Certificate template image uploaded.");
    }

    private static async Task<IResult> GetCertificateTemplateImageContent(
        long id,
        long imageId,
        HttpContext httpContext,
        IMessageBus bus,
        CancellationToken ct)
    {
        var content = await bus.InvokeAsync<TemplateImageContent?>(
            new GetCertificateTemplateImageContent(id, imageId),
            ct);

        if (content is null)
        {
            return ApiResponses.NotFound("Certificate template image");
        }

        var etagValue = $"\"{content.Sha256Hash}\"";
        if (httpContext.Request.Headers.IfNoneMatch.Contains(etagValue))
        {
            await content.Stored.DisposeAsync();
            httpContext.Response.Headers.ETag = etagValue;
            return TypedResults.StatusCode(StatusCodes.Status304NotModified);
        }

        httpContext.Response.RegisterForDisposeAsync(content.Stored);
        httpContext.Response.Headers.CacheControl = "private, max-age=86400, immutable";
        return TypedResults.Stream(
            content.Stored.Content,
            contentType: content.Stored.ContentType,
            entityTag: new EntityTagHeaderValue(etagValue));
    }

    private static async Task<IResult> DeleteCertificateTemplateImage(
        long id,
        long imageId,
        IMessageBus bus,
        CancellationToken ct)
    {
        var deleted = await bus.InvokeAsync<bool>(new DeleteCertificateTemplateImage(id, imageId), ct);
        return ApiResponses.Changed(deleted, "Certificate template image");
    }

    private static async Task<IResult> RecordPrintBatch(
        WritePrintBatchRequest request,
        IMessageBus bus,
        CancellationToken ct)
    {
        var id = await bus.InvokeAsync<long>(request, ct);
        return ApiResponses.Created($"/api/v1/catalog/print-batches/{id}", id, "Print batch recorded.");
    }

    private static async Task<IResult> GetPrintBatchesPage(
        [AsParameters] PrintBatchQuery query,
        IMessageBus bus,
        CancellationToken ct)
    {
        var page = await bus.InvokeAsync<PrintBatchPage>(query, ct);
        return ApiResponses.Ok(page);
    }

    private static async Task<IResult> ListPrintBatches(
        IMessageBus bus,
        CancellationToken ct)
    {
        var batches = await bus.InvokeAsync<PrintBatch[]>(new ListPrintBatches(), ct);
        return ApiResponses.Ok(batches);
    }

    private static async Task<IResult> GetPrintBatch(
        long id,
        IMessageBus bus,
        CancellationToken ct)
    {
        var batch = await bus.InvokeAsync<PrintBatch?>(new GetPrintBatch(id), ct);
        return ApiResponses.Found(batch, "Print batch");
    }

    private static async Task<IResult> UpdatePrintBatch(
        long id,
        WritePrintBatchRequest request,
        IMessageBus bus,
        CancellationToken ct)
    {
        var updated = await bus.InvokeAsync<bool>(new UpdatePrintBatch(id, request), ct);
        return ApiResponses.Changed(updated, "Print batch");
    }

    private static async Task<IResult> DeletePrintBatch(
        long id,
        IMessageBus bus,
        CancellationToken ct)
    {
        var deleted = await bus.InvokeAsync<bool>(new DeletePrintBatch(id), ct);
        return ApiResponses.Changed(deleted, "Print batch");
    }

    private static async Task<IResult> CreatePrinter(
        WritePrinterRequest request,
        IMessageBus bus,
        CancellationToken ct)
    {
        var id = await bus.InvokeAsync<long>(request, ct);
        return ApiResponses.Created($"/api/v1/catalog/printers/{id}", id, "Printer created.");
    }

    private static async Task<IResult> GetPrintersPage(
        [AsParameters] PrinterQuery query,
        IMessageBus bus,
        CancellationToken ct)
    {
        var page = await bus.InvokeAsync<PagedList<Printer>>(query, ct);
        return ApiResponses.Ok(page);
    }

    private static async Task<IResult> ListPrinters(
        IMessageBus bus,
        CancellationToken ct)
    {
        var printers = await bus.InvokeAsync<Printer[]>(new ListPrinters(), ct);
        return ApiResponses.Ok(printers);
    }

    private static async Task<IResult> GetPrinter(
        long id,
        IMessageBus bus,
        CancellationToken ct)
    {
        var printer = await bus.InvokeAsync<Printer?>(new GetPrinter(id), ct);
        return ApiResponses.Found(printer, "Printer");
    }

    private static async Task<IResult> UpdatePrinter(
        long id,
        WritePrinterRequest request,
        IMessageBus bus,
        CancellationToken ct)
    {
        var updated = await bus.InvokeAsync<bool>(new UpdatePrinter(id, request), ct);
        return ApiResponses.Changed(updated, "Printer");
    }

    private static async Task<IResult> RetirePrinter(
        long id,
        IMessageBus bus,
        CancellationToken ct)
    {
        var retired = await bus.InvokeAsync<bool>(new RetirePrinter(id), ct);
        return ApiResponses.Changed(retired, "Printer");
    }

    private static async ValueTask<object?> MapCatalogErrors(
        EndpointFilterInvocationContext context,
        EndpointFilterDelegate next)
    {
        try
        {
            return await next(context);
        }
        catch (ValidationException ex)
        {
            return ApiResponses.Error(StatusCodes.Status400BadRequest, "Validation failed.",
                [.. ex.Errors.Select(e => new ApiError(e.PropertyName, e.ErrorCode, e.ErrorMessage))]);
        }
        catch (ForbiddenAccessException ex)
        {
            return ApiResponses.Error(StatusCodes.Status403Forbidden, ex.Message);
        }
        catch (CatalogConflictException ex)
        {
            return ApiResponses.Error(StatusCodes.Status409Conflict, ex.Message);
        }
        catch (DbUpdateException ex) when (ex.InnerException is PostgresException
        {
            SqlState: PostgresErrorCodes.UniqueViolation,
            ConstraintName: "IX_printer_tax_code"
        })
        {
            return ApiResponses.Error(StatusCodes.Status409Conflict, "A printer with this tax code already exists.");
        }
        catch (DbUpdateException ex) when (ex.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation })
        {
            return ApiResponses.Error(StatusCodes.Status409Conflict, "The template code and version or replacement link is already in use.");
        }
        catch (DbUpdateException ex) when (ex.InnerException is PostgresException { SqlState: PostgresErrorCodes.ForeignKeyViolation })
        {
            return ApiResponses.Error(StatusCodes.Status400BadRequest, "Unknown packaging unit, serial schema, template, or printer.");
        }
    }
}

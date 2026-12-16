using FluentValidation;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using QLAC.Server.BuildingBlocks.Endpoint;
using QLAC.Server.BuildingBlocks.Pagination;
using QLAC.Server.Modules.Catalog.Commands;
using QLAC.Server.Modules.Catalog.Data;
using QLAC.Server.Modules.Catalog.Queries;
using Wolverine;

namespace QLAC.Server.Modules.Catalog.Endpoints;

public class CatalogEndpoints : IEndpoint
{
    public void MapEndpoint(IEndpointRouteBuilder app)
    {
        var catalog = app.MapGroup("/catalog").AddEndpointFilter(MapCatalogErrors);

        var templates = catalog.MapGroup("/certificate-templates");
        templates.MapPost("", CreateCertificateTemplate)
            .Produces<ApiResponse<long>>(StatusCodes.Status201Created);
        templates.MapGet("", GetCertificateTemplatesPage)
            .Produces<ApiResponse<PagedList<PublicationTemplate>>>();
        templates.MapGet("/all", ListCertificateTemplates)
            .Produces<ApiResponse<PublicationTemplate[]>>();
        templates.MapGet("/{id:long}", GetCertificateTemplate);
        templates.MapPut("/{id:long}", UpdateCertificateTemplate);
        templates.MapDelete("/{id:long}", RetireCertificateTemplate);

        var batches = catalog.MapGroup("/print-batches");
        batches.MapPost("", RecordPrintBatch)
            .Produces<ApiResponse<long>>(StatusCodes.Status201Created);
        batches.MapGet("", ListPrintBatches);
        batches.MapGet("/{id:long}", GetPrintBatch);
        batches.MapPut("/{id:long}", UpdatePrintBatch);
        batches.MapDelete("/{id:long}", DeletePrintBatch);
    }

    private static async Task<IResult> CreateCertificateTemplate(
        CreateCertificateTemplateRequest request,
        IMessageBus bus,
        CancellationToken ct)
    {
        var id = await bus.InvokeAsync<long>(request, ct);
        return ApiResponses.Created($"/api/catalog/certificate-templates/{id}", id, "Certificate template created.");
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
        var items = await bus.InvokeAsync<PublicationTemplate[]>(new Queries.ListCertificateTemplates(), ct);
        return ApiResponses.Ok(items);
    }

    private static async Task<IResult> GetCertificateTemplate(
        long id,
        IMessageBus bus,
        CancellationToken ct)
    {
        var template = await bus.InvokeAsync<PublicationTemplate?>(new Queries.GetCertificateTemplate(id), ct);
        return ApiResponses.Found(template, "Certificate template");
    }

    private static async Task<IResult> UpdateCertificateTemplate(
        long id,
        CreateCertificateTemplateRequest request,
        IMessageBus bus,
        CancellationToken ct)
    {
        var updated = await bus.InvokeAsync<bool>(new Commands.UpdateCertificateTemplate(id, request), ct);
        return ApiResponses.Changed(updated, "Certificate template");
    }

    private static async Task<IResult> RetireCertificateTemplate(
        long id,
        IMessageBus bus,
        CancellationToken ct)
    {
        var retired = await bus.InvokeAsync<bool>(new Commands.RetireCertificateTemplate(id), ct);
        return ApiResponses.Changed(retired, "Certificate template");
    }

    private static async Task<IResult> RecordPrintBatch(
        WritePrintBatchRequest request,
        IMessageBus bus,
        CancellationToken ct)
    {
        var id = await bus.InvokeAsync<long>(request, ct);
        return ApiResponses.Created($"/api/catalog/print-batches/{id}", id, "Print batch recorded.");
    }

    private static async Task<IResult> ListPrintBatches(
        IMessageBus bus,
        CancellationToken ct)
    {
        var batches = await bus.InvokeAsync<PrintBatch[]>(new Queries.ListPrintBatches(), ct);
        return ApiResponses.Ok(batches);
    }

    private static async Task<IResult> GetPrintBatch(
        long id,
        IMessageBus bus,
        CancellationToken ct)
    {
        var batch = await bus.InvokeAsync<PrintBatch?>(new Queries.GetPrintBatch(id), ct);
        return ApiResponses.Found(batch, "Print batch");
    }

    private static async Task<IResult> UpdatePrintBatch(
        long id,
        WritePrintBatchRequest request,
        IMessageBus bus,
        CancellationToken ct)
    {
        var updated = await bus.InvokeAsync<bool>(new Commands.UpdatePrintBatch(id, request), ct);
        return ApiResponses.Changed(updated, "Print batch");
    }

    private static async Task<IResult> DeletePrintBatch(
        long id,
        IMessageBus bus,
        CancellationToken ct)
    {
        var deleted = await bus.InvokeAsync<bool>(new Commands.DeletePrintBatch(id), ct);
        return ApiResponses.Changed(deleted, "Print batch");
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
        catch (CatalogConflictException ex)
        {
            return ApiResponses.Error(StatusCodes.Status409Conflict, ex.Message);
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

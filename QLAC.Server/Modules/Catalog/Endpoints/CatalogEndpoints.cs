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

        templates.MapGet("", async ([AsParameters] CertificateTemplateQuery query, IMessageBus bus, CancellationToken ct) =>
                ApiResponses.Ok(await bus.InvokeAsync<PagedList<PublicationTemplate>>(query, ct)))
            .Produces<ApiResponse<PagedList<PublicationTemplate>>>();

        templates.MapGet("/all", async (IMessageBus bus, CancellationToken ct) =>
                ApiResponses.Ok(await bus.InvokeAsync<PublicationTemplate[]>(new ListCertificateTemplates(), ct)))
            .Produces<ApiResponse<PublicationTemplate[]>>();

        templates.MapGet("/{id:long}", async (long id, IMessageBus bus, CancellationToken ct) =>
            ApiResponses.Found(await bus.InvokeAsync<PublicationTemplate?>(new GetCertificateTemplate(id), ct), "Certificate template"));

        templates.MapPut("/{id:long}", async (long id, CreateCertificateTemplateRequest request, IMessageBus bus, CancellationToken ct) =>
            ApiResponses.Changed(await bus.InvokeAsync<bool>(new UpdateCertificateTemplate(id, request), ct), "Certificate template"));

        templates.MapDelete("/{id:long}", async (long id, IMessageBus bus, CancellationToken ct) =>
            ApiResponses.Changed(await bus.InvokeAsync<bool>(new RetireCertificateTemplate(id), ct), "Certificate template"));

        var batches = catalog.MapGroup("/print-batches");

        batches.MapPost("", RecordPrintBatch)
            .Produces<ApiResponse<long>>(StatusCodes.Status201Created);

        batches.MapGet("", async (IMessageBus bus, CancellationToken ct) =>
            ApiResponses.Ok(await bus.InvokeAsync<PrintBatch[]>(new ListPrintBatches(), ct)));

        batches.MapGet("/{id:long}", async (long id, IMessageBus bus, CancellationToken ct) =>
            ApiResponses.Found(await bus.InvokeAsync<PrintBatch?>(new GetPrintBatch(id), ct), "Print batch"));

        batches.MapPut("/{id:long}", async (long id, WritePrintBatchRequest request, IMessageBus bus, CancellationToken ct) =>
            ApiResponses.Changed(await bus.InvokeAsync<bool>(new UpdatePrintBatch(id, request), ct), "Print batch"));

        batches.MapDelete("/{id:long}", async (long id, IMessageBus bus, CancellationToken ct) =>
            ApiResponses.Changed(await bus.InvokeAsync<bool>(new DeletePrintBatch(id), ct), "Print batch"));
    }

    private static async Task<IResult> CreateCertificateTemplate(
        CreateCertificateTemplateRequest request,
        IMessageBus bus,
        CancellationToken ct)
    {
        var id = await bus.InvokeAsync<long>(request, ct);
        return ApiResponses.Created($"/api/catalog/certificate-templates/{id}", id, "Certificate template created.");
    }

    private static async Task<IResult> RecordPrintBatch(
        WritePrintBatchRequest request,
        IMessageBus bus,
        CancellationToken ct)
    {
        var id = await bus.InvokeAsync<long>(request, ct);
        return ApiResponses.Created($"/api/catalog/print-batches/{id}", id, "Print batch recorded.");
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

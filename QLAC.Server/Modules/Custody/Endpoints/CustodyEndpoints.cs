using FluentValidation;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using QLAC.Server.BuildingBlocks.Endpoint;
using QLAC.Server.Modules.Custody.Handlers;
using QLAC.Server.Modules.Custody.Repository;
using Wolverine;

namespace QLAC.Server.Modules.Custody.Endpoints;

public sealed class CustodyEndpoints : IEndpoint
{
    public void MapEndpoint(IEndpointRouteBuilder app)
    {
        var custody = app.MapGroup("/custody").AddEndpointFilter(MapCustodyErrors);

        var receipts = custody.MapGroup("/stock-receipts");
        receipts.MapPost("", RecordStockReceipt)
            .Produces<ApiResponse<long>>(StatusCodes.Status201Created);
        receipts.MapGet("", async (ICustodyRepository repository, CancellationToken ct) =>
            ApiResponses.Ok(await repository.ListStockReceiptsAsync(ct)));
        receipts.MapGet("/{id:long}", async (long id, ICustodyRepository repository, CancellationToken ct) =>
            ApiResponses.Found(await repository.GetStockReceiptAsync(id, ct), "Stock receipt"));

        var allocations = custody.MapGroup("/allocations");
        allocations.MapPost("", CreateAllocation)
            .Produces<ApiResponse<long>>(StatusCodes.Status201Created);
        allocations.MapPost("/{id:long}/confirm", ConfirmAllocation)
            .Produces(StatusCodes.Status204NoContent);
        allocations.MapGet("", async (
            long? fromCustodianId,
            long? toCustodianId,
            string? status,
            ICustodyRepository repository,
            CancellationToken ct) =>
            ApiResponses.Ok(await repository.ListAllocationsAsync(
                new AllocationFilter(fromCustodianId, toCustodianId, status), ct)));
        allocations.MapGet("/{id:long}", async (long id, ICustodyRepository repository, CancellationToken ct) =>
            ApiResponses.Found(await repository.GetAllocationAsync(id, ct), "Allocation"));

        custody.MapGet("/custodians/{custodianId:long}/stock", async (
            long custodianId,
            ICustodyRepository repository,
            CancellationToken ct) =>
            ApiResponses.Ok(await repository.GetCustodianStockAsync(custodianId, ct)));
    }

    private static async Task<IResult> RecordStockReceipt(
        RecordStockReceiptRequest request,
        IMessageBus bus,
        CancellationToken ct)
    {
        var id = await bus.InvokeAsync<long>(request, ct);
        return ApiResponses.Created($"/api/custody/stock-receipts/{id}", id, "Stock receipt recorded.");
    }

    private static async Task<IResult> CreateAllocation(
        CreateAllocationRequest request,
        IMessageBus bus,
        CancellationToken ct)
    {
        var id = await bus.InvokeAsync<long>(request, ct);
        return ApiResponses.Created($"/api/custody/allocations/{id}", id, "Allocation created.");
    }

    private static async Task<IResult> ConfirmAllocation(
        long id,
        ConfirmAllocationReceiptRequest request,
        IMessageBus bus,
        CancellationToken ct)
    {
        var found = await bus.InvokeAsync<bool>(
            new ConfirmAllocationReceipt(id, request.ConfirmedByCustodianId, request.ConfirmedBy), ct);
        return ApiResponses.Changed(found, "Allocation");
    }

    private static async ValueTask<object?> MapCustodyErrors(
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
        catch (CustodyConflictException ex)
        {
            return ApiResponses.Error(StatusCodes.Status409Conflict, ex.Message);
        }
        catch (DbUpdateException ex) when (ex.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation })
        {
            return ApiResponses.Error(StatusCodes.Status409Conflict, "The voucher code is already in use.");
        }
        catch (DbUpdateException ex) when (ex.InnerException is PostgresException { SqlState: PostgresErrorCodes.ForeignKeyViolation })
        {
            return ApiResponses.Error(StatusCodes.Status400BadRequest, "Invalid custody reference.");
        }
    }
}

using FluentValidation;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using QLAC.BuildingBlocks.Auth;
using QLAC.BuildingBlocks.Endpoint;
using QLAC.BuildingBlocks.Pagination;
using QLAC.Server.Modules.Custody.Commands;
using QLAC.Server.Modules.Custody.Data;
using QLAC.Server.Modules.Custody.Queries;
using Wolverine;

namespace QLAC.Server.Modules.Custody.Endpoints;

public sealed class CustodyEndpoints : IEndpoint
{
    private const string StockChangedMessage = "Stock was changed by another request. Reload and try again.";

    public void MapEndpoint(IEndpointRouteBuilder app)
    {
        var custody = app.MapGroup("/custody")
            .RequireAuthorization(AuthPolicies.OnboardedUser)
            .AddEndpointFilter(MapCustodyErrors);

        var receipts = custody.MapGroup("/stock-receipts");
        receipts.MapPost("", RecordStockReceipt)
            .RequireAuthorization(Permissions.StockReceive)
            .Produces<ApiResponse<long>>(StatusCodes.Status201Created);
        receipts.MapGet("", ListStockReceipts);
        receipts.MapGet("/{id:long}", GetStockReceipt);

        var requests = custody.MapGroup("/allocation-requests");
        requests.MapPost("", SubmitAllocationRequest)
            .RequireAuthorization(Permissions.StockRequest)
            .Produces<ApiResponse<long>>(StatusCodes.Status201Created);
        requests.MapGet("", ListAllocationRequests);
        requests.MapGet("/{id:long}", GetAllocationRequest);
        requests.MapPost("/{id:long}/reject", RejectAllocationRequest)
            .RequireAuthorization(Permissions.StockAllocate)
            .Produces(StatusCodes.Status204NoContent);
        requests.MapPost("/{id:long}/withdraw", WithdrawAllocationRequest)
            .RequireAuthorization(Permissions.StockRequest)
            .Produces(StatusCodes.Status204NoContent);

        var allocations = custody.MapGroup("/allocations");
        allocations.MapPost("", CreateAllocation)
            .RequireAuthorization(Permissions.StockAllocate)
            .Produces<ApiResponse<long>>(StatusCodes.Status201Created);
        allocations.MapPost("/{id:long}/confirm", ConfirmAllocation)
            .RequireAuthorization(Permissions.StockConfirm)
            .Produces(StatusCodes.Status204NoContent);
        allocations.MapPost("/{id:long}/adjust", AdjustAllocation)
            .RequireAuthorization(Permissions.StockAllocate)
            .Produces(StatusCodes.Status204NoContent);
        allocations.MapGet("", ListAllocations);
        allocations.MapGet("/{id:long}", GetAllocation);

        var recalls = custody.MapGroup("/recalls");
        recalls.MapPost("", CreateRecall)
            .RequireAuthorization(Permissions.StockRecall)
            .Produces<ApiResponse<long>>(StatusCodes.Status201Created);
        recalls.MapGet("", ListRecalls);
        recalls.MapGet("/{id:long}", GetRecall);
        recalls.MapPost("/{id:long}/return", ReturnRecall)
            .RequireAuthorization(Permissions.StockRecall)
            .Produces(StatusCodes.Status204NoContent);
        recalls.MapPost("/{id:long}/confirm", ConfirmRecall)
            .RequireAuthorization(Permissions.StockRecall)
            .Produces(StatusCodes.Status204NoContent);
        recalls.MapPost("/{id:long}/send-back", SendBackRecall)
            .RequireAuthorization(Permissions.StockRecall)
            .Produces(StatusCodes.Status204NoContent);
        recalls.MapPost("/{id:long}/cancel", CancelRecall)
            .RequireAuthorization(Permissions.StockRecall)
            .Produces(StatusCodes.Status204NoContent);
        recalls.MapPost("/{id:long}/reject", RejectRecall)
            .RequireAuthorization(Permissions.StockRecall)
            .Produces(StatusCodes.Status204NoContent);

        var lossReports = custody.MapGroup("/loss-reports");
        lossReports.MapPost("", RecordLossReport)
            .RequireAuthorization(Permissions.LossReport)
            .Produces<ApiResponse<long>>(StatusCodes.Status201Created);
        lossReports.MapGet("", ListLossReports);
        lossReports.MapGet("/{id:long}", GetLossReport);
        lossReports.MapPost("/{id:long}/approve", ApproveLossReport)
            .RequireAuthorization(Permissions.LossApprove)
            .Produces(StatusCodes.Status204NoContent);
        lossReports.MapPost("/{id:long}/reject", RejectLossReport)
            .RequireAuthorization(Permissions.LossApprove)
            .Produces(StatusCodes.Status204NoContent);

        var declarations = custody.MapGroup("/temporary-declarations");
        declarations.MapPost("", RecordTemporaryDeclaration)
            .RequireAuthorization(Permissions.SalesDeclare)
            .Produces<ApiResponse<long>>(StatusCodes.Status201Created);
        declarations.MapGet("", ListTemporaryDeclarations);
        declarations.MapGet("/{id:long}", GetTemporaryDeclaration);
        declarations.MapPost("/{id:long}/cancel", CancelTemporaryDeclaration)
            .RequireAuthorization(Permissions.SalesDeclare)
            .Produces(StatusCodes.Status204NoContent);

        var transfers = custody.MapGroup("/agent-transfers");
        transfers.MapPost("", RecordAgentTransfer)
            .RequireAuthorization(Permissions.AgentStockTransfer)
            .Produces<ApiResponse<long>>(StatusCodes.Status201Created);
        transfers.MapGet("", ListAgentTransfers);
        transfers.MapGet("/{id:long}", GetAgentTransfer);

        var agents = custody.MapGroup("/retail-agents");
        agents.MapPost("", RegisterRetailAgent)
            .RequireAuthorization(Permissions.AgentsManage)
            .Produces<ApiResponse<long>>(StatusCodes.Status201Created);
        agents.MapGet("", ListRetailAgents);
        agents.MapPut("/{id:long}", UpdateRetailAgent)
            .RequireAuthorization(Permissions.AgentsManage)
            .Produces(StatusCodes.Status204NoContent);
        agents.MapPost("/{id:long}/contracts", AddAgencyContract)
            .RequireAuthorization(Permissions.AgentsManage)
            .Produces(StatusCodes.Status204NoContent);
        agents.MapPost("/{id:long}/contracts/{contractId:long}/terminate", TerminateAgencyContract)
            .RequireAuthorization(Permissions.AgentsManage)
            .Produces(StatusCodes.Status204NoContent);

        custody.MapGet("/usage-report", GetUsageReport);
        custody.MapGet("/serials", FindSerial);
        custody.MapGet("/custodians/{custodianId:long}/stock", GetCustodianStock);
    }

    private static async Task<IResult> RecordStockReceipt(
        RecordStockReceiptRequest request,
        IMessageBus bus,
        CancellationToken ct)
    {
        var id = await bus.InvokeAsync<long>(request, ct);
        return ApiResponses.Created($"/api/v1/custody/stock-receipts/{id}", id, "Stock receipt recorded.");
    }

    private static async Task<IResult> ListStockReceipts(
        IMessageBus bus,
        CancellationToken ct)
    {
        var receipts = await bus.InvokeAsync<StockReceipt[]>(new ListStockReceipts(), ct);
        return ApiResponses.Ok(receipts);
    }

    private static async Task<IResult> GetStockReceipt(
        long id,
        IMessageBus bus,
        CancellationToken ct)
    {
        var receipt = await bus.InvokeAsync<StockReceipt?>(new GetStockReceipt(id), ct);
        return ApiResponses.Found(receipt, "Stock receipt");
    }

    private static async Task<IResult> SubmitAllocationRequest(
        SubmitAllocationRequest request,
        IMessageBus bus,
        CancellationToken ct)
    {
        var id = await bus.InvokeAsync<long>(request, ct);
        return ApiResponses.Created($"/api/v1/custody/allocation-requests/{id}", id, "Allocation requested.");
    }

    private static async Task<IResult> ListAllocationRequests(
        [AsParameters] ListAllocationRequests query,
        IMessageBus bus,
        CancellationToken ct)
    {
        var requests = await bus.InvokeAsync<AllocationRequest[]>(query, ct);
        return ApiResponses.Ok(requests);
    }

    private static async Task<IResult> GetAllocationRequest(
        long id,
        IMessageBus bus,
        CancellationToken ct)
    {
        var request = await bus.InvokeAsync<AllocationRequest?>(new GetAllocationRequest(id), ct);
        return ApiResponses.Found(request, "Allocation request");
    }

    private static async Task<IResult> RejectAllocationRequest(
        long id,
        CloseAllocationRequestBody request,
        IMessageBus bus,
        CancellationToken ct)
    {
        var found = await bus.InvokeAsync<bool>(new RejectAllocationRequest(id, request.ActingCustodianId, request.Reason), ct);
        return ApiResponses.Changed(found, "Allocation request");
    }

    private static async Task<IResult> WithdrawAllocationRequest(
        long id,
        CloseAllocationRequestBody request,
        IMessageBus bus,
        CancellationToken ct)
    {
        var found = await bus.InvokeAsync<bool>(new WithdrawAllocationRequest(id, request.ActingCustodianId, request.Reason), ct);
        return ApiResponses.Changed(found, "Allocation request");
    }

    private static async Task<IResult> CreateAllocation(
        CreateAllocationRequest request,
        IMessageBus bus,
        CancellationToken ct)
    {
        var id = await bus.InvokeAsync<long>(request, ct);
        return ApiResponses.Created($"/api/v1/custody/allocations/{id}", id, "Allocation created.");
    }

    private static async Task<IResult> ConfirmAllocation(
        long id,
        ConfirmAllocationReceiptRequest request,
        IMessageBus bus,
        CancellationToken ct)
    {
        var found = await bus.InvokeAsync<bool>(
            new ConfirmAllocationReceipt(
                id, request.ConfirmedByCustodianId, request.ConfirmedBy, request.ExpectedAdjustments), ct);
        return ApiResponses.Changed(found, "Allocation");
    }

    private static async Task<IResult> AdjustAllocation(
        long id,
        AdjustAllocationRequest request,
        IMessageBus bus,
        CancellationToken ct)
    {
        var found = await bus.InvokeAsync<bool>(new AdjustAllocation(id, request), ct);
        return ApiResponses.Changed(found, "Allocation");
    }

    private static async Task<IResult> ListAllocations(
        [AsParameters] ListAllocations query,
        IMessageBus bus,
        CancellationToken ct)
    {
        var allocations = await bus.InvokeAsync<Allocation[]>(query, ct);
        return ApiResponses.Ok(allocations);
    }

    private static async Task<IResult> GetAllocation(
        long id,
        IMessageBus bus,
        CancellationToken ct)
    {
        var allocation = await bus.InvokeAsync<Allocation?>(new GetAllocation(id), ct);
        return ApiResponses.Found(allocation, "Allocation");
    }

    private static async Task<IResult> CreateRecall(
        CreateRecallRequest request,
        IMessageBus bus,
        CancellationToken ct)
    {
        var id = await bus.InvokeAsync<long>(request, ct);
        return ApiResponses.Created($"/api/v1/custody/recalls/{id}", id, "Recall requested.");
    }

    private static async Task<IResult> ListRecalls(
        [AsParameters] ListRecalls query,
        IMessageBus bus,
        CancellationToken ct)
    {
        var recalls = await bus.InvokeAsync<Recall[]>(query, ct);
        return ApiResponses.Ok(recalls);
    }

    private static async Task<IResult> GetRecall(
        long id,
        IMessageBus bus,
        CancellationToken ct)
    {
        var recall = await bus.InvokeAsync<Recall?>(new GetRecall(id), ct);
        return ApiResponses.Found(recall, "Recall");
    }

    private static async Task<IResult> ReturnRecall(
        long id,
        ReturnRecallRequest request,
        IMessageBus bus,
        CancellationToken ct)
    {
        var found = await bus.InvokeAsync<bool>(new ReturnRecall(id, request), ct);
        return ApiResponses.Changed(found, "Recall");
    }

    private static async Task<IResult> ConfirmRecall(
        long id,
        ConfirmRecallRequest request,
        IMessageBus bus,
        CancellationToken ct)
    {
        var found = await bus.InvokeAsync<bool>(new ConfirmRecall(id, request.ActingCustodianId), ct);
        return ApiResponses.Changed(found, "Recall");
    }

    private static async Task<IResult> SendBackRecall(
        long id,
        RecallReasonRequest request,
        IMessageBus bus,
        CancellationToken ct)
    {
        var found = await bus.InvokeAsync<bool>(new SendBackRecall(id, request.ActingCustodianId, request.Reason), ct);
        return ApiResponses.Changed(found, "Recall");
    }

    private static async Task<IResult> CancelRecall(
        long id,
        RecallReasonRequest request,
        IMessageBus bus,
        CancellationToken ct)
    {
        var found = await bus.InvokeAsync<bool>(new CancelRecall(id, request.ActingCustodianId, request.Reason), ct);
        return ApiResponses.Changed(found, "Recall");
    }

    private static async Task<IResult> RejectRecall(
        long id,
        RecallReasonRequest request,
        IMessageBus bus,
        CancellationToken ct)
    {
        var found = await bus.InvokeAsync<bool>(new RejectRecall(id, request.ActingCustodianId, request.Reason), ct);
        return ApiResponses.Changed(found, "Recall");
    }

    private static async Task<IResult> RecordLossReport(
        RecordLossReportRequest request,
        IMessageBus bus,
        CancellationToken ct)
    {
        var id = await bus.InvokeAsync<long>(request, ct);
        return ApiResponses.Created($"/api/v1/custody/loss-reports/{id}", id, "Report recorded.");
    }

    private static async Task<IResult> ListLossReports(
        [AsParameters] ListLossReports query,
        IMessageBus bus,
        CancellationToken ct)
    {
        var reports = await bus.InvokeAsync<LossReport[]>(query, ct);
        return ApiResponses.Ok(reports);
    }

    private static async Task<IResult> GetLossReport(
        long id,
        IMessageBus bus,
        CancellationToken ct)
    {
        var report = await bus.InvokeAsync<LossReport?>(new GetLossReport(id), ct);
        return ApiResponses.Found(report, "Loss report");
    }

    private static async Task<IResult> ApproveLossReport(
        long id,
        ApproveLossReportRequest request,
        IMessageBus bus,
        CancellationToken ct)
    {
        var found = await bus.InvokeAsync<bool>(new ApproveLossReport(id, request.ActingCustodianId), ct);
        return ApiResponses.Changed(found, "Loss report");
    }

    private static async Task<IResult> RejectLossReport(
        long id,
        RejectLossReportRequest request,
        IMessageBus bus,
        CancellationToken ct)
    {
        var found = await bus.InvokeAsync<bool>(new RejectLossReport(id, request.ActingCustodianId, request.Reason), ct);
        return ApiResponses.Changed(found, "Loss report");
    }

    private static async Task<IResult> RecordTemporaryDeclaration(
        RecordTemporaryDeclarationRequest request,
        IMessageBus bus,
        CancellationToken ct)
    {
        var id = await bus.InvokeAsync<long>(request, ct);
        return ApiResponses.Created($"/api/v1/custody/temporary-declarations/{id}", id, "Temporary declaration recorded.");
    }

    private static async Task<IResult> ListTemporaryDeclarations(
        [AsParameters] ListTemporaryDeclarations query,
        IMessageBus bus,
        CancellationToken ct)
    {
        var declarations = await bus.InvokeAsync<TemporaryDeclaration[]>(query, ct);
        return ApiResponses.Ok(declarations);
    }

    private static async Task<IResult> GetTemporaryDeclaration(
        long id,
        IMessageBus bus,
        CancellationToken ct)
    {
        var declaration = await bus.InvokeAsync<TemporaryDeclaration?>(new GetTemporaryDeclaration(id), ct);
        return ApiResponses.Found(declaration, "Temporary declaration");
    }

    private static async Task<IResult> CancelTemporaryDeclaration(
        long id,
        CancelTemporaryDeclarationRequest request,
        IMessageBus bus,
        CancellationToken ct)
    {
        var found = await bus.InvokeAsync<bool>(
            new CancelTemporaryDeclaration(id, request.ActingCustodianId, request.Reason), ct);
        return ApiResponses.Changed(found, "Temporary declaration");
    }

    private static async Task<IResult> RecordAgentTransfer(
        RecordAgentTransferRequest request,
        IMessageBus bus,
        CancellationToken ct)
    {
        var id = await bus.InvokeAsync<long>(request, ct);
        return ApiResponses.Created($"/api/v1/custody/agent-transfers/{id}", id, "Agent transfer recorded.");
    }

    private static async Task<IResult> ListAgentTransfers(
        [AsParameters] ListAgentTransfers query,
        IMessageBus bus,
        CancellationToken ct)
    {
        var transfers = await bus.InvokeAsync<AgentTransfer[]>(query, ct);
        return ApiResponses.Ok(transfers);
    }

    private static async Task<IResult> GetAgentTransfer(
        long id,
        IMessageBus bus,
        CancellationToken ct)
    {
        var transfer = await bus.InvokeAsync<AgentTransfer?>(new GetAgentTransfer(id), ct);
        return ApiResponses.Found(transfer, "Agent transfer");
    }

    private static async Task<IResult> RegisterRetailAgent(
        RegisterRetailAgentRequest request,
        IMessageBus bus,
        CancellationToken ct)
    {
        var id = await bus.InvokeAsync<long>(request, ct);
        return ApiResponses.Created($"/api/v1/custody/retail-agents/{id}", id, "Agent registered.");
    }

    private static async Task<IResult> ListRetailAgents(
        [AsParameters] ListRetailAgents query,
        IMessageBus bus,
        CancellationToken ct)
    {
        var agents = await bus.InvokeAsync<PagedList<RetailAgentView>>(query, ct);
        return ApiResponses.Ok(agents);
    }

    private static async Task<IResult> UpdateRetailAgent(
        long id,
        UpdateRetailAgentRequest request,
        IMessageBus bus,
        CancellationToken ct)
    {
        var found = await bus.InvokeAsync<bool>(
            new UpdateRetailAgent(id, request.Name, request.ManagingCustodianId), ct);
        return ApiResponses.Changed(found, "Agent");
    }

    private static async Task<IResult> AddAgencyContract(
        long id,
        AgencyContractInput request,
        IMessageBus bus,
        CancellationToken ct)
    {
        var found = await bus.InvokeAsync<bool>(new AddAgencyContract(id, request), ct);
        return ApiResponses.Changed(found, "Agent");
    }

    private static async Task<IResult> TerminateAgencyContract(
        long id,
        long contractId,
        TerminateAgencyContractRequest request,
        IMessageBus bus,
        CancellationToken ct)
    {
        var found = await bus.InvokeAsync<bool>(
            new TerminateAgencyContract(id, contractId, request.TerminatedOn, request.Reason), ct);
        return ApiResponses.Changed(found, "Contract");
    }

    private static async Task<IResult> GetUsageReport(
        [AsParameters] GetUsageReport query,
        IMessageBus bus,
        CancellationToken ct)
    {
        var report = await bus.InvokeAsync<UsageReport>(query, ct);
        return ApiResponses.Ok(report);
    }

    private static async Task<IResult> FindSerial(
        [AsParameters] FindSerial query,
        IMessageBus bus,
        CancellationToken ct)
    {
        var matches = await bus.InvokeAsync<SerialMatch[]>(query, ct);
        return ApiResponses.Ok(matches);
    }

    private static async Task<IResult> GetCustodianStock(
        long custodianId,
        IMessageBus bus,
        CancellationToken ct)
    {
        var stock = await bus.InvokeAsync<CustodianStock>(new GetCustodianStock(custodianId), ct);
        return ApiResponses.Ok(stock);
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
        catch (ForbiddenAccessException ex)
        {
            return ApiResponses.Error(StatusCodes.Status403Forbidden, ex.Message);
        }
        catch (CustodyConflictException ex)
        {
            return ApiResponses.Error(StatusCodes.Status409Conflict, ex.Message);
        }
        catch (DbUpdateException ex) when (ex is DbUpdateConcurrencyException ||
            ex.InnerException is PostgresException
            {
                SqlState: PostgresErrorCodes.UniqueViolation,
                ConstraintName: CustodyDbContext.QuantityBalanceKey or CustodyDbContext.AgentQuantityBalanceKey
            })
        {
            return ApiResponses.Error(StatusCodes.Status409Conflict, StockChangedMessage);
        }
        catch (Exception ex) when (ex.GetBaseException() is PostgresException { SqlState: PostgresErrorCodes.DeadlockDetected })
        {
            return ApiResponses.Error(StatusCodes.Status409Conflict, StockChangedMessage);
        }
        catch (DbUpdateException ex) when (ex.InnerException is PostgresException
        {
            SqlState: PostgresErrorCodes.ExclusionViolation,
            ConstraintName: CustodyDbContext.ReceiptSerialsKey
        })
        {
            return ApiResponses.Error(StatusCodes.Status409Conflict, CustodyConflictException.SerialsAlreadyReceived);
        }
        catch (DbUpdateException ex) when (ex.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation })
        {
            return ApiResponses.Error(StatusCodes.Status409Conflict, "The code is already in use.");
        }
        catch (DbUpdateException ex) when (ex.InnerException is PostgresException { SqlState: PostgresErrorCodes.ForeignKeyViolation })
        {
            return ApiResponses.Error(StatusCodes.Status400BadRequest, "Invalid custody reference.");
        }
    }
}

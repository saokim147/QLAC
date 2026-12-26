using System.Net;
using Microsoft.AspNetCore.WebUtilities;
using QLAC.BuildingBlocks.Pagination;
using QLAC.Server.Modules.Custody.Commands;
using QLAC.Server.Modules.Custody.Data;
using QLAC.Server.Modules.Custody.Queries;

namespace QLAC.Server.Tests.TypedClient;

internal sealed class CustodyApiClient : TypedApiClient
{
    private const string ReceiptsUrl = "/api/v1/custody/stock-receipts";
    private const string AllocationsUrl = "/api/v1/custody/allocations";
    private const string RequestsUrl = "/api/v1/custody/allocation-requests";
    private const string RecallsUrl = "/api/v1/custody/recalls";
    private const string AgentTransfersUrl = "/api/v1/custody/agent-transfers";
    private const string AgentsUrl = "/api/v1/custody/retail-agents";
    private const string DeclarationsUrl = "/api/v1/custody/temporary-declarations";

    public CustodyApiClient(HttpClient http)
        : base(http)
    {
    }

    public Task<ApiResult<long>> RecordStockReceiptAsync(RecordStockReceiptRequest request) =>
        PostAsync<long>(ReceiptsUrl, request);

    public Task<ApiResult<StockReceipt[]>> ListStockReceiptsAsync() =>
        GetAsync<StockReceipt[]>(ReceiptsUrl);

    public Task<ApiResult<StockReceipt>> GetStockReceiptAsync(long id) =>
        GetAsync<StockReceipt>($"{ReceiptsUrl}/{id}");

    public Task<ApiResult<long>> CreateAllocationAsync(CreateAllocationRequest request) =>
        PostAsync<long>(AllocationsUrl, request);

    public Task<HttpStatusCode> ConfirmAllocationAsync(long id, ConfirmAllocationReceiptRequest request) =>
        PostForStatusAsync($"{AllocationsUrl}/{id}/confirm", request);

    public Task<ApiResult<object>> AdjustAllocationAsync(long id, AdjustAllocationRequest request) =>
        PostAsync<object>($"{AllocationsUrl}/{id}/adjust", request);

    public Task<ApiResult<Allocation[]>> ListAllocationsAsync(ListAllocations? query = null)
    {
        query ??= new ListAllocations();
        return GetAsync<Allocation[]>(QueryHelpers.AddQueryString(AllocationsUrl, new Dictionary<string, string?>
        {
            ["fromCustodianId"] = query.FromCustodianId?.ToString(),
            ["toCustodianId"] = query.ToCustodianId?.ToString(),
            ["status"] = query.Status,
        }));
    }

    public Task<ApiResult<Allocation>> GetAllocationAsync(long id) =>
        GetAsync<Allocation>($"{AllocationsUrl}/{id}");

    public Task<ApiResult<long>> SubmitAllocationRequestAsync(SubmitAllocationRequest request) =>
        PostAsync<long>(RequestsUrl, request);

    public Task<ApiResult<object>> CloseAllocationRequestAsync(long id, string step, CloseAllocationRequestBody request) =>
        PostAsync<object>($"{RequestsUrl}/{id}/{step}", request);

    public Task<ApiResult<AllocationRequest[]>> ListAllocationRequestsAsync(ListAllocationRequests? query = null)
    {
        query ??= new ListAllocationRequests();
        return GetAsync<AllocationRequest[]>(QueryHelpers.AddQueryString(RequestsUrl, new Dictionary<string, string?>
        {
            ["superiorCustodianId"] = query.SuperiorCustodianId?.ToString(),
            ["requestingCustodianId"] = query.RequestingCustodianId?.ToString(),
            ["status"] = query.Status,
        }));
    }

    public Task<ApiResult<AllocationRequest>> GetAllocationRequestAsync(long id) =>
        GetAsync<AllocationRequest>($"{RequestsUrl}/{id}");

    public Task<ApiResult<long>> CreateRecallAsync(CreateRecallRequest request) =>
        PostAsync<long>(RecallsUrl, request);

    public Task<ApiResult<object>> RecallStepAsync(long id, string step, object request) =>
        PostAsync<object>($"{RecallsUrl}/{id}/{step}", request);

    public Task<ApiResult<Recall[]>> ListRecallsAsync(ListRecalls? query = null)
    {
        query ??= new ListRecalls();
        return GetAsync<Recall[]>(QueryHelpers.AddQueryString(RecallsUrl, new Dictionary<string, string?>
        {
            ["superiorCustodianId"] = query.SuperiorCustodianId?.ToString(),
            ["subordinateCustodianId"] = query.SubordinateCustodianId?.ToString(),
            ["status"] = query.Status,
        }));
    }

    public Task<ApiResult<Recall>> GetRecallAsync(long id) =>
        GetAsync<Recall>($"{RecallsUrl}/{id}");

    public Task<ApiResult<long>> RecordTemporaryDeclarationAsync(RecordTemporaryDeclarationRequest request) =>
        PostAsync<long>(DeclarationsUrl, request);

    public Task<ApiResult<object>> CancelTemporaryDeclarationAsync(long id, CancelTemporaryDeclarationRequest request) =>
        PostAsync<object>($"{DeclarationsUrl}/{id}/cancel", request);

    public Task<ApiResult<TemporaryDeclaration[]>> ListTemporaryDeclarationsAsync(ListTemporaryDeclarations? query = null)
    {
        query ??= new ListTemporaryDeclarations();
        return GetAsync<TemporaryDeclaration[]>(QueryHelpers.AddQueryString(DeclarationsUrl, new Dictionary<string, string?>
        {
            ["holderCustodianId"] = query.HolderCustodianId?.ToString(),
            ["status"] = query.Status,
        }));
    }

    public Task<ApiResult<TemporaryDeclaration>> GetTemporaryDeclarationAsync(long id) =>
        GetAsync<TemporaryDeclaration>($"{DeclarationsUrl}/{id}");

    public Task<ApiResult<long>> RecordAgentTransferAsync(RecordAgentTransferRequest request) =>
        PostAsync<long>(AgentTransfersUrl, request);

    public Task<ApiResult<AgentTransfer[]>> ListAgentTransfersAsync(string query = "") =>
        GetAsync<AgentTransfer[]>($"{AgentTransfersUrl}?{query}");

    public Task<ApiResult<AgentTransfer>> GetAgentTransferAsync(long id) =>
        GetAsync<AgentTransfer>($"{AgentTransfersUrl}/{id}");

    public Task<ApiResult<long>> RegisterRetailAgentAsync(RegisterRetailAgentRequest request) =>
        PostAsync<long>(AgentsUrl, request);

    public Task<HttpStatusCode> UpdateRetailAgentAsync(long id, UpdateRetailAgentRequest request) =>
        PutForStatusAsync($"{AgentsUrl}/{id}", request);

    public Task<ApiResult<object>> AddAgencyContractAsync(long id, AgencyContractInput request) =>
        PostAsync<object>($"{AgentsUrl}/{id}/contracts", request);

    public Task<ApiResult<object>> TerminateAgencyContractAsync(long id, long contractId, TerminateAgencyContractRequest request) =>
        PostAsync<object>($"{AgentsUrl}/{id}/contracts/{contractId}/terminate", request);

    public Task<ApiResult<PagedList<RetailAgentView>>> ListRetailAgentsAsync(string query = "") =>
        GetAsync<PagedList<RetailAgentView>>($"{AgentsUrl}?{query}");

    public Task<ApiResult<UsageReport>> GetUsageReportAsync(string query) =>
        GetAsync<UsageReport>($"/api/v1/custody/usage-report?{query}");

    public Task<ApiResult<SerialMatch[]>> FindSerialAsync(string serial) =>
        GetAsync<SerialMatch[]>(QueryHelpers.AddQueryString("/api/v1/custody/serials", "serial", serial));

    public Task<ApiResult<CustodianStock>> GetCustodianStockAsync(long custodianId) =>
        GetAsync<CustodianStock>($"/api/v1/custody/custodians/{custodianId}/stock");
}

using System.Net;
using Microsoft.AspNetCore.WebUtilities;
using QLAC.Server.Modules.Custody.Commands;
using QLAC.Server.Modules.Custody.Data;
using QLAC.Server.Modules.Custody.Queries;

namespace QLAC.Server.Tests.TypedClient;

/// <summary>Typed client over the Custody module HTTP API (<c>/api/v1/custody</c>).</summary>
internal sealed class CustodyApiClient : TypedApiClient
{
    private const string ReceiptsUrl = "/api/v1/custody/stock-receipts";
    private const string AllocationsUrl = "/api/v1/custody/allocations";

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

    public Task<ApiResult<CustodianStock>> GetCustodianStockAsync(long custodianId) =>
        GetAsync<CustodianStock>($"/api/v1/custody/custodians/{custodianId}/stock");
}

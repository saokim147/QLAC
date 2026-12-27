using System.Net;
using QLAC.Server.Modules.Catalog.Commands;
using QLAC.Server.Modules.Catalog.Data;
using QLAC.Server.Modules.Catalog.Queries;
using QLAC.Server.Tests.TypedClient;
using Xunit;

namespace QLAC.Server.Tests.Catalog;

public sealed class PrinterApiTests(ApiTestHost host) : IClassFixture<ApiTestHost>, IAsyncLifetime
{
    private PostgresTestDatabase _testDb = null!;
    private HttpClient _http = null!;
    private CatalogApiClient _catalog = null!;

    public async Task InitializeAsync()
    {
        _testDb = await PostgresTestDatabase.CreateSeededAsync();
        _http = host.UseDatabase(_testDb);
        _catalog = new CatalogApiClient(_http);
    }

    public async Task DisposeAsync()
    {
        _http?.Dispose();
        if (_testDb is not null)
        {
            await _testDb.DisposeAsync();
        }
    }

    [Fact]
    public async Task Printer_crud_creates_updates_soft_retires_and_rejects_duplicate_tax_codes()
    {
        var created = await _catalog.CreatePrinterAsync(new WritePrinterRequest(
            Name: "  Công ty In Thử Nghiệm  ",
            TaxCode: "  0399887766  ",
            Address: "   ",
            BusinessLine: "  In ấn chỉ  "));
        Assert.Equal(HttpStatusCode.Created, created.Status);
        var id = created.Data;

        var fetched = await _catalog.GetPrinterAsync(id);
        Assert.Equal(HttpStatusCode.OK, fetched.Status);
        Assert.Equal(
            ("Công ty In Thử Nghiệm", "0399887766", (string?)null, "In ấn chỉ", "ACTIVE"),
            (fetched.Data.Name, fetched.Data.TaxCode, fetched.Data.Address, fetched.Data.BusinessLine, fetched.Data.Status));

        var missing = await _catalog.GetPrinterAsync(TestIds.Missing);
        Assert.Equal(HttpStatusCode.NotFound, missing.Status);

        var duplicate = await _catalog.CreatePrinterAsync(new WritePrinterRequest(
            Name: "Nhà in trùng MST",
            TaxCode: "0399887766"));
        Assert.Equal(HttpStatusCode.Conflict, duplicate.Status);
        Assert.Contains("tax code", duplicate.Message, StringComparison.OrdinalIgnoreCase);

        Assert.Equal(HttpStatusCode.NotFound, await _catalog.UpdatePrinterAsync(
            TestIds.Missing,
            new WritePrinterRequest("Không tồn tại", "0399000111")));

        var updated = await _catalog.UpdatePrinterAsync(id, new WritePrinterRequest(
            Name: "Công ty In Thử Nghiệm Mới",
            TaxCode: "0399887799",
            Address: "TP. Hồ Chí Minh",
            BusinessLine: "   "));
        Assert.Equal(HttpStatusCode.NoContent, updated);

        var afterUpdate = (await _catalog.GetPrinterAsync(id)).Data;
        Assert.Equal(
            ("Công ty In Thử Nghiệm Mới", "0399887799", "TP. Hồ Chí Minh", (string?)null, "ACTIVE"),
            (afterUpdate.Name, afterUpdate.TaxCode, afterUpdate.Address, afterUpdate.BusinessLine, afterUpdate.Status));

        Assert.Equal(HttpStatusCode.NotFound, await _catalog.RetirePrinterAsync(TestIds.Missing));
        Assert.Equal(HttpStatusCode.NoContent, await _catalog.RetirePrinterAsync(id));

        var afterRetire = (await _catalog.GetPrinterAsync(id)).Data;
        Assert.Equal("RETIRED", afterRetire.Status);
        Assert.Contains((await _catalog.ListAllPrintersAsync()).Data, p => p.Id == id && p.Status == "RETIRED");

        var editRetired = await _catalog.UpdatePrinterAsync(id, new WritePrinterRequest(
            Name: "Sửa sau khi ngừng",
            TaxCode: "0399887799"));
        Assert.Equal(HttpStatusCode.Conflict, editRetired);
        Assert.Equal("Công ty In Thử Nghiệm Mới", (await _catalog.GetPrinterAsync(id)).Data.Name);
    }

    [Fact]
    public async Task Retired_printer_rejects_new_print_batches_while_existing_batches_remain_editable()
    {
        var unit = new PackagingUnit { Name = "Printer test unit" };
        await _testDb.SeedCatalogAsync(unit);

        var activePrinterId = (await _catalog.CreatePrinterAsync(
            new WritePrinterRequest("Nhà in A", "0311223344"))).Data;
        var otherPrinterId = (await _catalog.CreatePrinterAsync(
            new WritePrinterRequest("Nhà in B", "0311223355"))).Data;

        var templateId = (await _catalog.CreateTemplateAsync(new CreateCertificateTemplateRequest(
            Code: "ZZPRN-TPL",
            Version: 1,
            Name: "Mẫu kiểm thử nhà in",
            PromulgationDecision: "QD-PRN",
            ApprovedAt: new DateOnly(2026, 12, 20),
            OwnershipScope: "HQ_SHARED",
            DistributionUnitId: unit.Id,
            ManagementUnitId: unit.Id,
            TrackingMode: "QUANTITY",
            PlyCount: 1,
            ContentMode: "BLANK"))).Data;

        var existingBatchId = (await _catalog.RecordPrintBatchAsync(new WritePrintBatchRequest(
            PrinterId: activePrinterId,
            PrintedOn: new DateOnly(2026, 12, 21),
            Quantity: 100,
            QuantityUnitId: unit.Id,
            UnitCost: 10,
            Currency: "VND",
            TemplateId: templateId))).Data;

        var otherBatchId = (await _catalog.RecordPrintBatchAsync(new WritePrintBatchRequest(
            PrinterId: otherPrinterId,
            PrintedOn: new DateOnly(2026, 12, 21),
            Quantity: 50,
            QuantityUnitId: unit.Id,
            UnitCost: 10,
            Currency: "VND",
            TemplateId: templateId))).Data;

        Assert.Equal(HttpStatusCode.NoContent, await _catalog.RetirePrinterAsync(activePrinterId));

        var newBatchOnRetired = await _catalog.RecordPrintBatchAsync(new WritePrintBatchRequest(
            PrinterId: activePrinterId,
            PrintedOn: new DateOnly(2026, 12, 22),
            Quantity: 80,
            QuantityUnitId: unit.Id,
            UnitCost: 10,
            Currency: "VND",
            TemplateId: templateId));
        Assert.Equal(HttpStatusCode.Conflict, newBatchOnRetired.Status);

        var switchToRetired = await _catalog.UpdatePrintBatchAsync(otherBatchId, new WritePrintBatchRequest(
            PrinterId: activePrinterId,
            PrintedOn: new DateOnly(2026, 12, 21),
            Quantity: 50,
            QuantityUnitId: unit.Id,
            UnitCost: 10,
            Currency: "VND",
            TemplateId: templateId));
        Assert.Equal(HttpStatusCode.Conflict, switchToRetired);

        var keepSameRetiredPrinter = await _catalog.UpdatePrintBatchAsync(existingBatchId, new WritePrintBatchRequest(
            PrinterId: activePrinterId,
            PrintedOn: new DateOnly(2026, 12, 21),
            Quantity: 120,
            QuantityUnitId: unit.Id,
            UnitCost: 10,
            Currency: "VND",
            TemplateId: templateId));
        Assert.Equal(HttpStatusCode.NoContent, keepSameRetiredPrinter);
        Assert.Equal(120, (await _catalog.GetPrintBatchAsync(existingBatchId)).Data.Quantity);
    }

    [Fact]
    public async Task Printer_list_filters_sorts_pages_and_rejects_invalid_queries()
    {
        var idA = (await _catalog.CreatePrinterAsync(new WritePrinterRequest("ZZPRN-A", "990001"))).Data;
        await _catalog.CreatePrinterAsync(new WritePrinterRequest("ZZPRN-B", "990002"));
        await _catalog.CreatePrinterAsync(new WritePrinterRequest("ZZPRN-C", "990003"));
        await _catalog.CreatePrinterAsync(new WritePrinterRequest("ZZPRN-D", "990004"));
        Assert.Equal(HttpStatusCode.NoContent, await _catalog.RetirePrinterAsync(idA));

        var page = (await _catalog.GetPrintersPageAsync(
            new PrinterQuery(Search: "zzprn", Sort: "name", Page: 2, PageSize: 2))).Data;
        Assert.Equal(["ZZPRN-C", "ZZPRN-D"], page.Items.Select(p => p.Name));
        Assert.Equal((2, 2, 4, 2, true, false),
            (page.Page, page.PageSize, page.TotalCount, page.TotalPages, page.HasPreviousPage, page.HasNextPage));

        var descByTax = (await _catalog.GetPrintersPageAsync(
            new PrinterQuery(Search: "99000", Sort: "taxCode", Desc: true, PageSize: 2))).Data;
        Assert.Equal(["990004", "990003"], descByTax.Items.Select(p => p.TaxCode));

        var retiredOnly = (await _catalog.GetPrintersPageAsync(
            new PrinterQuery(Search: "zzprn", Status: "RETIRED"))).Data;
        Assert.Equal(["ZZPRN-A"], retiredOnly.Items.Select(p => p.Name));

        var activeOnly = (await _catalog.GetPrintersPageAsync(
            new PrinterQuery(Search: "zzprn", Status: "ACTIVE"))).Data;
        Assert.Equal(3, activeOnly.TotalCount);

        var clamped = (await _catalog.GetPrintersPageAsync(new PrinterQuery(Page: 0, PageSize: 5000))).Data;
        Assert.Equal((1, 100), (clamped.Page, clamped.PageSize));

        var badSort = await _catalog.GetPrintersPageAsync(new PrinterQuery(Sort: "bogus"));
        Assert.Equal(HttpStatusCode.BadRequest, badSort.Status);

        var badPage = await _http.GetAsync(CatalogApiClient.PrintersUrl + "?pageSize=abc");
        Assert.Equal(HttpStatusCode.BadRequest, badPage.StatusCode);
    }

    [Fact]
    public async Task Only_headquarters_catalog_editors_and_admins_may_mutate_printers_while_every_onboarded_user_reads()
    {
        using var anon = host.CreateAnonymousClient(_testDb);
        Assert.Equal(HttpStatusCode.Unauthorized, (await anon.GetAsync(CatalogApiClient.PrintersUrl)).StatusCode);

        using var unonboarded = host.CreateActorClient(_testDb, TestActors.UnonboardedUser);
        Assert.Equal(HttpStatusCode.Forbidden, (await unonboarded.GetAsync(CatalogApiClient.PrintersUrl)).StatusCode);

        using var hqHttp = host.CreateActorClient(_testDb, TestActors.HqOfficer);
        var hqCatalog = new CatalogApiClient(hqHttp);
        var createdByHq = await hqCatalog.CreatePrinterAsync(new WritePrinterRequest("Nhà in TSC", "0388776655"));
        Assert.Equal(HttpStatusCode.Created, createdByHq.Status);

        using var branchHttp = host.CreateActorClient(_testDb, TestActors.CompanyAOperator);
        var branchCatalog = new CatalogApiClient(branchHttp);
        Assert.Equal(HttpStatusCode.OK, (await branchCatalog.ListAllPrintersAsync()).Status);
        Assert.Equal(HttpStatusCode.OK, (await branchCatalog.GetPrinterAsync(createdByHq.Data)).Status);

        var branchCreate = await branchCatalog.CreatePrinterAsync(new WritePrinterRequest("Nhà in CN", "0388776600"));
        Assert.Equal(HttpStatusCode.Forbidden, branchCreate.Status);
        Assert.Equal(
            HttpStatusCode.Forbidden,
            await branchCatalog.UpdatePrinterAsync(createdByHq.Data, new WritePrinterRequest("Đổi tên", "0388776655")));
        Assert.Equal(
            HttpStatusCode.Forbidden,
            await branchCatalog.RetirePrinterAsync(createdByHq.Data));

        using var deptHttp = host.CreateActorClient(_testDb, TestActors.DepartmentAOperator);
        var deptCatalog = new CatalogApiClient(deptHttp);
        Assert.Equal(HttpStatusCode.OK, (await deptCatalog.GetPrintersPageAsync(new PrinterQuery())).Status);
        Assert.Equal(HttpStatusCode.Forbidden, await deptCatalog.RetirePrinterAsync(createdByHq.Data));

        using var adminHttp = host.CreateActorClient(_testDb, TestActors.Admin);
        var adminCatalog = new CatalogApiClient(adminHttp);
        Assert.Equal(
            HttpStatusCode.NoContent,
            await adminCatalog.UpdatePrinterAsync(createdByHq.Data, new WritePrinterRequest("Nhà in TSC (Admin)", "0388776655")));
        Assert.Equal(HttpStatusCode.NoContent, await adminCatalog.RetirePrinterAsync(createdByHq.Data));

        var finalState = (await hqCatalog.GetPrinterAsync(createdByHq.Data)).Data;
        Assert.Equal(("Nhà in TSC (Admin)", "RETIRED"), (finalState.Name, finalState.Status));
    }
}

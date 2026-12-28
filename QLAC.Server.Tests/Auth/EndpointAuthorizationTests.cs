using System.Net;
using System.Net.Http.Json;
using QLAC.Server.Modules.Catalog.Commands;
using QLAC.Server.Modules.Catalog.Data;
using QLAC.Server.Modules.Custody.Commands;
using QLAC.Server.Tests.TypedClient;
using Xunit;
using static QLAC.Server.Tests.TestUnits;

namespace QLAC.Server.Tests.Auth;

public sealed class EndpointAuthorizationTests(ApiTestHost host) : IClassFixture<ApiTestHost>, IAsyncLifetime
{
    private PostgresTestDatabase _testDb = null!;

    public async Task InitializeAsync() => _testDb = await PostgresTestDatabase.CreateSeededAsync();

    public async Task DisposeAsync()
    {
        if (_testDb is not null)
        {
            await _testDb.DisposeAsync();
        }
    }

    [Fact]
    public async Task Health_and_me_return_200_without_a_session()
    {
        using var anon = host.CreateAnonymousClient(_testDb);

        var health = await anon.GetAsync("/health");
        Assert.Equal(HttpStatusCode.OK, health.StatusCode);

        var me = await anon.GetAsync("/api/v1/auth/me");
        Assert.Equal(HttpStatusCode.OK, me.StatusCode);
        var meBody = await me.Content.ReadAsStringAsync();
        Assert.Contains("\"isAuthenticated\":false", meBody);
    }

    public static TheoryData<string> BusinessEndpoints =>
    [
        "/api/v1/catalog/certificate-templates",
        "/api/v1/catalog/print-batches",
        "/api/v1/catalog/print-batches/all",
        "/api/v1/custody/stock-receipts",
        "/api/v1/custody/allocations",
        "/api/v1/custody/allocation-requests",
        $"/api/v1/custody/custodians/{Headquarters}/stock",
    ];

    [Theory]
    [MemberData(nameof(BusinessEndpoints))]
    public async Task Anonymous_requests_to_business_endpoints_return_401_json_without_redirect(string path)
    {
        using var anon = host.CreateAnonymousClient(_testDb);

        var res = await anon.GetAsync(path);

        Assert.Equal(HttpStatusCode.Unauthorized, res.StatusCode);
        Assert.Contains("\"statusCode\":401", await res.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task Unonboarded_user_is_blocked_from_all_catalog_and_custody_endpoints_with_403()
    {
        using var client = host.CreateActorClient(_testDb, TestActors.UnonboardedUser);

        var getTemplates = await client.GetAsync("/api/v1/catalog/certificate-templates");
        Assert.Equal(HttpStatusCode.Forbidden, getTemplates.StatusCode);

        var getStock = await client.GetAsync($"/api/v1/custody/custodians/{Headquarters}/stock");
        Assert.Equal(HttpStatusCode.Forbidden, getStock.StatusCode);

        var catalog = new CatalogApiClient(client);
        var createTpl = await catalog.CreateTemplateAsync(new CreateCertificateTemplateRequest(
            Code: "UNONB-01",
            Version: 1,
            Name: "Blocked",
            PromulgationDecision: "QD-01",
            ApprovedAt: new DateOnly(2026, 12, 1),
            OwnershipScope: "HQ_SHARED",
            DistributionUnitId: TestIds.Missing,
            ManagementUnitId: TestIds.Missing,
            TrackingMode: "QUANTITY",
            PlyCount: 1,
            ContentMode: "BLANK"));
        Assert.Equal(HttpStatusCode.Forbidden, createTpl.Status);
    }

    [Fact]
    public async Task Users_act_only_for_their_own_custodian_and_the_server_stamps_who_acted()
    {
        long unitId, schemaId, hqTemplateId;
        await using (var db = _testDb.CreateCatalogContext())
        {
            var unit = new PackagingUnit { Name = "Quyển-Auth" };
            var schema = new SerialSchema { Kind = "PREFIXED", Prefix = "AUTH-", SequenceLength = 4 };
            db.PackagingUnits.Add(unit);
            db.SerialSchemas.Add(schema);
            await db.SaveChangesAsync();
            unitId = unit.Id;
            schemaId = schema.Id;
        }

        using var hqClient = host.CreateActorClient(_testDb, TestActors.HqOfficer);
        using var companyAClient = host.CreateActorClient(_testDb, TestActors.CompanyAOperator);
        using var companyBClient = host.CreateActorClient(_testDb, TestActors.CompanyBOperator);
        using var departmentAClient = host.CreateActorClient(_testDb, TestActors.DepartmentAOperator);

        var hqCatalog = new CatalogApiClient(hqClient);
        var hqCustody = new CustodyApiClient(hqClient);
        var companyACatalog = new CatalogApiClient(companyAClient);
        var companyACustody = new CustodyApiClient(companyAClient);
        var departmentACustody = new CustodyApiClient(departmentAClient);

        var createdHqTpl = await hqCatalog.CreateTemplateAsync(new CreateCertificateTemplateRequest(
            Code: "HQ-AUTH-01",
            Version: 1,
            Name: "HQ Auth Template",
            PromulgationDecision: "QD-HQ-01",
            ApprovedAt: new DateOnly(2026, 12, 1),
            OwnershipScope: "HQ_SHARED",
            DistributionUnitId: unitId,
            ManagementUnitId: unitId,
            TrackingMode: "SERIALIZED",
            PlyCount: 2,
            ContentMode: "WITH_CONTENT",
            SerialSchemaId: schemaId));
        Assert.Equal(HttpStatusCode.Created, createdHqTpl.Status);
        hqTemplateId = createdHqTpl.Data;

        var companyACreateHq = await companyACatalog.CreateTemplateAsync(new CreateCertificateTemplateRequest(
            Code: "BR2-HQ-01",
            Version: 1,
            Name: "Company A Shared",
            PromulgationDecision: "QD-BR2-HQ",
            ApprovedAt: new DateOnly(2026, 12, 1),
            OwnershipScope: "HQ_SHARED",
            DistributionUnitId: unitId,
            ManagementUnitId: unitId,
            TrackingMode: "QUANTITY",
            PlyCount: 1,
            ContentMode: "BLANK"));
        Assert.Equal(HttpStatusCode.Forbidden, companyACreateHq.Status);

        var companyAOwn = await companyACatalog.CreateTemplateAsync(new CreateCertificateTemplateRequest(
            Code: "BR2-OWN-01",
            Version: 1,
            Name: "Company A Locked",
            PromulgationDecision: "QD-BR2",
            ApprovedAt: new DateOnly(2026, 12, 1),
            OwnershipScope: "BRANCH_LOCKED",
            DistributionUnitId: unitId,
            ManagementUnitId: unitId,
            TrackingMode: "QUANTITY",
            PlyCount: 1,
            ContentMode: "BLANK",
            OwnerUnitId: CompanyA));
        Assert.Equal(HttpStatusCode.Created, companyAOwn.Status);

        var companyAOther = await companyACatalog.CreateTemplateAsync(new CreateCertificateTemplateRequest(
            Code: "BR2-OWN-03",
            Version: 1,
            Name: "Company B Locked Attempt",
            PromulgationDecision: "QD-BR3",
            ApprovedAt: new DateOnly(2026, 12, 1),
            OwnershipScope: "BRANCH_LOCKED",
            DistributionUnitId: unitId,
            ManagementUnitId: unitId,
            TrackingMode: "QUANTITY",
            PlyCount: 1,
            ContentMode: "BLANK",
            OwnerUnitId: CompanyB));
        Assert.Equal(HttpStatusCode.Forbidden, companyAOther.Status);

        var receipt = await hqCustody.RecordStockReceiptAsync(new RecordStockReceiptRequest(
            ReceivingCustodianId: Headquarters,
            ReceivedOn: new DateOnly(2026, 12, 2),
            RecordedBy: "spoofed.admin",
            Lines:
            [
                new StockReceiptLineInput(
                    TemplateId: hqTemplateId,
                    Quantity: 5,
                    PackagingUnitId: unitId,
                    UnitPrice: 1000m,
                    PrintBatchId: await _testDb.AddPrintBatchAsync(hqTemplateId, 5, "AUTH-0001", "AUTH-0050"),
                    SerialFrom: "AUTH-0001",
                    SerialTo: "AUTH-0050")
            ]));
        Assert.Equal(HttpStatusCode.Created, receipt.Status);
        var loadedReceipt = await hqCustody.GetStockReceiptAsync(receipt.Data);
        Assert.Equal(TestActors.HqOfficer.Username, loadedReceipt.Data.RecordedBy);

        var companyAIntoHq = await companyACustody.RecordStockReceiptAsync(new RecordStockReceiptRequest(
            ReceivingCustodianId: Headquarters,
            ReceivedOn: new DateOnly(2026, 12, 2),
            RecordedBy: TestActors.CompanyAOperator.Username,
            Lines:
            [
                new StockReceiptLineInput(
                    TemplateId: hqTemplateId,
                    Quantity: 1,
                    PackagingUnitId: unitId,
                    UnitPrice: 1000m,
                    PrintBatchId: await _testDb.AddPrintBatchAsync(hqTemplateId, 1, "AUTH-0051", "AUTH-0060"),
                    SerialFrom: "AUTH-0051",
                    SerialTo: "AUTH-0060")
            ]));
        Assert.Equal(HttpStatusCode.Forbidden, companyAIntoHq.Status);

        var allocationToCompany = await hqCustody.CreateAllocationAsync(new CreateAllocationRequest(
            FromCustodianId: Headquarters,
            ToCustodianId: CompanyA,
            AllocatedOn: new DateOnly(2026, 12, 3),
            RecordedBy: "spoofed",
            Lines:
            [
                new AllocationLineInput(hqTemplateId, 2, unitId, "AUTH-0001", "AUTH-0020")
            ]));
        Assert.Equal(HttpStatusCode.Created, allocationToCompany.Status);

        var wrongRecipient = await hqCustody.ConfirmAllocationAsync(
            allocationToCompany.Data,
            new ConfirmAllocationReceiptRequest(Headquarters, TestActors.HqOfficer.Username));
        Assert.Equal(HttpStatusCode.Forbidden, wrongRecipient);

        var companyBRead = await companyBClient.GetAsync($"/api/v1/custody/allocations/{allocationToCompany.Data}");
        Assert.Equal(HttpStatusCode.Forbidden, companyBRead.StatusCode);

        var companyBStock = await companyBClient.GetAsync($"/api/v1/custody/custodians/{CompanyA}/stock");
        Assert.Equal(HttpStatusCode.Forbidden, companyBStock.StatusCode);

        var companyAConfirm = await companyACustody.ConfirmAllocationAsync(
            allocationToCompany.Data,
            new ConfirmAllocationReceiptRequest(CompanyA, "spoofed.confirm"));
        Assert.Equal(HttpStatusCode.NoContent, companyAConfirm);

        var confirmedByCompany = await companyACustody.GetAllocationAsync(allocationToCompany.Data);
        Assert.Equal("CONFIRMED", confirmedByCompany.Data.Status);
        Assert.Equal(TestActors.CompanyAOperator.Username, confirmedByCompany.Data.ConfirmedBy);

        var subCatalogAttempt = await departmentAClient.DeleteAsync($"/api/v1/catalog/certificate-templates/{hqTemplateId}");
        Assert.Equal(HttpStatusCode.Forbidden, subCatalogAttempt.StatusCode);

        var allocationToDepartment = await companyACustody.CreateAllocationAsync(new CreateAllocationRequest(
            FromCustodianId: CompanyA,
            ToCustodianId: DepartmentA,
            AllocatedOn: new DateOnly(2026, 12, 4),
            RecordedBy: TestActors.CompanyAOperator.Username,
            Lines:
            [
                new AllocationLineInput(hqTemplateId, 1, unitId, "AUTH-0001", "AUTH-0010")
            ]));
        Assert.Equal(HttpStatusCode.Created, allocationToDepartment.Status);

        var subConfirm = await departmentACustody.ConfirmAllocationAsync(
            allocationToDepartment.Data,
            new ConfirmAllocationReceiptRequest(DepartmentA, "spoofed"));
        Assert.Equal(HttpStatusCode.NoContent, subConfirm);

        var subStock = await departmentACustody.GetCustodianStockAsync(DepartmentA);
        var holding = Assert.Single(subStock.Data.SerialHoldings);
        Assert.Equal(("AUTH-0001", "AUTH-0010", "AVAILABLE"), (holding.SerialFrom, holding.SerialTo, holding.Status));
    }

    [Fact]
    public async Task Admin_user_endpoints_reject_anonymous_with_401_and_non_admins_with_403()
    {
        using var anon = host.CreateAnonymousClient(_testDb);
        Assert.Equal(HttpStatusCode.Unauthorized, (await anon.GetAsync("/api/v1/admin/users")).StatusCode);

        foreach (var actor in new[] { TestActors.SystemOperator, TestActors.HqOfficer, TestActors.UnonboardedUser })
        {
            using var client = host.CreateActorClient(_testDb, actor);
            Assert.Equal(HttpStatusCode.Forbidden, (await client.GetAsync("/api/v1/admin/users")).StatusCode);
            Assert.Equal(HttpStatusCode.Forbidden, (await client.GetAsync("/api/v1/admin/users/some-id")).StatusCode);
            Assert.Equal(HttpStatusCode.Forbidden, (await client.PutAsJsonAsync(
                "/api/v1/admin/users/some-id/custodian", new { custodianId = Headquarters })).StatusCode);
        }

        using var admin = host.CreateActorClient(_testDb, TestActors.Admin);
        var adminList = await admin.GetAsync("/api/v1/admin/users");
        Assert.Equal(HttpStatusCode.BadGateway, adminList.StatusCode);
        Assert.Contains("\"statusCode\":502", await adminList.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task Admin_without_custodian_attributes_is_onboarded_and_can_act_on_every_custodian()
    {
        long unitId;
        await using (var db = _testDb.CreateCatalogContext())
        {
            var unit = new PackagingUnit { Name = "Quyển-Admin" };
            db.PackagingUnits.Add(unit);
            await db.SaveChangesAsync();
            unitId = unit.Id;
        }

        using var adminClient = host.CreateActorClient(_testDb, TestActors.Admin);
        using var companyAClient = host.CreateActorClient(_testDb, TestActors.CompanyAOperator);

        var me = await adminClient.GetAsync("/api/v1/auth/me");
        var meBody = await me.Content.ReadAsStringAsync();
        Assert.Contains("\"isAdmin\":true", meBody);
        Assert.Contains("\"isOnboarded\":true", meBody);
        Assert.Contains($"\"primaryCustodianId\":{Headquarters}", meBody);

        var adminCatalog = new CatalogApiClient(adminClient);
        var template = await adminCatalog.CreateTemplateAsync(new CreateCertificateTemplateRequest(
            Code: "ADM-BR3-01",
            Version: 1,
            Name: "Admin Company B Template",
            PromulgationDecision: "QD-ADM",
            ApprovedAt: new DateOnly(2026, 12, 1),
            OwnershipScope: "BRANCH_LOCKED",
            DistributionUnitId: unitId,
            ManagementUnitId: unitId,
            TrackingMode: "QUANTITY",
            PlyCount: 1,
            ContentMode: "BLANK",
            OwnerUnitId: CompanyB));
        Assert.Equal(HttpStatusCode.Created, template.Status);

        var sharedTemplate = await adminCatalog.CreateTemplateAsync(new CreateCertificateTemplateRequest(
            Code: "ADM-HQ-01",
            Version: 1,
            Name: "Admin HQ Template",
            PromulgationDecision: "QD-ADM-HQ",
            ApprovedAt: new DateOnly(2026, 12, 1),
            OwnershipScope: "HQ_SHARED",
            DistributionUnitId: unitId,
            ManagementUnitId: unitId,
            TrackingMode: "QUANTITY",
            PlyCount: 1,
            ContentMode: "BLANK"));
        Assert.Equal(HttpStatusCode.Created, sharedTemplate.Status);

        var adminCustody = new CustodyApiClient(adminClient);
        var adminReceipt = await adminCustody.RecordStockReceiptAsync(new RecordStockReceiptRequest(
            ReceivingCustodianId: CompanyB,
            ReceivedOn: new DateOnly(2026, 12, 2),
            RecordedBy: "ignored",
            Lines: [new StockReceiptLineInput(template.Data, 5, unitId, 1000m, await _testDb.AddPrintBatchAsync(template.Data, 5))]));
        Assert.Equal(HttpStatusCode.Created, adminReceipt.Status);

        var companyAReceipt = await new CustodyApiClient(companyAClient).RecordStockReceiptAsync(new RecordStockReceiptRequest(
            ReceivingCustodianId: CompanyA,
            ReceivedOn: new DateOnly(2026, 12, 2),
            RecordedBy: "ignored",
            Lines: [new StockReceiptLineInput(sharedTemplate.Data, 2, unitId, 1000m, await _testDb.AddPrintBatchAsync(sharedTemplate.Data, 2))]));
        Assert.Equal(HttpStatusCode.Created, companyAReceipt.Status);

        var adminReceipts = await adminCustody.ListStockReceiptsAsync();
        Assert.Equal(HttpStatusCode.OK, adminReceipts.Status);
        Assert.Contains(adminReceipts.Data, r => r.Id == companyAReceipt.Data && r.ReceivingCustodianId == CompanyA);
        Assert.Contains(adminReceipts.Data, r => r.Id == adminReceipt.Data && r.ReceivingCustodianId == CompanyB);
        Assert.Equal("admin", (await adminCustody.GetStockReceiptAsync(adminReceipt.Data)).Data.RecordedBy);

        var companyBStock = await adminCustody.GetCustodianStockAsync(CompanyB);
        Assert.Equal(HttpStatusCode.OK, companyBStock.Status);
    }
}

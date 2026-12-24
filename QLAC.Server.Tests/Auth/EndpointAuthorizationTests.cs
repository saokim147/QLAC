using System.Net;
using QLAC.Server.Modules.Catalog.Commands;
using QLAC.Server.Modules.Catalog.Data;
using QLAC.Server.Modules.Custody.Commands;
using QLAC.Server.Tests.TypedClient;
using Xunit;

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
    public async Task Anonymous_requests_to_business_endpoints_return_401_json_without_redirect_while_health_and_me_return_200()
    {
        using var anon = host.CreateAnonymousClient(_testDb);

        var health = await anon.GetAsync("/health");
        Assert.Equal(HttpStatusCode.OK, health.StatusCode);

        var me = await anon.GetAsync("/api/v1/auth/me");
        Assert.Equal(HttpStatusCode.OK, me.StatusCode);
        var meBody = await me.Content.ReadAsStringAsync();
        Assert.Contains("\"isAuthenticated\":false", meBody);

        var endpoints = new[]
        {
            (HttpMethod.Get, "/api/v1/catalog/certificate-templates"),
            (HttpMethod.Get, "/api/v1/catalog/print-batches"),
            (HttpMethod.Get, "/api/v1/catalog/print-batches/all"),
            (HttpMethod.Get, "/api/v1/custody/stock-receipts"),
            (HttpMethod.Get, "/api/v1/custody/allocations"),
            (HttpMethod.Get, "/api/v1/custody/allocation-requests"),
            (HttpMethod.Get, "/api/v1/custody/custodians/1/stock"),
        };

        foreach (var (method, path) in endpoints)
        {
            using var req = new HttpRequestMessage(method, path);
            var res = await anon.SendAsync(req);
            Assert.Equal(HttpStatusCode.Unauthorized, res.StatusCode);
            var json = await res.Content.ReadAsStringAsync();
            Assert.Contains("\"statusCode\":401", json);
        }
    }

    [Fact]
    public async Task Unonboarded_user_is_blocked_from_all_catalog_and_custody_endpoints_with_403()
    {
        using var client = host.CreateActorClient(_testDb, TestActors.UnonboardedUser);

        var getTemplates = await client.GetAsync("/api/v1/catalog/certificate-templates");
        Assert.Equal(HttpStatusCode.Forbidden, getTemplates.StatusCode);

        var getStock = await client.GetAsync("/api/v1/custody/custodians/1/stock");
        Assert.Equal(HttpStatusCode.Forbidden, getStock.StatusCode);

        var catalog = new CatalogApiClient(client);
        var createTpl = await catalog.CreateTemplateAsync(new CreateCertificateTemplateRequest(
            Code: "UNONB-01",
            Version: 1,
            Name: "Blocked",
            PromulgationDecision: "QD-01",
            ApprovedAt: new DateOnly(2026, 12, 1),
            OwnershipScope: "HQ_SHARED",
            DistributionUnitId: 1,
            ManagementUnitId: 1,
            TrackingMode: "QUANTITY",
            PlyCount: 1,
            ContentMode: "BLANK"));
        Assert.Equal(HttpStatusCode.Forbidden, createTpl.Status);
    }

    [Fact]
    public async Task Business_roles_act_on_every_custodian_while_role_limits_and_server_stamped_actors_hold()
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
        using var branch2Client = host.CreateActorClient(_testDb, TestActors.Branch2Operator);
        using var branch3Client = host.CreateActorClient(_testDb, TestActors.Branch3Operator);
        using var sub101Client = host.CreateActorClient(_testDb, TestActors.SubDept101Operator);

        var hqCatalog = new CatalogApiClient(hqClient);
        var hqCustody = new CustodyApiClient(hqClient);
        var branch2Catalog = new CatalogApiClient(branch2Client);
        var branch2Custody = new CustodyApiClient(branch2Client);
        var sub101Custody = new CustodyApiClient(sub101Client);

        // 1. Roles decide what, never where: Branch #2 may create HQ_SHARED templates and templates locked to any branch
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

        var branch2CreateHq = await branch2Catalog.CreateTemplateAsync(new CreateCertificateTemplateRequest(
            Code: "BR2-HQ-01",
            Version: 1,
            Name: "Branch 2 Shared",
            PromulgationDecision: "QD-BR2-HQ",
            ApprovedAt: new DateOnly(2026, 12, 1),
            OwnershipScope: "HQ_SHARED",
            DistributionUnitId: unitId,
            ManagementUnitId: unitId,
            TrackingMode: "QUANTITY",
            PlyCount: 1,
            ContentMode: "BLANK"));
        Assert.Equal(HttpStatusCode.Created, branch2CreateHq.Status);

        var branch2Own = await branch2Catalog.CreateTemplateAsync(new CreateCertificateTemplateRequest(
            Code: "BR2-OWN-01",
            Version: 1,
            Name: "Branch 2 Locked",
            PromulgationDecision: "QD-BR2",
            ApprovedAt: new DateOnly(2026, 12, 1),
            OwnershipScope: "BRANCH_LOCKED",
            DistributionUnitId: unitId,
            ManagementUnitId: unitId,
            TrackingMode: "QUANTITY",
            PlyCount: 1,
            ContentMode: "BLANK",
            OwnerUnitId: 2));
        Assert.Equal(HttpStatusCode.Created, branch2Own.Status);

        var branch2Other = await branch2Catalog.CreateTemplateAsync(new CreateCertificateTemplateRequest(
            Code: "BR2-OWN-03",
            Version: 1,
            Name: "Branch 3 Locked Attempt",
            PromulgationDecision: "QD-BR3",
            ApprovedAt: new DateOnly(2026, 12, 1),
            OwnershipScope: "BRANCH_LOCKED",
            DistributionUnitId: unitId,
            ManagementUnitId: unitId,
            TrackingMode: "QUANTITY",
            PlyCount: 1,
            ContentMode: "BLANK",
            OwnerUnitId: 3));
        Assert.Equal(HttpStatusCode.Created, branch2Other.Status);

        // 2. Anti-spoofing: HQ receives into #1 with spoofed RecordedBy -> server stamps "kt.tsc"
        var receipt = await hqCustody.RecordStockReceiptAsync(new RecordStockReceiptRequest(
            Code: "PN-AUTH-01",
            ReceivingCustodianId: 1,
            ReceivedOn: new DateOnly(2026, 12, 2),
            RecordedBy: "spoofed.admin",
            Lines:
            [
                new StockReceiptLineInput(
                    TemplateId: hqTemplateId,
                    Quantity: 5,
                    PackagingUnitId: unitId,
                    UnitPrice: 1000m,
                    SerialFrom: "AUTH-0001",
                    SerialTo: "AUTH-0050")
            ]));
        Assert.Equal(HttpStatusCode.Created, receipt.Status);
        var loadedReceipt = await hqCustody.GetStockReceiptAsync(receipt.Data);
        Assert.Equal("kt.tsc", loadedReceipt.Data.RecordedBy);

        // Branch #2 may receive into #1 too; the server stamps its own username
        var branch2IntoHq = await branch2Custody.RecordStockReceiptAsync(new RecordStockReceiptRequest(
            Code: "PN-AUTH-BR2",
            ReceivingCustodianId: 1,
            ReceivedOn: new DateOnly(2026, 12, 2),
            RecordedBy: "qldl.angiang",
            Lines:
            [
                new StockReceiptLineInput(
                    TemplateId: hqTemplateId,
                    Quantity: 1,
                    PackagingUnitId: unitId,
                    UnitPrice: 1000m,
                    SerialFrom: "AUTH-0051",
                    SerialTo: "AUTH-0060")
            ]));
        Assert.Equal(HttpStatusCode.Created, branch2IntoHq.Status);
        Assert.Equal("qldl.angiang", (await hqCustody.GetStockReceiptAsync(branch2IntoHq.Data)).Data.RecordedBy);

        // 3. HQ allocates #1 -> #2; any custodian's operator may view it, but a confirmation must name the recipient
        var alloc1To2 = await hqCustody.CreateAllocationAsync(new CreateAllocationRequest(
            Code: "CP-AUTH-1-2",
            FromCustodianId: 1,
            ToCustodianId: 2,
            AllocatedOn: new DateOnly(2026, 12, 3),
            RecordedBy: "spoofed",
            Lines:
            [
                new AllocationLineInput(hqTemplateId, 2, unitId, "AUTH-0001", "AUTH-0020")
            ]));
        Assert.Equal(HttpStatusCode.Created, alloc1To2.Status);

        var wrongRecipient = await hqCustody.ConfirmAllocationAsync(
            alloc1To2.Data,
            new ConfirmAllocationReceiptRequest(1, "kt.tsc"));
        Assert.Equal(HttpStatusCode.Conflict, wrongRecipient);

        var branch3Read = await branch3Client.GetAsync($"/api/v1/custody/allocations/{alloc1To2.Data}");
        Assert.Equal(HttpStatusCode.OK, branch3Read.StatusCode);

        var branch3Stock = await branch3Client.GetAsync("/api/v1/custody/custodians/2/stock");
        Assert.Equal(HttpStatusCode.OK, branch3Stock.StatusCode);

        // Branch #2 confirms #1 -> #2 with spoofed ConfirmedBy -> server stamps "qldl.angiang"
        var branch2Confirm = await branch2Custody.ConfirmAllocationAsync(
            alloc1To2.Data,
            new ConfirmAllocationReceiptRequest(2, "spoofed.confirm"));
        Assert.Equal(HttpStatusCode.NoContent, branch2Confirm);

        var confirmed1To2 = await branch2Custody.GetAllocationAsync(alloc1To2.Data);
        Assert.Equal("CONFIRMED", confirmed1To2.Data.Status);
        Assert.Equal("qldl.angiang", confirmed1To2.Data.ConfirmedBy);

        // 4. Cross-module blast radius: Branch #2 allocates to SubDept #101;
        //    pkt01.angiang (custody_operator ONLY, zero catalog_editor) cannot mutate Catalog,
        //    yet confirming the serialized allocation succeeds through internal GetTemplateSnapshot!
        var subCatalogAttempt = await sub101Client.DeleteAsync($"/api/v1/catalog/certificate-templates/{hqTemplateId}");
        Assert.Equal(HttpStatusCode.Forbidden, subCatalogAttempt.StatusCode);

        var alloc2To101 = await branch2Custody.CreateAllocationAsync(new CreateAllocationRequest(
            Code: "CP-AUTH-2-101",
            FromCustodianId: 2,
            ToCustodianId: 101,
            AllocatedOn: new DateOnly(2026, 12, 4),
            RecordedBy: "qldl.angiang",
            Lines:
            [
                new AllocationLineInput(hqTemplateId, 1, unitId, "AUTH-0001", "AUTH-0010")
            ]));
        Assert.Equal(HttpStatusCode.Created, alloc2To101.Status);

        var subConfirm = await sub101Custody.ConfirmAllocationAsync(
            alloc2To101.Data,
            new ConfirmAllocationReceiptRequest(101, "spoofed"));
        Assert.Equal(HttpStatusCode.NoContent, subConfirm);

        var subStock = await sub101Custody.GetCustodianStockAsync(101);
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
        }

        // The admin passes authorization; the test host has no reachable Keycloak admin API.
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
        using var branch2Client = host.CreateActorClient(_testDb, TestActors.Branch2Operator);

        var me = await adminClient.GetAsync("/api/v1/auth/me");
        var meBody = await me.Content.ReadAsStringAsync();
        Assert.Contains("\"isAdmin\":true", meBody);
        Assert.Contains("\"isOnboarded\":true", meBody);
        Assert.Contains("\"primaryCustodianId\":1", meBody);

        // Admin may create a template locked to branch #3 although it is not in its allowed custodians.
        var adminCatalog = new CatalogApiClient(adminClient);
        var template = await adminCatalog.CreateTemplateAsync(new CreateCertificateTemplateRequest(
            Code: "ADM-BR3-01",
            Version: 1,
            Name: "Admin Branch 3 Template",
            PromulgationDecision: "QD-ADM",
            ApprovedAt: new DateOnly(2026, 12, 1),
            OwnershipScope: "BRANCH_LOCKED",
            DistributionUnitId: unitId,
            ManagementUnitId: unitId,
            TrackingMode: "QUANTITY",
            PlyCount: 1,
            ContentMode: "BLANK",
            OwnerUnitId: 3));
        Assert.Equal(HttpStatusCode.Created, template.Status);

        // ...and an HQ-shared template, without being assigned to Headquarters.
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
            Code: "PN-ADM-3",
            ReceivingCustodianId: 3,
            ReceivedOn: new DateOnly(2026, 12, 2),
            RecordedBy: "ignored",
            Lines: [new StockReceiptLineInput(template.Data, 5, unitId, 1000m)]));
        Assert.Equal(HttpStatusCode.Created, adminReceipt.Status);

        var branch2Receipt = await new CustodyApiClient(branch2Client).RecordStockReceiptAsync(new RecordStockReceiptRequest(
            Code: "PN-ADM-2",
            ReceivingCustodianId: 2,
            ReceivedOn: new DateOnly(2026, 12, 2),
            RecordedBy: "ignored",
            Lines: [new StockReceiptLineInput(sharedTemplate.Data, 2, unitId, 1000m)]));
        Assert.Equal(HttpStatusCode.Created, branch2Receipt.Status);

        var adminReceipts = await adminCustody.ListStockReceiptsAsync();
        Assert.Equal(HttpStatusCode.OK, adminReceipts.Status);
        Assert.Contains(adminReceipts.Data, r => r.Code == "PN-ADM-2" && r.ReceivingCustodianId == 2);
        Assert.Contains(adminReceipts.Data, r => r.Code == "PN-ADM-3" && r.ReceivingCustodianId == 3);
        Assert.Equal("admin", (await adminCustody.GetStockReceiptAsync(adminReceipt.Data)).Data.RecordedBy);

        var stock3 = await adminCustody.GetCustodianStockAsync(3);
        Assert.Equal(HttpStatusCode.OK, stock3.Status);
    }
}

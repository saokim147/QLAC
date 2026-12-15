# Available CRUD & Domain Actions

All HTTP endpoints are mounted under `/api` in `QLAC.Server/Program.cs` via:
- `QLAC.Server/Modules/Catalog/Endpoints/CatalogEnpoints.cs` (`ICatalogRepository` / `CatalogRepository`)
- `QLAC.Server/Modules/Custody/Endpoints/CustodyEndpoints.cs` (`ICustodyRepository` / `CustodyRepository`)

## Endpoints & Repository Mapping

| Module | Resource | Action | HTTP Endpoint | Repository Method | Notes |
|---|---|---|---|---|---|
| **Catalog** | Certificate Templates | Create | `POST /api/catalog/certificate-templates` | `CreateCertificateTemplateAsync` | Dispatched via Wolverine (`IMessageBus`) |
| **Catalog** | Certificate Templates | Read (Page) | `GET /api/catalog/certificate-templates?page&pageSize&search&lineOfBusiness&trackingMode&ownershipScope&status&sort=id\|code\|name\|status&desc` | `GetCertificateTemplatesPageAsync` | Direct repo call; returns `IPagedList<PublicationTemplate>`, page size capped at 100 |
| **Catalog** | Certificate Templates | Read (All) | `GET /api/catalog/certificate-templates/all` | `ListCertificateTemplatesAsync` | Direct repo call; unpaged, for dropdowns and client-side joins |
| **Catalog** | Certificate Templates | Read (By ID) | `GET /api/catalog/certificate-templates/{id}` | `GetCertificateTemplateAsync` | Direct repo call |
| **Catalog** | Certificate Templates | Update | `PUT /api/catalog/certificate-templates/{id}` | `UpdateCertificateTemplateAsync` | Dispatched via Wolverine (`UpdateCertificateTemplate`) |
| **Catalog** | Certificate Templates | Delete (Retire) | `DELETE /api/catalog/certificate-templates/{id}` | `RetireCertificateTemplateAsync` | Soft-retire via direct repo call |
| **Catalog** | Print Batches | Create | `POST /api/catalog/print-batches` | `RecordCompletedPrintBatchAsync` | Dispatched via Wolverine (`IMessageBus`) |
| **Catalog** | Print Batches | Read (List) | `GET /api/catalog/print-batches` | `ListPrintBatchesAsync` | Direct repo call |
| **Catalog** | Print Batches | Read (By ID) | `GET /api/catalog/print-batches/{id}` | `GetPrintBatchAsync` | Direct repo call |
| **Catalog** | Print Batches | Update | `PUT /api/catalog/print-batches/{id}` | `UpdatePrintBatchAsync` | Dispatched via Wolverine (`UpdatePrintBatch`) |
| **Catalog** | Print Batches | Delete | `DELETE /api/catalog/print-batches/{id}` | `DeletePrintBatchAsync` | Direct repo call |
| **Custody** | Stock Receipts | Create | `POST /api/custody/stock-receipts` | `RecordStockReceiptAsync` | Dispatched via Wolverine (`IMessageBus`) |
| **Custody** | Stock Receipts | Read (List) | `GET /api/custody/stock-receipts` | `ListStockReceiptsAsync` | Direct repo call |
| **Custody** | Stock Receipts | Read (By ID) | `GET /api/custody/stock-receipts/{id}` | `GetStockReceiptAsync` | Direct repo call |
| **Custody** | Stock Receipts | Update / Delete | — | — | Not implemented |
| **Custody** | Allocations | Create | `POST /api/custody/allocations` | `CreateAllocationAsync` | Dispatched via Wolverine (`IMessageBus`) |
| **Custody** | Allocations | Confirm (Action) | `POST /api/custody/allocations/{id}/confirm` | `ConfirmAllocationReceiptAsync` | Dispatched via Wolverine (`ConfirmAllocationReceipt`) |
| **Custody** | Allocations | Read (List) | `GET /api/custody/allocations` | `ListAllocationsAsync` | Optional query filters: `fromCustodianId`, `toCustodianId`, `status` |
| **Custody** | Allocations | Read (By ID) | `GET /api/custody/allocations/{id}` | `GetAllocationAsync` | Direct repo call |
| **Custody** | Allocations | Update / Delete | — | — | Not implemented |
| **Custody** | Custodian Stock | Read (By Custodian) | `GET /api/custody/custodians/{custodianId}/stock` | `GetCustodianStockAsync` | Returns `SerialHoldings` & `QuantityBalances` |

## Repository-Only Helpers (No HTTP Endpoint)

- `ICatalogRepository.GetTemplateSnapshotAsync(long id, CancellationToken ct)`
- `ICatalogRepository.PackagingUnitExistsAsync(long id, CancellationToken ct)`

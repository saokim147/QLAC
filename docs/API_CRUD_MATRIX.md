# Available CRUD & Domain Actions

All HTTP endpoints are mounted under `/api` in `QLAC.Server/Program.cs` via:
- `QLAC.Server/Modules/Catalog/Endpoints/CatalogEndpoints.cs` (CQRS commands & queries via `IMessageBus`)
- `QLAC.Server/Modules/Custody/Endpoints/CustodyEndpoints.cs` (CQRS commands & queries via `IMessageBus`)

## Endpoints & CQRS Mapping

| Module | Resource | Action | HTTP Endpoint | Message (Command / Query) | Notes |
|---|---|---|---|---|---|
| **Catalog** | Certificate Templates | Create | `POST /api/catalog/certificate-templates` | `CreateCertificateTemplateRequest` (Command) | Dispatched via Wolverine (`IMessageBus`) |
| **Catalog** | Certificate Templates | Read (Page) | `GET /api/catalog/certificate-templates?page&pageSize&search&lineOfBusiness&trackingMode&ownershipScope&status&sort=id\|code\|name\|status&desc` | `CertificateTemplateQuery` (Query) | Returns `PagedList<PublicationTemplate>`, page size capped at 100 |
| **Catalog** | Certificate Templates | Read (All) | `GET /api/catalog/certificate-templates/all` | `ListCertificateTemplates` (Query) | Unpaged, for dropdowns and client-side joins |
| **Catalog** | Certificate Templates | Read (By ID) | `GET /api/catalog/certificate-templates/{id}` | `GetCertificateTemplate` (Query) | Single template with detail |
| **Catalog** | Certificate Templates | Update | `PUT /api/catalog/certificate-templates/{id}` | `UpdateCertificateTemplate` (Command) | Dispatched via Wolverine (`IMessageBus`) |
| **Catalog** | Certificate Templates | Delete (Retire) | `DELETE /api/catalog/certificate-templates/{id}` | `RetireCertificateTemplate` (Command) | Soft-retire |
| **Catalog** | Print Batches | Create | `POST /api/catalog/print-batches` | `WritePrintBatchRequest` (Command) | Dispatched via Wolverine (`IMessageBus`) |
| **Catalog** | Print Batches | Read (List) | `GET /api/catalog/print-batches` | `ListPrintBatches` (Query) | Ordered by id |
| **Catalog** | Print Batches | Read (By ID) | `GET /api/catalog/print-batches/{id}` | `GetPrintBatch` (Query) | Single print batch |
| **Catalog** | Print Batches | Update | `PUT /api/catalog/print-batches/{id}` | `UpdatePrintBatch` (Command) | Dispatched via Wolverine (`IMessageBus`) |
| **Catalog** | Print Batches | Delete | `DELETE /api/catalog/print-batches/{id}` | `DeletePrintBatch` (Command) | Hard delete |
| **Custody** | Stock Receipts | Create | `POST /api/custody/stock-receipts` | `RecordStockReceiptRequest` (Command) | Cross-module Catalog reads via `IMessageBus` |
| **Custody** | Stock Receipts | Read (List) | `GET /api/custody/stock-receipts` | `ListStockReceipts` (Query) | Includes lines |
| **Custody** | Stock Receipts | Read (By ID) | `GET /api/custody/stock-receipts/{id}` | `GetStockReceipt` (Query) | Includes lines |
| **Custody** | Stock Receipts | Update / Delete | — | — | Not implemented |
| **Custody** | Allocations | Create | `POST /api/custody/allocations` | `CreateAllocationRequest` (Command) | Cross-module Catalog reads via `IMessageBus` |
| **Custody** | Allocations | Confirm (Action) | `POST /api/custody/allocations/{id}/confirm` | `ConfirmAllocationReceipt` (Command) | Cross-module Catalog reads via `IMessageBus` |
| **Custody** | Allocations | Read (List) | `GET /api/custody/allocations` | `ListAllocations` (Query) | Optional query filters: `fromCustodianId`, `toCustodianId`, `status` |
| **Custody** | Allocations | Read (By ID) | `GET /api/custody/allocations/{id}` | `GetAllocation` (Query) | Includes lines |
| **Custody** | Allocations | Update / Delete | — | — | Not implemented |
| **Custody** | Custodian Stock | Read (By Custodian) | `GET /api/custody/custodians/{custodianId}/stock` | `GetCustodianStock` (Query) | Returns `SerialHoldings` & `QuantityBalances` |

## Internal Cross-Module Queries (No HTTP Endpoint)

- `GetTemplateSnapshot(long Id)` → `CatalogTemplateSnapshot?`
- `CheckPackagingUnitExists(long Id)` → `bool`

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
| **Catalog** | Certificate Templates | Update | `PUT /api/catalog/certificate-templates/{id}` | `UpdateCertificateTemplate` (Command) | Cross-module Custody read via `IMessageBus`; tracking mode and serial schema lock after printing or receiving stock |
| **Catalog** | Certificate Templates | Delete (Retire) | `DELETE /api/catalog/certificate-templates/{id}` | `RetireCertificateTemplate` (Command) | Soft-retire |
| **Catalog** | Print Batches | Create | `POST /api/catalog/print-batches` | `WritePrintBatchRequest` (Command) | Dispatched via Wolverine (`IMessageBus`) |
| **Catalog** | Print Batches | Read (Page) | `GET /api/catalog/print-batches?page&pageSize&templateId&printerId&printedFrom&printedTo` | `PrintBatchQuery` (Query) | Each batch carries `receiving`: the status, how much is in stock and the serials left. Returns `PrintBatchPage`: a `PagedList<PrintBatch>`, newest first, plus `totalCost` of every filtered batch. Page size capped at 100 |
| **Catalog** | Print Batches | Read (All) | `GET /api/catalog/print-batches/all` | `ListPrintBatches` (Query) | With `receiving`. Unpaged, ordered by id, for dropdowns and client-side joins |
| **Catalog** | Print Batches | Read (By ID) | `GET /api/catalog/print-batches/{id}` | `GetPrintBatch` (Query) | Single print batch |
| **Catalog** | Print Batches | Update | `PUT /api/catalog/print-batches/{id}` | `UpdatePrintBatch` (Command) | Dispatched via Wolverine (`IMessageBus`) |
| **Catalog** | Print Batches | Delete | `DELETE /api/catalog/print-batches/{id}` | `DeletePrintBatch` (Command) | Hard delete |
| **Catalog** | Printers | Create | `POST /api/catalog/printers` | `WritePrinterRequest` (Command) | Headquarters (#1) `catalog.write` (or `admin`); unique `taxCode` |
| **Catalog** | Printers | Read (Page) | `GET /api/catalog/printers?page&pageSize&search&status&sort=id\|name\|taxCode\|status&desc` | `PrinterQuery` (Query) | Returns `PagedList<Printer>`, page size capped at 100 |
| **Catalog** | Printers | Read (All) | `GET /api/catalog/printers/all` | `ListPrinters` (Query) | Unpaged, ordered by id, for dropdowns and client-side joins |
| **Catalog** | Printers | Read (By ID) | `GET /api/catalog/printers/{id}` | `GetPrinter` (Query) | Single printer |
| **Catalog** | Printers | Update | `PUT /api/catalog/printers/{id}` | `UpdatePrinter` (Command) | Headquarters (#1) `catalog.write` (or `admin`); refused once retired |
| **Catalog** | Printers | Delete (Retire) | `DELETE /api/catalog/printers/{id}` | `RetirePrinter` (Command) | Soft-retire (`ACTIVE` → `RETIRED`); retired printers cannot be used on new print batches |
| **Custody** | Stock Receipts | Create | `POST /api/custody/stock-receipts` | `RecordStockReceiptRequest` (Command) | Every line names a print batch. The server makes the code, as for every voucher below. Cross-module Catalog reads via `IMessageBus` |
| **Custody** | Stock Receipts | Read (List) | `GET /api/custody/stock-receipts` | `ListStockReceipts` (Query) | Includes lines |
| **Custody** | Stock Receipts | Read (By ID) | `GET /api/custody/stock-receipts/{id}` | `GetStockReceipt` (Query) | Includes lines |
| **Custody** | Stock Receipts | Update / Delete | — | — | Not implemented |
| **Custody** | Allocation Requests | Create | `POST /api/custody/allocation-requests` | `SubmitAllocationRequest` (Command) | Goes to the requester's direct superior; reserves no stock. Quantities count serials, or management units when unserialized |
| **Custody** | Allocation Requests | Read (List) | `GET /api/custody/allocation-requests` | `ListAllocationRequests` (Query) | Optional query filters: `superiorCustodianId`, `requestingCustodianId`, `status`. Includes lines and the resulting allocation |
| **Custody** | Allocation Requests | Read (By ID) | `GET /api/custody/allocation-requests/{id}` | `GetAllocationRequest` (Query) | Same as the list |
| **Custody** | Allocation Requests | Reject (Action) | `POST /api/custody/allocation-requests/{id}/reject` | `RejectAllocationRequest` (Command) | Superior, with a reason; `REQUESTED` → `REJECTED` |
| **Custody** | Allocation Requests | Withdraw (Action) | `POST /api/custody/allocation-requests/{id}/withdraw` | `WithdrawAllocationRequest` (Command) | Requester, with a reason; `REQUESTED` → `WITHDRAWN` |
| **Custody** | Allocations | Create | `POST /api/custody/allocations` | `CreateAllocationRequest` (Command) | Only to a direct subordinate in the `custodian` table; branch-locked stock only to its owner unit or below. With `allocationRequestId` it answers that request (`REQUESTED` → `ALLOCATED`) and cannot exceed it. Cross-module Catalog reads via `IMessageBus` |
| **Custody** | Allocations | Confirm (Action) | `POST /api/custody/allocations/{id}/confirm` | `ConfirmAllocationReceipt` (Command) | Cross-module Catalog reads via `IMessageBus` |
| **Custody** | Allocations | Adjust (Action) | `POST /api/custody/allocations/{id}/adjust` | `AdjustAllocation` (Command) | Sender, with a reason, before confirmation; replaces the recipient, agent and lines and keeps the previous ones. The recipient cannot change when the allocation answers a request |
| **Custody** | Allocations | Read (List) | `GET /api/custody/allocations` | `ListAllocations` (Query) | Optional query filters: `fromCustodianId`, `toCustodianId`, `status` |
| **Custody** | Allocations | Read (By ID) | `GET /api/custody/allocations/{id}` | `GetAllocation` (Query) | Includes lines and every adjustment |
| **Custody** | Allocations | Update / Delete | — | — | Not implemented |
| **Custody** | Recalls | Create | `POST /api/custody/recalls` | `CreateRecallRequest` (Command) | Only the direct superior in the `custodian` table; capped by the subordinate's available stock minus its other open requests |
| **Custody** | Recalls | Read (List) | `GET /api/custody/recalls` | `ListRecalls` (Query) | Optional query filters: `superiorCustodianId`, `subordinateCustodianId`, `status` |
| **Custody** | Recalls | Read (By ID) | `GET /api/custody/recalls/{id}` | `GetRecall` (Query) | Includes lines and every return attempt |
| **Custody** | Recalls | Return (Action) | `POST /api/custody/recalls/{id}/return` | `ReturnRecall` (Command) | Subordinate; `REQUESTED` → `RETURNED`, stock goes in transit |
| **Custody** | Recalls | Confirm (Action) | `POST /api/custody/recalls/{id}/confirm` | `ConfirmRecall` (Command) | Superior; `RETURNED` → `CONFIRMED`, stock moves to the superior |
| **Custody** | Recalls | Send back (Action) | `POST /api/custody/recalls/{id}/send-back` | `SendBackRecall` (Command) | Superior, with a reason; `RETURNED` → `REQUESTED`, stock goes back to the subordinate |
| **Custody** | Recalls | Cancel (Action) | `POST /api/custody/recalls/{id}/cancel` | `CancelRecall` (Command) | Superior, with a reason; `REQUESTED` → `CANCELLED` |
| **Custody** | Recalls | Reject (Action) | `POST /api/custody/recalls/{id}/reject` | `RejectRecall` (Command) | Subordinate, with a reason; `REQUESTED` → `REJECTED` |
| **Custody** | Temporary Declarations | Create | `POST /api/custody/temporary-declarations` | `RecordTemporaryDeclarationRequest` (Command) | The holder or a unit above it, at any level; marks the holder's available stock `ISSUED`, or with `retailAgentId` the stock that agent holds. The holder's stock, agents' stock included, must cover the sale on its issue day (Vietnam time) and every day since, otherwise 409. Retired templates are allowed |
| **Custody** | Temporary Declarations | Read (List) | `GET /api/custody/temporary-declarations` | `ListTemporaryDeclarations` (Query) | Newest first; optional query filters: `holderCustodianId`, `status` |
| **Custody** | Temporary Declarations | Read (By ID) | `GET /api/custody/temporary-declarations/{id}` | `GetTemporaryDeclaration` (Query) | Includes lines |
| **Custody** | Temporary Declarations | Cancel (Action) | `POST /api/custody/temporary-declarations/{id}/cancel` | `CancelTemporaryDeclaration` (Command) | Declaring unit, with a reason; `RECORDED` → `CANCELLED`, the whole declaration's stock becomes available again, or goes back to the agent who sold it |
| **Custody** | Serials | Find | `GET /api/custody/serials?serial=` | `FindSerial` (Query) | Holder, agent, status and declaration of one serial, in the warehouses the user may view; one result per template |
| **Custody** | Custodian Stock | Read (By Custodian) | `GET /api/custody/custodians/{custodianId}/stock` | `GetCustodianStock` (Query) | Returns `SerialHoldings`, `QuantityBalances`, `AgentBalances` and the `Agents` they name |
| **Custody** | Agent Transfers | Create | `POST /api/custody/agent-transfers` | `RecordAgentTransferRequest` (Command) | `TO_AGENT` or `FROM_AGENT`; takes effect at once. Handing out needs an agent the unit itself manages, with a contract in force on the transfer date. Taking back needs no contract and allows retired templates |
| **Custody** | Agent Transfers | Read (List) | `GET /api/custody/agent-transfers` | `ListAgentTransfers` (Query) | Newest first, with lines; optional query filters: `custodianId`, `retailAgentId` |
| **Custody** | Agent Transfers | Read (By ID) | `GET /api/custody/agent-transfers/{id}` | `GetAgentTransfer` (Query) | Includes lines |
| **Custody** | Agent Transfers | Update / Delete | — | — | Not implemented; correct a transfer with one in the other direction |
| **Custody** | Usage Report | Read | `GET /api/custody/usage-report?custodianId=&from=&to=` | `GetUsageReport` (Query) | The unit and every unit below it that the user may view, one row per unit and template. Days are Vietnam days; issued figures come from temporary declarations. Unsold stock with agents counts as the unit's closing stock |
| **Custody** | Retail Agents | Create | `POST /api/custody/retail-agents` | `RegisterRetailAgentRequest` (Command) | Optional first contract |
| **Custody** | Retail Agents | Read (List) | `GET /api/custody/retail-agents` | `ListRetailAgents` (Query) | Paged, with contracts; optional `search` (code, name or contract number), `managingCustodianId` (includes units below unless `includeUnitsBelow=false`) and `hasActiveContract` |
| **Custody** | Retail Agents | Update | `PUT /api/custody/retail-agents/{id}` | `UpdateRetailAgent` (Command) | Name and managing unit; the code is fixed, and so is the unit while the agent holds stock |
| **Custody** | Agency Contracts | Create | `POST /api/custody/retail-agents/{id}/contracts` | `AddAgencyContract` (Command) | Contract numbers are unique |
| **Custody** | Agency Contracts | Terminate (Action) | `POST /api/custody/retail-agents/{id}/contracts/{contractId}/terminate` | `TerminateAgencyContract` (Command) | With a date in the contract period and a reason; only once |

## Internal Cross-Module Queries (No HTTP Endpoint)

- `GetTemplateSnapshot(long Id)` → `CatalogTemplateSnapshot?`
- `CheckPackagingUnitExists(long Id)` → `bool`
- `FindTemplatesBySerial(string Serial)` → `TemplateSerial[]`
- `CheckCustodianExists(long CustodianId)` → `bool` (Identity asks Custody before assigning a unit to a user)
- `CheckTemplateStockReceived(long TemplateId)` → `bool` (Catalog asks Custody before a template's tracking settings change)

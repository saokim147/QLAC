# QLAC Frontend Implementation Plan (Zero Backend Changes)

This document defines the conflict-free functional overlap across [PhanTichChucNang.md](PhanTichChucNang.md), [TailieuDacTaModuleQLAC.md](TailieuDacTaModuleQLAC.md), [GLOSSARY.md](GLOSSARY.md), [EVENT_STORMING.md](EVENT_STORMING.md), and the currently implemented `QLAC.Server` backend (`Catalog` + `Custody`), and translates it into a self-contained frontend implementation blueprint requiring **no C# backend changes**.

---

## 1. Scope & Conflict Resolution

### 1.1 The Overlapping Core

[PhanTichChucNang.md](PhanTichChucNang.md) concatenates three summaries of legacy **SAMS** user manuals (Master Data/Agent Profiles, Admin/Leadership inquiry, and Data Entry/Reporting/TCTY Correction). Intersecting those screens with QLAC's bounded scope ([GLOSSARY.md](GLOSSARY.md)) and live endpoints ([CatalogEnpoints.cs](../QLAC.Server/Modules/Catalog/Endpoints/CatalogEnpoints.cs), [CustodyEndpoints.cs](../QLAC.Server/Modules/Custody/Endpoints/CustodyEndpoints.cs)) yields **Phase 0 (Catalog & Print Intake)** + **Phase 1 (Stock Receipt, Multi-Tier Allocation, Handover Confirmation & Stock Inquiry)**:

```mermaid
flowchart LR
    subgraph Catalog["1. Danh mục Ấn chỉ (Catalog)"]
        T["Mẫu ấn chỉ (Certificate Templates)"] --> B["Lô in ấn chỉ (Print Batches)"]
    end
    subgraph Custody["2. Quản lý Kho & Lưu thông (Custody)"]
        R["Nhận ấn chỉ / Nhập kho (Stock Receipts)"] --> S["Tồn kho đơn vị (Custodian Stock)"]
        S --> A["Cấp phát ấn chỉ (Create Allocation)"]
        A --> C["Xác nhận giao nhận (Confirm Allocation)"]
        C --> S
    end
    B --> R
    T --> R
    T --> A
```

| Area | Included Now (Zero Backend Changes) | Deferred (Needs Future Backend Modules) |
|---|---|---|
| **Catalog** | Certificate Templates (`GET/POST/PUT/DELETE`), Print Batches (`GET/POST/PUT/DELETE`) | Dynamic CRUD endpoints for `PackagingUnit`, `SerialSchema`, `Printer`; general `PUBLICATION` endpoints |
| **Custody** | Stock Receipts (`GET/POST`), Allocations (`GET/POST`), Handover Confirmation (`POST .../confirm`), Custodian Stock Balance (`GET .../stock`) | Allocation Adjustment (`AC01.11`), Recall (`AC03`), Loss Report (`AC04`), Inventory Audit (`AC05`), Inter-Unit Loan (`AC08`), Destruction |
| **Downstream / SAMS** | Stock & movement inquiry + client-side CSV/Excel export (`BC-AC-01..04` stock portion), Workspace Role/Custodian switcher | Login/RBAC (`PQ-02..05`), HR/Org/Training, 7-tab Agent Profiles, Temporary/Official Settlement (`AC06/AC07`), Reissuance (`AC02`), Offline Sync (`Tải về/Chuyển lên`) |

### 1.2 How Document Conflicts Are Resolved in the UI

| Conflict in `PhanTichChucNang.md` | Resolution Used in This Plan |
|---|---|
| **Leadership 9 inquiry screens** (lines 156–168, 271–390) vs. **Leadership predefined report viewer only** (lines 428, 475–486) vs. **Data Entry CRUD** (line 429) | Unify inquiry and entry into the same screens. Every custody screen provides the **Search Panel + 3-Level Master-Detail Grid + CSV Export** for all users, while write/confirm controls respect a header **Role Mode Switcher** (`Nhập liệu` vs. `Lãnh đạo / Xem báo cáo`). |
| **In-place Edit/Delete on posted receipts & allocations** by `Nhóm Nhập Liệu` (line 429) vs. `Nhóm Sửa/Xóa Số Liệu Trên TCTY` (lines 430, 535–547) | Follow `QLAC.Server`'s **immutable ledger voucher** rule: Edit/Delete/Retire exists only on **Catalog Master Data** (`certificate-templates`, `print-batches`). Posted `stock-receipts` and `allocations` are immutable; allocations transition forward via `PENDING_CONFIRMATION` → `CONFIRMED`. |
| **Multi-range string (`12-17,23,25`)** (lines 195, 404, 440) vs. **`Từ seri`–`Đến seri` inputs** (lines 220, 501), and **`Số tờ` calculated** (line 197) vs. **manual input** (lines 501, 515) | Branch dynamically on `template.certificateDetail.trackingMode`:<br>• `SERIALIZED`: render `Từ seri` & `Đến seri` per line (plus an optional multi-range quick-paste helper that splits `A..B, C..D` into multiple `Lines[]` items) and auto-calculate `serialCount`.<br>• `QUANTITY`: hide serial inputs, send `null` for `serialFrom`/`serialTo`, lock `packagingUnitId` to `template.managementUnitId`, and accept manual `quantity`. |
| **Duplicate serials via "Increase/Decrease Form Quantity"** (line 440) | Excluded. `QLAC.Server` strictly enforces non-overlapping serial ranges across print batches, stock receipts, and custodian holdings. |
| **Insurance Type (`Loại hình BH`) holding serial flags & 15 custom fields** (lines 30, 104–113) | Represented by QLAC's `CertificateTemplate` (`trackingMode`, `serialSchemaId`, `ownershipScope`, `contentMode`, `plyCount`, `lineOfBusiness`, `insuredObject`). |

---

## 2. Database Seed Prerequisite (One-Time SQL, Zero C# Changes)

`CatalogDbContext` enforces foreign keys to `packaging_unit`, `serial_schema`, and `printer`, which currently have **no HTTP endpoints and no migration seed rows**. In addition, `CatalogRepository.EnsureSerialSchemaAvailableAsync` enforces that **at most one `ACTIVE` certificate template can use a given `serial_schema_id` at a time** (reusing one returns `409 Conflict`).

Run the following idempotent SQL script once against the `Catalog` PostgreSQL database (after `QLAC.Server` runs migrations on startup) and mirror the same IDs in `frontend/src/lib/reference-data.ts`:

```sql
-- scripts/seed-catalog-refs.sql
INSERT INTO packaging_unit (id, name) OVERRIDING SYSTEM VALUE VALUES
    (1, 'Quyển'),
    (2, 'Tập'),
    (3, 'Tờ'),
    (4, 'Thùng'),
    (5, 'Thẻ')
ON CONFLICT (id) DO NOTHING;

SELECT setval(pg_get_serial_sequence('packaging_unit', 'id'),
              GREATEST((SELECT COALESCE(MAX(id), 1) FROM packaging_unit), 5));

-- Seed multiple serial schemas because each ACTIVE SERIALIZED template requires an exclusive serial_schema_id
INSERT INTO serial_schema (id, kind, prefix, suffix, sequence_length, barcode_type, has_voluntary_serial, voluntary_prefix)
OVERRIDING SYSTEM VALUE VALUES
    (1, 'PLAIN',    '25',      NULL,      7, NULL,    FALSE, NULL),       -- e.g. 250000001..250020000 (67/2023M wireframe PN250001)
    (2, 'PREFIXED', 'OTO-',    '/25',     6, NULL,    TRUE,  'H3A/25'),   -- e.g. OTO-000001/25 (67/2023V)
    (3, 'PLAIN',    NULL,      NULL,      6, NULL,    FALSE, NULL),       -- e.g. 000001..000800 (BHSKTD)
    (4, 'PREFIXED', NULL,      '/IE 15',  6, NULL,    FALSE, NULL),       -- e.g. 000001/IE 15 (BH kết hợp CN)
    (5, 'EAN13',    '8934081', NULL,      6, 'EAN13', TRUE,  'H2A/25'),   -- e.g. 8934081000001 (13-digit EAN13)
    (6, 'PREFIXED', 'AC-',     NULL,      5, NULL,    FALSE, NULL),       -- spare schema for new templates
    (7, 'PREFIXED', 'BM-',     NULL,      5, NULL,    FALSE, NULL)        -- spare schema for new templates
ON CONFLICT (id) DO NOTHING;

SELECT setval(pg_get_serial_sequence('serial_schema', 'id'),
              GREATEST((SELECT COALESCE(MAX(id), 1) FROM serial_schema), 7));

INSERT INTO printer (id, name, tax_code, address, business_line) OVERRIDING SYSTEM VALUE VALUES
    (1, 'Công ty CP In Tài Chính', '0301234567', 'TP. Hồ Chí Minh', 'In ấn chỉ bảo hiểm & hóa đơn'),
    (2, 'Xí nghiệp In Tổng hợp Bảo Minh Đối tác', '0307654321', 'TP. Hồ Chí Minh', 'In ấn phẩm văn phòng'),
    (3, 'Công ty TNHH In Ấn Miền Tây', '1600987654', 'An Giang', 'In biểu mẫu chi nhánh')
ON CONFLICT (id) DO NOTHING;

SELECT setval(pg_get_serial_sequence('printer', 'id'),
              GREATEST((SELECT COALESCE(MAX(id), 1) FROM printer), 3));
```

Because `custodian_id` has no master table in `CustodyDbContext` (plain `bigint`), define a static directory in `reference-data.ts` (with an option to enter a custom numeric ID):

| `custodianId` | Label | Tier |
|---|---|---|
| `1` | Tổng Công ty — Kho Trụ sở chính (TSC) | Headquarters Warehouse |
| `2` | Bảo Minh An Giang — Kho Đơn vị | Member Company Warehouse |
| `3` | Bảo Minh Bình Dương — Kho Đơn vị | Member Company Warehouse |
| `4` | Bảo Minh Vũng Tàu — Kho Đơn vị | Member Company Warehouse |
| `101` | Phòng Khai thác 01 (BM An Giang) | Sales Department |
| `102` | Phòng Khai thác 02 (BM Bình Dương) | Sales Department |
| `201` | Khai thác viên Nguyễn Văn A | Sales Officer |

---

## 3. Backend API Contract & Critical Gotchas

### 3.1 Live Endpoints Inventory

All routes sit under `/api` (proxied automatically in dev via [frontend/vite.config.ts](../frontend/vite.config.ts)).

| Method & Path | Request Body / Query | Success Status & Body | Purpose |
|---|---|---|---|
| `GET /api/catalog/certificate-templates` | — | `200` `ApiResponse<PublicationTemplate[]>` | List all certificate templates (includes `certificateDetail`) |
| `GET /api/catalog/certificate-templates/{id}` | — | `200` `ApiResponse<PublicationTemplate>` | Get single template (`404` if missing) |
| `POST /api/catalog/certificate-templates` | `CreateCertificateTemplateRequest` | `201` `ApiResponse<number>` | Create `ACTIVE` template |
| `PUT /api/catalog/certificate-templates/{id}` | `CreateCertificateTemplateRequest` | `204` *(empty body)* | Update active template |
| `DELETE /api/catalog/certificate-templates/{id}` | — | `204` *(empty body)* | Retire template (`status` → `"RETIRED"`) |
| `GET /api/catalog/print-batches` | — | `200` `ApiResponse<PrintBatch[]>` | List completed print batches |
| `GET /api/catalog/print-batches/{id}` | — | `200` `ApiResponse<PrintBatch>` | Get single print batch |
| `POST /api/catalog/print-batches` | `WritePrintBatchRequest` | `201` `ApiResponse<number>` | Record completed print batch |
| `PUT /api/catalog/print-batches/{id}` | `WritePrintBatchRequest` | `204` *(empty body)* | Update print batch |
| `DELETE /api/catalog/print-batches/{id}` | — | `204` *(empty body)* | Hard-delete print batch |
| `GET /api/custody/stock-receipts` | — | `200` `ApiResponse<StockReceipt[]>` | List stock receipts with `lines[]` |
| `GET /api/custody/stock-receipts/{id}` | — | `200` `ApiResponse<StockReceipt>` | Get single stock receipt with `lines[]` |
| `POST /api/custody/stock-receipts` | `RecordStockReceiptRequest` | `201` `ApiResponse<number>` | Record stock receipt & increment custodian stock |
| `GET /api/custody/allocations` | `?fromCustodianId=&toCustodianId=&status=` | `200` `ApiResponse<Allocation[]>` | List/filter allocations with `lines[]` |
| `GET /api/custody/allocations/{id}` | — | `200` `ApiResponse<Allocation>` | Get single allocation with `lines[]` |
| `POST /api/custody/allocations` | `CreateAllocationRequest` | `201` `ApiResponse<number>` | Create allocation (`PENDING_CONFIRMATION`, locks sender stock as `IN_TRANSIT`) |
| `POST /api/custody/allocations/{id}/confirm` | `ConfirmAllocationReceiptRequest` | `204` *(empty body)* | Confirm handover (`CONFIRMED`, moves stock to recipient `AVAILABLE` and merges adjacent ranges) |
| `GET /api/custody/custodians/{custodianId}/stock` | — | `200` `ApiResponse<CustodianStock>` | Get custodian's `serialHoldings[]` and `quantityBalances[]` |

### 3.2 Exact TypeScript DTO Definitions (`frontend/src/lib/types.ts`)

```ts
export interface ApiError {
  field: string;
  code: string;
  message: string;
}

export interface ApiResponse<T> {
  statusCode: number;
  message: string;
  data: T | null;
  errors: ApiError[] | null;
  success: boolean;
}

export type OwnershipScope = 'HQ_SHARED' | 'BRANCH_LOCKED';
export type TrackingMode = 'SERIALIZED' | 'QUANTITY';
export type ContentMode = 'WITH_CONTENT' | 'BLANK';
export type TemplateStatus = 'ACTIVE' | 'RETIRED';
export type AllocationStatus = 'PENDING_CONFIRMATION' | 'CONFIRMED';
export type HoldingStatus = 'AVAILABLE' | 'IN_TRANSIT';

export interface CertificateTemplateDetail {
  templateId: number;
  trackingMode: TrackingMode;
  serialSchemaId: number | null;
  plyCount: number;
  contentMode: ContentMode;
}

export interface PublicationTemplate {
  id: number;
  code: string;
  version: number;
  name: string;
  itemKind: 'CERTIFICATE' | 'PUBLICATION';
  lineOfBusiness: string | null;
  insuredObject: string | null;
  insuranceProductRef: number | null;
  promulgationDecision: string | null;
  approvedAt: string | null; // YYYY-MM-DD
  approvedBy: string | null;
  status: TemplateStatus;
  ownershipScope: OwnershipScope;
  ownerUnitId: number | null;
  replacesTemplateId: number | null;
  distributionUnitId: number;
  managementUnitId: number;
  certificateDetail: CertificateTemplateDetail | null;
}

export interface CreateCertificateTemplateRequest {
  code: string;
  version: number;
  name: string;
  promulgationDecision: string;
  approvedAt: string; // YYYY-MM-DD
  ownershipScope: OwnershipScope;
  distributionUnitId: number;
  managementUnitId: number;
  trackingMode: TrackingMode;
  plyCount: number;
  contentMode: ContentMode;
  serialSchemaId?: number | null;
  ownerUnitId?: number | null;
  approvedBy?: string | null;
  replacesTemplateId?: number | null;
  lineOfBusiness?: string | null;
  insuredObject?: string | null;
  insuranceProductRef?: number | null;
}

export interface PrintBatch {
  id: number;
  templateId: number | null;
  printerId: number;
  printedOn: string; // YYYY-MM-DD
  quantity: number;
  quantityUnitId: number;
  unitCost: number;
  currency: string; // 3-char ISO, e.g. "VND"
  serialFrom: string | null;
  serialTo: string | null;
  status: string; // "COMPLETED"
}

export interface WritePrintBatchRequest {
  printerId: number;
  printedOn: string; // YYYY-MM-DD
  quantity: number;
  quantityUnitId: number;
  unitCost: number;
  currency: string;
  templateId?: number | null;
  serialFrom?: string | null;
  serialTo?: string | null;
}

export interface StockReceiptLine {
  id: number;
  stockReceiptId: number;
  printBatchId: number | null;
  templateId: number;
  quantity: number;
  packagingUnitId: number;
  serialCount: number | null;
  seqFrom: number | null;
  seqTo: number | null;
  serialFrom: string | null;
  serialTo: string | null;
  unitPrice: number;
}

export interface StockReceipt {
  id: number;
  code: string;
  receivingCustodianId: number;
  receivedOn: string; // YYYY-MM-DD
  recordedBy: string;
  attachmentRef: string | null;
  lines: StockReceiptLine[];
}

export interface StockReceiptLineInput {
  templateId: number;
  quantity: number;
  packagingUnitId: number;
  unitPrice: number;
  printBatchId?: number | null;
  serialFrom?: string | null;
  serialTo?: string | null;
}

export interface RecordStockReceiptRequest {
  code: string;
  receivingCustodianId: number;
  receivedOn: string;
  recordedBy: string;
  lines: StockReceiptLineInput[];
  attachmentRef?: string | null;
}

export interface AllocationLine {
  id: number;
  allocationId: number;
  templateId: number;
  quantity: number;
  packagingUnitId: number;
  serialCount: number | null;
  seqFrom: number | null;
  seqTo: number | null;
  serialFrom: string | null;
  serialTo: string | null;
}

export interface Allocation {
  id: number;
  code: string;
  fromCustodianId: number;
  toCustodianId: number;
  receivingAgentCode: string | null;
  allocatedOn: string; // YYYY-MM-DD
  status: AllocationStatus;
  recordedBy: string;
  confirmedBy: string | null;
  confirmedAt: string | null; // ISO-8601 DateTimeOffset
  lines: AllocationLine[];
}

export interface AllocationLineInput {
  templateId: number;
  quantity: number;
  packagingUnitId: number;
  serialFrom?: string | null;
  serialTo?: string | null;
}

export interface CreateAllocationRequest {
  code: string;
  fromCustodianId: number;
  toCustodianId: number;
  allocatedOn: string;
  recordedBy: string;
  lines: AllocationLineInput[];
  receivingAgentCode?: string | null;
}

export interface ConfirmAllocationReceiptRequest {
  confirmedByCustodianId: number;
  confirmedBy: string;
}

export interface SerialHolding {
  id: number;
  templateId: number;
  custodianId: number;
  seqFrom: number;
  seqTo: number;
  serialFrom: string;
  serialTo: string;
  status: HoldingStatus;
  lockedByAllocationId: number | null;
}

export interface QuantityBalance {
  templateId: number;
  custodianId: number;
  managementUnitId: number;
  availableQuantity: number;
  inTransitQuantity: number;
}

export interface CustodianStock {
  custodianId: number;
  serialHoldings: SerialHolding[];
  quantityBalances: QuantityBalance[];
}
```

### 3.3 Seven Backend Validation & Serialization Gotchas to Handle in `api.ts` & Forms

1. **`204 No Content` responses have an empty body**: `PUT`, `DELETE`, and `POST /api/custody/allocations/{id}/confirm` return HTTP `204` with zero bytes. Check `if (res.status === 204) return undefined;` before calling `res.json()`.
2. **Send `null` (never `""`) for omitted serials & optional IDs**: On `QUANTITY` templates, sending `serialFrom: ""` fails `CustodyRepository` validation (`"Unserialized templates must not include a serial range."`). Normalize blank strings to `null`.
3. **FluentValidation `ApiError.field` casing & `PUT` wrapper prefixes**:
   - JSON properties serialize in `camelCase`, but `errors[].field` arrives in C# `PascalCase` (`"Code"`, `"ToCustodianId"`, `"Lines[0].SerialFrom"`).
   - `PUT /api/catalog/certificate-templates/{id}` wraps the payload in `UpdateCertificateTemplate(Id, Template)`, so nested errors arrive as `"Template.Code"`, `"Template.ReplacesTemplateId"`. Similarly, `PUT /api/catalog/print-batches/{id}` prefixes fields with `"Batch."`. Strip leading `"Template."` or `"Batch."` when mapping server errors back to form fields.
4. **Serial format & multiple-of-quantity arithmetic ([SerialNumberCodec.cs](../QLAC.Server/Modules/Catalog/SerialNumberCodec.cs), [CustodyRepository.cs](../QLAC.Server/Modules/Custody/Repository/CustodyRepository.cs))**:
   - Every serial must match `(prefix ?? "") + digits(sequenceLength) + (suffix ?? "")` with exact zero-padded width `sequenceLength` (`1..18`).
   - On `StockReceiptLine` and `AllocationLine`, `serialCount = seqTo - seqFrom + 1` **must satisfy** `serialCount >= quantity && serialCount % quantity === 0` (e.g., `2` books of `10` sheets → `20` serials, `20 % 2 === 0`). Compute and preview `serialCount` and `sheetsPerUnit = serialCount / quantity` live in the UI before submitting.
5. **Unserialized (`QUANTITY`) packaging unit lock**: `StockReceiptLine` and `AllocationLine` require `packagingUnitId === template.managementUnitId` whenever `trackingMode === 'QUANTITY'`. Auto-select and disable the unit dropdown for `QUANTITY` templates.
6. **Branch-locked receipt rule**: When `template.ownershipScope === 'BRANCH_LOCKED'`, only `receivingCustodianId === template.ownerUnitId` may record a `StockReceipt` (`409 Conflict` otherwise). Show a warning badge if the selected custodian differs from `ownerUnitId`.
7. **Post-printing & retirement locks**:
   - Once any `PrintBatch` references a template, `trackingMode` and `serialSchemaId` cannot be changed (`409 Conflict`). Disable those two inputs on Edit if `printBatches.some(b => b.templateId === template.id)`.
   - `RETIRED` templates reject `PUT`, new `PrintBatch`es, `StockReceipt`s, and `Allocation`s (`409 Conflict`). Filter dropdowns in create forms to `status === 'ACTIVE'` templates only.

---

## 4. UI Screens Specification

### 4.1 App Shell & Workspace Context (`AppShell`)

- **Left Sidebar** (mirrors hierarchical menus in [PhanTichChucNang.md](PhanTichChucNang.md)):
  - **Ấn chỉ & Tồn kho (Custody)**
    - `Tồn kho đơn vị` (`#/stock`)
    - `Nhận ấn chỉ (Nhập kho)` (`#/receipts`)
    - `Cấp phát & Xác nhận` (`#/allocations`) — shows badge count of `PENDING_CONFIRMATION` allocations where `toCustodianId === activeCustodianId`
  - **Danh mục dùng chung (Catalog)**
    - `Mẫu ấn chỉ` (`#/templates`)
    - `Lô in ấn chỉ` (`#/print-batches`)
- **Top Header Bar**:
  - **Active Custodian Switcher (`Select`)**: Switches `activeCustodianId` (persisted in `localStorage`), driving the "My Stock" default filter, default issuer/recipient, and the "Pending My Confirmation" badge/queue.
  - **Active Username Input / Preset**: Default `recordedBy` / `confirmedBy` identifier (e.g. `kt.tsc`, `qldl.angiang`, `ktv.nguyenvana`).
  - **Role Mode (`ToggleGroup`)**:
    - `Nhập liệu` (Data Entry): Enables Create, Edit, Retire, Delete, and Confirm buttons.
    - `Lãnh đạo / Xem báo cáo` (Leadership / Report Inquiry): Hides mutating actions for clean read-only inspection and CSV export.

---

### 4.2 Screen 1: Tồn kho Đơn vị (`CustodianStockPage`)

Covers *Màn hình Số liệu đầu kỳ / Tồn kho* (`PhanTichChucNang.md` lines 273–279) and *Form Usage/Stock Reports `BC-AC-01..04`* (lines 427–428, 475–486).

- **Data Sources**: `GET /api/custody/custodians/{custodianId}/stock` + `GET /api/catalog/certificate-templates`.
- **Search / Filter Panel**:
  - Custodian selector (defaults to `activeCustodianId`), Template / `lineOfBusiness` filter, Holding Status (`ALL | AVAILABLE | IN_TRANSIT`), serial search box (checks whether a queried serial number falls inside `[serialFrom..serialTo]`), `Tìm`, `Tìm mới`, `Xuất CSV`.
- **KPI Summary Cards**:
  1. *Tổng số tờ có seri khả dụng* (`sum(seqTo - seqFrom + 1)` where `status === 'AVAILABLE'`)
  2. *Tổng số tờ đang vận chuyển* (`sum(seqTo - seqFrom + 1)` where `status === 'IN_TRANSIT'`)
  3. *Số lượng ấn chỉ không số khả dụng* (`sum(availableQuantity)`)
  4. *Số mẫu ấn chỉ đang nắm giữ* (distinct `templateId` count)
- **Main Content (`Tabs`)**:
  - **Tab 1 — Ấn chỉ quản lý theo Seri (`serialHoldings[]`)**:
    - Columns: `Mẫu ấn chỉ` (`code` + `name`), `Nghiệp vụ`, `Từ seri`, `Đến seri`, `Số lượng tờ` (`seqTo - seqFrom + 1`), `Trạng thái` (`AVAILABLE` / `IN_TRANSIT` badge), `Khóa bởi phiếu cấp` (`lockedByAllocationId` link), `Thao tác` (**"Cấp phát dải này"** button in `Nhập liệu` mode when `AVAILABLE` and `custodianId === activeCustodianId`, opening Create Allocation pre-filled with this template and range).
  - **Tab 2 — Ấn chỉ quản lý theo Số lượng (`quantityBalances[]`)**:
    - Columns: `Mẫu ấn chỉ`, `Đơn vị quản lý` (`managementUnitId` name), `Khả dụng` (`availableQuantity`), `Đang giao nhận` (`inTransitQuantity`), `Tổng cộng`.
- **Status Footer**: Displays matching holding row count and total sheet/unit counts.

---

### 4.3 Screen 2: Nhận Ấn chỉ / Nhập kho (`StockReceiptsPage`)

Covers *Màn hình Nhận ấn chỉ* (`PhanTichChucNang.md` lines 280–291), *Receive Forms Data Entry* (lines 497–505), and wireframe `PN250001` (`TailieuDacTaModuleQLAC.md` lines 215–216).

- **Data Sources**: `GET /api/custody/stock-receipts`, `POST /api/custody/stock-receipts`, joined client-side with `certificate-templates` and `print-batches`.
- **Search Panel & Toolbar**:
  - Filters: `Mã phiếu`, `Đơn vị nhận` (`receivingCustodianId`), `Mẫu ấn chỉ`, `Từ ngày`–`Đến ngày` (`receivedOn`).
  - Actions: `Tìm`, `Tìm mới`, `Nhập kho mới` (opens `CreateReceiptSheet`), `Xuất CSV`.
- **3-Level Master-Detail DataGrid** (expand/collapse rows via chevron):
  - **Level 1 (Receipt Voucher)**: `Mã phiếu` (`code`), `Ngày nhận` (`receivedOn`), `Đơn vị nhận`, `Người ghi nhận` (`recordedBy`), `Chứng từ` (`attachmentRef`), `Số dòng`, `Tổng thành tiền` (`sum(line.quantity * line.unitPrice)`).
  - **Level 2 (Grouped by `templateId` inside the receipt)**: `Mã mẫu & Tên mẫu`, `Cách theo dõi` (`SERIALIZED` / `QUANTITY`), `Tổng số lượng ĐV` (`sum(quantity)`), `Tổng số seri / tờ` (`sum(serialCount)` or `—`), `Thành tiền nhóm`.
  - **Level 3 (Individual `StockReceiptLine` rows)**: `Lô in` (`printBatchId`), `Số lượng` + `Đơn vị đóng gói`, `Từ seri` → `Đến seri`, `Số tờ tính được` (`serialCount`), `Đơn giá` (`unitPrice`), `Thành tiền` (`quantity * unitPrice`).
- **Create Stock Receipt Sheet (`CreateReceiptSheet`)**:
  - Header fields: `code` (required), `receivingCustodianId` (defaults to `activeCustodianId`), `receivedOn` (defaults to today `YYYY-MM-DD`), `recordedBy` (defaults to active username), `attachmentRef` (optional).
  - Multi-line editor (`Thêm dòng` / `Xóa dòng`):
    - Optional `printBatchId` picker: selecting a batch auto-fills `templateId`, `packagingUnitId = batch.quantityUnitId`, `unitPrice = batch.unitCost`, and hints `[batch.serialFrom .. batch.serialTo]`.
    - `templateId` (`ACTIVE` templates only; warns if `BRANCH_LOCKED` and `ownerUnitId !== receivingCustodianId`).
    - `quantity` (`> 0`), `packagingUnitId` (auto-locked to `managementUnitId` if `QUANTITY`), `unitPrice` (`>= 0`).
    - Conditional `serialFrom` & `serialTo` (shown only when `SERIALIZED`), with live preview of formatted schema rule, calculated `serialCount`, and divisibility check (`serialCount % quantity === 0`).

---

### 4.4 Screen 3: Cấp phát & Xác nhận Giao nhận (`AllocationsPage`)

Covers *Màn hình Cấp phát* (`PhanTichChucNang.md` lines 292–300), *Distribute Forms* (lines 506–511), and QLAC process `AC01.05–AC01.06`.

- **Data Sources**: `GET /api/custody/allocations?fromCustodianId=&toCustodianId=&status=`, `POST /api/custody/allocations`, `POST /api/custody/allocations/{id}/confirm`, and `GET /api/custody/custodians/{fromId}/stock`.
- **Top Mode Tabs**:
  1. **Tất cả phiếu cấp phát**: Full search panel (`Đơn vị cấp`, `Cấp cho`, `Trạng thái` [`ALL | PENDING_CONFIRMATION | CONFIRMED`], `Mã đại lý nhận`, `Từ ngày`–`Đến ngày` client filter).
  2. **Chờ đơn vị tôi xác nhận (`{count}`)**: Queries `toCustodianId={activeCustodianId}&status=PENDING_CONFIRMATION` so the receiving custodian can review and click **"Xác nhận đã nhận"** in one click.
- **3-Level Hierarchical DataGrid**:
  - **Level 1 (Allocation Voucher)**: `Mã phiếu` (`code`), `Ngày cấp` (`allocatedOn`), `Đơn vị cấp` → `Cấp cho`, `Mã đại lý` (`receivingAgentCode`), `Trạng thái` badge, `Người lập` (`recordedBy`), `Xác nhận bởi / lúc` (`confirmedBy`, `confirmedAt`), and **"Xác nhận nhận"** button (enabled when `status === 'PENDING_CONFIRMATION'` and `toCustodianId === activeCustodianId`).
  - **Level 2 (Grouped by `templateId`)**: `Mã mẫu & Tên mẫu`, `Tổng số lượng`, `Tổng số seri / tờ`.
  - **Level 3 (Individual `AllocationLine` rows)**: `Số lượng` + `Đơn vị đóng gói`, `Từ seri` → `Đến seri`, `Số tờ` (`serialCount`).
- **Create Allocation Sheet (`CreateAllocationSheet`)**:
  - Header fields: `code`, `fromCustodianId` (defaults to `activeCustodianId`), `toCustodianId` (must differ from `fromCustodianId`), `allocatedOn`, `recordedBy`, `receivingAgentCode` (optional).
  - **Live Sender Stock Helper**: Fetches `GET /api/custody/custodians/{fromCustodianId}/stock` whenever `fromCustodianId` changes. For each line:
    - Shows the sender's currently `AVAILABLE` serial ranges or `availableQuantity` for the chosen template.
    - Clicking an available holding chip pre-fills `serialFrom` / `serialTo` (user can narrow `serialTo` to allocate a partial slice; the backend automatically splits the remaining holding!).
    - **Multi-Range Quick Split (`12-17, 23-28` reconciliation)**: Optional helper input accepting comma-separated ranges (`250000001-250000010, 250000021-250000030`) and expanding them into separate `AllocationLineInput` rows before `POST`.
- **Confirm Receipt Modal (`ConfirmAllocationDialog`)**:
  - Displays voucher summary & serial ranges, confirms `confirmedByCustodianId = allocation.toCustodianId`, prompts for `confirmedBy` (pre-filled from active user), and posts `POST /api/custody/allocations/{id}/confirm`.

---

### 4.5 Screen 4: Danh mục Mẫu Ấn chỉ (`CertificateTemplatesPage`)

Covers *Màn hình Danh sách & Thêm/Sửa Master Data* (`PhanTichChucNang.md` lines 35–65, 133–137) and *Màn hình Đặc biệt — Loại hình Bảo hiểm* (lines 104–113).

- **Data Sources**: `GET/POST/PUT/DELETE /api/catalog/certificate-templates` + `GET /api/catalog/print-batches` (to detect whether printing has occurred).
- **Search Panel & Standard Toolbar**:
  - Filters: `Mã / Tên mẫu`, `Nghiệp vụ` (`lineOfBusiness`), `Cách theo dõi` (`ALL | SERIALIZED | QUANTITY`), `Phạm vi` (`ALL | HQ_SHARED | BRANCH_LOCKED`), `Trạng thái` (`ALL | ACTIVE | RETIRED`).
  - Toolbar: `Thêm mới`, `Sửa` (for selected `ACTIVE` row), `Ngưng sử dụng` (`DELETE` → `RETIRED` via `AlertDialog`), `Xuất CSV`.
- **Sortable DataGrid**:
  - Columns: `ID`, `Mã mẫu` (`code`), `Phiên bản` (`v{version}`), `Tên mẫu` (`name`), `Nghiệp vụ / Đối tượng`, `Cách theo dõi` + `Serial Schema`, `Số liên` (`plyCount`) & `Nội dung` (`contentMode`), `Phạm vi` (`ownershipScope` / `ownerUnitId`), `QĐ ban hành & Ngày duyệt`, `Trạng thái` (`ACTIVE` / `RETIRED`).
  - Interaction: **Double-click row to open Edit Sheet** (`PhanTichChucNang.md` line 48). If `status === 'RETIRED'`, open in read-only inspection mode.
- **Create / Edit Form Sheet (`TemplateFormSheet`)**:
  - Validates all rules in [CertificateTemplateHandler.cs](../QLAC.Server/Modules/Catalog/Handlers/CertificateTemplateHandler.cs):
    - `code` (required), `version` (`>= 1`), `name` (required), `promulgationDecision` (required), `approvedAt` (required), `approvedBy` (optional).
    - `lineOfBusiness` (e.g. `BH XeCG`, `BHCN`), `insuredObject` (e.g. `Xe gắn máy`, `Xe ô tô`, `Con người`), `insuranceProductRef` (optional numeric).
    - `distributionUnitId` & `managementUnitId` (from `PACKAGING_UNITS`).
    - `ownershipScope` (`HQ_SHARED | BRANCH_LOCKED`); if `BRANCH_LOCKED`, show required `ownerUnitId` (from `CUSTODIANS`).
    - `trackingMode` (`SERIALIZED | QUANTITY`); if `SERIALIZED`, show required `serialSchemaId` (highlighting which schemas are already claimed by another `ACTIVE` template!). Lock `trackingMode` and `serialSchemaId` on Edit if any `PrintBatch` already exists for this template.
    - `plyCount` (`>= 1`), `contentMode` (`WITH_CONTENT | BLANK`), `replacesTemplateId` (optional dropdown of other templates, excluding self on Edit).

---

### 4.6 Screen 5: Danh mục Lô in (`PrintBatchesPage`)

Covers *Nguồn cung cấp / Tạo ấn chỉ* (`PhanTichChucNang.md` lines 8, 502) and feeds `StockReceiptsPage`.

- **Data Sources**: `GET/POST/PUT/DELETE /api/catalog/print-batches` + `GET /api/catalog/certificate-templates`.
- **Search Panel & Toolbar**:
  - Filters: `Mẫu ấn chỉ`, `Nhà in` (`printerId`), `Từ ngày`–`Đến ngày` (`printedOn`).
  - Toolbar: `Thêm lô in`, `Sửa`, `Xóa` (`AlertDialog` confirmation; note FK error `400` if referenced), `Xuất CSV`.
- **DataGrid (with double-click to edit)**:
  - Columns: `Mã lô (#id)`, `Mẫu ấn chỉ`, `Nhà in`, `Ngày in` (`printedOn`), `Số lượng` + `Đơn vị`, `Từ seri` → `Đến seri`, `Đơn giá` + `Tiền tệ`, `Tổng chi phí` (`quantity * unitCost`), `Trạng thái`.
- **Create / Edit Form Sheet**:
  - Fields: `templateId` (`ACTIVE` templates), `printerId`, `printedOn`, `quantity` (`> 0`), `quantityUnitId`, `unitCost` (`>= 0`), `currency` (exact 3 chars, default `"VND"`).
  - When selected template is `SERIALIZED`, require `serialFrom` and `serialTo` and display the template's `SerialSchema` pattern example (e.g. `250000001`..`250020000`) so input matches `SerialNumberCodec`.

---

## 5. Frontend Architecture & `shadcn` (`base-nova`) Setup

### 5.1 Project Context ([frontend/components.json](../frontend/components.json), [frontend/package.json](../frontend/package.json))

- **Framework**: React 19 + TypeScript 5.9 + Vite 8
- **Styling**: Tailwind CSS v4 (`@theme inline` in [frontend/src/index.css](../frontend/src/index.css))
- **UI Primitives**: `shadcn` v4 with **`style: "base-nova"`** (`@base-ui/react` primitives, **not** Radix!) and `lucide-react` icons.
- **Package Manager**: `pnpm` (`pnpm@12.18.0` via corepack). **Preserve the `overrides` block in `frontend/package.json`.**

### 5.2 Commands to Bootstrap UI Components

From `frontend/`:

```bash
pnpm install
pnpm dlx shadcn@latest add table input select dialog sheet alert-dialog tabs badge alert separator skeleton sonner field toggle-group empty tooltip spinner
```

### 5.3 Key `base-nova` / `shadcn` Implementation Conventions

1. **`@base-ui/react` triggers use `render`, not Radix `asChild`**: e.g., `<DialogTrigger render={<Button variant="outline" />}>Open</DialogTrigger>`. Always inspect generated files in `frontend/src/components/ui/` after `shadcn add`.
2. **Forms**: Compose `FieldGroup` + `Field` + `FieldLabel` + `FieldDescription` / error message, setting `data-invalid` on `Field` and `aria-invalid` on the input control.
3. **Grouped items**: Wrap `SelectItem` inside `SelectGroup`.
4. **Layout & Tokens**: Use semantic tokens (`bg-background`, `bg-card`, `text-muted-foreground`, `Badge` variants), `flex`/`grid` with `gap-*` (no `space-y-*`), `size-*` for square dimensions, and `data-icon="inline-start"` on button icons.
5. **Routing without backend changes**: Use `window.location.hash` (`#/stock`, `#/receipts`, `#/allocations`, `#/templates`, `#/print-batches`) so browser refresh works out-of-the-box with `app.UseFileServer()` in `Program.cs` without needing SPA fallback middleware changes.

### 5.4 Recommended `frontend/` Structure

```text
scripts/
  seed-catalog-refs.sql
frontend/
  playwright.config.ts                   # Tracing, screenshots/video, HTML/JUnit/GitHub reporters (Section 6.2.2)
  e2e/
    fixtures.ts                          # Custom Playwright fixtures injecting POMs + auto-retire cleanup
    pages/                               # Page Object Model (POM) classes (Section 6.2.1)
      base.page.ts                       # Shared @base-ui/react Select/Dialog helpers & table utilities
      app-shell.page.ts                  # Sidebar nav, Active Custodian switcher, Active User, Role Mode, badge
      templates.page.ts                  # CertificateTemplatesPage + TemplateFormSheet + retire AlertDialog
      print-batches.page.ts              # PrintBatchesPage + BatchFormSheet + delete AlertDialog
      stock-receipts.page.ts             # 3-level receipt grid + CreateReceiptSheet
      custodian-stock.page.ts            # KPI strip, Serial/Quantity tabs, serial search, CSV export
      allocations.page.ts                # 3-level grid, Pending tab, CreateAllocationSheet, ConfirmDialog
    specs/                               # 5 high-impact full-stack browser specs (Section 6.2)
      serialized-lifecycle.spec.ts
      quantity-lifecycle.spec.ts
      validation-and-conflicts.spec.ts
      inquiry-roles-and-export.spec.ts
      routing-and-persistence.spec.ts
  src/
    index.css                            # Remove Aspire starter --weather-* vars; keep shadcn tokens
    main.tsx
    App.tsx                              # Providers + AppShell + hash route switch
    lib/
      types.ts                           # DTOs & domain types (Section 3.2)
      api.ts                             # Fetch client handling ApiResponse<T>, 204, 400 errors[], 409 conflicts
      reference-data.ts                  # Seeded PackagingUnits, SerialSchemas, Printers, Custodians
      serial-range.ts                    # SerialSchema formatter/parser + multi-range splitter ("A-B, C-D")
      csv.ts                             # UTF-8 BOM CSV export helper for Vietnamese Excel compatibility
      utils.ts
      __tests__/                         # Strictly 2 pure-logic test files, no DOM/React (Section 6.3)
        serial-range.test.ts
        api.test.ts
    context/
      workspace-context.tsx              # activeCustodianId, activeUser, roleMode ('entry' | 'leadership')
    components/
      ui/                                # shadcn base-nova components
      layout/
        app-shell.tsx                    # Hierarchical sidebar + workspace switcher header
      shared/
        api-error-banner.tsx             # Displays 409 Conflict & unmapped 400 ApiError messages
        status-footer.tsx                # Bottom record count & summary bar
    features/
      stock/
        custodian-stock-page.tsx         # Screen 1
      receipts/
        stock-receipts-page.tsx          # Screen 2 (3-level expandable table)
        create-receipt-sheet.tsx
      allocations/
        allocations-page.tsx             # Screen 3 (3-level expandable table + pending tab)
        create-allocation-sheet.tsx
        confirm-allocation-dialog.tsx
      templates/
        certificate-templates-page.tsx   # Screen 4 (sortable + double-click edit + retire)
        template-form-sheet.tsx
      batches/
        print-batches-page.tsx           # Screen 5 (CRUD + schema hint)
        batch-form-sheet.tsx
```

---

## 6. High-Impact Testing Strategy (Minimal Unit Tests)

Mirror the backend's integration-first philosophy (`QLAC.Server.Tests/` runs against real PostgreSQL with zero mocking libraries). **Skip React component unit tests (no jsdom / React Testing Library / snapshot suites)**: `@base-ui/react` (`base-nova`) portals, Sheet/Dialog focus traps, `Select` popups, CSV downloads, hash-routing reloads, and real C# FluentValidation/`CustodyRepository` invariants are far better verified in a real browser against the live backend.

### 6.1 Three-Layer Testing Trophy

| Layer | Tool | Scope | What It Catches |
|---|---|---|---|
| **1. Static Gate** | `pnpm lint` + `pnpm build` | `eslint` + `tsc -b` (`strict`, `noUnusedLocals`, `erasableSyntaxOnly`) | DTO drift, unhandled union branches, hook dependency bugs, broken imports |
| **2. Full-Stack E2E (Primary Safety Net)** | `@playwright/test` (Chromium) | **5 focused specs** against real Vite/`QLAC.Server` + PostgreSQL | Broken flows across all 5 screens, `base-nova` portal/trigger bugs, `204` empty bodies, real `400`/`409` server rules, stock split/merge, role hiding, CSV download, refresh resilience |
| **3. Pure Logic (Minimal Unit)** | `vitest` (Node env, no jsdom) | **Strictly 2 files** (`serial-range.test.ts`, `api.test.ts`) | Edge cases tedious to drive through UI: `SerialNumberCodec.cs` parity (including hyphenated prefixes), divisibility math, `Template.`/`Batch.` error prefix normalization |

**Explicitly do NOT write unit tests for:** `shadcn` UI wrappers, `WorkspaceContext`, table sorting/filtering components, or mocked-fetch page renders — all of those are exercised with higher fidelity by the 5 Playwright specs.

### 6.2 The 5 Highest-Impact Playwright E2E Specs (`frontend/e2e/specs/`)

Install once in `frontend/` (preserving `overrides` in `package.json`):

```bash
pnpm add -D @playwright/test vitest
pnpm exec playwright install chromium
```

Add scripts to `frontend/package.json`:

```json
{
  "scripts": {
    "test:logic": "vitest run",
    "test:e2e": "playwright test",
    "test:e2e:trace": "playwright test --trace on",
    "test:e2e:report": "playwright show-report"
  }
}
```

Add generated E2E artifacts to root `.gitignore`:

```gitignore
# Playwright E2E reports & traces
playwright-report/
test-results/
```

| Spec File | End-to-End Scenario & Must-Have Assertions | High-Risk Failure Modes Caught |
|---|---|---|
| `serialized-lifecycle.spec.ts` | Create `SERIALIZED` template → record Print Batch → create Stock Receipt via **PrintBatch auto-fill** → verify Custodian 1 `AVAILABLE` stock & KPI totals → click **"Cấp phát dải này"** to allocate a middle slice (`..101..300`) to Custodian 2 → assert 3-way split (`AVAILABLE` / `IN_TRANSIT` / `AVAILABLE`) → switch Active Custodian to `2` → verify sidebar pending badge → confirm receipt (`204`) → allocate adjacent slice (`..301..400`) & confirm → verify recipient's merged range (`..101..400`). | Cross-screen state refresh, `base-nova` Sheet/Select/Dialog interactions, `204 No Content` handling, holding split + adjacent merge rendering, sidebar badge reactivity. |
| `quantity-lifecycle.spec.ts` | Create `QUANTITY` template (`managementUnitId = 3 [Tờ]`) → verify serial inputs are hidden and `packagingUnitId` is auto-locked on both Receipt & Allocation sheets → receive `500` at Custodian 1 → allocate `150` to Custodian 2 → confirm as Custodian 2 → verify `QuantityBalances` (`350` at Custodian 1, `150` at Custodian 2). | Sending `""` instead of `null` for omitted serials (`400` from `CustodyRepository`), unlocked packaging unit mismatch (`400`), `QUANTITY` tab balance rendering. |
| `validation-and-conflicts.spec.ts` | 1) Submit invalid `POST` & `PUT` payloads on Templates and Print Batches → assert `400` FluentValidation errors (`Template.*`, `Batch.*`) highlight exact `Field` controls (`data-invalid`).<br>2) Trigger real `409` conflicts: duplicate `serialSchemaId` on a second `ACTIVE` template, overlapping serial range, and `BRANCH_LOCKED` receipt by non-owner custodian → assert `ApiErrorBanner` displays server message while preserving form inputs.<br>3) Open Edit on a template with a `PrintBatch` → assert `trackingMode` & `serialSchemaId` are disabled; retire an unused template via `AlertDialog` → assert exclusion from create dropdowns and read-only double-click inspection. | Swallowed `PUT` validation errors due to `"Template."`/`"Batch."` prefixes, `409` crash/blank screen, losing user input on error, broken post-print or retirement UI locks. |
| `inquiry-roles-and-export.spec.ts` | Expand 3-level receipt/allocation grids (Level 1 → template group rollup → lines) and assert subtotal arithmetic matches lines → search a serial strictly inside an existing range (`..150` inside `..101..300`) and verify containment match → switch **Role Mode** to `Lãnh đạo / Xem báo cáo` → assert all create/edit/retire/delete/allocate/confirm controls are hidden → click `Xuất CSV` and inspect Playwright's `download` file for leading UTF-8 BOM (`\uFEFF`) and expected Vietnamese rows. | Wrong 3-level rollup sums, exact-string instead of range-containment serial search, leaked write buttons in Leadership mode, garbled Vietnamese Excel CSV exports. |
| `routing-and-persistence.spec.ts` | Change Active Custodian & Active User, navigate to `#/allocations` and `#/templates`, hard-reload (`page.reload()`), and assert route + `localStorage` workspace state persist without 404 (run against Vite dev **or** built `QLAC.Server` `UseFileServer()`). | Non-hash links breaking on reload under `UseFileServer()`, lost workspace state on refresh. |

#### 6.2.1 Page Object Model (POM) & Fixtures (`frontend/e2e/pages/`, `frontend/e2e/fixtures.ts`)

Structure all Playwright interactions behind thin Page Objects so selectors and `@base-ui/react` popup mechanics live in one place, while **business assertions stay in the specs**:

| Page Object | Encapsulated Responsibilities & Key Methods |
|---|---|
| `BasePage` (`base.page.ts`) | Shared `@base-ui/react` (`base-nova`) helpers: `selectOption(trigger, optionText)` (opens portal popup + clicks `role="option"`), `expectFieldError(label, text)` (checks `Field[data-invalid]`), `apiErrorBanner()`, and `triggerCsvDownload(button)` returning decoded UTF-8 file text + raw bytes for BOM verification. |
| `AppShellPage` (`app-shell.page.ts`) | `gotoRoute(hash)`, `switchCustodian(label)`, `setActiveUser(username)`, `setRoleMode('entry' \| 'leadership')`, and `pendingBadge()` locator (`data-testid="pending-confirm-badge"`). |
| `TemplatesPage` (`templates.page.ts`) | `openCreate()`, `createTemplate(input)`, `doubleClickRow(code)`, `submitEdit(patch)`, `retireTemplate(code)` (confirms `AlertDialog`), plus locators for locked `trackingMode` / `serialSchemaId` fields. |
| `PrintBatchesPage` (`print-batches.page.ts`) | `createBatch(input)`, `editBatch(id, patch)`, `deleteBatch(id)` (confirms `AlertDialog`), and schema hint locator. |
| `StockReceiptsPage` (`stock-receipts.page.ts`) | `createReceipt(input)` (supports selecting a `PrintBatch` to exercise auto-fill), `expandReceipt(code)`, `expandTemplateGroup(code, templateCode)`, and Level 1 / 2 / 3 row locators. |
| `CustodianStockPage` (`custodian-stock.page.ts`) | `selectTab('serial' \| 'quantity')`, `searchSerial(serial)`, `kpiValue(name)`, `clickAllocateRange(serialFrom, serialTo)`, `holdingRows()`, `quantityRows()`, and `exportCsv()`. |
| `AllocationsPage` (`allocations.page.ts`) | `selectTab('all' \| 'pending')`, `createAllocation(input)` (supports clicking sender `AVAILABLE` chip or pasting multi-range text), `confirmAllocation(code, confirmedBy)`, and 3-level expansion helpers. |

**Locator & Fixture Discipline**:
- **Locator priority**: `getByRole` → `getByLabel` → `getByPlaceholder`. Use `data-testid` strictly for ambiguous structural targets (`pending-confirm-badge`, `kpi-available-serials`, `receipt-level2-row`, `allocation-level3-row`, `api-error-banner`). Never couple to Tailwind utility classes.
- **No `waitForTimeout`**: POM action methods wait on explicit UI completion signals (sheet/dialog detached, toast visible, or matching `waitForResponse` on `/api/...`).
- **Custom Fixture (`e2e/fixtures.ts`)**: Extend Playwright's `test` with `test.extend<AppFixtures>()` to inject all 6 POMs plus a `trackTemplate(id: number)` helper whose teardown automatically calls `DELETE /api/catalog/certificate-templates/{id}` via Playwright's `request` fixture — guaranteeing `serial_schema_id` is freed even when a test fails mid-flight.

#### 6.2.2 Playwright Config: Tracing, Artifacts & Reporters (`frontend/playwright.config.ts`)

```ts
import { defineConfig, devices } from '@playwright/test';

const isCI = Boolean(process.env.CI);

export default defineConfig({
  testDir: './e2e/specs',
  outputDir: 'test-results',
  fullyParallel: false, // Serialized execution avoids serial_schema_id contention on shared DB
  workers: 1,
  retries: isCI ? 2 : 0,
  timeout: 45_000,
  expect: { timeout: 10_000 },

  reporter: isCI
    ? [
        ['github'],
        ['html', { open: 'never', outputFolder: 'playwright-report' }],
        ['junit', { outputFile: 'test-results/e2e-junit.xml' }],
      ]
    : [
        ['list'],
        ['html', { open: 'on-failure', outputFolder: 'playwright-report' }],
      ],

  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL ?? 'http://localhost:5173',
    acceptDownloads: true,
    // Captures DOM snapshots, console logs, and full /api/* request/response payloads
    trace: isCI ? 'on-first-retry' : 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },

  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
});
```

- **Tracing workflow**: In CI, `trace: 'on-first-retry'` keeps passing runs fast while automatically capturing a complete Playwright `trace.zip` (every click, DOM snapshot, console log, and `/api/*` JSON payload) whenever a spec fails and retries. Locally, `retain-on-failure` (or `pnpm test:e2e:trace` for always-on) saves traces inspectable via `pnpm exec playwright show-trace test-results/<test>/trace.zip` or directly from `pnpm test:e2e:report`.

### 6.3 The 2 Pure-Logic Vitest Files (`frontend/src/lib/__tests__/`)

Run in ~1 second with zero browser/Docker dependency (`pnpm test:logic`):

1. **`serial-range.test.ts` (parity with [SerialNumberCodec.cs](../QLAC.Server/Modules/Catalog/SerialNumberCodec.cs))**:
   - Exact match & sequence extraction for every seeded schema kind: `PLAIN` (`250000001`), `PREFIXED` with hyphenated prefix (`OTO-000001/25`), suffix with space (`000001/IE 15`), and `EAN13` (`8934081000001`).
   - Rejection of wrong zero-padding width, missing/mismatched prefix/suffix, non-digit characters, and reversed bounds (`serialFrom > serialTo`).
   - Divisibility helper (`serialCount = seqTo - seqFrom + 1`, `serialCount >= quantity && serialCount % quantity === 0`) and range containment check.
   - Multi-range splitter edge case: **splitting `"OTO-000001/25..OTO-000010/25, OTO-000021/25..OTO-000030/25"` (or hyphen-separated ranges on hyphenated prefixes like `OTO-`, `AC-`, `BM-`) must never break on the `-` inside the schema prefix**.
2. **`api.test.ts` (HTTP contract gotchas, minimal `fetch` stub)**:
   - `204 No Content` returns `undefined` without calling `res.json()`.
   - `400` `ApiResponse` strips leading `"Template."` / `"Batch."` wrapper prefixes and maps `PascalCase` (`Lines[0].SerialFrom`) to form field keys.
   - `409 Conflict` throws a typed error carrying server `message`; outgoing request normalization converts blank optional strings to `null`.

### 6.4 Test Data Isolation & CI/CD Reporting Pipeline

- **Why isolation matters**: `CatalogRepository` enforces unique `(code, version)` and exclusive `serial_schema_id` across `ACTIVE` templates; `PrintBatch` and `StockReceiptLine` enforce non-overlapping serial ranges **per `templateId`**.
- **Local reruns against Aspire**: Generate a short unique suffix per Playwright run (e.g. `Date.now().toString(36)`) for template/voucher codes and register created `SERIALIZED` templates with `trackTemplate(id)` in `e2e/fixtures.ts`. Automatic `DELETE /api/catalog/certificate-templates/{id}` retirement releases `serial_schema_id`, while each run's new `templateId` avoids serial overlap with prior runs.
- **CI/CD Integration (`.github/workflows/integration.yml`)**:
  Add a `frontend-e2e` job (path-filtered on `frontend/**`, `QLAC.Server/**`, `scripts/seed-catalog-refs.sql`, and `.github/workflows/integration.yml`) that validates the **production static bundle served by `QLAC.Server`** (`UseFileServer()`), publishes PR annotations (`github` reporter), and uploads HTML reports + traces + JUnit XML:

  ```yaml
  frontend-e2e:
    name: Frontend build, logic & Playwright E2E
    runs-on: ubuntu-latest
    timeout-minutes: 15
    services:
      postgres:
        image: postgres:17-alpine
        env:
          POSTGRES_DB: Catalog
          POSTGRES_USER: qlac
          POSTGRES_PASSWORD: qlac_e2e_password
        ports:
          - 5432:5432
        options: >-
          --health-cmd pg_isready
          --health-interval 5s
          --health-timeout 5s
          --health-retries 10
    steps:
      - uses: actions/checkout@v7
      - uses: pnpm/action-setup@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: pnpm
          cache-dependency-path: frontend/pnpm-lock.yaml
      - uses: actions/setup-dotnet@v6
        with:
          dotnet-version: '10.0.x'

      - name: Install frontend dependencies & Chromium
        working-directory: frontend
        run: |
          pnpm install --frozen-lockfile
          pnpm exec playwright install --with-deps chromium

      - name: Lint, typecheck, build & logic tests
        working-directory: frontend
        run: |
          pnpm lint
          pnpm build
          pnpm test:logic

      - name: Copy built SPA into QLAC.Server/wwwroot & start server
        env:
          ConnectionStrings__Catalog: Host=127.0.0.1;Port=5432;Database=Catalog;Username=qlac;Password=qlac_e2e_password
          ASPNETCORE_URLS: http://127.0.0.1:5000
        run: |
          rm -rf QLAC.Server/wwwroot
          cp -r frontend/dist QLAC.Server/wwwroot
          dotnet run --project QLAC.Server/QLAC.Server.csproj --configuration Release --no-launch-profile &
          # Poll a live API endpoint (not /health, which Extensions.cs maps only in Development)
          for i in $(seq 1 60); do
            curl -sf http://127.0.0.1:5000/api/catalog/certificate-templates >/dev/null && break
            sleep 1
          done
          curl -sf http://127.0.0.1:5000/api/catalog/certificate-templates >/dev/null

      - name: Seed catalog reference rows
        env:
          PGPASSWORD: qlac_e2e_password
        run: psql -h 127.0.0.1 -U qlac -d Catalog -v ON_ERROR_STOP=1 -f scripts/seed-catalog-refs.sql

      - name: Run Playwright E2E suite
        working-directory: frontend
        env:
          PLAYWRIGHT_BASE_URL: http://127.0.0.1:5000
        run: pnpm test:e2e

      - name: Publish JUnit summary to GitHub Actions Step Summary
        if: ${{ !cancelled() && hashFiles('frontend/test-results/e2e-junit.xml') != '' }}
        run: |
          node -e '
            const fs = require("fs");
            const xml = fs.readFileSync("frontend/test-results/e2e-junit.xml", "utf8");
            const m = xml.match(/<testsuites[^>]*tests="(\d+)"[^>]*failures="(\d+)"[^>]*skipped="(\d+)"/);
            const [, total = "?", failed = "?", skipped = "?"] = m ?? [];
            const passed = Number(total) - Number(failed) - Number(skipped);
            fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,
              `### Playwright E2E Summary\n| Total | Passed | Failed | Skipped |\n|---|---|---|---|\n| ${total} | ${passed} | ${failed} | ${skipped} |\n\nDownload the **playwright-report** artifact for interactive HTML results and failure traces (\`trace.zip\`).\n`);
          '

      - name: Upload Playwright HTML report
        if: ${{ !cancelled() }}
        uses: actions/upload-artifact@v4
        with:
          name: playwright-report
          path: frontend/playwright-report/
          retention-days: 14

      - name: Upload failure traces, screenshots, videos & JUnit XML
        if: failure()
        uses: actions/upload-artifact@v4
        with:
          name: playwright-traces
          path: frontend/test-results/
          retention-days: 7
  ```

  > **Note on `/health`**: `QLAC.Server/Extensions.cs` maps `/health` only when `app.Environment.IsDevelopment()`. Polling `GET /api/catalog/certificate-templates` in CI verifies both server startup and completion of `Database.MigrateAsync()` in `Release` mode.

---

## 7. Phased Implementation Checklist & Acceptance Flow

### Milestone 1 — Foundation, Reference Seed & Logic Tests
- [ ] Start Aspire (`aspire run` or `dotnet run --project QLAC.AppHost`) so `CatalogDbContext` and `CustodyDbContext` apply migrations, then execute `scripts/seed-catalog-refs.sql`.
- [ ] Run `pnpm install`, `pnpm dlx shadcn@latest add ...`, and install `@playwright/test` + `vitest` in `frontend/`.
- [ ] Implement `lib/types.ts`, `lib/reference-data.ts`, `lib/serial-range.ts` (matching `SerialNumberCodec.cs`), `lib/csv.ts` (prepend `\uFEFF` UTF-8 BOM so Excel renders Vietnamese diacritics properly), and `lib/api.ts`.
- [ ] Add `lib/__tests__/serial-range.test.ts` and `lib/__tests__/api.test.ts` and verify `pnpm test:logic` passes.

### Milestone 2 — App Shell & Catalog CRUD (Screens 4 & 5)
- [ ] Implement `WorkspaceContext` and `AppShell` (Sidebar navigation, Active Custodian switcher, Active User input, `Nhập liệu` / `Lãnh đạo` mode toggle, `Toaster` from `sonner`).
- [ ] Build `CertificateTemplatesPage` + `TemplateFormSheet` (search filters, double-click row to edit, conditional `serialSchemaId` / `ownerUnitId`, retire `AlertDialog`, `Template.` error prefix stripping on `PUT`).
- [ ] Build `PrintBatchesPage` + `BatchFormSheet` (template schema pattern hint, `Batch.` error prefix stripping on `PUT`, delete confirmation).

### Milestone 3 — Stock Receipts & 3-Level Grid (Screen 2)
- [ ] Build the 3-level receipt rollup (`StockReceipt` → grouped `TemplateId` subtotals → `StockReceiptLine` rows).
- [ ] Build `CreateReceiptSheet` with `PrintBatch` auto-fill, `SERIALIZED` vs. `QUANTITY` dynamic line behavior, and `serialCount % quantity === 0` pre-check.

### Milestone 4 — Custodian Stock & Allocations Two-Step Lifecycle (Screens 1 & 3)
- [ ] Build `CustodianStockPage` (`SerialHoldings` & `QuantityBalances` tabs, KPI strip, serial containment filter, CSV export, **"Cấp phát dải này"** shortcut).
- [ ] Build `AllocationsPage` (3-level rollup, **Chờ đơn vị tôi xác nhận** tab with badge count in sidebar, `CreateAllocationSheet` with live sender `AVAILABLE` holdings picker & multi-range splitter, and `ConfirmAllocationDialog`).

### Milestone 5 — Automated End-to-End Verification & CI Reporting
- [ ] `pnpm lint`, `pnpm build`, and `pnpm test:logic` pass cleanly in `frontend/`.
- [ ] Configure `frontend/playwright.config.ts` (tracing, failure screenshots/video, `github` + `html` + `junit` reporters) and ignore `playwright-report/` & `test-results/` in `.gitignore`.
- [ ] Implement the POM layer (`frontend/e2e/pages/*.page.ts`), custom cleanup fixture (`frontend/e2e/fixtures.ts`), and the 5 specs in `frontend/e2e/specs/`.
- [ ] Run `pnpm test:e2e` against the live stack (seeded via `scripts/seed-catalog-refs.sql`) and verify all 5 specs pass green across repeated runs (confirming fixture teardown retires `SERIALIZED` templates cleanly) and `pnpm test:e2e:report` opens the HTML report/traces.
- [ ] Wire the `frontend-e2e` job into `.github/workflows/integration.yml` and confirm a PR run publishes the Step Summary table, `playwright-report` artifact, and `playwright-traces` artifact on failure.

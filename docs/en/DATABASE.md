# Database reference

Vietnamese version: [vn/DATABASE.md](../vn/DATABASE.md)

This document lists every table in the QLAC database, what each column means, and the rules the database and the code enforce. It describes the schema after migration `20261226193825_AddPermissionReach`, which added how far a permission reaches.

Business terms follow [GLOSSARY.md](../GLOSSARY.md). Process codes such as AC01 come from [TailieuDacTaModuleQLAC.md](../TailieuDacTaModuleQLAC.md).

- [Overview](#overview)
- [How to read this document](#how-to-read-this-document)
- [Catalog tables](#catalog-tables)
- [Custody tables](#custody-tables)
- [Identity tables](#identity-tables)
- [How stock moves through the tables](#how-stock-moves-through-the-tables)
- [Rules the database does not enforce](#rules-the-database-does-not-enforce)
- [Indexes](#indexes)
- [Migrations and seed data](#migrations-and-seed-data)
- [Keycloak tables](#keycloak-tables)

## Overview

QLAC uses one PostgreSQL database, named `Catalog`, with all tables in the `public` schema. There are 29 business tables and one table for migration history. Three modules own them:

| Module | Tables | What it stores |
|---|---|---|
| Catalog | 7 | The approved designs, their images, the printers and the print runs |
| Custody | 19 | Who holds the printed stock, every voucher that moved it, and the agents and their contracts |
| Identity | 3 | What each role may do, and who changed it |

| Table | Module | One row is | Process |
|---|---|---|---|
| [`packaging_unit`](#packaging_unit) | Catalog | a counting unit, such as a book or a sheet | |
| [`printer`](#printer) | Catalog | a printing company | |
| [`serial_schema`](#serial_schema) | Catalog | a serial number format | |
| [`publication_template`](#publication_template) | Catalog | one version of an approved design | |
| [`certificate_template_detail`](#certificate_template_detail) | Catalog | the extra fields of a certificate design | |
| [`publication_template_image`](#publication_template_image) | Catalog | an image of a design | |
| [`print_batch`](#print_batch) | Catalog | a print run | |
| [`custodian`](#custodian) | Custody | a unit or person that can hold stock | |
| [`stock_receipt`](#stock_receipt) | Custody | an intake voucher | Intake |
| [`stock_receipt_line`](#stock_receipt_line) | Custody | an item on an intake voucher | Intake |
| [`allocation_request`](#allocation_request) | Custody | a subordinate's request for stock | AC01 |
| [`allocation_request_line`](#allocation_request_line) | Custody | a template on a request | AC01 |
| [`allocation`](#allocation) | Custody | a transfer down to a subordinate | AC01 |
| [`allocation_line`](#allocation_line) | Custody | an item on an allocation | AC01 |
| [`allocation_adjustment`](#allocation_adjustment) | Custody | a correction to an allocation | AC01 |
| [`allocation_adjustment_line`](#allocation_adjustment_line) | Custody | an item as it was before a correction | AC01 |
| [`recall`](#recall) | Custody | a demand to send stock back up | AC03 |
| [`recall_line`](#recall_line) | Custody | a template on a recall | AC03 |
| [`recall_return`](#recall_return) | Custody | one attempt to answer a recall | AC03 |
| [`recall_return_line`](#recall_return_line) | Custody | an item sent back | AC03 |
| [`temporary_declaration`](#temporary_declaration) | Custody | an early report that certificates were sold | AC06 |
| [`temporary_declaration_line`](#temporary_declaration_line) | Custody | an item reported as sold | AC06 |
| [`retail_agent`](#retail_agent) | Custody | a sales agent | AC01 |
| [`agency_contract`](#agency_contract) | Custody | a contract of an agent | AC01 |
| [`agent_transfer`](#agent_transfer) | Custody | a hand-over to, or return from, an agent | Agent stock |
| [`agent_transfer_line`](#agent_transfer_line) | Custody | an item on an agent transfer | Agent stock |
| [`serial_holding`](#serial_holding) | Custody | a range of serials held now | Current stock |
| [`quantity_balance`](#quantity_balance) | Custody | a count held now, for stock without serials | Current stock |
| [`agent_quantity_balance`](#agent_quantity_balance) | Custody | a count held now by an agent | Current stock |
| [`voucher_code_counter`](#voucher_code_counter) | Custody | the last number used for each kind of voucher | |
| [`access_role`](#access_role) | Identity | a role that administrators edit | |
| [`access_role_permission`](#access_role_permission) | Identity | a permission a role holds | |
| [`access_change`](#access_change) | Identity | a change to a role or to the roles of a user | |
| [`__EFMigrationsHistory`](#migrations-and-seed-data) | all | an applied migration | |

There are no tables yet for reissuance (AC02), loss reports (AC04), audits (AC05) or settlement (AC07). Loans (AC08) also have no table of their own; the specification describes a loan as a recall followed by an allocation.

There is no user table. Accounts and the roles each user holds live in [Keycloak](#keycloak-tables), and columns such as `recorded_by` store a username as text. Image files live in S3-compatible storage; the database keeps only their keys.

### Full diagram

The diagram shows every business table and how they connect. Column lists are in the diagrams of each section. To keep it readable, it leaves out the links from voucher lines and `quantity_balance` to `packaging_unit`.

```mermaid
erDiagram
    publication_template |o--o| publication_template : "replaced by"
    packaging_unit ||--o{ publication_template : "handed over in"
    packaging_unit ||--o{ publication_template : "counted in"
    publication_template ||--o| certificate_template_detail : "has certificate fields"
    serial_schema |o--o{ certificate_template_detail : "numbers"
    publication_template ||--o{ publication_template_image : "is shown in"
    publication_template |o--o{ print_batch : "is printed in"
    printer ||--o{ print_batch : "prints"
    packaging_unit ||--o{ print_batch : "measures"
    custodian |o..o{ publication_template : "owns"
    custodian |o--o{ custodian : "manages"
    custodian ||..o{ stock_receipt : "receives"
    stock_receipt ||--o{ stock_receipt_line : "contains"
    print_batch |o..o{ stock_receipt_line : "supplies"
    publication_template ||..o{ stock_receipt_line : "received as"
    custodian ||--o{ allocation_request : "asks"
    custodian ||--o{ allocation_request : "answers"
    allocation_request ||--o{ allocation_request_line : "contains"
    publication_template ||..o{ allocation_request_line : "requested as"
    allocation_request |o--o| allocation : "answered by"
    custodian ||..o{ allocation : "gives"
    custodian ||..o{ allocation : "gets"
    allocation ||--o{ allocation_line : "contains"
    publication_template ||..o{ allocation_line : "allocated as"
    allocation ||--o{ allocation_adjustment : "corrected by"
    custodian ||..o{ allocation_adjustment : "was receiver of"
    allocation_adjustment ||--o{ allocation_adjustment_line : "keeps old lines"
    publication_template ||..o{ allocation_adjustment_line : "was allocated as"
    custodian ||--o{ recall : "recalls"
    custodian ||--o{ recall : "must return"
    recall ||--o{ recall_line : "contains"
    publication_template ||..o{ recall_line : "recalled as"
    recall ||--o{ recall_return : "answered by"
    recall_return ||--o{ recall_return_line : "contains"
    publication_template ||..o{ recall_return_line : "returned as"
    custodian ||--o{ temporary_declaration : "sold"
    custodian ||--o{ temporary_declaration : "reports"
    temporary_declaration ||--o{ temporary_declaration_line : "contains"
    publication_template ||..o{ temporary_declaration_line : "issued as"
    custodian ||--o{ retail_agent : "manages"
    retail_agent ||--o{ agency_contract : "signs"
    custodian ||--o{ agent_transfer : "records"
    retail_agent ||--o{ agent_transfer : "hands over or returns"
    agent_transfer ||--o{ agent_transfer_line : "contains"
    publication_template ||..o{ agent_transfer_line : "moved as"
    retail_agent |o--o{ temporary_declaration : "sold"
    publication_template ||..o{ serial_holding : "held as serials"
    custodian ||..o{ serial_holding : "holds"
    allocation |o--o{ serial_holding : "locks"
    recall |o--o{ serial_holding : "locks"
    temporary_declaration |o--o{ serial_holding : "marks issued"
    publication_template ||..o{ quantity_balance : "held as counts"
    custodian ||..o{ quantity_balance : "holds"
    retail_agent |o--o{ serial_holding : "keeps or sold"
    publication_template ||..o{ agent_quantity_balance : "held by agents"
    custodian ||--o{ agent_quantity_balance : "handed out"
    retail_agent ||--o{ agent_quantity_balance : "keeps"
```

## How to read this document

**Lines in the diagrams.** A solid line is a foreign key in the database. A dotted line is a reference that only the code checks. The symbols at each end give the count:

| Symbol | Meaning |
|---|---|
| `\|\|` | exactly one |
| `\|o` or `o\|` | zero or one |
| `o{` | zero or more |

**The Key column in the tables.**

| Mark | Meaning |
|---|---|
| PK | primary key, or part of one |
| FK | foreign key |
| UK | unique on its own |
| ref | points to another table, but without a foreign key |

**Why some links are not foreign keys.** Custody rows never have a foreign key to a Catalog table. Each module has its own EF Core context, and Custody checks templates, units and print batches by sending a query to Catalog. Some Custody columns that point to `custodian` also have no foreign key. Every such column is marked `ref`.

**Common conventions.**

- Column names are snake_case. Every `id` is a `bigint`, generated by the database except in `custodian`.
- `date` columns hold the business date typed by the user. `timestamptz` columns hold a moment in time. The server sets them, except `temporary_declaration.issued_at`, which the user enters.
- Statuses are stored as text. Most are limited by a check constraint.
- Deleting a voucher would delete its lines (`ON DELETE CASCADE`). All other foreign keys block the delete (`RESTRICT`). The API has no delete for vouchers.

**Serials are stored twice.** `serial_from` and `serial_to` hold the text printed on the paper. `seq_from` and `seq_to` hold the same serials as numbers, which makes it possible to compare, split and count ranges. With schema 2 (`OTO-`, 6 digits, `/25`), `OTO-000251/25` has sequence 251.

**Concurrent changes.** `serial_holding`, `quantity_balance`, `agent_quantity_balance`, `recall` and `temporary_declaration` use PostgreSQL's built-in `xmin` system column as a row version. If two people change the same row at once, the second save fails with HTTP 409. `xmin` exists on every PostgreSQL table, so the column lists leave it out.

## Catalog tables

```mermaid
erDiagram
    publication_template |o--o| publication_template : "replaced by"
    packaging_unit ||--o{ publication_template : "handed over in"
    packaging_unit ||--o{ publication_template : "counted in"
    publication_template ||--o| certificate_template_detail : "has certificate fields"
    serial_schema |o--o{ certificate_template_detail : "numbers"
    publication_template ||--o{ publication_template_image : "is shown in"
    publication_template |o--o{ print_batch : "is printed in"
    printer ||--o{ print_batch : "prints"
    packaging_unit ||--o{ print_batch : "measures"

    publication_template {
        bigint id PK
        text code
        integer version
        text name
        text item_kind
        text line_of_business
        text insured_object
        bigint insurance_product_ref
        text promulgation_decision
        date approved_at
        text approved_by
        text status
        text ownership_scope
        bigint owner_unit_id
        bigint replaces_template_id FK, UK
        bigint distribution_unit_id FK
        bigint management_unit_id FK
    }

    certificate_template_detail {
        bigint template_id PK, FK
        text tracking_mode
        bigint serial_schema_id FK
        integer ply_count
        text content_mode
    }

    serial_schema {
        bigint id PK
        text kind
        text prefix
        text suffix
        integer sequence_length
        text barcode_type
        boolean has_voluntary_serial
        text voluntary_prefix
    }

    packaging_unit {
        bigint id PK
        text name UK
    }

    publication_template_image {
        bigint id PK
        bigint template_id FK
        text kind
        integer ply_number
        text caption
        text storage_key UK
        text file_name
        text content_type
        bigint byte_size
        text sha256_hash
        integer sort_order
        timestamptz uploaded_at
    }

    printer {
        bigint id PK
        text name
        text tax_code UK
        text address
        text business_line
        text status
    }

    print_batch {
        bigint id PK
        bigint template_id FK
        bigint printer_id FK
        date printed_on
        integer quantity
        bigint quantity_unit_id FK
        numeric unit_cost
        text currency
        text serial_from
        text serial_to
        text status
    }
```

### publication_template

The approved design that stock is printed from (*mẫu ấn phẩm, ấn chỉ*). This is the central table: every stock row and voucher line points to a template. A new version of a design is a new row with the same `code` and a higher `version`.

| Column | Type | Null | Key | Description |
|---|---|---|---|---|
| `id` | bigint | no | PK | Surrogate key. |
| `code` | text | no |  | Template code, for example `67/2023M`. |
| `version` | integer | no |  | Version of the code, starting at 1. |
| `name` | text | no |  | Full name of the form. |
| `item_kind` | text | no |  | `CERTIFICATE` or `PUBLICATION`. The API only creates certificates today. |
| `line_of_business` | text | yes |  | Line of insurance (*loại hình nghiệp vụ*). |
| `insured_object` | text | yes |  | What is insured, for example a car. |
| `insurance_product_ref` | bigint | yes |  | Product id in another system. Not a foreign key. |
| `promulgation_decision` | text | yes |  | Number of the decision that issued the template. The API requires it. |
| `approved_at` | date | yes |  | Date the template was approved. The API requires it. |
| `approved_by` | text | yes |  | Person who approved it. |
| `status` | text | no |  | `ACTIVE` or `RETIRED`. A retired template cannot be edited, printed, received or requested. |
| `ownership_scope` | text | no |  | `HQ_SHARED` (any unit may hold it) or `BRANCH_LOCKED` (one unit and those below it). |
| `owner_unit_id` | bigint | yes | ref → [`custodian`](#custodian) | The owning unit. The API requires it for `BRANCH_LOCKED`. |
| `replaces_template_id` | bigint | yes | FK, UK → [`publication_template`](#publication_template) | The older template this one replaces. Unique, so a template has at most one successor. |
| `distribution_unit_id` | bigint | no | FK → [`packaging_unit`](#packaging_unit) | Unit used to hand stock over, for example a book. |
| `management_unit_id` | bigint | no | FK → [`packaging_unit`](#packaging_unit) | Unit used to count stock, for example a sheet. |

**Checks**

- `ck_template_kind`: `item_kind` is `PUBLICATION` or `CERTIFICATE`.
- `ck_template_status`: `status` is `ACTIVE` or `RETIRED`.

**Rules**

- The pair `code` and `version` is unique.
- Templates are never deleted. They are retired by setting `status` to `RETIRED`.
- `ownership_scope` has no check constraint. The API accepts only the two values.
- Tracking mode and serial schema cannot change once the template has a print batch or received stock. The code checks this.

### certificate_template_detail

The fields that only certificates (*ấn chỉ*) have. It is a one-to-one extension of `publication_template`.

| Column | Type | Null | Key | Description |
|---|---|---|---|---|
| `template_id` | bigint | no | PK, FK → [`publication_template`](#publication_template) | The template this row extends. Also the primary key, so there is at most one row per template. |
| `tracking_mode` | text | no |  | `SERIALIZED` (each serial is followed) or `QUANTITY` (only counts). |
| `serial_schema_id` | bigint | yes | FK → [`serial_schema`](#serial_schema) | Serial format. Required when `SERIALIZED`. |
| `ply_count` | integer | no |  | Number of plies (*liên*) in one certificate. |
| `content_mode` | text | no |  | `WITH_CONTENT` (terms pre-printed) or `BLANK`. |

**Checks**

- `ck_certificate_content`: `content_mode` is `WITH_CONTENT` or `BLANK`.
- `ck_certificate_tracking`: `SERIALIZED` needs a `serial_schema_id`; `QUANTITY` does not.

**Rules**

- `tracking_mode` decides where stock is kept: `SERIALIZED` stock goes to [`serial_holding`](#serial_holding), `QUANTITY` stock to [`quantity_balance`](#quantity_balance).
- Two active templates cannot share a serial schema. The code checks this; the database does not.

### serial_schema

The format of a serial number. A serial is `prefix`, then the digits, then `suffix`.

| Column | Type | Null | Key | Description |
|---|---|---|---|---|
| `id` | bigint | no | PK | Surrogate key. |
| `kind` | text | no |  | `EAN13`, `PLAIN` or `PREFIXED`. A label only: parsing uses the three columns below. |
| `prefix` | text | yes |  | Fixed text before the digits, for example `OTO-`. |
| `suffix` | text | yes |  | Fixed text after the digits, for example `/25`. |
| `sequence_length` | integer | no |  | Number of digits, padded with leading zeros. The code accepts 1 to 18. |
| `barcode_type` | text | yes |  | `EAN13`, or null when there is no barcode. |
| `has_voluntary_serial` | boolean | no |  | Whether the sheet also carries a second serial for voluntary cover. |
| `voluntary_prefix` | text | yes |  | Prefix of that second serial. Stored for reference; no stock logic reads it yet. |

**Checks**

- `ck_serial_kind`: `kind` is one of the three values.

The seven seeded formats:

| id | kind | Example |
|---|---|---|
| 1 | PLAIN | `250000001` |
| 2 | PREFIXED | `OTO-000001/25` |
| 3 | PLAIN | `000001` |
| 4 | PREFIXED | `000001/IE 15` |
| 5 | EAN13 | `8934081000001` |
| 6 | PREFIXED | `AC-00001` |
| 7 | PREFIXED | `BM-00001` |

### packaging_unit

The list of counting units (*đơn vị đóng gói*). Seeded with `Quyển`, `Tập`, `Tờ`, `Thùng` and `Thẻ`.

| Column | Type | Null | Key | Description |
|---|---|---|---|---|
| `id` | bigint | no | PK | Surrogate key. |
| `name` | text | no | UK | Unit name, for example `Quyển` (book) or `Tờ` (sheet). Unique. |

The table holds no conversion ratios, so the database cannot tell how many sheets are in a book. For serialized stock, the ratio of a line is `serial_count / quantity`. Quantity-tracked stock is always entered in the management unit.

### publication_template_image

Pictures of a template. The file is in object storage; this row describes it.

| Column | Type | Null | Key | Description |
|---|---|---|---|---|
| `id` | bigint | no | PK | Surrogate key. |
| `template_id` | bigint | no | FK → [`publication_template`](#publication_template) | Template shown in the image. |
| `kind` | text | no |  | `FRONT`, `BACK`, `PLY` or `SPECIMEN`. |
| `ply_number` | integer | yes |  | Which ply is shown. Set only for `PLY`. |
| `caption` | text | yes |  | Optional caption. |
| `storage_key` | text | no | UK | Object key in the S3 bucket, `templates/{template_id}/{guid}.{ext}`. Unique. Not returned by the API. |
| `file_name` | text | no |  | Original file name. |
| `content_type` | text | no |  | `image/png`, `image/jpeg` or `image/webp`, detected from the file content. |
| `byte_size` | bigint | no |  | File size. The API limit is 5 MB. |
| `sha256_hash` | text | no |  | SHA-256 of the file, in lowercase hex. |
| `sort_order` | integer | no |  | Display order. Defaults: front 10, back 20, ply 100 + number, specimen 200. |
| `uploaded_at` | timestamptz | no |  | Upload time. |

**Checks**

- `ck_template_image_kind`: `kind` is one of the four values.
- `ck_template_image_ply`: `ply_number` is a positive number for `PLY` and null for the other kinds.
- `ck_template_image_size`: `byte_size` is above zero.

**Rules**

- A template has at most one front, one back and one image per ply. The code checks this; specimens are not limited.
- Images cannot be added or removed after the template is retired or printed.

### printer

A printing company (*nhà in*).

| Column | Type | Null | Key | Description |
|---|---|---|---|---|
| `id` | bigint | no | PK | Surrogate key. |
| `name` | text | no |  | Company name. |
| `tax_code` | text | no | UK | Tax code (*Mã số thuế*). Unique, so one company cannot be entered twice. |
| `address` | text | yes |  | Postal address. |
| `business_line` | text | yes |  | What the company prints. |
| `status` | text | no |  | `ACTIVE` or `RETIRED`. Checked by `ck_printer_status`, defaults to `ACTIVE`. |

### print_batch

One production run (*lần in*). It records what was printed and what it cost. It does not put anything in stock; a [stock receipt](#stock_receipt) does that.

| Column | Type | Null | Key | Description |
|---|---|---|---|---|
| `id` | bigint | no | PK | Surrogate key. |
| `template_id` | bigint | yes | FK → [`publication_template`](#publication_template) | Template printed. Can be null. |
| `printer_id` | bigint | no | FK → [`printer`](#printer) | Printer that did the run. |
| `printed_on` | date | no |  | Print date. |
| `quantity` | integer | no |  | Amount printed, in `quantity_unit_id`. |
| `quantity_unit_id` | bigint | no | FK → [`packaging_unit`](#packaging_unit) | Unit of `quantity` and `unit_cost`. |
| `unit_cost` | numeric(19,4) | no |  | Price per unit. |
| `currency` | text | no |  | Three-letter currency code, for example `VND`. |
| `serial_from` | text | yes |  | First serial printed. Required by the API for serialized templates. |
| `serial_to` | text | yes |  | Last serial printed. |
| `status` | text | no |  | Always `COMPLETED` today. No check constraint. |

**Rules**

- Serial ranges of the same template cannot overlap between batches. The code checks this; the database has no constraint for it.
- A new batch cannot use a retired template.
- Whether a batch is not, partly or fully received is worked out from its receipts and never stored.
- Once a stock receipt line points to a batch, the batch cannot be edited or deleted. The code checks this and locks the batch row, so a receipt saved at the same moment is seen too.

## Custody tables

Most Custody tables are of two kinds:

- **Vouchers** record what happened: receipts, requests, allocations, recalls, agent transfers and declarations. They stay as history.
- **Current stock** is in `serial_holding`, `quantity_balance` and `agent_quantity_balance`. These say who holds what now, and are rewritten as stock moves.

### Organization

```mermaid
erDiagram
    custodian |o--o{ custodian : "manages"

    custodian {
        bigint id PK
        bigint parent_id FK
    }
```

#### custodian

A unit or person that can hold stock (*đơn vị / cá nhân nắm giữ*). `parent_id` makes a tree, and the tree decides who may allocate to, recall from or declare for whom.

| Column | Type | Null | Key | Description |
|---|---|---|---|---|
| `id` | bigint | no | PK | Unit id. Assigned by hand, not generated. |
| `parent_id` | bigint | yes | FK → [`custodian`](#custodian) | Direct superior. Null only for the root, Headquarters. |

The table has no name column. Names are fixed in `frontend/src/reference-data.ts`. The rows come from a migration, and there is no API to add or change them:

| id | parent_id | Name in the frontend |
|---|---|---|
| 1 | | Tổng Công ty (Headquarters) |
| 2 | 1 | Bảo Minh An Giang |
| 3 | 1 | Bảo Minh Bình Dương |
| 4 | 1 | Bảo Minh Vũng Tàu |
| 101 | 2 | Phòng Khai thác 01 (An Giang) |
| 102 | 3 | Phòng Khai thác 02 (Bình Dương) |

### Stock intake

```mermaid
erDiagram
    custodian ||..o{ stock_receipt : "receives"
    stock_receipt ||--o{ stock_receipt_line : "contains"
    print_batch |o..o{ stock_receipt_line : "supplies"
    publication_template ||..o{ stock_receipt_line : "received as"
    packaging_unit ||..o{ stock_receipt_line : "measures"

    stock_receipt {
        bigint id PK
        text code UK
        bigint receiving_custodian_id
        date received_on
        text recorded_by
        text attachment_ref
    }

    stock_receipt_line {
        bigint id PK
        bigint stock_receipt_id FK
        bigint print_batch_id
        bigint template_id
        integer quantity
        bigint packaging_unit_id
        integer serial_count
        bigint seq_from
        bigint seq_to
        text serial_from
        text serial_to
        numeric unit_price
    }
```

#### stock_receipt

The intake voucher (*phiếu nhập kho*). This is the only way new stock enters the system.

| Column | Type | Null | Key | Description |
|---|---|---|---|---|
| `id` | bigint | no | PK | Surrogate key. |
| `code` | text | no | UK | Voucher number, for example `PN250001`. Unique. Made by the server, see [`voucher_code_counter`](#voucher_code_counter). |
| `receiving_custodian_id` | bigint | no | ref → [`custodian`](#custodian) | Unit whose warehouse receives the stock. |
| `received_on` | date | no |  | Receipt date. |
| `recorded_by` | text | no |  | Username of the person who recorded it. |
| `attachment_ref` | text | yes |  | Reference to the supporting document. |

#### stock_receipt_line

One item on the receipt. A receipt can hold several templates.

| Column | Type | Null | Key | Description |
|---|---|---|---|---|
| `id` | bigint | no | PK | Surrogate key. |
| `stock_receipt_id` | bigint | no | FK → [`stock_receipt`](#stock_receipt) | Parent receipt. |
| `print_batch_id` | bigint | yes | ref → [`print_batch`](#print_batch) | Print batch the stock came from. Required for new receipts; older rows can be null. |
| `template_id` | bigint | no | ref → [`publication_template`](#publication_template) | Template received. |
| `quantity` | integer | no |  | Number of `packaging_unit_id` units. |
| `packaging_unit_id` | bigint | no | ref → [`packaging_unit`](#packaging_unit) | Unit of `quantity`. For quantity-tracked stock it must be the template's management unit. |
| `serial_count` | integer | yes |  | Number of serials in the range. Must be a multiple of `quantity`, for example 10 books of 25 make 250. |
| `seq_from` | bigint | yes |  | First serial as a number, without prefix or suffix. Null for quantity-tracked stock. |
| `seq_to` | bigint | yes |  | Last serial as a number. Null for quantity-tracked stock. |
| `serial_from` | text | yes |  | First serial as printed, for example `OTO-000001/25`. |
| `serial_to` | text | yes |  | Last serial as printed. |
| `unit_price` | numeric(19,4) | no |  | Price per unit. The line total is not stored. |

**Checks**

- `ck_stock_receipt_line_quantity`: `quantity` is above zero.
- `ck_stock_receipt_line_serials`: the four serial columns and `serial_count` are all empty or all filled, with `seq_from <= seq_to` and `serial_count` equal to the size of the range.

**Rules**

- The exclusion constraint `ex_stock_receipt_line_serials` stops the same serial of a template from being received twice, even by two people at the same moment. It needs the `btree_gist` extension.
- Serials must fall inside the batch range. For quantity-tracked stock, the total received from a batch cannot exceed what was printed.
- Branch-locked stock can only be received by its owner unit.

### Allocation (AC01)

```mermaid
erDiagram
    custodian ||--o{ allocation_request : "asks"
    custodian ||--o{ allocation_request : "answers"
    allocation_request ||--o{ allocation_request_line : "contains"
    allocation_request |o--o| allocation : "answered by"
    custodian ||..o{ allocation : "gives"
    custodian ||..o{ allocation : "gets"
    allocation ||--o{ allocation_line : "contains"
    allocation ||--o{ allocation_adjustment : "corrected by"
    custodian ||..o{ allocation_adjustment : "was receiver of"
    allocation_adjustment ||--o{ allocation_adjustment_line : "keeps old lines"

    allocation_request {
        bigint id PK
        text code UK
        bigint requesting_custodian_id FK
        bigint superior_custodian_id FK
        text receiving_agent_code
        date requested_on
        text note
        text status
        text requested_by
        timestamptz requested_at
        text closed_by
        timestamptz closed_at
        text close_reason
    }

    allocation_request_line {
        bigint id PK
        bigint allocation_request_id FK
        bigint template_id
        integer quantity
    }

    allocation {
        bigint id PK
        text code UK
        bigint from_custodian_id
        bigint to_custodian_id
        text receiving_agent_code
        date allocated_on
        text status
        text recorded_by
        text confirmed_by
        timestamptz confirmed_at
        bigint allocation_request_id FK, UK
    }

    allocation_line {
        bigint id PK
        bigint allocation_id FK
        bigint template_id
        integer quantity
        bigint packaging_unit_id
        integer serial_count
        bigint seq_from
        bigint seq_to
        text serial_from
        text serial_to
    }

    allocation_adjustment {
        bigint id PK
        bigint allocation_id FK
        text reason
        text adjusted_by
        timestamptz adjusted_at
        bigint previous_to_custodian_id
        text previous_receiving_agent_code
    }

    allocation_adjustment_line {
        bigint id PK
        bigint allocation_adjustment_id FK
        bigint template_id
        integer quantity
        bigint packaging_unit_id
        text serial_from
        text serial_to
    }
```

Every line table above also refers to `publication_template`. `allocation_line` and `allocation_adjustment_line` refer to `packaging_unit` too.

#### allocation_request

A subordinate's request for stock (*bảng đề nghị cấp ấn chỉ*). It reserves nothing.

| Column | Type | Null | Key | Description |
|---|---|---|---|---|
| `id` | bigint | no | PK | Surrogate key. |
| `code` | text | no | UK | Request number, for example `DN250001`. Unique. Made by the server. |
| `requesting_custodian_id` | bigint | no | FK → [`custodian`](#custodian) | Unit asking for stock. |
| `superior_custodian_id` | bigint | no | FK → [`custodian`](#custodian) | Unit that must answer. Copied from the requester's parent when the request is made. |
| `receiving_agent_code` | text | yes |  | Code of the agent who will get the stock. Free text. |
| `requested_on` | date | no |  | Date on the request. |
| `note` | text | yes |  | Optional note. |
| `status` | text | no |  | `REQUESTED`, `ALLOCATED`, `REJECTED` or `WITHDRAWN`. |
| `requested_by` | text | no |  | Username of the requester. |
| `requested_at` | timestamptz | no |  | Time it was recorded. |
| `closed_by` | text | yes |  | Username of whoever allocated, rejected or withdrew it. |
| `closed_at` | timestamptz | yes |  | Time it was closed. |
| `close_reason` | text | yes |  | Reason for rejecting or withdrawing. Null when allocated. |

**Checks**

- `ck_allocation_request_status`: `status` is one of the four values.

```mermaid
stateDiagram-v2
    [*] --> REQUESTED : subordinate asks
    REQUESTED --> ALLOCATED : superior creates an allocation
    REQUESTED --> REJECTED : superior refuses
    REQUESTED --> WITHDRAWN : subordinate takes it back
    ALLOCATED --> [*]
    REJECTED --> [*]
    WITHDRAWN --> [*]
```

#### allocation_request_line

| Column | Type | Null | Key | Description |
|---|---|---|---|---|
| `id` | bigint | no | PK | Surrogate key. |
| `allocation_request_id` | bigint | no | FK → [`allocation_request`](#allocation_request) | Parent request. |
| `template_id` | bigint | no | ref → [`publication_template`](#publication_template) | Template requested. |
| `quantity` | integer | no |  | Upper limit of what may be allocated: serials for serialized templates, management units otherwise. |

**Checks**

- `ck_allocation_request_line_quantity`: `quantity` is above zero.

A template can appear only once per request.

#### allocation

A transfer from a superior to its direct subordinate (*cấp phát ấn chỉ*). The stock is locked when the allocation is created and changes hands when the receiver confirms.

| Column | Type | Null | Key | Description |
|---|---|---|---|---|
| `id` | bigint | no | PK | Surrogate key. |
| `code` | text | no | UK | Voucher number, for example `CP250001`. Unique. Made by the server. |
| `from_custodian_id` | bigint | no | ref → [`custodian`](#custodian) | Giving unit. Must be the direct superior of the receiver. |
| `to_custodian_id` | bigint | no | ref → [`custodian`](#custodian) | Receiving unit. |
| `receiving_agent_code` | text | yes |  | Code of the agent who will get the stock. Free text. |
| `allocated_on` | date | no |  | Allocation date. |
| `status` | text | no |  | `PENDING_CONFIRMATION` or `CONFIRMED`. |
| `recorded_by` | text | no |  | Username of the person who recorded it. |
| `confirmed_by` | text | yes |  | Username of the person who confirmed receipt. |
| `confirmed_at` | timestamptz | yes |  | Time receipt was confirmed. |
| `allocation_request_id` | bigint | yes | FK, UK → [`allocation_request`](#allocation_request) | Request this allocation answers. Null when the superior allocates directly. Unique, so a request gets one allocation. |

**Checks**

- `ck_allocation_custodians`: giver and receiver differ.
- `ck_allocation_status`: `status` is one of the two values.

**Rules**

- When it answers a request, the giver and receiver must match the request, and no template may exceed the requested quantity.
- Branch-locked stock can only go to its owner unit and the units below it.
- After confirmation the allocation cannot change. Stock then comes back through a [recall](#recall).

#### allocation_line

| Column | Type | Null | Key | Description |
|---|---|---|---|---|
| `id` | bigint | no | PK | Surrogate key. |
| `allocation_id` | bigint | no | FK → [`allocation`](#allocation) | Parent allocation. |
| `template_id` | bigint | no | ref → [`publication_template`](#publication_template) | Template allocated. |
| `quantity` | integer | no |  | Number of `packaging_unit_id` units. |
| `packaging_unit_id` | bigint | no | ref → [`packaging_unit`](#packaging_unit) | Unit of `quantity`. For quantity-tracked stock it must be the template's management unit. |
| `serial_count` | integer | yes |  | Number of serials in the range. |
| `seq_from` | bigint | yes |  | First serial as a number, without prefix or suffix. Null for quantity-tracked stock. |
| `seq_to` | bigint | yes |  | Last serial as a number. Null for quantity-tracked stock. |
| `serial_from` | text | yes |  | First serial as printed, for example `OTO-000001/25`. |
| `serial_to` | text | yes |  | Last serial as printed. |

**Checks**

- `ck_allocation_line_quantity`: `quantity` is above zero.
- `ck_allocation_line_serials`: the four serial columns and `serial_count` are all empty or all filled, with `seq_from <= seq_to` and `serial_count` equal to the size of the range.

When an allocation is adjusted, its lines are replaced. The old ones are copied to `allocation_adjustment_line`.

#### allocation_adjustment

One correction to an unconfirmed allocation (*điều chỉnh cấp phát*). The `allocation` row always holds the newest version, and each adjustment keeps the version before it.

| Column | Type | Null | Key | Description |
|---|---|---|---|---|
| `id` | bigint | no | PK | Surrogate key. |
| `allocation_id` | bigint | no | FK → [`allocation`](#allocation) | Allocation that was changed. |
| `reason` | text | no |  | Why it was changed. |
| `adjusted_by` | text | no |  | Username of the person who changed it. |
| `adjusted_at` | timestamptz | no |  | Time of the change. |
| `previous_to_custodian_id` | bigint | no | ref → [`custodian`](#custodian) | Receiving unit before the change. |
| `previous_receiving_agent_code` | text | yes |  | Agent code before the change. |

An allocation that answers a request must keep its receiver.

#### allocation_adjustment_line

The lines as they were before the correction. It keeps only the printed serials, not the numeric ones, because these rows are only for reading.

| Column | Type | Null | Key | Description |
|---|---|---|---|---|
| `id` | bigint | no | PK | Surrogate key. |
| `allocation_adjustment_id` | bigint | no | FK → [`allocation_adjustment`](#allocation_adjustment) | Parent adjustment. |
| `template_id` | bigint | no | ref → [`publication_template`](#publication_template) | Template on the old line. |
| `quantity` | integer | no |  | Old quantity. |
| `packaging_unit_id` | bigint | no | ref → [`packaging_unit`](#packaging_unit) | Old unit. |
| `serial_from` | text | yes |  | Old first serial, as printed. |
| `serial_to` | text | yes |  | Old last serial, as printed. |

### Recall (AC03)

```mermaid
erDiagram
    custodian ||--o{ recall : "recalls"
    custodian ||--o{ recall : "must return"
    recall ||--o{ recall_line : "contains"
    publication_template ||..o{ recall_line : "recalled as"
    recall ||--o{ recall_return : "answered by"
    recall_return ||--o{ recall_return_line : "contains"
    publication_template ||..o{ recall_return_line : "returned as"

    recall {
        bigint id PK
        text code UK
        bigint superior_custodian_id FK
        bigint subordinate_custodian_id FK
        date requested_on
        date due_on
        text reason
        text status
        text requested_by
        timestamptz requested_at
        text closed_by
        timestamptz closed_at
        text close_reason
    }

    recall_line {
        bigint id PK
        bigint recall_id FK
        bigint template_id
        integer quantity
    }

    recall_return {
        bigint id PK
        bigint recall_id FK
        date returned_on
        text schedule_ref
        text shortfall_reason
        text returned_by
        timestamptz returned_at
        text sent_back_by
        timestamptz sent_back_at
        text sent_back_reason
    }

    recall_return_line {
        bigint id PK
        bigint recall_return_id FK
        bigint template_id
        integer quantity
        bigint seq_from
        bigint seq_to
        text serial_from
        text serial_to
    }
```

#### recall

A superior's demand that a direct subordinate send stock back (*thu hồi ấn chỉ*). Creating it locks nothing; stock is locked when the subordinate records a return.

| Column | Type | Null | Key | Description |
|---|---|---|---|---|
| `id` | bigint | no | PK | Surrogate key. |
| `code` | text | no | UK | Voucher number, for example `TH250001`. Unique. Made by the server. |
| `superior_custodian_id` | bigint | no | FK → [`custodian`](#custodian) | Unit asking for the stock back. |
| `subordinate_custodian_id` | bigint | no | FK → [`custodian`](#custodian) | Unit that must return it. Must be a direct subordinate. |
| `requested_on` | date | no |  | Date on the recall. |
| `due_on` | date | yes |  | Return deadline. The API rejects a date before `requested_on`. |
| `reason` | text | no |  | Why the stock is recalled. |
| `status` | text | no |  | `REQUESTED`, `RETURNED`, `CONFIRMED`, `CANCELLED` or `REJECTED`. |
| `requested_by` | text | no |  | Username of the person who made it. |
| `requested_at` | timestamptz | no |  | Time it was recorded. |
| `closed_by` | text | yes |  | Username of whoever confirmed, cancelled or rejected it. |
| `closed_at` | timestamptz | yes |  | Time it was closed. |
| `close_reason` | text | yes |  | Reason for cancelling or rejecting. Null when confirmed. |

**Checks**

- `ck_recall_status`: `status` is one of the five values.

```mermaid
stateDiagram-v2
    [*] --> REQUESTED : superior asks
    REQUESTED --> RETURNED : subordinate sends stock
    RETURNED --> REQUESTED : superior sends it back
    RETURNED --> CONFIRMED : superior accepts
    REQUESTED --> CANCELLED : superior cancels
    REQUESTED --> REJECTED : subordinate refuses
    CONFIRMED --> [*]
    CANCELLED --> [*]
    REJECTED --> [*]
```

#### recall_line

What was asked for, by quantity. The subordinate chooses the serials.

| Column | Type | Null | Key | Description |
|---|---|---|---|---|
| `id` | bigint | no | PK | Surrogate key. |
| `recall_id` | bigint | no | FK → [`recall`](#recall) | Parent recall. |
| `template_id` | bigint | no | ref → [`publication_template`](#publication_template) | Template recalled. |
| `quantity` | integer | no |  | Amount to return: serials for serialized templates, management units otherwise. |

**Checks**

- `ck_recall_line_quantity`: `quantity` is above zero.

A template can appear only once per recall. The quantity cannot exceed what the subordinate has available, minus what other open recalls already ask for.

#### recall_return

One attempt to answer the recall. If the superior sends it back, the row stays with the `sent_back_*` columns filled, and the next attempt is a new row. The newest row is the current one.

| Column | Type | Null | Key | Description |
|---|---|---|---|---|
| `id` | bigint | no | PK | Surrogate key. |
| `recall_id` | bigint | no | FK → [`recall`](#recall) | Recall being answered. |
| `returned_on` | date | no |  | Return date. |
| `schedule_ref` | text | yes |  | Reference to the paper list (*bảng kê*) sent with the stock. |
| `shortfall_reason` | text | yes |  | Why less than requested was returned. Null when the return is complete. |
| `returned_by` | text | no |  | Username of the person who returned it. |
| `returned_at` | timestamptz | no |  | Time it was recorded. |
| `sent_back_by` | text | yes |  | Username of the superior who refused this return. |
| `sent_back_at` | timestamptz | yes |  | Time it was refused. |
| `sent_back_reason` | text | yes |  | Why it was refused. |

#### recall_return_line

What was actually returned. One template can take several lines, for example two separate serial ranges.

| Column | Type | Null | Key | Description |
|---|---|---|---|---|
| `id` | bigint | no | PK | Surrogate key. |
| `recall_return_id` | bigint | no | FK → [`recall_return`](#recall_return) | Parent return. |
| `template_id` | bigint | no | ref → [`publication_template`](#publication_template) | Template returned. |
| `quantity` | integer | no |  | Amount returned. For serials it equals the size of the range. |
| `seq_from` | bigint | yes |  | First serial as a number, without prefix or suffix. Null for quantity-tracked stock. |
| `seq_to` | bigint | yes |  | Last serial as a number. Null for quantity-tracked stock. |
| `serial_from` | text | yes |  | First serial as printed, for example `OTO-000001/25`. |
| `serial_to` | text | yes |  | Last serial as printed. |

**Checks**

- `ck_recall_return_line_quantity`: `quantity` is above zero.
- `ck_recall_return_line_serials`: the four serial columns are all empty or all filled, and when filled `quantity` equals the size of the range.

### Temporary declaration (AC06)

```mermaid
erDiagram
    custodian ||--o{ temporary_declaration : "sold"
    custodian ||--o{ temporary_declaration : "reports"
    temporary_declaration ||--o{ temporary_declaration_line : "contains"
    publication_template ||..o{ temporary_declaration_line : "issued as"

    temporary_declaration {
        bigint id PK
        bigint holder_custodian_id FK
        bigint declaring_custodian_id FK
        bigint retail_agent_id FK
        timestamptz issued_at
        text source
        text status
        text recorded_by
        timestamptz recorded_at
        text cancelled_by
        timestamptz cancelled_at
        text cancel_reason
    }

    temporary_declaration_line {
        bigint id PK
        bigint temporary_declaration_id FK
        bigint template_id
        integer quantity
        bigint seq_from
        bigint seq_to
        text serial_from
        text serial_to
    }
```

#### temporary_declaration

An early report that certificates were sold (*khai báo phát sinh tạm thời*), recorded by the seller or a unit above it. It does not settle revenue or commission. The stock stays in the holder's custody but is no longer available.

| Column | Type | Null | Key | Description |
|---|---|---|---|---|
| `id` | bigint | no | PK | Surrogate key. |
| `holder_custodian_id` | bigint | no | FK → [`custodian`](#custodian) | Unit that holds the certificates and sold them. |
| `declaring_custodian_id` | bigint | no | FK → [`custodian`](#custodian) | Unit that recorded the sale. The holder, or a unit above it at any distance. |
| `retail_agent_id` | bigint | yes | FK → [`retail_agent`](#retail_agent) | Agent who sold the stock. Null when the unit sold it itself. |
| `issued_at` | timestamptz | no |  | When the certificates were issued. |
| `source` | text | no |  | How the news arrived: `PHONE`, `FAX` or `QUICK_REPORT`. |
| `status` | text | no |  | `RECORDED` or `CANCELLED`. |
| `recorded_by` | text | no |  | Username of the person who recorded it. |
| `recorded_at` | timestamptz | no |  | Time it was recorded. |
| `cancelled_by` | text | yes |  | Username of the person who cancelled it. |
| `cancelled_at` | timestamptz | yes |  | Time it was cancelled. |
| `cancel_reason` | text | yes |  | Why it was cancelled. |

**Checks**

- `ck_temporary_declaration_source`: `source` is one of the three values.
- `ck_temporary_declaration_status`: `status` is one of the two values.

Only the unit that recorded the declaration can cancel it. Cancelling makes the stock available again, or returns it to the agent who sold it.

#### temporary_declaration_line

| Column | Type | Null | Key | Description |
|---|---|---|---|---|
| `id` | bigint | no | PK | Surrogate key. |
| `temporary_declaration_id` | bigint | no | FK → [`temporary_declaration`](#temporary_declaration) | Parent declaration. |
| `template_id` | bigint | no | ref → [`publication_template`](#publication_template) | Template issued. |
| `quantity` | integer | no |  | Amount issued. For serials it equals the size of the range. |
| `seq_from` | bigint | yes |  | First serial as a number, without prefix or suffix. Null for quantity-tracked stock. |
| `seq_to` | bigint | yes |  | Last serial as a number. Null for quantity-tracked stock. |
| `serial_from` | text | yes |  | First serial as printed, for example `OTO-000001/25`. |
| `serial_to` | text | yes |  | Last serial as printed. |

**Checks**

- `ck_temporary_declaration_line_quantity`: `quantity` is above zero.
- `ck_temporary_declaration_line_serials`: the four serial columns are all empty or all filled, and when filled `quantity` equals the size of the range.

### Agents and contracts (AC01)

```mermaid
erDiagram
    custodian ||--o{ retail_agent : "manages"
    retail_agent ||--o{ agency_contract : "signs"

    retail_agent {
        bigint id PK
        text code UK
        text name
        bigint managing_custodian_id FK
        text recorded_by
        timestamptz recorded_at
    }

    agency_contract {
        bigint id PK
        bigint retail_agent_id FK
        text contract_number UK
        date starts_on
        date ends_on
        text recorded_by
        timestamptz recorded_at
        date terminated_on
        text terminated_by
        text termination_reason
    }
```

#### retail_agent

A sales agent. Before stock is allocated for a new agent, the superior looks the agent up here to see whether a contract exists. The lookup informs and does not block an allocation, but a unit cannot hand stock to an agent through [`agent_transfer`](#agent_transfer) without a contract in force. An agent cannot move to another unit while holding stock. Allocations keep `receiving_agent_code` as free text, with no link to this table.

| Column | Type | Null | Key | Description |
|---|---|---|---|---|
| `id` | bigint | no | PK | Surrogate key. |
| `code` | text | no | UK | Agent code, stored in capitals. Cannot be changed. |
| `name` | text | no |  | Agent name. |
| `managing_custodian_id` | bigint | no | FK → [`custodian`](#custodian) | Unit that manages the agent. |
| `recorded_by` | text | no |  | Username of the person who registered the agent. |
| `recorded_at` | timestamptz | no |  | Time it was registered. |

#### agency_contract

A contract of an agent. The status is worked out from the dates and today in Vietnam, and is not stored: `TERMINATED` from `terminated_on`, `EXPIRED` after `ends_on`, `UPCOMING` before `starts_on`, otherwise `ACTIVE`.

| Column | Type | Null | Key | Description |
|---|---|---|---|---|
| `id` | bigint | no | PK | Surrogate key. |
| `retail_agent_id` | bigint | no | FK → [`retail_agent`](#retail_agent) | Agent who signed it. |
| `contract_number` | text | no | UK | Contract number. |
| `starts_on` | date | no |  | First day it applies. |
| `ends_on` | date | yes |  | Last day it applies. Null when it has no end date. |
| `recorded_by` | text | no |  | Username of the person who entered it. |
| `recorded_at` | timestamptz | no |  | Time it was entered. |
| `terminated_on` | date | yes |  | Day it was ended early. |
| `terminated_by` | text | yes |  | Username of the person who ended it. |
| `termination_reason` | text | yes |  | Why it was ended. |

**Checks**

- `ck_agency_contract_dates`: `ends_on` is empty or not before `starts_on`.
- `ck_agency_contract_termination`: the three termination columns are all empty or all filled.

### Agent stock

```mermaid
erDiagram
    custodian ||--o{ agent_transfer : "records"
    retail_agent ||--o{ agent_transfer : "hands over or returns"
    agent_transfer ||--o{ agent_transfer_line : "contains"
    publication_template ||..o{ agent_transfer_line : "moved as"

    agent_transfer {
        bigint id PK
        text code UK
        text direction
        bigint custodian_id FK
        bigint retail_agent_id FK
        date transferred_on
        text note
        text recorded_by
        timestamptz recorded_at
    }

    agent_transfer_line {
        bigint id PK
        bigint agent_transfer_id FK
        bigint template_id
        integer quantity
        bigint seq_from
        bigint seq_to
        text serial_from
        text serial_to
    }
```

#### agent_transfer

Certificates a unit handed to one of its agents, or took back from it. Agents do not sign in, so the unit records both directions and the transfer takes effect at once. The certificates stay in the unit's custody.

| Column | Type | Null | Key | Description |
|---|---|---|---|---|
| `id` | bigint | no | PK | Surrogate key. |
| `code` | text | no | UK | Voucher number, for example `GDL250001`. Unique. Made by the server. |
| `direction` | text | no |  | `TO_AGENT` or `FROM_AGENT`. |
| `custodian_id` | bigint | no | FK → [`custodian`](#custodian) | Unit whose stock moves. |
| `retail_agent_id` | bigint | no | FK → [`retail_agent`](#retail_agent) | Agent on the other side. |
| `transferred_on` | date | no |  | Date the certificates changed hands. |
| `note` | text | yes |  | Free text. |
| `recorded_by` | text | no |  | Username of the person who recorded it. |
| `recorded_at` | timestamptz | no |  | Time it was recorded. |

**Checks**

- `ck_agent_transfer_direction`: `direction` is one of the two values.

The code allows `TO_AGENT` only when the unit manages the agent and the agent has a contract in force on `transferred_on`. `FROM_AGENT` needs neither a contract nor an active template.

#### agent_transfer_line

| Column | Type | Null | Key | Description |
|---|---|---|---|---|
| `id` | bigint | no | PK | Surrogate key. |
| `agent_transfer_id` | bigint | no | FK → [`agent_transfer`](#agent_transfer) | Parent transfer. |
| `template_id` | bigint | no | ref → [`publication_template`](#publication_template) | Template moved. |
| `quantity` | integer | no |  | Amount moved. For serials it equals the size of the range. |
| `seq_from` | bigint | yes |  | First serial as a number. Null for quantity-tracked stock. |
| `seq_to` | bigint | yes |  | Last serial as a number. Null for quantity-tracked stock. |
| `serial_from` | text | yes |  | First serial as printed. |
| `serial_to` | text | yes |  | Last serial as printed. |

**Checks**

- `ck_agent_transfer_line_quantity`: `quantity` is above zero.
- `ck_agent_transfer_line_serials`: the four serial columns are all empty or all filled, and when filled `quantity` equals the size of the range.

### Current stock

```mermaid
erDiagram
    publication_template ||..o{ serial_holding : "held as serials"
    custodian ||..o{ serial_holding : "holds"
    allocation |o--o{ serial_holding : "locks"
    recall |o--o{ serial_holding : "locks"
    temporary_declaration |o--o{ serial_holding : "marks issued"
    publication_template ||..o{ quantity_balance : "held as counts"
    custodian ||..o{ quantity_balance : "holds"
    retail_agent |o--o{ serial_holding : "keeps or sold"
    publication_template ||..o{ agent_quantity_balance : "held by agents"
    custodian ||--o{ agent_quantity_balance : "handed out"
    retail_agent ||--o{ agent_quantity_balance : "keeps"
    packaging_unit ||..o{ quantity_balance : "measures"

    serial_holding {
        bigint id PK
        bigint template_id
        bigint custodian_id
        bigint seq_from
        bigint seq_to
        text serial_from
        text serial_to
        text status
        bigint locked_by_allocation_id FK
        bigint locked_by_recall_id FK
        bigint temporary_declaration_id FK
        bigint retail_agent_id FK
    }

    quantity_balance {
        bigint template_id PK
        bigint custodian_id PK
        bigint management_unit_id
        integer available_quantity
        integer in_transit_quantity
        integer issued_quantity
    }

    agent_quantity_balance {
        bigint template_id PK
        bigint custodian_id PK, FK
        bigint retail_agent_id PK, FK
        integer held_quantity
    }
```

Only the `CustodyStock` class (`QLAC.Server/Modules/Custody/Stock/`) changes these three tables. It does so in the same save as the voucher, so stock and vouchers stay in step.

#### serial_holding

Who holds which serials now, for serialized templates. One row is a continuous range with one holder and one status, not a single certificate.

| Column | Type | Null | Key | Description |
|---|---|---|---|---|
| `id` | bigint | no | PK | Surrogate key. Not stable: ranges are split and merged as stock moves. |
| `template_id` | bigint | no | ref → [`publication_template`](#publication_template) | Template of the serials. |
| `custodian_id` | bigint | no | ref → [`custodian`](#custodian) | Unit that has custody. |
| `seq_from` | bigint | no |  | First serial as a number. |
| `seq_to` | bigint | no |  | Last serial as a number. |
| `serial_from` | text | no |  | First serial as printed. |
| `serial_to` | text | no |  | Last serial as printed. |
| `status` | text | no |  | `AVAILABLE`, `WITH_AGENT`, `IN_TRANSIT` or `ISSUED`. |
| `locked_by_allocation_id` | bigint | yes | FK → [`allocation`](#allocation) | Allocation holding this range in transit. |
| `locked_by_recall_id` | bigint | yes | FK → [`recall`](#recall) | Recall holding this range in transit. |
| `temporary_declaration_id` | bigint | yes | FK → [`temporary_declaration`](#temporary_declaration) | Declaration that marked this range as issued. |
| `retail_agent_id` | bigint | yes | FK → [`retail_agent`](#retail_agent) | Agent who keeps this range, or who sold it. |

**Checks**

- `ck_serial_holding_range`: `seq_from <= seq_to`.
- `ck_serial_holding_status`: `AVAILABLE` has no voucher and no agent; `WITH_AGENT` has an agent and no voucher; `IN_TRANSIT` has exactly one allocation or recall; `ISSUED` has a temporary declaration, and an agent if one sold it.

**Rules**

- Taking part of a range splits the row. Available ranges that touch, with the same template and holder, are merged again.
- A serial should be in only one row. The code keeps this true; the database has no constraint for it.
- The table has no history. To see how a serial got to its holder, look at the voucher lines.

#### quantity_balance

How much each unit holds of each quantity-tracked template. One row per template and unit.

| Column | Type | Null | Key | Description |
|---|---|---|---|---|
| `template_id` | bigint | no | PK, ref → [`publication_template`](#publication_template) | Template counted. |
| `custodian_id` | bigint | no | PK, ref → [`custodian`](#custodian) | Unit that has custody. |
| `management_unit_id` | bigint | no | ref → [`packaging_unit`](#packaging_unit) | Unit of all three counts, copied from the template. |
| `available_quantity` | integer | no |  | Free to allocate, return or declare. |
| `in_transit_quantity` | integer | no |  | Set aside by an unconfirmed allocation or recall. Still counted under the giver. |
| `issued_quantity` | integer | no |  | Declared as issued by an active temporary declaration. |

**Checks**

- `ck_quantity_balance_non_negative`: no count goes below zero.

The stock in a unit's custody is the sum of the three counts, plus what its agents hold in [`agent_quantity_balance`](#agent_quantity_balance). Only `available_quantity` can be used.

#### agent_quantity_balance

How much of a unit's quantity-tracked stock each agent holds unsold. One row per template, unit and agent. The unit of measure is that of the matching `quantity_balance` row.

| Column | Type | Null | Key | Description |
|---|---|---|---|---|
| `template_id` | bigint | no | PK, ref → [`publication_template`](#publication_template) | Template counted. |
| `custodian_id` | bigint | no | PK, FK → [`custodian`](#custodian) | Unit that handed the stock out. |
| `retail_agent_id` | bigint | no | PK, FK → [`retail_agent`](#retail_agent) | Agent who holds it. |
| `held_quantity` | integer | no |  | Handed out, not yet sold or returned. |

**Checks**

- `ck_agent_quantity_balance_non_negative`: the count does not go below zero.

### Voucher numbers

#### voucher_code_counter

The last number given to each kind of voucher in each year. The server takes the next number while saving a voucher, so two people never get the same code and a refused voucher leaves no gap. Codes look like `PN250001`: prefix, two-digit year, number.

| Column | Type | Null | Key | Description |
|---|---|---|---|---|
| `prefix` | text | no | PK | `PN` receipt, `CP` allocation, `DN` request, `TH` recall, `GDL` agent transfer. |
| `year` | integer | no | PK | Year in Vietnam time. |
| `last_number` | integer | no |  | Last number given. |

## Identity tables

Who holds a role is stored in [Keycloak](#keycloak-tables). These tables store what the role may do. See [ROLE_MATRIX.md](../ROLE_MATRIX.md).

### access_role

A role that administrators edit. The migration adds `catalog_editor` and `custody_operator`. `admin` is fixed in code and never stored here.

| Column | Type | Null | Key | Description |
|---|---|---|---|---|
| `id` | bigint | no | PK | Surrogate key. |
| `name` | text | no | UK | Role code, the same as the Keycloak realm role. Cannot be changed. |
| `label` | text | no |  | Name shown on screen. |
| `version` | integer | no |  | Goes up by one with each save, so a save based on an older version is refused. |

**Checks**

- `ck_access_role_not_admin`: `name` is not `admin`.

### access_role_permission

A permission a role holds. The codes are fixed in `Permissions` in the code; unknown codes are ignored.

| Column | Type | Null | Key | Description |
|---|---|---|---|---|
| `role_id` | bigint | no | PK, FK → [`access_role`](#access_role) | Role. Deleting it deletes this row. |
| `permission` | text | no | PK | Permission code, such as `stock.receive`. |
| `reach` | text | no |  | Units it covers, counted from the units of the user: `OWN`, `BELOW` (own and below) or `ALL`. |

**Checks**

- `ck_access_role_permission_reach`: `reach` is one of the three values, and not `OWN` for `stock.view`.

### access_change

The history of role changes. Rows are never changed or deleted.

| Column | Type | Null | Key | Description |
|---|---|---|---|---|
| `id` | bigint | no | PK | Surrogate key. |
| `kind` | text | no |  | `ROLE_CREATED`, `ROLE_UPDATED`, `ROLE_DELETED` or `USER_ROLES_SET`. |
| `subject` | text | no |  | Role code, or username for `USER_ROLES_SET`. |
| `changed_by` | text | no |  | Username of the administrator. |
| `changed_at` | timestamptz | no |  | Time of the change. |
| `label_before`, `label_after` | text | yes |  | Role name before and after. Empty for `USER_ROLES_SET`. |
| `entries_before`, `entries_after` | text[] | no |  | Permissions of the role before and after, as `code:reach`, or role codes of the user for `USER_ROLES_SET`. |

**Checks**

- `ck_access_change_kind`: `kind` is one of the four values.

## How stock moves through the tables

The "available", "in transit" and "issued" states are a `status` in `serial_holding` and a separate column in `quantity_balance`. Stock with an agent is `WITH_AGENT` in `serial_holding` and a row in `agent_quantity_balance`.

| Event | Voucher | Effect on stock |
|---|---|---|
| Stock received | new `stock_receipt` | Added to the receiver as available |
| Request made or closed | `allocation_request` | None |
| Allocation created | new `allocation`, `PENDING_CONFIRMATION` | Giver: available to in transit |
| Allocation adjusted | new `allocation_adjustment` | Old lines go back to available, new lines go in transit |
| Allocation confirmed | `allocation` becomes `CONFIRMED` | Leaves the giver, becomes available at the receiver |
| Recall requested, cancelled or rejected | `recall` | None |
| Recall returned | new `recall_return`, recall `RETURNED` | Subordinate: available to in transit |
| Return sent back | recall goes back to `REQUESTED` | Subordinate: in transit to available |
| Return confirmed | recall becomes `CONFIRMED` | Leaves the subordinate, becomes available at the superior |
| Sale declared | new `temporary_declaration` | Holder: available, or with the agent who sold it, to issued |
| Declaration cancelled | declaration becomes `CANCELLED` | Holder: issued back to available, or to the agent |
| Handed to an agent | new `agent_transfer`, `TO_AGENT` | Unit: available to with agent |
| Taken back from an agent | new `agent_transfer`, `FROM_AGENT` | Unit: with agent to available |

**Example.** Unit 1 receives serials 1 to 1000 and allocates 1 to 250 to unit 2.

| Step | Rows in `serial_holding` |
|---|---|
| Received | unit 1, 1–1000, `AVAILABLE` |
| Allocation created | unit 1, 1–250, `IN_TRANSIT`, locked by the allocation<br>unit 1, 251–1000, `AVAILABLE` |
| Unit 2 confirms | unit 2, 1–250, `AVAILABLE`<br>unit 1, 251–1000, `AVAILABLE` |

## Rules the database does not enforce

These rules depend on the code, so a script that writes to the database directly can break them.

| Rule | Where it matters |
|---|---|
| Every column marked `ref` points to an existing row | All voucher lines, the stock tables, `stock_receipt`, `allocation`, `allocation_adjustment`, `publication_template.owner_unit_id` |
| A serial is in only one stock row | `serial_holding` |
| Print batches of a template do not overlap | `print_batch` |
| A print batch with received stock is not edited or deleted | `print_batch` |
| Two active templates do not share a serial schema | `certificate_template_detail` |
| `ownership_scope` and `print_batch.status` hold known values | `publication_template`, `print_batch` |
| Vouchers follow the custodian tree | `allocation`, `allocation_request`, `recall`, `temporary_declaration`, `agent_transfer` |
| Stock counts match the vouchers | `serial_holding`, `quantity_balance`, `agent_quantity_balance` |

## Indexes

Primary key indexes are left out.

| Table | Index | Columns | Kind |
|---|---|---|---|
| `access_role` | `IX_access_role_name` | name | unique |
| `agency_contract` | `IX_agency_contract_contract_number` | contract_number | unique |
| `agency_contract` | `IX_agency_contract_retail_agent_id` | retail_agent_id | index |
| `agent_quantity_balance` | `IX_agent_quantity_balance_custodian_id` | custodian_id | index |
| `agent_quantity_balance` | `IX_agent_quantity_balance_retail_agent_id` | retail_agent_id | index |
| `agent_transfer` | `IX_agent_transfer_code` | code | unique |
| `agent_transfer` | `IX_agent_transfer_custodian_id` | custodian_id | index |
| `agent_transfer` | `IX_agent_transfer_retail_agent_id` | retail_agent_id | index |
| `agent_transfer_line` | `IX_agent_transfer_line_agent_transfer_id` | agent_transfer_id | index |
| `allocation` | `IX_allocation_allocation_request_id` | allocation_request_id | unique |
| `allocation` | `IX_allocation_code` | code | unique |
| `allocation_adjustment` | `IX_allocation_adjustment_allocation_id` | allocation_id | index |
| `allocation_adjustment_line` | `IX_allocation_adjustment_line_allocation_adjustment_id` | allocation_adjustment_id | index |
| `allocation_line` | `IX_allocation_line_allocation_id` | allocation_id | index |
| `allocation_request` | `IX_allocation_request_code` | code | unique |
| `allocation_request` | `IX_allocation_request_requesting_custodian_id` | requesting_custodian_id | index |
| `allocation_request` | `IX_allocation_request_superior_custodian_id_status` | superior_custodian_id, status | index |
| `allocation_request_line` | `IX_allocation_request_line_allocation_request_id_template_id` | allocation_request_id, template_id | unique |
| `certificate_template_detail` | `IX_certificate_template_detail_serial_schema_id` | serial_schema_id | index |
| `custodian` | `IX_custodian_parent_id` | parent_id | index |
| `packaging_unit` | `IX_packaging_unit_name` | name | unique |
| `print_batch` | `IX_print_batch_printer_id` | printer_id | index |
| `print_batch` | `IX_print_batch_quantity_unit_id` | quantity_unit_id | index |
| `print_batch` | `IX_print_batch_template_id` | template_id | index |
| `printer` | `IX_printer_tax_code` | tax_code | unique |
| `publication_template` | `IX_publication_template_code_version` | code, version | unique |
| `publication_template` | `IX_publication_template_distribution_unit_id` | distribution_unit_id | index |
| `publication_template` | `IX_publication_template_management_unit_id` | management_unit_id | index |
| `publication_template` | `IX_publication_template_replaces_template_id` | replaces_template_id | unique |
| `publication_template_image` | `IX_publication_template_image_storage_key` | storage_key | unique |
| `publication_template_image` | `IX_publication_template_image_template_id_sort_order_id` | template_id, sort_order, id | index |
| `recall` | `IX_recall_code` | code | unique |
| `recall` | `IX_recall_subordinate_custodian_id_status` | subordinate_custodian_id, status | index |
| `recall` | `IX_recall_superior_custodian_id` | superior_custodian_id | index |
| `recall_line` | `IX_recall_line_recall_id_template_id` | recall_id, template_id | unique |
| `recall_return` | `IX_recall_return_recall_id` | recall_id | index |
| `recall_return_line` | `IX_recall_return_line_recall_return_id` | recall_return_id | index |
| `retail_agent` | `IX_retail_agent_code` | code | unique |
| `retail_agent` | `IX_retail_agent_managing_custodian_id` | managing_custodian_id | index |
| `serial_holding` | `IX_serial_holding_locked_by_allocation_id` | locked_by_allocation_id | index |
| `serial_holding` | `IX_serial_holding_locked_by_recall_id` | locked_by_recall_id | index |
| `serial_holding` | `IX_serial_holding_retail_agent_id` | retail_agent_id | index |
| `serial_holding` | `IX_serial_holding_template_id_custodian_id_status_seq_from` | template_id, custodian_id, status, seq_from | index |
| `serial_holding` | `IX_serial_holding_temporary_declaration_id` | temporary_declaration_id | index |
| `stock_receipt` | `IX_stock_receipt_code` | code | unique |
| `stock_receipt_line` | `IX_stock_receipt_line_stock_receipt_id` | stock_receipt_id | index |
| `stock_receipt_line` | `IX_stock_receipt_line_template_id_seq_from_seq_to` | template_id, seq_from, seq_to | index |
| `stock_receipt_line` | `ex_stock_receipt_line_serials` | template_id, int8range(seq_from, seq_to) where seq_from is set | exclusion (GiST) |
| `temporary_declaration` | `IX_temporary_declaration_declaring_custodian_id` | declaring_custodian_id | index |
| `temporary_declaration` | `IX_temporary_declaration_holder_custodian_id_status` | holder_custodian_id, status | index |
| `temporary_declaration` | `IX_temporary_declaration_retail_agent_id` | retail_agent_id | index |
| `temporary_declaration_line` | `IX_temporary_declaration_line_temporary_declaration_id` | temporary_declaration_id | index |

## Migrations and seed data

Each module has its own EF Core migrations, applied when the server starts: Catalog, then Custody, then Identity. All record them in the same `__EFMigrationsHistory` table.

| Column | Type | Null | Key | Description |
|---|---|---|---|---|
| `MigrationId` | varchar | no | PK | Migration name, starting with its timestamp. |
| `ProductVersion` | varchar | no |  | EF Core version that created the migration. |

| Migration | Module | What it did |
|---|---|---|
| `20261213030447_InitialCatalog` | Catalog | Created the six first Catalog tables |
| `20261216070255_AddPublicationTemplateImages` | Catalog | Added `publication_template_image` |
| `20261213032517_InitialCustody` | Custody | Created receipts, allocations and the two stock tables |
| `20261223022324_AddStockRowVersions` | Custody | Started using `xmin` as row version on the stock tables. No SQL change |
| `20261223022927_AddRecall` | Custody | Added `custodian` with its seven rows, and the four recall tables |
| `20261223110817_PreventDuplicateReceiptSerials` | Custody | Added the exclusion constraint on received serials |
| `20261224091627_AddAllocationAdjustment` | Custody | Added the two adjustment tables |
| `20261224102538_AddAllocationRequest` | Custody | Added the two request tables and `allocation.allocation_request_id` |
| `20261224173027_AddTemporaryDeclaration` | Custody | Added the two declaration tables and the issued state in stock |
| `20261225030326_AddRetailAgent` | Custody | Added the agent and contract tables |
| `20261226165159_AddAgentTransfer` | Custody | Added the two agent transfer tables, `agent_quantity_balance`, and `retail_agent_id` on declarations and serial stock |
| `20261226172210_RemoveSalesOfficerCustodian` | Custody | Removed unit 201, a sales officer, from `custodian`, unless a voucher, stock or agent still refers to it |
| `20261226192111_AddAccessRoles` | Identity | Added the three role tables, with the two roles that were fixed in code before |
| `20261226193825_AddPermissionReach` | Identity | Added `reach`: `BELOW` for `agents.manage`, `OWN` for the rest, as before |
| `20261227060832_AddPrinterStatus` | Catalog | Added `printer.status` (`ACTIVE` or `RETIRED`, default `ACTIVE`) for soft-retiring printers |
| `20261228155734_AddVoucherCodeCounter` | Custody | Added `voucher_code_counter` |

In development, or when `Seed:Enabled` is true, the server also loads `scripts/seed-catalog-refs.sql` (units, serial schemas and printers). If there are no templates yet, it adds sample templates and print batches.

## Keycloak tables

Keycloak stores accounts, roles and logins in its own tables. Version 26.8, the one QLAC uses, has 101 of them. These are the important ones for QLAC:

| Table | What it stores |
|---|---|
| `realm` | Each realm: `qlac`, plus Keycloak's built-in `master` |
| `user_entity` | User accounts: username, email, name, enabled or not |
| `user_attribute` | Extra user fields, including `custodian_id` and `allowed_custodian_ids` |
| `credential` | Password hashes and other login methods |
| `keycloak_role` | Roles, including `admin`, `catalog_editor` and `custody_operator` |
| `user_role_mapping` | Which user has which role |
| `composite_role` | Roles that include other roles |
| `client` | Apps that use Keycloak, such as `qlac-bff` and `qlac-admin-api` |
| `redirect_uris` | Allowed return addresses after login, per client |
| `client_scope` | Named sets of token data that clients can ask for |
| `protocol_mapper` | Rules for what goes into a token |
| `keycloak_group`, `user_group_membership` | Groups and their members |
| `offline_user_session`, `offline_client_session` | Saved login sessions |
| `event_entity`, `admin_event_entity` | Login and admin history, if event saving is turned on |

The other tables cover features such as authentication flows, identity providers, organizations and fine-grained permissions.

**Where they are.** In the AWS demo they are in a separate `keycloak` database on the same PostgreSQL server. In local development, Keycloak keeps its data in the `qlac-keycloak-data` Docker volume.

**How they relate to QLAC.** No foreign key links the two. QLAC stores only the username as text, in columns such as `recorded_by`. The `custodian_id` and `allowed_custodian_ids` attributes hold ids from the [`custodian`](#custodian) table, but nothing in the database checks them.

QLAC code should not read or change these tables directly, because a Keycloak upgrade can change them. It uses the Keycloak Admin API instead.

# Tài liệu cơ sở dữ liệu

Bản tiếng Anh: [en/DATABASE.md](../en/DATABASE.md)

Tài liệu này liệt kê mọi bảng trong cơ sở dữ liệu QLAC, ý nghĩa từng cột, và các quy tắc do cơ sở dữ liệu và mã nguồn kiểm soát. Nội dung mô tả schema sau migration `20261226193825_AddPermissionReach`, thêm phạm vi của từng quyền.

Thuật ngữ nghiệp vụ theo [GLOSSARY.md](../GLOSSARY.md). Các mã quy trình như AC01 lấy từ [TailieuDacTaModuleQLAC.md](../TailieuDacTaModuleQLAC.md).

- [Tổng quan](#tổng-quan)
- [Cách đọc tài liệu](#cách-đọc-tài-liệu)
- [Các bảng Catalog](#các-bảng-catalog)
- [Các bảng Custody](#các-bảng-custody)
- [Các bảng Identity](#các-bảng-identity)
- [Ấn chỉ luân chuyển qua các bảng như thế nào](#ấn-chỉ-luân-chuyển-qua-các-bảng-như-thế-nào)
- [Các quy tắc cơ sở dữ liệu không kiểm soát](#các-quy-tắc-cơ-sở-dữ-liệu-không-kiểm-soát)
- [Chỉ mục](#chỉ-mục)
- [Migration và dữ liệu khởi tạo](#migration-và-dữ-liệu-khởi-tạo)
- [Các bảng Keycloak](#các-bảng-keycloak)

## Tổng quan

QLAC dùng một cơ sở dữ liệu PostgreSQL tên là `Catalog`, mọi bảng nằm trong schema `public`. Có 29 bảng nghiệp vụ và một bảng lưu lịch sử migration. Các bảng thuộc ba module:

| Module | Số bảng | Lưu gì |
|---|---|---|
| Catalog | 7 | Các mẫu đã duyệt, ảnh mẫu, nhà in và lô in |
| Custody | 19 | Ai đang giữ ấn chỉ, mọi phiếu đã làm ấn chỉ luân chuyển, và đại lý cùng hợp đồng |
| Identity | 3 | Mỗi vai trò được làm gì, và ai đã thay đổi |

| Bảng | Module | Mỗi dòng là | Quy trình |
|---|---|---|---|
| [`packaging_unit`](#packaging_unit) | Catalog | một đơn vị tính, như quyển hoặc tờ | |
| [`printer`](#printer) | Catalog | một nhà in | |
| [`serial_schema`](#serial_schema) | Catalog | một quy cách seri | |
| [`publication_template`](#publication_template) | Catalog | một phiên bản của mẫu đã duyệt | |
| [`certificate_template_detail`](#certificate_template_detail) | Catalog | thông tin riêng của mẫu ấn chỉ | |
| [`publication_template_image`](#publication_template_image) | Catalog | một ảnh của mẫu | |
| [`print_batch`](#print_batch) | Catalog | một lô in | |
| [`custodian`](#custodian) | Custody | một đơn vị hoặc cá nhân có thể giữ ấn chỉ | |
| [`stock_receipt`](#stock_receipt) | Custody | một phiếu nhập kho | Nhập kho |
| [`stock_receipt_line`](#stock_receipt_line) | Custody | một dòng trên phiếu nhập kho | Nhập kho |
| [`allocation_request`](#allocation_request) | Custody | một đề nghị cấp ấn chỉ của cấp dưới | AC01 |
| [`allocation_request_line`](#allocation_request_line) | Custody | một mẫu trên đề nghị | AC01 |
| [`allocation`](#allocation) | Custody | một lần cấp phát xuống cấp dưới | AC01 |
| [`allocation_line`](#allocation_line) | Custody | một dòng trên phiếu cấp phát | AC01 |
| [`allocation_adjustment`](#allocation_adjustment) | Custody | một lần điều chỉnh phiếu cấp phát | AC01 |
| [`allocation_adjustment_line`](#allocation_adjustment_line) | Custody | một dòng trước khi điều chỉnh | AC01 |
| [`recall`](#recall) | Custody | một yêu cầu trả ấn chỉ lên cấp trên | AC03 |
| [`recall_line`](#recall_line) | Custody | một mẫu trên phiếu thu hồi | AC03 |
| [`recall_return`](#recall_return) | Custody | một lần trả theo phiếu thu hồi | AC03 |
| [`recall_return_line`](#recall_return_line) | Custody | một dòng ấn chỉ được trả | AC03 |
| [`temporary_declaration`](#temporary_declaration) | Custody | một báo cáo sớm rằng ấn chỉ đã bán | AC06 |
| [`temporary_declaration_line`](#temporary_declaration_line) | Custody | một dòng được báo là đã bán | AC06 |
| [`retail_agent`](#retail_agent) | Custody | một đại lý bán lẻ | AC01 |
| [`agency_contract`](#agency_contract) | Custody | một hợp đồng của đại lý | AC01 |
| [`agent_transfer`](#agent_transfer) | Custody | một lần giao cho đại lý hoặc nhận lại | Ấn chỉ giao đại lý |
| [`agent_transfer_line`](#agent_transfer_line) | Custody | một dòng trên phiếu giao đại lý | Ấn chỉ giao đại lý |
| [`serial_holding`](#serial_holding) | Custody | một dải seri đang được giữ | Tồn kho hiện tại |
| [`quantity_balance`](#quantity_balance) | Custody | số lượng đang giữ, với ấn chỉ không seri | Tồn kho hiện tại |
| [`agent_quantity_balance`](#agent_quantity_balance) | Custody | số lượng một đại lý đang giữ | Tồn kho hiện tại |
| [`voucher_code_counter`](#voucher_code_counter) | Custody | số cuối cùng đã dùng của mỗi loại phiếu | |
| [`access_role`](#access_role) | Identity | một vai trò do quản trị viên chỉnh sửa | |
| [`access_role_permission`](#access_role_permission) | Identity | một quyền của một vai trò | |
| [`access_change`](#access_change) | Identity | một lần thay đổi vai trò, hoặc thay đổi vai trò của người dùng | |
| [`__EFMigrationsHistory`](#migration-và-dữ-liệu-khởi-tạo) | tất cả | một migration đã chạy | |

Chưa có bảng cho phát hành lại (AC02), khai báo mất (AC04), kiểm kê (AC05) và quyết toán (AC07). Mượn ấn chỉ (AC08) cũng không có bảng riêng; tài liệu đặc tả mô tả việc mượn là một lần thu hồi rồi một lần cấp phát.

Không có bảng người dùng. Tài khoản và vai trò của từng người dùng nằm trong [Keycloak](#các-bảng-keycloak), còn các cột như `recorded_by` lưu tên đăng nhập dạng chữ. Tệp ảnh nằm trong kho lưu trữ tương thích S3; cơ sở dữ liệu chỉ giữ khóa của tệp.

### Sơ đồ toàn hệ thống

Sơ đồ này gồm mọi bảng nghiệp vụ và quan hệ giữa chúng. Danh sách cột nằm trong sơ đồ của từng phần. Để dễ đọc, sơ đồ bỏ qua liên kết từ các dòng phiếu và `quantity_balance` đến `packaging_unit`.

```mermaid
erDiagram
    publication_template |o--o| publication_template : "được thay bởi"
    packaging_unit ||--o{ publication_template : "là đơn vị phân phối"
    packaging_unit ||--o{ publication_template : "là đơn vị quản lý"
    publication_template ||--o| certificate_template_detail : "có thông tin ấn chỉ"
    serial_schema |o--o{ certificate_template_detail : "quy định seri"
    publication_template ||--o{ publication_template_image : "có ảnh"
    publication_template |o--o{ print_batch : "được in trong"
    printer ||--o{ print_batch : "in"
    packaging_unit ||--o{ print_batch : "là đơn vị tính"
    custodian |o..o{ publication_template : "sở hữu"
    custodian |o--o{ custodian : "quản lý"
    custodian ||..o{ stock_receipt : "nhập kho"
    stock_receipt ||--o{ stock_receipt_line : "gồm"
    print_batch |o..o{ stock_receipt_line : "là nguồn của"
    publication_template ||..o{ stock_receipt_line : "được nhập"
    custodian ||--o{ allocation_request : "đề nghị"
    custodian ||--o{ allocation_request : "trả lời"
    allocation_request ||--o{ allocation_request_line : "gồm"
    publication_template ||..o{ allocation_request_line : "được đề nghị"
    allocation_request |o--o| allocation : "được cấp bằng"
    custodian ||..o{ allocation : "cấp"
    custodian ||..o{ allocation : "nhận"
    allocation ||--o{ allocation_line : "gồm"
    publication_template ||..o{ allocation_line : "được cấp"
    allocation ||--o{ allocation_adjustment : "được điều chỉnh bởi"
    custodian ||..o{ allocation_adjustment : "từng là bên nhận"
    allocation_adjustment ||--o{ allocation_adjustment_line : "giữ dòng cũ"
    publication_template ||..o{ allocation_adjustment_line : "từng được cấp"
    custodian ||--o{ recall : "thu hồi"
    custodian ||--o{ recall : "phải trả"
    recall ||--o{ recall_line : "gồm"
    publication_template ||..o{ recall_line : "bị thu hồi"
    recall ||--o{ recall_return : "được trả bằng"
    recall_return ||--o{ recall_return_line : "gồm"
    publication_template ||..o{ recall_return_line : "được trả"
    custodian ||--o{ temporary_declaration : "đã bán"
    custodian ||--o{ temporary_declaration : "khai báo"
    temporary_declaration ||--o{ temporary_declaration_line : "gồm"
    publication_template ||..o{ temporary_declaration_line : "đã phát hành"
    custodian ||--o{ retail_agent : "quản lý"
    retail_agent ||--o{ agency_contract : "ký"
    custodian ||--o{ agent_transfer : "lập"
    retail_agent ||--o{ agent_transfer : "nhận hoặc trả"
    agent_transfer ||--o{ agent_transfer_line : "gồm"
    publication_template ||..o{ agent_transfer_line : "được giao nhận"
    retail_agent |o--o{ temporary_declaration : "đã bán"
    publication_template ||..o{ serial_holding : "tồn theo seri"
    custodian ||..o{ serial_holding : "giữ"
    allocation |o--o{ serial_holding : "khóa"
    recall |o--o{ serial_holding : "khóa"
    temporary_declaration |o--o{ serial_holding : "đánh dấu đã phát hành"
    publication_template ||..o{ quantity_balance : "tồn theo số lượng"
    custodian ||..o{ quantity_balance : "giữ"
    retail_agent |o--o{ serial_holding : "giữ hoặc đã bán"
    publication_template ||..o{ agent_quantity_balance : "đại lý đang giữ"
    custodian ||--o{ agent_quantity_balance : "đã giao"
    retail_agent ||--o{ agent_quantity_balance : "giữ"
```

## Cách đọc tài liệu

**Đường nối trong sơ đồ.** Đường liền là khóa ngoại trong cơ sở dữ liệu. Đường đứt là tham chiếu chỉ do mã nguồn kiểm tra. Ký hiệu ở mỗi đầu cho biết số lượng:

| Ký hiệu | Ý nghĩa |
|---|---|
| `\|\|` | đúng một |
| `\|o` hoặc `o\|` | không hoặc một |
| `o{` | không, một hoặc nhiều |

**Cột Khóa trong các bảng.**

| Ký hiệu | Ý nghĩa |
|---|---|
| PK | khóa chính, hoặc một phần của khóa chính |
| FK | khóa ngoại |
| UK | giá trị duy nhất |
| ref | trỏ đến bảng khác nhưng không có khóa ngoại |

**Vì sao một số liên kết không phải khóa ngoại.** Bảng Custody không bao giờ có khóa ngoại đến bảng Catalog. Mỗi module có EF Core context riêng, và Custody kiểm tra mẫu, đơn vị tính và lô in bằng cách gửi truy vấn sang Catalog. Một số cột Custody trỏ đến `custodian` cũng không có khóa ngoại. Tất cả các cột này được đánh dấu `ref`.

**Quy ước chung.**

- Tên cột viết theo snake_case. Mọi cột `id` có kiểu `bigint` và do cơ sở dữ liệu tự sinh, trừ bảng `custodian`.
- Cột `date` lưu ngày nghiệp vụ do người dùng nhập. Cột `timestamptz` lưu một thời điểm. Máy chủ tự ghi các cột này, trừ `temporary_declaration.issued_at` do người dùng nhập.
- Trạng thái được lưu dạng chữ. Phần lớn có ràng buộc check giới hạn giá trị.
- Xóa một phiếu sẽ xóa các dòng của phiếu (`ON DELETE CASCADE`). Các khóa ngoại còn lại chặn việc xóa (`RESTRICT`). API không có chức năng xóa phiếu.

**Số seri được lưu hai lần.** `serial_from` và `serial_to` giữ số seri như in trên giấy. `seq_from` và `seq_to` giữ cùng số seri đó ở dạng số, để so sánh, tách và đếm các dải. Với quy cách số 2 (`OTO-`, 6 chữ số, `/25`), `OTO-000251/25` có giá trị số là 251.

**Thay đổi đồng thời.** `serial_holding`, `quantity_balance`, `agent_quantity_balance`, `recall` và `temporary_declaration` dùng cột hệ thống `xmin` của PostgreSQL làm phiên bản dòng. Nếu hai người cùng sửa một dòng, lần lưu sau sẽ báo lỗi HTTP 409. Bảng PostgreSQL nào cũng có `xmin`, nên các danh sách cột không ghi cột này.

## Các bảng Catalog

```mermaid
erDiagram
    publication_template |o--o| publication_template : "được thay bởi"
    packaging_unit ||--o{ publication_template : "là đơn vị phân phối"
    packaging_unit ||--o{ publication_template : "là đơn vị quản lý"
    publication_template ||--o| certificate_template_detail : "có thông tin ấn chỉ"
    serial_schema |o--o{ certificate_template_detail : "quy định seri"
    publication_template ||--o{ publication_template_image : "có ảnh"
    publication_template |o--o{ print_batch : "được in trong"
    printer ||--o{ print_batch : "in"
    packaging_unit ||--o{ print_batch : "là đơn vị tính"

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

Mẫu ấn phẩm, ấn chỉ đã được duyệt để in. Đây là bảng trung tâm: mọi dòng tồn kho và dòng phiếu đều trỏ đến một mẫu. Phiên bản mới của mẫu là một dòng mới có cùng `code` và `version` cao hơn.

| Cột | Kiểu | Null | Khóa | Mô tả |
|---|---|---|---|---|
| `id` | bigint | không | PK | Khóa tự sinh. |
| `code` | text | không |  | Mã mẫu, ví dụ `67/2023M`. |
| `version` | integer | không |  | Phiên bản của mã mẫu, bắt đầu từ 1. |
| `name` | text | không |  | Tên đầy đủ của mẫu. |
| `item_kind` | text | không |  | `CERTIFICATE` (ấn chỉ) hoặc `PUBLICATION` (ấn phẩm). Hiện API chỉ tạo ấn chỉ. |
| `line_of_business` | text | có |  | Loại hình nghiệp vụ. |
| `insured_object` | text | có |  | Đối tượng bảo hiểm, ví dụ xe ô tô. |
| `insurance_product_ref` | bigint | có |  | Mã sản phẩm ở hệ thống khác. Không phải khóa ngoại. |
| `promulgation_decision` | text | có |  | Số quyết định ban hành mẫu. API bắt buộc nhập. |
| `approved_at` | date | có |  | Ngày duyệt mẫu. API bắt buộc nhập. |
| `approved_by` | text | có |  | Người duyệt mẫu. |
| `status` | text | không |  | `ACTIVE` (đang dùng) hoặc `RETIRED` (ngưng sử dụng). Mẫu đã ngưng sử dụng thì không sửa, in, nhập kho hay đề nghị cấp được. |
| `ownership_scope` | text | không |  | `HQ_SHARED` (đơn vị nào cũng có thể giữ) hoặc `BRANCH_LOCKED` (chỉ một đơn vị và các cấp dưới của đơn vị đó). |
| `owner_unit_id` | bigint | có | ref → [`custodian`](#custodian) | Đơn vị sở hữu mẫu. API bắt buộc nhập khi là `BRANCH_LOCKED`. |
| `replaces_template_id` | bigint | có | FK, UK → [`publication_template`](#publication_template) | Mẫu cũ được mẫu này thay thế. Duy nhất, nên mỗi mẫu chỉ có tối đa một mẫu thay thế. |
| `distribution_unit_id` | bigint | không | FK → [`packaging_unit`](#packaging_unit) | Đơn vị phân phối, dùng khi giao nhận, ví dụ quyển. |
| `management_unit_id` | bigint | không | FK → [`packaging_unit`](#packaging_unit) | Đơn vị quản lý, dùng khi đếm tồn kho, ví dụ tờ. |

**Ràng buộc check**

- `ck_template_kind`: `item_kind` là `PUBLICATION` hoặc `CERTIFICATE`.
- `ck_template_status`: `status` là `ACTIVE` hoặc `RETIRED`.

**Quy tắc**

- Cặp `code` và `version` là duy nhất.
- Mẫu không bao giờ bị xóa. Khi không dùng nữa, `status` được chuyển sang `RETIRED`.
- `ownership_scope` không có ràng buộc check. API chỉ chấp nhận hai giá trị trên.
- Không thể đổi cách theo dõi và quy cách seri khi mẫu đã có lô in hoặc đã nhập kho. Mã nguồn kiểm tra điều này.

### certificate_template_detail

Các thông tin chỉ ấn chỉ mới có. Bảng này mở rộng `publication_template` theo quan hệ một - một.

| Cột | Kiểu | Null | Khóa | Mô tả |
|---|---|---|---|---|
| `template_id` | bigint | không | PK, FK → [`publication_template`](#publication_template) | Mẫu mà dòng này bổ sung thông tin. Cũng là khóa chính, nên mỗi mẫu có tối đa một dòng. |
| `tracking_mode` | text | không |  | `SERIALIZED` (theo dõi từng số seri) hoặc `QUANTITY` (chỉ đếm số lượng). |
| `serial_schema_id` | bigint | có | FK → [`serial_schema`](#serial_schema) | Quy cách seri. Bắt buộc khi là `SERIALIZED`. |
| `ply_count` | integer | không |  | Số liên của một ấn chỉ. |
| `content_mode` | text | không |  | `WITH_CONTENT` (in sẵn nội dung) hoặc `BLANK` (không nội dung). |

**Ràng buộc check**

- `ck_certificate_content`: `content_mode` là `WITH_CONTENT` hoặc `BLANK`.
- `ck_certificate_tracking`: `SERIALIZED` phải có `serial_schema_id`; `QUANTITY` thì không cần.

**Quy tắc**

- `tracking_mode` quyết định tồn kho nằm ở đâu: `SERIALIZED` nằm trong [`serial_holding`](#serial_holding), `QUANTITY` nằm trong [`quantity_balance`](#quantity_balance).
- Hai mẫu đang dùng không được có chung quy cách seri. Mã nguồn kiểm tra điều này; cơ sở dữ liệu thì không.

### serial_schema

Quy cách của số seri. Một số seri gồm `prefix`, dãy chữ số, rồi `suffix`.

| Cột | Kiểu | Null | Khóa | Mô tả |
|---|---|---|---|---|
| `id` | bigint | không | PK | Khóa tự sinh. |
| `kind` | text | không |  | `EAN13`, `PLAIN` hoặc `PREFIXED`. Chỉ là nhãn: việc đọc số seri dựa vào ba cột bên dưới. |
| `prefix` | text | có |  | Phần chữ cố định trước dãy số, ví dụ `OTO-`. |
| `suffix` | text | có |  | Phần chữ cố định sau dãy số, ví dụ `/25`. |
| `sequence_length` | integer | không |  | Số chữ số, thêm số 0 ở đầu cho đủ. Mã nguồn chấp nhận từ 1 đến 18. |
| `barcode_type` | text | có |  | `EAN13`, hoặc null nếu không có mã vạch. |
| `has_voluntary_serial` | boolean | không |  | Tờ ấn chỉ có thêm số seri thứ hai cho phần bảo hiểm tự nguyện hay không. |
| `voluntary_prefix` | text | có |  | Tiền tố của số seri thứ hai. Chỉ lưu để tham khảo; phần tồn kho chưa dùng đến. |

**Ràng buộc check**

- `ck_serial_kind`: `kind` là một trong ba giá trị trên.

Bảy quy cách có sẵn:

| id | kind | Ví dụ |
|---|---|---|
| 1 | PLAIN | `250000001` |
| 2 | PREFIXED | `OTO-000001/25` |
| 3 | PLAIN | `000001` |
| 4 | PREFIXED | `000001/IE 15` |
| 5 | EAN13 | `8934081000001` |
| 6 | PREFIXED | `AC-00001` |
| 7 | PREFIXED | `BM-00001` |

### packaging_unit

Danh mục đơn vị đóng gói. Dữ liệu có sẵn gồm `Quyển`, `Tập`, `Tờ`, `Thùng` và `Thẻ`.

| Cột | Kiểu | Null | Khóa | Mô tả |
|---|---|---|---|---|
| `id` | bigint | không | PK | Khóa tự sinh. |
| `name` | text | không | UK | Tên đơn vị tính, ví dụ `Quyển` hoặc `Tờ`. Duy nhất. |

Bảng không lưu tỷ lệ quy đổi, nên cơ sở dữ liệu không biết một quyển có bao nhiêu tờ. Với ấn chỉ quản lý theo seri, tỷ lệ của một dòng là `serial_count / quantity`. Ấn chỉ quản lý theo số lượng luôn được nhập theo đơn vị quản lý.

### publication_template_image

Ảnh của mẫu. Tệp ảnh nằm trong kho lưu trữ; dòng này mô tả tệp đó.

| Cột | Kiểu | Null | Khóa | Mô tả |
|---|---|---|---|---|
| `id` | bigint | không | PK | Khóa tự sinh. |
| `template_id` | bigint | không | FK → [`publication_template`](#publication_template) | Mẫu trong ảnh. |
| `kind` | text | không |  | `FRONT` (mặt trước), `BACK` (mặt sau), `PLY` (theo liên) hoặc `SPECIMEN` (mẫu đối chiếu). |
| `ply_number` | integer | có |  | Ảnh chụp liên thứ mấy. Chỉ có với `PLY`. |
| `caption` | text | có |  | Chú thích, không bắt buộc. |
| `storage_key` | text | không | UK | Khóa của tệp trong S3, dạng `templates/{template_id}/{guid}.{ext}`. Duy nhất. API không trả về cột này. |
| `file_name` | text | không |  | Tên tệp gốc. |
| `content_type` | text | không |  | `image/png`, `image/jpeg` hoặc `image/webp`, xác định từ nội dung tệp. |
| `byte_size` | bigint | không |  | Kích thước tệp. API giới hạn 5 MB. |
| `sha256_hash` | text | không |  | Mã băm SHA-256 của tệp, dạng hex chữ thường. |
| `sort_order` | integer | không |  | Thứ tự hiển thị. Mặc định: mặt trước 10, mặt sau 20, liên 100 + số liên, mẫu đối chiếu 200. |
| `uploaded_at` | timestamptz | không |  | Thời điểm tải lên. |

**Ràng buộc check**

- `ck_template_image_kind`: `kind` là một trong bốn giá trị trên.
- `ck_template_image_ply`: `ply_number` là số dương với `PLY` và null với các loại khác.
- `ck_template_image_size`: `byte_size` lớn hơn 0.

**Quy tắc**

- Mỗi mẫu có tối đa một ảnh mặt trước, một ảnh mặt sau và một ảnh cho mỗi liên. Mã nguồn kiểm tra điều này; ảnh mẫu đối chiếu không giới hạn.
- Không thể thêm hoặc xóa ảnh sau khi mẫu đã ngưng sử dụng hoặc đã in.

### printer

Nhà in.

| Cột | Kiểu | Null | Khóa | Mô tả |
|---|---|---|---|---|
| `id` | bigint | không | PK | Khóa tự sinh. |
| `name` | text | không |  | Tên công ty. |
| `tax_code` | text | không | UK | Mã số thuế. Duy nhất, nên không thể nhập một công ty hai lần. |
| `address` | text | có |  | Địa chỉ. |
| `business_line` | text | có |  | Lĩnh vực in của công ty. |
| `status` | text | không |  | `ACTIVE` hoặc `RETIRED`. Kiểm tra bởi `ck_printer_status`, mặc định `ACTIVE`. |

### print_batch

Một lô in (lần in). Bảng ghi nhận đã in gì và chi phí bao nhiêu. Lô in không làm tăng tồn kho; việc đó do [phiếu nhập kho](#stock_receipt) thực hiện.

| Cột | Kiểu | Null | Khóa | Mô tả |
|---|---|---|---|---|
| `id` | bigint | không | PK | Khóa tự sinh. |
| `template_id` | bigint | có | FK → [`publication_template`](#publication_template) | Mẫu được in. Có thể null. |
| `printer_id` | bigint | không | FK → [`printer`](#printer) | Nhà in thực hiện. |
| `printed_on` | date | không |  | Ngày in. |
| `quantity` | integer | không |  | Số lượng in, tính theo `quantity_unit_id`. |
| `quantity_unit_id` | bigint | không | FK → [`packaging_unit`](#packaging_unit) | Đơn vị tính của `quantity` và `unit_cost`. |
| `unit_cost` | numeric(19,4) | không |  | Đơn giá in. |
| `currency` | text | không |  | Mã tiền tệ gồm ba chữ cái, ví dụ `VND`. |
| `serial_from` | text | có |  | Số seri đầu của lô. API bắt buộc nhập với mẫu quản lý theo seri. |
| `serial_to` | text | có |  | Số seri cuối của lô. |
| `status` | text | không |  | Hiện luôn là `COMPLETED`. Không có ràng buộc check. |

**Quy tắc**

- Dải seri của các lô in cùng một mẫu không được trùng nhau. Mã nguồn kiểm tra điều này; cơ sở dữ liệu không có ràng buộc.
- Lô in mới không được dùng mẫu đã ngưng sử dụng.
- Lô in chưa nhập, nhập một phần hay đã nhập đủ được tính từ các phiếu nhập kho, không lưu trong bảng.
- Khi đã có dòng nhập kho trỏ đến lô in, không thể sửa hoặc xóa lô đó. Mã nguồn kiểm tra điều này và khóa dòng của lô in, nên phiếu nhập kho được lưu cùng lúc cũng được tính đến.

## Các bảng Custody

Phần lớn các bảng Custody thuộc hai loại:

- **Phiếu** ghi lại những gì đã xảy ra: nhập kho, đề nghị, cấp phát, thu hồi, giao đại lý và khai báo. Phiếu được giữ lại làm lịch sử.
- **Tồn kho hiện tại** nằm trong `serial_holding`, `quantity_balance` và `agent_quantity_balance`. Ba bảng này cho biết ai đang giữ gì, và được ghi lại mỗi khi ấn chỉ luân chuyển.

### Tổ chức

```mermaid
erDiagram
    custodian |o--o{ custodian : "quản lý"

    custodian {
        bigint id PK
        bigint parent_id FK
    }
```

#### custodian

Đơn vị hoặc cá nhân có thể nắm giữ ấn chỉ. `parent_id` tạo thành cây tổ chức, và cây này quyết định ai được cấp phát cho ai, thu hồi từ ai và khai báo thay cho ai.

| Cột | Kiểu | Null | Khóa | Mô tả |
|---|---|---|---|---|
| `id` | bigint | không | PK | Mã đơn vị. Được gán sẵn, không tự sinh. |
| `parent_id` | bigint | có | FK → [`custodian`](#custodian) | Cấp trên trực tiếp. Chỉ null ở gốc là Tổng Công ty. |

Bảng không có cột tên. Tên được khai báo cố định trong `frontend/src/reference-data.ts`. Các dòng được tạo bởi migration, và không có API để thêm hoặc sửa:

| id | parent_id | Tên trên giao diện |
|---|---|---|
| 1 | | Tổng Công ty (Trụ sở chính) |
| 2 | 1 | Bảo Minh An Giang |
| 3 | 1 | Bảo Minh Bình Dương |
| 4 | 1 | Bảo Minh Vũng Tàu |
| 101 | 2 | Phòng Khai thác 01 (An Giang) |
| 102 | 3 | Phòng Khai thác 02 (Bình Dương) |

### Nhập kho

```mermaid
erDiagram
    custodian ||..o{ stock_receipt : "nhập kho"
    stock_receipt ||--o{ stock_receipt_line : "gồm"
    print_batch |o..o{ stock_receipt_line : "là nguồn của"
    publication_template ||..o{ stock_receipt_line : "được nhập"
    packaging_unit ||..o{ stock_receipt_line : "là đơn vị tính"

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

Phiếu nhập kho. Đây là cách duy nhất để đưa ấn chỉ mới vào hệ thống.

| Cột | Kiểu | Null | Khóa | Mô tả |
|---|---|---|---|---|
| `id` | bigint | không | PK | Khóa tự sinh. |
| `code` | text | không | UK | Mã phiếu, ví dụ `PN250001`. Duy nhất. Hệ thống tự tạo, xem [`voucher_code_counter`](#voucher_code_counter). |
| `receiving_custodian_id` | bigint | không | ref → [`custodian`](#custodian) | Đơn vị nhập kho. |
| `received_on` | date | không |  | Ngày nhập. |
| `recorded_by` | text | không |  | Tên đăng nhập của người ghi nhận phiếu. |
| `attachment_ref` | text | có |  | Tham chiếu đến chứng từ đính kèm. |

#### stock_receipt_line

Một dòng trên phiếu nhập kho. Một phiếu có thể có nhiều mẫu.

| Cột | Kiểu | Null | Khóa | Mô tả |
|---|---|---|---|---|
| `id` | bigint | không | PK | Khóa tự sinh. |
| `stock_receipt_id` | bigint | không | FK → [`stock_receipt`](#stock_receipt) | Phiếu nhập kho chứa dòng này. |
| `print_batch_id` | bigint | có | ref → [`print_batch`](#print_batch) | Lô in của số ấn chỉ này. Bắt buộc với phiếu nhập mới; các dòng cũ có thể để trống. |
| `template_id` | bigint | không | ref → [`publication_template`](#publication_template) | Mẫu được nhập. |
| `quantity` | integer | không |  | Số lượng tính theo `packaging_unit_id`. |
| `packaging_unit_id` | bigint | không | ref → [`packaging_unit`](#packaging_unit) | Đơn vị tính của `quantity`. Với ấn chỉ quản lý theo số lượng, phải là đơn vị quản lý của mẫu. |
| `serial_count` | integer | có |  | Số seri trong dải. Phải là bội số của `quantity`, ví dụ 10 quyển, mỗi quyển 25 tờ, là 250. |
| `seq_from` | bigint | có |  | Số seri đầu ở dạng số, không gồm tiền tố và hậu tố. Null nếu quản lý theo số lượng. |
| `seq_to` | bigint | có |  | Số seri cuối ở dạng số. Null nếu quản lý theo số lượng. |
| `serial_from` | text | có |  | Số seri đầu như in trên giấy, ví dụ `OTO-000001/25`. |
| `serial_to` | text | có |  | Số seri cuối như in trên giấy. |
| `unit_price` | numeric(19,4) | không |  | Đơn giá. Thành tiền không được lưu. |

**Ràng buộc check**

- `ck_stock_receipt_line_quantity`: `quantity` lớn hơn 0.
- `ck_stock_receipt_line_serials`: bốn cột seri và `serial_count` cùng để trống hoặc cùng có giá trị. Khi có giá trị, `seq_from <= seq_to` và `serial_count` bằng số seri trong dải.

**Quy tắc**

- Ràng buộc loại trừ `ex_stock_receipt_line_serials` ngăn việc nhập kho hai lần cùng một số seri của một mẫu, kể cả khi hai người nhập cùng lúc. Ràng buộc này cần extension `btree_gist`.
- Dải seri nhập phải nằm trong dải của lô. Với ấn chỉ quản lý theo số lượng, tổng số đã nhập từ một lô không được vượt quá số đã in.
- Ấn chỉ khóa theo đơn vị (`BRANCH_LOCKED`) chỉ được nhập kho tại đơn vị sở hữu.

### Cấp phát (AC01)

```mermaid
erDiagram
    custodian ||--o{ allocation_request : "đề nghị"
    custodian ||--o{ allocation_request : "trả lời"
    allocation_request ||--o{ allocation_request_line : "gồm"
    allocation_request |o--o| allocation : "được cấp bằng"
    custodian ||..o{ allocation : "cấp"
    custodian ||..o{ allocation : "nhận"
    allocation ||--o{ allocation_line : "gồm"
    allocation ||--o{ allocation_adjustment : "được điều chỉnh bởi"
    custodian ||..o{ allocation_adjustment : "từng là bên nhận"
    allocation_adjustment ||--o{ allocation_adjustment_line : "giữ dòng cũ"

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

Mọi bảng dòng ở trên còn trỏ đến `publication_template`. `allocation_line` và `allocation_adjustment_line` cũng trỏ đến `packaging_unit`.

#### allocation_request

Bảng đề nghị cấp ấn chỉ của cấp dưới. Đề nghị không giữ trước ấn chỉ nào.

| Cột | Kiểu | Null | Khóa | Mô tả |
|---|---|---|---|---|
| `id` | bigint | không | PK | Khóa tự sinh. |
| `code` | text | không | UK | Mã đề nghị, ví dụ `DN250001`. Duy nhất. Hệ thống tự tạo. |
| `requesting_custodian_id` | bigint | không | FK → [`custodian`](#custodian) | Đơn vị đề nghị cấp. |
| `superior_custodian_id` | bigint | không | FK → [`custodian`](#custodian) | Đơn vị phải trả lời. Lấy từ cấp trên của đơn vị đề nghị tại thời điểm gửi. |
| `receiving_agent_code` | text | có |  | Mã đại lý sẽ nhận ấn chỉ. Nhập tự do. |
| `requested_on` | date | không |  | Ngày đề nghị. |
| `note` | text | có |  | Ghi chú, không bắt buộc. |
| `status` | text | không |  | `REQUESTED` (đã đề nghị), `ALLOCATED` (đã cấp), `REJECTED` (từ chối) hoặc `WITHDRAWN` (đã rút). |
| `requested_by` | text | không |  | Tên đăng nhập của người đề nghị. |
| `requested_at` | timestamptz | không |  | Thời điểm ghi nhận. |
| `closed_by` | text | có |  | Tên đăng nhập của người cấp, từ chối hoặc rút đề nghị. |
| `closed_at` | timestamptz | có |  | Thời điểm đóng đề nghị. |
| `close_reason` | text | có |  | Lý do từ chối hoặc rút. Null khi đã cấp. |

**Ràng buộc check**

- `ck_allocation_request_status`: `status` là một trong bốn giá trị trên.

```mermaid
stateDiagram-v2
    [*] --> REQUESTED : cấp dưới đề nghị
    REQUESTED --> ALLOCATED : cấp trên lập phiếu cấp phát
    REQUESTED --> REJECTED : cấp trên từ chối
    REQUESTED --> WITHDRAWN : cấp dưới rút đề nghị
    ALLOCATED --> [*]
    REJECTED --> [*]
    WITHDRAWN --> [*]
```

#### allocation_request_line

| Cột | Kiểu | Null | Khóa | Mô tả |
|---|---|---|---|---|
| `id` | bigint | không | PK | Khóa tự sinh. |
| `allocation_request_id` | bigint | không | FK → [`allocation_request`](#allocation_request) | Đề nghị chứa dòng này. |
| `template_id` | bigint | không | ref → [`publication_template`](#publication_template) | Mẫu được đề nghị. |
| `quantity` | integer | không |  | Số lượng tối đa được cấp: tính theo số seri với mẫu quản lý theo seri, theo đơn vị quản lý với các mẫu còn lại. |

**Ràng buộc check**

- `ck_allocation_request_line_quantity`: `quantity` lớn hơn 0.

Mỗi mẫu chỉ xuất hiện một lần trên một đề nghị.

#### allocation

Phiếu cấp phát ấn chỉ từ cấp trên xuống cấp dưới trực tiếp. Ấn chỉ bị khóa khi lập phiếu và chuyển sang đơn vị nhận khi đơn vị đó xác nhận.

| Cột | Kiểu | Null | Khóa | Mô tả |
|---|---|---|---|---|
| `id` | bigint | không | PK | Khóa tự sinh. |
| `code` | text | không | UK | Mã phiếu, ví dụ `CP250001`. Duy nhất. Hệ thống tự tạo. |
| `from_custodian_id` | bigint | không | ref → [`custodian`](#custodian) | Đơn vị cấp. Phải là cấp trên trực tiếp của đơn vị nhận. |
| `to_custodian_id` | bigint | không | ref → [`custodian`](#custodian) | Đơn vị nhận. |
| `receiving_agent_code` | text | có |  | Mã đại lý sẽ nhận ấn chỉ. Nhập tự do. |
| `allocated_on` | date | không |  | Ngày cấp phát. |
| `status` | text | không |  | `PENDING_CONFIRMATION` (chờ xác nhận) hoặc `CONFIRMED` (đã xác nhận). |
| `recorded_by` | text | không |  | Tên đăng nhập của người lập phiếu. |
| `confirmed_by` | text | có |  | Tên đăng nhập của người xác nhận nhận. |
| `confirmed_at` | timestamptz | có |  | Thời điểm xác nhận nhận. |
| `allocation_request_id` | bigint | có | FK, UK → [`allocation_request`](#allocation_request) | Đề nghị mà phiếu này trả lời. Null khi cấp trên chủ động cấp. Duy nhất, nên mỗi đề nghị chỉ có một phiếu cấp phát. |

**Ràng buộc check**

- `ck_allocation_custodians`: đơn vị cấp và đơn vị nhận phải khác nhau.
- `ck_allocation_status`: `status` là một trong hai giá trị trên.

**Quy tắc**

- Khi trả lời một đề nghị, đơn vị cấp và đơn vị nhận phải khớp với đề nghị, và không mẫu nào được vượt số lượng đề nghị.
- Ấn chỉ khóa theo đơn vị chỉ được cấp cho đơn vị sở hữu và các cấp dưới của đơn vị đó.
- Sau khi xác nhận, phiếu không sửa được nữa. Muốn lấy lại ấn chỉ thì dùng phiếu [thu hồi](#recall).

#### allocation_line

| Cột | Kiểu | Null | Khóa | Mô tả |
|---|---|---|---|---|
| `id` | bigint | không | PK | Khóa tự sinh. |
| `allocation_id` | bigint | không | FK → [`allocation`](#allocation) | Phiếu cấp phát chứa dòng này. |
| `template_id` | bigint | không | ref → [`publication_template`](#publication_template) | Mẫu được cấp. |
| `quantity` | integer | không |  | Số lượng tính theo `packaging_unit_id`. |
| `packaging_unit_id` | bigint | không | ref → [`packaging_unit`](#packaging_unit) | Đơn vị tính của `quantity`. Với ấn chỉ quản lý theo số lượng, phải là đơn vị quản lý của mẫu. |
| `serial_count` | integer | có |  | Số seri trong dải. |
| `seq_from` | bigint | có |  | Số seri đầu ở dạng số, không gồm tiền tố và hậu tố. Null nếu quản lý theo số lượng. |
| `seq_to` | bigint | có |  | Số seri cuối ở dạng số. Null nếu quản lý theo số lượng. |
| `serial_from` | text | có |  | Số seri đầu như in trên giấy, ví dụ `OTO-000001/25`. |
| `serial_to` | text | có |  | Số seri cuối như in trên giấy. |

**Ràng buộc check**

- `ck_allocation_line_quantity`: `quantity` lớn hơn 0.
- `ck_allocation_line_serials`: bốn cột seri và `serial_count` cùng để trống hoặc cùng có giá trị. Khi có giá trị, `seq_from <= seq_to` và `serial_count` bằng số seri trong dải.

Khi phiếu cấp phát được điều chỉnh, các dòng của phiếu được thay mới. Các dòng cũ được chép sang `allocation_adjustment_line`.

#### allocation_adjustment

Một lần điều chỉnh phiếu cấp phát chưa xác nhận. Dòng `allocation` luôn giữ bản mới nhất, còn mỗi lần điều chỉnh giữ bản ngay trước đó.

| Cột | Kiểu | Null | Khóa | Mô tả |
|---|---|---|---|---|
| `id` | bigint | không | PK | Khóa tự sinh. |
| `allocation_id` | bigint | không | FK → [`allocation`](#allocation) | Phiếu cấp phát được điều chỉnh. |
| `reason` | text | không |  | Lý do điều chỉnh. |
| `adjusted_by` | text | không |  | Tên đăng nhập của người điều chỉnh. |
| `adjusted_at` | timestamptz | không |  | Thời điểm điều chỉnh. |
| `previous_to_custodian_id` | bigint | không | ref → [`custodian`](#custodian) | Đơn vị nhận trước khi điều chỉnh. |
| `previous_receiving_agent_code` | text | có |  | Mã đại lý trước khi điều chỉnh. |

Phiếu cấp phát trả lời một đề nghị thì không được đổi đơn vị nhận.

#### allocation_adjustment_line

Các dòng trước khi điều chỉnh. Bảng chỉ giữ số seri như in trên giấy, không giữ dạng số, vì các dòng này chỉ để xem lại.

| Cột | Kiểu | Null | Khóa | Mô tả |
|---|---|---|---|---|
| `id` | bigint | không | PK | Khóa tự sinh. |
| `allocation_adjustment_id` | bigint | không | FK → [`allocation_adjustment`](#allocation_adjustment) | Lần điều chỉnh chứa dòng này. |
| `template_id` | bigint | không | ref → [`publication_template`](#publication_template) | Mẫu trên dòng cũ. |
| `quantity` | integer | không |  | Số lượng cũ. |
| `packaging_unit_id` | bigint | không | ref → [`packaging_unit`](#packaging_unit) | Đơn vị tính cũ. |
| `serial_from` | text | có |  | Số seri đầu cũ, như in trên giấy. |
| `serial_to` | text | có |  | Số seri cuối cũ, như in trên giấy. |

### Thu hồi (AC03)

```mermaid
erDiagram
    custodian ||--o{ recall : "thu hồi"
    custodian ||--o{ recall : "phải trả"
    recall ||--o{ recall_line : "gồm"
    publication_template ||..o{ recall_line : "bị thu hồi"
    recall ||--o{ recall_return : "được trả bằng"
    recall_return ||--o{ recall_return_line : "gồm"
    publication_template ||..o{ recall_return_line : "được trả"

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

Phiếu thu hồi: cấp trên yêu cầu cấp dưới trực tiếp trả lại ấn chỉ. Lập phiếu không khóa ấn chỉ nào; ấn chỉ chỉ bị khóa khi cấp dưới ghi nhận việc trả.

| Cột | Kiểu | Null | Khóa | Mô tả |
|---|---|---|---|---|
| `id` | bigint | không | PK | Khóa tự sinh. |
| `code` | text | không | UK | Mã phiếu, ví dụ `TH250001`. Duy nhất. Hệ thống tự tạo. |
| `superior_custodian_id` | bigint | không | FK → [`custodian`](#custodian) | Đơn vị yêu cầu thu hồi. |
| `subordinate_custodian_id` | bigint | không | FK → [`custodian`](#custodian) | Đơn vị phải trả lại. Phải là cấp dưới trực tiếp. |
| `requested_on` | date | không |  | Ngày yêu cầu. |
| `due_on` | date | có |  | Hạn trả. API từ chối ngày trước `requested_on`. |
| `reason` | text | không |  | Lý do thu hồi. |
| `status` | text | không |  | `REQUESTED` (đã yêu cầu), `RETURNED` (đã trả), `CONFIRMED` (đã xác nhận), `CANCELLED` (đã hủy) hoặc `REJECTED` (từ chối). |
| `requested_by` | text | không |  | Tên đăng nhập của người lập phiếu. |
| `requested_at` | timestamptz | không |  | Thời điểm ghi nhận. |
| `closed_by` | text | có |  | Tên đăng nhập của người xác nhận, hủy hoặc từ chối. |
| `closed_at` | timestamptz | có |  | Thời điểm đóng phiếu. |
| `close_reason` | text | có |  | Lý do hủy hoặc từ chối. Null khi đã xác nhận. |

**Ràng buộc check**

- `ck_recall_status`: `status` là một trong năm giá trị trên.

```mermaid
stateDiagram-v2
    [*] --> REQUESTED : cấp trên yêu cầu
    REQUESTED --> RETURNED : cấp dưới trả ấn chỉ
    RETURNED --> REQUESTED : cấp trên trả lại
    RETURNED --> CONFIRMED : cấp trên xác nhận
    REQUESTED --> CANCELLED : cấp trên hủy
    REQUESTED --> REJECTED : cấp dưới từ chối
    CONFIRMED --> [*]
    CANCELLED --> [*]
    REJECTED --> [*]
```

#### recall_line

Những gì được yêu cầu trả, tính theo số lượng. Cấp dưới tự chọn số seri.

| Cột | Kiểu | Null | Khóa | Mô tả |
|---|---|---|---|---|
| `id` | bigint | không | PK | Khóa tự sinh. |
| `recall_id` | bigint | không | FK → [`recall`](#recall) | Phiếu thu hồi chứa dòng này. |
| `template_id` | bigint | không | ref → [`publication_template`](#publication_template) | Mẫu cần thu hồi. |
| `quantity` | integer | không |  | Số lượng phải trả: tính theo số seri với mẫu quản lý theo seri, theo đơn vị quản lý với các mẫu còn lại. |

**Ràng buộc check**

- `ck_recall_line_quantity`: `quantity` lớn hơn 0.

Mỗi mẫu chỉ xuất hiện một lần trên một phiếu thu hồi. Số lượng không được vượt quá số khả dụng của cấp dưới, sau khi trừ phần các phiếu thu hồi khác đang yêu cầu.

#### recall_return

Một lần trả theo phiếu thu hồi. Nếu cấp trên trả lại, dòng này được giữ nguyên và các cột `sent_back_*` được điền; lần trả tiếp theo là một dòng mới. Dòng mới nhất là lần trả hiện tại.

| Cột | Kiểu | Null | Khóa | Mô tả |
|---|---|---|---|---|
| `id` | bigint | không | PK | Khóa tự sinh. |
| `recall_id` | bigint | không | FK → [`recall`](#recall) | Phiếu thu hồi được trả lời. |
| `returned_on` | date | không |  | Ngày trả. |
| `schedule_ref` | text | có |  | Tham chiếu đến bảng kê giấy gửi kèm. |
| `shortfall_reason` | text | có |  | Lý do trả thiếu. Null khi trả đủ. |
| `returned_by` | text | không |  | Tên đăng nhập của người trả. |
| `returned_at` | timestamptz | không |  | Thời điểm ghi nhận. |
| `sent_back_by` | text | có |  | Tên đăng nhập của người ở cấp trên đã trả lại lần này. |
| `sent_back_at` | timestamptz | có |  | Thời điểm trả lại. |
| `sent_back_reason` | text | có |  | Lý do trả lại. |

#### recall_return_line

Những gì thực sự được trả. Một mẫu có thể có nhiều dòng, ví dụ hai dải seri rời nhau.

| Cột | Kiểu | Null | Khóa | Mô tả |
|---|---|---|---|---|
| `id` | bigint | không | PK | Khóa tự sinh. |
| `recall_return_id` | bigint | không | FK → [`recall_return`](#recall_return) | Lần trả chứa dòng này. |
| `template_id` | bigint | không | ref → [`publication_template`](#publication_template) | Mẫu được trả. |
| `quantity` | integer | không |  | Số lượng trả. Với ấn chỉ có seri, bằng số tờ trong dải. |
| `seq_from` | bigint | có |  | Số seri đầu ở dạng số, không gồm tiền tố và hậu tố. Null nếu quản lý theo số lượng. |
| `seq_to` | bigint | có |  | Số seri cuối ở dạng số. Null nếu quản lý theo số lượng. |
| `serial_from` | text | có |  | Số seri đầu như in trên giấy, ví dụ `OTO-000001/25`. |
| `serial_to` | text | có |  | Số seri cuối như in trên giấy. |

**Ràng buộc check**

- `ck_recall_return_line_quantity`: `quantity` lớn hơn 0.
- `ck_recall_return_line_serials`: bốn cột seri cùng để trống hoặc cùng có giá trị. Khi có giá trị, `quantity` bằng số seri trong dải.

### Khai báo phát sinh tạm thời (AC06)

```mermaid
erDiagram
    custodian ||--o{ temporary_declaration : "đã bán"
    custodian ||--o{ temporary_declaration : "khai báo"
    temporary_declaration ||--o{ temporary_declaration_line : "gồm"
    publication_template ||..o{ temporary_declaration_line : "đã phát hành"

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

Báo cáo sớm rằng ấn chỉ đã bán, do một cấp trên của người bán ghi nhận. Khai báo này không dùng để quyết toán doanh thu hay hoa hồng. Ấn chỉ vẫn thuộc đơn vị giữ nhưng không còn khả dụng.

| Cột | Kiểu | Null | Khóa | Mô tả |
|---|---|---|---|---|
| `id` | bigint | không | PK | Khóa tự sinh. |
| `holder_custodian_id` | bigint | không | FK → [`custodian`](#custodian) | Đơn vị đang giữ và đã bán ấn chỉ. |
| `declaring_custodian_id` | bigint | không | FK → [`custodian`](#custodian) | Đơn vị ghi nhận việc bán. Là đơn vị giữ hoặc cấp trên của đơn vị đó, có thể cách nhiều cấp. |
| `retail_agent_id` | bigint | có | FK → [`retail_agent`](#retail_agent) | Đại lý đã bán ấn chỉ. Null nếu đơn vị tự bán. |
| `issued_at` | timestamptz | không |  | Thời điểm phát hành ấn chỉ. |
| `source` | text | không |  | Nguồn thông tin: `PHONE` (điện thoại), `FAX` hoặc `QUICK_REPORT` (báo cáo nhanh). |
| `status` | text | không |  | `RECORDED` (đã ghi nhận) hoặc `CANCELLED` (đã hủy). |
| `recorded_by` | text | không |  | Tên đăng nhập của người ghi nhận. |
| `recorded_at` | timestamptz | không |  | Thời điểm ghi nhận. |
| `cancelled_by` | text | có |  | Tên đăng nhập của người hủy. |
| `cancelled_at` | timestamptz | có |  | Thời điểm hủy. |
| `cancel_reason` | text | có |  | Lý do hủy. |

**Ràng buộc check**

- `ck_temporary_declaration_source`: `source` là một trong ba giá trị trên.
- `ck_temporary_declaration_status`: `status` là một trong hai giá trị trên.

Chỉ đơn vị đã ghi nhận khai báo mới được hủy. Khi hủy, ấn chỉ trở lại khả dụng, hoặc trở về đại lý đã bán.

#### temporary_declaration_line

| Cột | Kiểu | Null | Khóa | Mô tả |
|---|---|---|---|---|
| `id` | bigint | không | PK | Khóa tự sinh. |
| `temporary_declaration_id` | bigint | không | FK → [`temporary_declaration`](#temporary_declaration) | Khai báo chứa dòng này. |
| `template_id` | bigint | không | ref → [`publication_template`](#publication_template) | Mẫu đã phát hành. |
| `quantity` | integer | không |  | Số lượng đã phát hành. Với ấn chỉ có seri, bằng số tờ trong dải. |
| `seq_from` | bigint | có |  | Số seri đầu ở dạng số, không gồm tiền tố và hậu tố. Null nếu quản lý theo số lượng. |
| `seq_to` | bigint | có |  | Số seri cuối ở dạng số. Null nếu quản lý theo số lượng. |
| `serial_from` | text | có |  | Số seri đầu như in trên giấy, ví dụ `OTO-000001/25`. |
| `serial_to` | text | có |  | Số seri cuối như in trên giấy. |

**Ràng buộc check**

- `ck_temporary_declaration_line_quantity`: `quantity` lớn hơn 0.
- `ck_temporary_declaration_line_serials`: bốn cột seri cùng để trống hoặc cùng có giá trị. Khi có giá trị, `quantity` bằng số seri trong dải.

### Đại lý và hợp đồng (AC01)

```mermaid
erDiagram
    custodian ||--o{ retail_agent : "quản lý"
    retail_agent ||--o{ agency_contract : "ký"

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

Một đại lý bán lẻ. Trước khi cấp ấn chỉ cho đại lý mới, cấp trên tra cứu tại đây xem đại lý đã có hợp đồng chưa. Kết quả tra cứu chỉ để tham khảo, không chặn việc cấp phát, nhưng đơn vị không thể giao ấn chỉ cho đại lý qua [`agent_transfer`](#agent_transfer) khi đại lý không có hợp đồng còn hiệu lực. Đại lý đang giữ ấn chỉ không chuyển được sang đơn vị khác. Phiếu cấp phát vẫn lưu `receiving_agent_code` dạng chữ tự do, không liên kết đến bảng này.

| Cột | Kiểu | Null | Khóa | Mô tả |
|---|---|---|---|---|
| `id` | bigint | không | PK | Khóa tự sinh. |
| `code` | text | không | UK | Mã đại lý, lưu bằng chữ hoa. Không sửa được. |
| `name` | text | không |  | Tên đại lý. |
| `managing_custodian_id` | bigint | không | FK → [`custodian`](#custodian) | Đơn vị quản lý đại lý. |
| `recorded_by` | text | không |  | Tên đăng nhập của người thêm đại lý. |
| `recorded_at` | timestamptz | không |  | Thời điểm thêm. |

#### agency_contract

Một hợp đồng của đại lý. Trạng thái không được lưu mà tính từ các ngày và ngày hiện tại theo giờ Việt Nam: `TERMINATED` (đã chấm dứt) kể từ `terminated_on`, `EXPIRED` (hết hạn) sau `ends_on`, `UPCOMING` (chưa hiệu lực) trước `starts_on`, còn lại là `ACTIVE` (còn hiệu lực).

| Cột | Kiểu | Null | Khóa | Mô tả |
|---|---|---|---|---|
| `id` | bigint | không | PK | Khóa tự sinh. |
| `retail_agent_id` | bigint | không | FK → [`retail_agent`](#retail_agent) | Đại lý ký hợp đồng. |
| `contract_number` | text | không | UK | Số hợp đồng. |
| `starts_on` | date | không |  | Ngày bắt đầu hiệu lực. |
| `ends_on` | date | có |  | Ngày cuối cùng còn hiệu lực. Null nếu không thời hạn. |
| `recorded_by` | text | không |  | Tên đăng nhập của người nhập. |
| `recorded_at` | timestamptz | không |  | Thời điểm nhập. |
| `terminated_on` | date | có |  | Ngày chấm dứt trước hạn. |
| `terminated_by` | text | có |  | Tên đăng nhập của người chấm dứt. |
| `termination_reason` | text | có |  | Lý do chấm dứt. |

**Ràng buộc check**

- `ck_agency_contract_dates`: `ends_on` để trống hoặc không trước `starts_on`.
- `ck_agency_contract_termination`: ba cột chấm dứt cùng để trống hoặc cùng có giá trị.

### Ấn chỉ giao đại lý

```mermaid
erDiagram
    custodian ||--o{ agent_transfer : "lập"
    retail_agent ||--o{ agent_transfer : "nhận hoặc trả"
    agent_transfer ||--o{ agent_transfer_line : "gồm"
    publication_template ||..o{ agent_transfer_line : "được giao nhận"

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

Ấn chỉ một đơn vị giao cho đại lý của mình, hoặc nhận lại từ đại lý. Đại lý không đăng nhập hệ thống, nên đơn vị ghi nhận cả hai chiều và phiếu có hiệu lực ngay. Ấn chỉ vẫn thuộc đơn vị giữ.

| Cột | Kiểu | Null | Khóa | Mô tả |
|---|---|---|---|---|
| `id` | bigint | không | PK | Khóa tự sinh. |
| `code` | text | không | UK | Mã phiếu, ví dụ `GDL250001`. Duy nhất. Hệ thống tự tạo. |
| `direction` | text | không |  | `TO_AGENT` (giao cho đại lý) hoặc `FROM_AGENT` (nhận lại từ đại lý). |
| `custodian_id` | bigint | không | FK → [`custodian`](#custodian) | Đơn vị có ấn chỉ được giao hoặc nhận lại. |
| `retail_agent_id` | bigint | không | FK → [`retail_agent`](#retail_agent) | Đại lý nhận hoặc trả. |
| `transferred_on` | date | không |  | Ngày giao nhận. |
| `note` | text | có |  | Ghi chú. |
| `recorded_by` | text | không |  | Tên đăng nhập của người ghi nhận. |
| `recorded_at` | timestamptz | không |  | Thời điểm ghi nhận. |

**Ràng buộc check**

- `ck_agent_transfer_direction`: `direction` là một trong hai giá trị trên.

Mã nguồn chỉ cho phép `TO_AGENT` khi đơn vị quản lý đại lý và đại lý có hợp đồng còn hiệu lực vào `transferred_on`. `FROM_AGENT` không cần hợp đồng, và mẫu có thể đã ngừng dùng.

#### agent_transfer_line

| Cột | Kiểu | Null | Khóa | Mô tả |
|---|---|---|---|---|
| `id` | bigint | không | PK | Khóa tự sinh. |
| `agent_transfer_id` | bigint | không | FK → [`agent_transfer`](#agent_transfer) | Phiếu chứa dòng này. |
| `template_id` | bigint | không | ref → [`publication_template`](#publication_template) | Mẫu được giao nhận. |
| `quantity` | integer | không |  | Số lượng. Với ấn chỉ có seri, bằng số tờ trong dải. |
| `seq_from` | bigint | có |  | Số seri đầu ở dạng số. Null nếu quản lý theo số lượng. |
| `seq_to` | bigint | có |  | Số seri cuối ở dạng số. Null nếu quản lý theo số lượng. |
| `serial_from` | text | có |  | Số seri đầu như in trên giấy. |
| `serial_to` | text | có |  | Số seri cuối như in trên giấy. |

**Ràng buộc check**

- `ck_agent_transfer_line_quantity`: `quantity` lớn hơn 0.
- `ck_agent_transfer_line_serials`: bốn cột seri cùng để trống hoặc cùng có giá trị. Khi có giá trị, `quantity` bằng số seri trong dải.

### Tồn kho hiện tại

```mermaid
erDiagram
    publication_template ||..o{ serial_holding : "tồn theo seri"
    custodian ||..o{ serial_holding : "giữ"
    allocation |o--o{ serial_holding : "khóa"
    recall |o--o{ serial_holding : "khóa"
    temporary_declaration |o--o{ serial_holding : "đánh dấu đã phát hành"
    publication_template ||..o{ quantity_balance : "tồn theo số lượng"
    custodian ||..o{ quantity_balance : "giữ"
    retail_agent |o--o{ serial_holding : "giữ hoặc đã bán"
    publication_template ||..o{ agent_quantity_balance : "đại lý đang giữ"
    custodian ||--o{ agent_quantity_balance : "đã giao"
    retail_agent ||--o{ agent_quantity_balance : "giữ"
    packaging_unit ||..o{ quantity_balance : "là đơn vị tính"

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

Chỉ lớp `CustodyStock` (`QLAC.Server/Modules/Custody/Stock/`) thay đổi ba bảng này. Tồn kho và phiếu được lưu trong cùng một lần, nên luôn khớp nhau.

#### serial_holding

Ai đang giữ những số seri nào, với các mẫu quản lý theo seri. Mỗi dòng là một dải liên tục có một đơn vị giữ và một trạng thái, không phải một ấn chỉ riêng lẻ.

| Cột | Kiểu | Null | Khóa | Mô tả |
|---|---|---|---|---|
| `id` | bigint | không | PK | Khóa tự sinh. Không cố định: các dải được tách và gộp khi ấn chỉ luân chuyển. |
| `template_id` | bigint | không | ref → [`publication_template`](#publication_template) | Mẫu của dải seri. |
| `custodian_id` | bigint | không | ref → [`custodian`](#custodian) | Đơn vị đang giữ. |
| `seq_from` | bigint | không |  | Số seri đầu ở dạng số. |
| `seq_to` | bigint | không |  | Số seri cuối ở dạng số. |
| `serial_from` | text | không |  | Số seri đầu như in trên giấy. |
| `serial_to` | text | không |  | Số seri cuối như in trên giấy. |
| `status` | text | không |  | `AVAILABLE` (khả dụng), `WITH_AGENT` (đại lý đang giữ), `IN_TRANSIT` (đang giao nhận) hoặc `ISSUED` (đã phát hành). |
| `locked_by_allocation_id` | bigint | có | FK → [`allocation`](#allocation) | Phiếu cấp phát đang khóa dải này. |
| `locked_by_recall_id` | bigint | có | FK → [`recall`](#recall) | Phiếu thu hồi đang khóa dải này. |
| `temporary_declaration_id` | bigint | có | FK → [`temporary_declaration`](#temporary_declaration) | Khai báo đã đánh dấu dải này là đã phát hành. |
| `retail_agent_id` | bigint | có | FK → [`retail_agent`](#retail_agent) | Đại lý đang giữ hoặc đã bán dải này. |

**Ràng buộc check**

- `ck_serial_holding_range`: `seq_from <= seq_to`.
- `ck_serial_holding_status`: `AVAILABLE` không gắn với phiếu hay đại lý nào; `WITH_AGENT` gắn với một đại lý và không gắn với phiếu nào; `IN_TRANSIT` gắn với đúng một phiếu cấp phát hoặc thu hồi; `ISSUED` gắn với một khai báo tạm thời, và với đại lý nếu đại lý đã bán.

**Quy tắc**

- Lấy một phần của dải sẽ tách dòng đó ra. Các dải khả dụng liền nhau, cùng mẫu và cùng đơn vị giữ, sẽ được gộp lại.
- Mỗi số seri chỉ được nằm trong một dòng. Mã nguồn bảo đảm điều này; cơ sở dữ liệu không có ràng buộc.
- Bảng không lưu lịch sử. Muốn biết một số seri đến tay đơn vị giữ bằng cách nào, hãy xem các dòng phiếu.

#### quantity_balance

Mỗi đơn vị đang giữ bao nhiêu của từng mẫu quản lý theo số lượng. Mỗi cặp mẫu và đơn vị có một dòng.

| Cột | Kiểu | Null | Khóa | Mô tả |
|---|---|---|---|---|
| `template_id` | bigint | không | PK, ref → [`publication_template`](#publication_template) | Mẫu được đếm. |
| `custodian_id` | bigint | không | PK, ref → [`custodian`](#custodian) | Đơn vị đang giữ. |
| `management_unit_id` | bigint | không | ref → [`packaging_unit`](#packaging_unit) | Đơn vị tính của cả ba số lượng, lấy từ mẫu. |
| `available_quantity` | integer | không |  | Số khả dụng: có thể cấp phát, trả lại hoặc khai báo. |
| `in_transit_quantity` | integer | không |  | Số đang bị khóa bởi phiếu cấp phát hoặc thu hồi chưa xác nhận. Vẫn tính cho đơn vị giao. |
| `issued_quantity` | integer | không |  | Số đã khai báo phát hành bằng khai báo tạm thời còn hiệu lực. |

**Ràng buộc check**

- `ck_quantity_balance_non_negative`: không số lượng nào âm.

Tổng số ấn chỉ một đơn vị đang giữ là tổng của ba số lượng, cộng với số đại lý đang giữ trong [`agent_quantity_balance`](#agent_quantity_balance). Chỉ `available_quantity` là dùng được.

#### agent_quantity_balance

Mỗi đại lý đang giữ bao nhiêu ấn chỉ chưa bán của một đơn vị, với các mẫu quản lý theo số lượng. Mỗi bộ mẫu, đơn vị và đại lý có một dòng. Đơn vị tính theo dòng `quantity_balance` tương ứng.

| Cột | Kiểu | Null | Khóa | Mô tả |
|---|---|---|---|---|
| `template_id` | bigint | không | PK, ref → [`publication_template`](#publication_template) | Mẫu được đếm. |
| `custodian_id` | bigint | không | PK, FK → [`custodian`](#custodian) | Đơn vị đã giao ấn chỉ. |
| `retail_agent_id` | bigint | không | PK, FK → [`retail_agent`](#retail_agent) | Đại lý đang giữ. |
| `held_quantity` | integer | không |  | Số đã giao, chưa bán và chưa trả lại. |

**Ràng buộc check**

- `ck_agent_quantity_balance_non_negative`: số lượng không âm.

### Số phiếu

#### voucher_code_counter

Số cuối cùng đã cấp cho mỗi loại phiếu trong từng năm. Hệ thống lấy số tiếp theo ngay khi lưu phiếu, nên hai người không bao giờ nhận cùng một mã và phiếu bị từ chối không làm nhảy số. Mã có dạng `PN250001`: tiền tố, hai số cuối của năm, số thứ tự.

| Cột | Kiểu | Null | Khóa | Mô tả |
|---|---|---|---|---|
| `prefix` | text | không | PK | `PN` nhập kho, `CP` cấp phát, `DN` đề nghị, `TH` thu hồi, `GDL` giao đại lý. |
| `year` | integer | không | PK | Năm theo giờ Việt Nam. |
| `last_number` | integer | không |  | Số cuối cùng đã cấp. |

## Các bảng Identity

Người dùng nào giữ vai trò nào được lưu trong [Keycloak](#các-bảng-keycloak). Các bảng này lưu vai trò đó được làm gì. Xem [ROLE_MATRIX.md](../ROLE_MATRIX.md).

### access_role

Một vai trò do quản trị viên chỉnh sửa. Migration thêm sẵn `catalog_editor` và `custody_operator`. `admin` cố định trong mã nguồn và không bao giờ có ở đây.

| Cột | Kiểu | Null | Khóa | Mô tả |
|---|---|---|---|---|
| `id` | bigint | không | PK | Khóa thay thế. |
| `name` | text | không | UK | Mã vai trò, trùng với realm role trong Keycloak. Không đổi được. |
| `label` | text | không |  | Tên hiển thị trên màn hình. |
| `version` | integer | không |  | Tăng một sau mỗi lần lưu; lần lưu dựa trên phiên bản cũ bị từ chối. |

**Ràng buộc check**

- `ck_access_role_not_admin`: `name` khác `admin`.

### access_role_permission

Một quyền của một vai trò. Các mã quyền cố định trong `Permissions` ở mã nguồn; mã lạ bị bỏ qua.

| Cột | Kiểu | Null | Khóa | Mô tả |
|---|---|---|---|---|
| `role_id` | bigint | không | PK, FK → [`access_role`](#access_role) | Vai trò. Xóa vai trò thì xóa dòng này. |
| `permission` | text | không | PK | Mã quyền, ví dụ `stock.receive`. |
| `reach` | text | không |  | Các đơn vị được áp dụng, tính từ đơn vị của người dùng: `OWN` (đơn vị mình), `BELOW` (đơn vị mình và cấp dưới) hoặc `ALL` (tất cả). |

**Ràng buộc check**

- `ck_access_role_permission_reach`: `reach` là một trong ba giá trị trên, và không phải `OWN` với `stock.view`.

### access_change

Lịch sử thay đổi vai trò. Các dòng không bao giờ bị sửa hay xóa.

| Cột | Kiểu | Null | Khóa | Mô tả |
|---|---|---|---|---|
| `id` | bigint | không | PK | Khóa thay thế. |
| `kind` | text | không |  | `ROLE_CREATED`, `ROLE_UPDATED`, `ROLE_DELETED` hoặc `USER_ROLES_SET`. |
| `subject` | text | không |  | Mã vai trò, hoặc tên đăng nhập với `USER_ROLES_SET`. |
| `changed_by` | text | không |  | Tên đăng nhập của quản trị viên. |
| `changed_at` | timestamptz | không |  | Thời điểm thay đổi. |
| `label_before`, `label_after` | text | có |  | Tên vai trò trước và sau. Trống với `USER_ROLES_SET`. |
| `entries_before`, `entries_after` | text[] | không |  | Các quyền của vai trò trước và sau, dạng `mã:phạm vi`, hoặc các mã vai trò của người dùng với `USER_ROLES_SET`. |

**Ràng buộc check**

- `ck_access_change_kind`: `kind` là một trong bốn giá trị trên.

## Ấn chỉ luân chuyển qua các bảng như thế nào

Ba trạng thái khả dụng, đang giao nhận và đã phát hành là giá trị `status` trong `serial_holding`, và là ba cột riêng trong `quantity_balance`. Ấn chỉ đại lý đang giữ có `status` là `WITH_AGENT` trong `serial_holding`, hoặc nằm trong `agent_quantity_balance`.

| Sự kiện | Phiếu | Ảnh hưởng đến tồn kho |
|---|---|---|
| Nhập kho | thêm `stock_receipt` | Cộng vào số khả dụng của đơn vị nhập |
| Gửi hoặc đóng đề nghị | `allocation_request` | Không |
| Lập phiếu cấp phát | thêm `allocation`, `PENDING_CONFIRMATION` | Đơn vị cấp: khả dụng sang đang giao nhận |
| Điều chỉnh cấp phát | thêm `allocation_adjustment` | Các dòng cũ trở lại khả dụng, các dòng mới sang đang giao nhận |
| Xác nhận nhận | `allocation` thành `CONFIRMED` | Rời đơn vị cấp, thành khả dụng tại đơn vị nhận |
| Yêu cầu, hủy hoặc từ chối thu hồi | `recall` | Không |
| Trả ấn chỉ thu hồi | thêm `recall_return`, `recall` thành `RETURNED` | Cấp dưới: khả dụng sang đang giao nhận |
| Cấp trên trả lại | `recall` về `REQUESTED` | Cấp dưới: đang giao nhận về khả dụng |
| Cấp trên xác nhận nhận lại | `recall` thành `CONFIRMED` | Rời cấp dưới, thành khả dụng tại cấp trên |
| Khai báo đã bán | thêm `temporary_declaration` | Đơn vị giữ: khả dụng (hoặc đại lý đang giữ) sang đã phát hành |
| Hủy khai báo | `temporary_declaration` thành `CANCELLED` | Đơn vị giữ: đã phát hành về khả dụng (hoặc về đại lý) |
| Giao cho đại lý | thêm `agent_transfer`, `TO_AGENT` | Đơn vị: khả dụng sang đại lý đang giữ |
| Nhận lại từ đại lý | thêm `agent_transfer`, `FROM_AGENT` | Đơn vị: đại lý đang giữ về khả dụng |

**Ví dụ.** Đơn vị 1 nhập kho seri 1 đến 1000 và cấp seri 1 đến 250 cho đơn vị 2.

| Bước | Các dòng trong `serial_holding` |
|---|---|
| Nhập kho | đơn vị 1, 1–1000, `AVAILABLE` |
| Lập phiếu cấp phát | đơn vị 1, 1–250, `IN_TRANSIT`, bị khóa bởi phiếu cấp phát<br>đơn vị 1, 251–1000, `AVAILABLE` |
| Đơn vị 2 xác nhận | đơn vị 2, 1–250, `AVAILABLE`<br>đơn vị 1, 251–1000, `AVAILABLE` |

## Các quy tắc cơ sở dữ liệu không kiểm soát

Các quy tắc sau chỉ do mã nguồn bảo đảm, nên một script ghi thẳng vào cơ sở dữ liệu có thể phá vỡ chúng.

| Quy tắc | Áp dụng cho |
|---|---|
| Mọi cột đánh dấu `ref` trỏ đến một dòng có thật | Mọi dòng phiếu, các bảng tồn kho, `stock_receipt`, `allocation`, `allocation_adjustment`, `publication_template.owner_unit_id` |
| Mỗi số seri chỉ nằm trong một dòng tồn kho | `serial_holding` |
| Các lô in của một mẫu không trùng dải seri | `print_batch` |
| Lô in đã có ấn chỉ nhập kho không bị sửa hoặc xóa | `print_batch` |
| Hai mẫu đang dùng không chung quy cách seri | `certificate_template_detail` |
| `ownership_scope` và `print_batch.status` chỉ có giá trị hợp lệ | `publication_template`, `print_batch` |
| Phiếu tuân theo cây tổ chức | `allocation`, `allocation_request`, `recall`, `temporary_declaration`, `agent_transfer` |
| Tồn kho khớp với các phiếu | `serial_holding`, `quantity_balance`, `agent_quantity_balance` |

## Chỉ mục

Bảng này không liệt kê chỉ mục của khóa chính.

| Bảng | Chỉ mục | Cột | Loại |
|---|---|---|---|
| `access_role` | `IX_access_role_name` | name | duy nhất |
| `agency_contract` | `IX_agency_contract_contract_number` | contract_number | duy nhất |
| `agency_contract` | `IX_agency_contract_retail_agent_id` | retail_agent_id | thường |
| `agent_quantity_balance` | `IX_agent_quantity_balance_custodian_id` | custodian_id | thường |
| `agent_quantity_balance` | `IX_agent_quantity_balance_retail_agent_id` | retail_agent_id | thường |
| `agent_transfer` | `IX_agent_transfer_code` | code | duy nhất |
| `agent_transfer` | `IX_agent_transfer_custodian_id` | custodian_id | thường |
| `agent_transfer` | `IX_agent_transfer_retail_agent_id` | retail_agent_id | thường |
| `agent_transfer_line` | `IX_agent_transfer_line_agent_transfer_id` | agent_transfer_id | thường |
| `allocation` | `IX_allocation_allocation_request_id` | allocation_request_id | duy nhất |
| `allocation` | `IX_allocation_code` | code | duy nhất |
| `allocation_adjustment` | `IX_allocation_adjustment_allocation_id` | allocation_id | thường |
| `allocation_adjustment_line` | `IX_allocation_adjustment_line_allocation_adjustment_id` | allocation_adjustment_id | thường |
| `allocation_line` | `IX_allocation_line_allocation_id` | allocation_id | thường |
| `allocation_request` | `IX_allocation_request_code` | code | duy nhất |
| `allocation_request` | `IX_allocation_request_requesting_custodian_id` | requesting_custodian_id | thường |
| `allocation_request` | `IX_allocation_request_superior_custodian_id_status` | superior_custodian_id, status | thường |
| `allocation_request_line` | `IX_allocation_request_line_allocation_request_id_template_id` | allocation_request_id, template_id | duy nhất |
| `certificate_template_detail` | `IX_certificate_template_detail_serial_schema_id` | serial_schema_id | thường |
| `custodian` | `IX_custodian_parent_id` | parent_id | thường |
| `packaging_unit` | `IX_packaging_unit_name` | name | duy nhất |
| `print_batch` | `IX_print_batch_printer_id` | printer_id | thường |
| `print_batch` | `IX_print_batch_quantity_unit_id` | quantity_unit_id | thường |
| `print_batch` | `IX_print_batch_template_id` | template_id | thường |
| `printer` | `IX_printer_tax_code` | tax_code | duy nhất |
| `publication_template` | `IX_publication_template_code_version` | code, version | duy nhất |
| `publication_template` | `IX_publication_template_distribution_unit_id` | distribution_unit_id | thường |
| `publication_template` | `IX_publication_template_management_unit_id` | management_unit_id | thường |
| `publication_template` | `IX_publication_template_replaces_template_id` | replaces_template_id | duy nhất |
| `publication_template_image` | `IX_publication_template_image_storage_key` | storage_key | duy nhất |
| `publication_template_image` | `IX_publication_template_image_template_id_sort_order_id` | template_id, sort_order, id | thường |
| `recall` | `IX_recall_code` | code | duy nhất |
| `recall` | `IX_recall_subordinate_custodian_id_status` | subordinate_custodian_id, status | thường |
| `recall` | `IX_recall_superior_custodian_id` | superior_custodian_id | thường |
| `recall_line` | `IX_recall_line_recall_id_template_id` | recall_id, template_id | duy nhất |
| `recall_return` | `IX_recall_return_recall_id` | recall_id | thường |
| `recall_return_line` | `IX_recall_return_line_recall_return_id` | recall_return_id | thường |
| `retail_agent` | `IX_retail_agent_code` | code | duy nhất |
| `retail_agent` | `IX_retail_agent_managing_custodian_id` | managing_custodian_id | thường |
| `serial_holding` | `IX_serial_holding_locked_by_allocation_id` | locked_by_allocation_id | thường |
| `serial_holding` | `IX_serial_holding_locked_by_recall_id` | locked_by_recall_id | thường |
| `serial_holding` | `IX_serial_holding_retail_agent_id` | retail_agent_id | thường |
| `serial_holding` | `IX_serial_holding_template_id_custodian_id_status_seq_from` | template_id, custodian_id, status, seq_from | thường |
| `serial_holding` | `IX_serial_holding_temporary_declaration_id` | temporary_declaration_id | thường |
| `stock_receipt` | `IX_stock_receipt_code` | code | duy nhất |
| `stock_receipt_line` | `IX_stock_receipt_line_stock_receipt_id` | stock_receipt_id | thường |
| `stock_receipt_line` | `IX_stock_receipt_line_template_id_seq_from_seq_to` | template_id, seq_from, seq_to | thường |
| `stock_receipt_line` | `ex_stock_receipt_line_serials` | template_id, int8range(seq_from, seq_to) khi có seq_from | loại trừ (GiST) |
| `temporary_declaration` | `IX_temporary_declaration_declaring_custodian_id` | declaring_custodian_id | thường |
| `temporary_declaration` | `IX_temporary_declaration_holder_custodian_id_status` | holder_custodian_id, status | thường |
| `temporary_declaration` | `IX_temporary_declaration_retail_agent_id` | retail_agent_id | thường |
| `temporary_declaration_line` | `IX_temporary_declaration_line_temporary_declaration_id` | temporary_declaration_id | thường |

## Migration và dữ liệu khởi tạo

Mỗi module có các migration EF Core riêng, chạy khi máy chủ khởi động: Catalog, rồi Custody, rồi Identity. Tất cả ghi vào cùng bảng `__EFMigrationsHistory`.

| Cột | Kiểu | Null | Khóa | Mô tả |
|---|---|---|---|---|
| `MigrationId` | varchar | không | PK | Tên migration, bắt đầu bằng thời điểm tạo. |
| `ProductVersion` | varchar | không |  | Phiên bản EF Core đã tạo migration. |

| Migration | Module | Nội dung |
|---|---|---|
| `20261213030447_InitialCatalog` | Catalog | Tạo sáu bảng Catalog đầu tiên |
| `20261216070255_AddPublicationTemplateImages` | Catalog | Thêm `publication_template_image` |
| `20261213032517_InitialCustody` | Custody | Tạo các bảng nhập kho, cấp phát và hai bảng tồn kho |
| `20261223022324_AddStockRowVersions` | Custody | Bắt đầu dùng `xmin` làm phiên bản dòng cho các bảng tồn kho. Không thay đổi SQL |
| `20261223022927_AddRecall` | Custody | Thêm `custodian` cùng bảy dòng dữ liệu, và bốn bảng thu hồi |
| `20261223110817_PreventDuplicateReceiptSerials` | Custody | Thêm ràng buộc loại trừ cho seri nhập kho |
| `20261224091627_AddAllocationAdjustment` | Custody | Thêm hai bảng điều chỉnh |
| `20261224102538_AddAllocationRequest` | Custody | Thêm hai bảng đề nghị và cột `allocation.allocation_request_id` |
| `20261224173027_AddTemporaryDeclaration` | Custody | Thêm hai bảng khai báo và trạng thái đã phát hành trong tồn kho |
| `20261225030326_AddRetailAgent` | Custody | Thêm bảng đại lý và bảng hợp đồng |
| `20261226165159_AddAgentTransfer` | Custody | Thêm hai bảng phiếu giao đại lý, bảng `agent_quantity_balance`, và cột `retail_agent_id` ở khai báo và tồn theo seri |
| `20261226172210_RemoveSalesOfficerCustodian` | Custody | Bỏ đơn vị 201 (khai thác viên) khỏi `custodian`, trừ khi còn phiếu, tồn kho hoặc đại lý gắn với đơn vị này |
| `20261226192111_AddAccessRoles` | Identity | Thêm ba bảng vai trò, cùng hai vai trò trước đây cố định trong mã nguồn |
| `20261226193825_AddPermissionReach` | Identity | Thêm `reach`: `BELOW` cho `agents.manage`, `OWN` cho các quyền còn lại, như trước đây |
| `20261227060832_AddPrinterStatus` | Catalog | Thêm `printer.status` (`ACTIVE` hoặc `RETIRED`, mặc định `ACTIVE`) để ngưng sử dụng nhà in mềm |
| `20261228155734_AddVoucherCodeCounter` | Custody | Thêm `voucher_code_counter` |

Ở môi trường phát triển, hoặc khi `Seed:Enabled` là true, máy chủ còn nạp `scripts/seed-catalog-refs.sql` (đơn vị đóng gói, quy cách seri và nhà in). Nếu chưa có mẫu nào, máy chủ thêm các mẫu và lô in ví dụ.

## Các bảng Keycloak

Keycloak lưu tài khoản, vai trò và đăng nhập trong các bảng riêng. Phiên bản 26.8 mà QLAC đang dùng có 101 bảng. Đây là các bảng quan trọng với QLAC:

| Bảng | Lưu gì |
|---|---|
| `realm` | Các realm: `qlac` và realm `master` có sẵn của Keycloak |
| `user_entity` | Tài khoản: tên đăng nhập, email, họ tên, có đang bật hay không |
| `user_attribute` | Thông tin bổ sung của người dùng, gồm `custodian_id` và `allowed_custodian_ids` |
| `credential` | Mã băm mật khẩu và các cách đăng nhập khác |
| `keycloak_role` | Các vai trò, gồm `admin`, `catalog_editor` và `custody_operator` |
| `user_role_mapping` | Người dùng nào có vai trò nào |
| `composite_role` | Các vai trò bao gồm vai trò khác |
| `client` | Các ứng dụng dùng Keycloak, như `qlac-bff` và `qlac-admin-api` |
| `redirect_uris` | Các địa chỉ được phép quay về sau khi đăng nhập, theo từng client |
| `client_scope` | Các nhóm dữ liệu token mà client có thể yêu cầu |
| `protocol_mapper` | Quy tắc đưa dữ liệu nào vào token |
| `keycloak_group`, `user_group_membership` | Nhóm và thành viên của nhóm |
| `offline_user_session`, `offline_client_session` | Các phiên đăng nhập đã lưu |
| `event_entity`, `admin_event_entity` | Lịch sử đăng nhập và quản trị, nếu bật tính năng lưu sự kiện |

Các bảng còn lại phục vụ những tính năng như luồng xác thực, nhà cung cấp danh tính, tổ chức và phân quyền chi tiết.

**Nơi lưu.** Trong bản demo AWS, các bảng này nằm ở cơ sở dữ liệu `keycloak` riêng, trên cùng máy chủ PostgreSQL. Ở môi trường phát triển, Keycloak giữ dữ liệu trong Docker volume `qlac-keycloak-data`.

**Quan hệ với QLAC.** Không có khóa ngoại nào nối hai bên. QLAC chỉ lưu tên đăng nhập dạng chữ, trong các cột như `recorded_by`. Thuộc tính `custodian_id` và `allowed_custodian_ids` chứa id của bảng [`custodian`](#custodian), nhưng cơ sở dữ liệu không kiểm tra các id này.

Mã nguồn QLAC không nên đọc hoặc sửa trực tiếp các bảng này, vì chúng có thể thay đổi khi nâng cấp Keycloak. QLAC dùng Keycloak Admin API.

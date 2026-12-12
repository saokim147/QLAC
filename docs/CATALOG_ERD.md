# ERD — Catalog (Danh mục ấn phẩm, ấn chỉ)

Cơ sở dữ liệu cho bounded context **Catalog**: mẫu ấn phẩm/ấn chỉ và các lần in. Ấn chỉ thật và số seri thật thuộc phần Custody, nên không có ở đây.

Xem thuật ngữ trong [GLOSSARY.md](GLOSSARY.md).

`ownership_scope` và `tracking_mode` là đề xuất của chúng ta, không có trong tài liệu: cột *Phạm vi sở hữu* và *Cách theo dõi* mà hai thuộc tính này dựa vào không tồn tại trong bảng danh mục mẫu của đặc tả. Chúng trả lời trước hai câu hỏi còn mở H5 và H11 trong [EVENT_STORMING.md](EVENT_STORMING.md).

```mermaid
erDiagram
    publication_template ||--o| certificate_template_detail : "có thêm khi là ấn chỉ"
    publication_template ||--|{ packaging_unit : "có các đơn vị đóng gói"
    publication_template |o--o| packaging_unit : "đơn vị quản lý"
    certificate_template_detail }o--|| serial_schema : "dùng"
    publication_template |o--o{ print_batch : "được in thành các lần in"
    printer ||--o{ print_batch : "thực hiện"
    print_batch ||--o| pre_printed_signatory : "in sẵn dấu, chữ ký"
    publication_template |o--o| publication_template : "thay cho mẫu cũ"

    publication_template {
        bigint id PK
        text code UK "mã mẫu, ví dụ A011"
        int version UK "code + version là duy nhất"
        text name
        text item_kind "PUBLICATION hoặc CERTIFICATE"
        text line_of_business "BH XeCG, BHCN"
        text insured_object "Xe, Con người"
        bigint insurance_product_ref "mã tham chiếu, không phải khoá ngoại"
        text promulgation_decision
        date approved_at
        text approved_by "cấp có thẩm quyền duyệt mẫu"
        text status "ACTIVE hoặc RETIRED"
        text ownership_scope "HQ_SHARED hoặc BRANCH_LOCKED - đề xuất, xem H5"
        bigint owner_unit_id "bắt buộc khi BRANCH_LOCKED"
        bigint replaces_template_id FK
        bigint base_unit_id FK "đơn vị quản lý nhỏ nhất"
    }

    certificate_template_detail {
        bigint template_id PK,FK
        text tracking_mode "SERIALIZED hoặc QUANTITY - đề xuất, xem H4"
        bigint serial_schema_id FK "bắt buộc khi SERIALIZED"
        int ply_count
        text content_mode "WITH_CONTENT hoặc BLANK"
    }

    serial_schema {
        bigint id PK
        text kind "EAN13, PLAIN, PREFIXED"
        text prefix "8934081, B"
        text suffix "IE 15, H2A-23"
        int sequence_length
        text barcode_type "EAN13 hoặc rỗng"
        boolean has_voluntary_serial
        text voluntary_prefix
    }

    packaging_unit {
        bigint id PK
        bigint template_id PK,FK
        text name PK "thùng, gram, quyển, tờ, thẻ"
        int quantity_in_base "10, 25, 4"
        boolean is_distribution_unit "nhập, cấp phát theo đơn vị này"
        boolean is_management_unit "tồn kho đếm theo đơn vị này"
    }

    print_batch {
        bigint id PK
        bigint template_id FK
        bigint printer_id FK
        date printed_on
        int quantity
        bigint quantity_unit_id FK
        decimal unit_cost
        text currency
        text serial_from "bắt buộc khi mẫu có số seri"
        text serial_to
        text status
    }

    pre_printed_signatory {
        bigint id PK
        bigint batch_id FK
        text seal_text
        text signatory_name
        text staff_contact
        date valid_from
        date valid_to
    }

    printer {
        bigint id PK
        text name
        text tax_code UK
        text address
        text business_line
    }
```

## Ghi chú thiết kế

| Bảng | Vai trò |
|---|---|
| `publication_template` | Mẫu ấn phẩm. Ấn chỉ cũng dùng bảng này, phần riêng nằm ở bảng tiếp theo. |
| `certificate_template_detail` | Thuộc tính chỉ có ở ấn chỉ: cách theo dõi, quy tắc đánh số, số liên. |
| `serial_schema` | Quy tắc sinh số seri. Mẫu theo số lượng để trống. |
| `packaging_unit` | Các đơn vị đếm và tỷ lệ quy đổi về đơn vị nhỏ nhất. |
| `print_batch` | Một lần in. Không có bảng này trong Stock Receipt thì không biết lô hàng đến từ đâu. |
| `pre_printed_signatory` | Dấu và chữ ký in sẵn của lần in, để thu hồi khi người ký nghỉ việc. |
| `printer` | Dữ liệu tham chiếu, nằm ngoài Catalog nhưng cần cho lần in. |

## Các quy tắc bất biến

1. `code` + `version` của mẫu là duy nhất.
2. Mẫu phải có ít nhất một `packaging_unit` là đơn vị quản lý và ít nhất một là đơn vị phân phối; `base_unit_id` phải trỏ tới một đơn vị quản lý của chính mẫu đó.
3. `item_kind = CERTIFICATE` thì bắt buộc có dòng `certificate_template_detail`.
4. `tracking_mode = SERIALIZED` thì bắt buộc có `serial_schema_id`.
5. `ownership_scope = BRANCH_LOCKED` thì bắt buộc có `owner_unit_id`.
6. Hai mẫu `ACTIVE` không dùng chung một `serial_schema`.
7. Mẫu `RETIRED` không được tạo `print_batch` mới.
8. `print_batch` của mẫu có số seri bắt buộc có `serial_from`, `serial_to`; hai lần in của cùng một mẫu không được giao nhau.

## Còn chờ quyết định

- **Khóa chính ghép của `packaging_unit`:** dùng `(template_id, name)`. Nếu sau này cần nhiều đơn vị cùng tên với tỷ lệ khác nhau thì phải đổi.
- **`serial_from`, `serial_to`:** đang để dạng text vì có hậu tố (`/IE 15`). Nếu cần so khoảng, phải tách phần số ra cột riêng.
- **`code`:** đang lấy mã in trên ấn chỉ (`A011`). Danh mục mẫu lại dùng tên khác (`67/2023M`) cho cùng một tờ in, nên chưa rõ mã nào định danh mẫu (H19).
- **`ownership_scope`, `tracking_mode`:** giữ lại vì mô hình cần chúng, nhưng đang chờ Bao Minh trả lời H5 và H4. Nếu đơn vị thành viên không được tự in thì `BRANCH_LOCKED` không cần.
- **`status` của `print_batch`:** chưa có danh sách giá trị. Cũng chưa có cột nào lưu ai cho mẫu chuyển sang `RETIRED`, vì sự kiện `Template retired` (U7) và dấu, chữ ký in sẵn hết hiệu lực (U8) chưa có quy trình trong Event Storm.
- **`printer`:** có thể chuyển sang bảng nhà cung cấp dùng chung.
- **Phê duyệt mẫu:** `approved_by` chỉ là dòng chữ ghi tên người duyệt. Chưa có bảng lưu quy trình duyệt, vì tài liệu chưa nói quy trình đó diễn ra thế nào.

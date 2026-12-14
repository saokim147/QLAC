## 1. BẢNG CHỨC NĂNG CỦA HỆ THỐNG

| **Nhóm chức năng**              | **Chức năng chi tiết**                | **Thao tác hỗ trợ**      |
| ------------------------------- | ------------------------------------- | ------------------------ |
| **Quản lý Nhân sự**             | Chức vụ, phòng ban, trình độ, quan hệ | Thêm, sửa, xóa, tìm kiếm |
| **Quản lý Đào tạo**             | Lớp đào tạo, danh hiệu                | Thêm, sửa, xóa, tìm kiếm |
| **Quản lý Địa chỉ**             | Loại địa chỉ, tỉnh huyện              | Thêm, sửa, xóa, tìm kiếm |
| **Quản lý Bảo hiểm**            | Loại hình bảo hiểm, nguồn cung cấp    | Thêm, sửa, xóa, tìm kiếm |
| **Quản lý Tổ chức**             | Công ty, đối tượng                    | Thêm, sửa, xóa, tìm kiếm |
| **Quản lý Khen thưởng/Vi phạm** | Khen thưởng, vi phạm, thanh lý        | Thêm, cập nhật, lưu trữ  |

## 2. ĐỊNH DẠNG DỮ LIỆU CHÍNH

### **Dữ liệu Master Data:**

- **Mã số**: Tự động sinh bởi hệ thống theo định dạng quy định
- **Tên/Họ tên**: Text input, hỗ trợ tìm kiếm một phần
- **Ngày tháng**: Định dạng ngày/tháng/năm
- **Trạng thái**: Checkbox (Bắt buộc/Không bắt buộc)
- **Quan hệ phân cấp**: ComboBox với dữ liệu tham chiếu

## 3. CÁC BẢNG DỮ LIỆU TRONG HỆ THỐNG

| **Tên bảng**           | **Trường dữ liệu chính**                                             | **Quan hệ**            |
| ---------------------- | -------------------------------------------------------------------- | ---------------------- |
| **Chức vụ**            | Mã số, Tên chức vụ                                                   | Liên kết với Phòng ban |
| **Phòng ban**          | Mã số, Tên phòng, Công ty                                            | Thuộc Công ty          |
| **Công ty**            | Mã số, Tên công ty, Giám đốc, Địa chỉ, ĐT, Fax, Email, Website, Tỉnh | Thuộc Tỉnh             |
| **Tỉnh huyện**         | Mã tỉnh/huyện, Tên tỉnh/huyện                                        | Quan hệ cha-con        |
| **Loại hình bảo hiểm** | Mã loại hình, Tên, Cờ bắt buộc, 15 trường tùy chọn                   | -                      |
| **Đối tượng**          | Mã số, Họ tên, Công ty, Phòng, Chức vụ, Vai trò, Quản lý bởi         | Quan hệ nhiều-nhiều    |

## 4. CÁC MÀN HÌNH VÀ COMPONENT CẦN CÓ

### **A. Màn hình Danh sách (List View):**

**Components cần có:**

- **Thanh tìm kiếm** với các trường:
  - TextBox: Mã số, Tên
  - ComboBox: Công ty, Phòng ban, Tỉnh
  - DatePicker: Từ ngày - Đến ngày
  - CheckBox: Các vai trò, trạng thái
- **Nút chức năng**:
  - Tìm, Tìm mới
  - Thêm mới, Sửa thông tin, Xóa mẫu tin
  - Xuất Excel, Thoát
- **Lưới dữ liệu (DataGrid)**: Hỗ trợ double-click để chỉnh sửa
- **Thanh trạng thái**: Hiển thị số lượng bản ghi

### **B. Màn hình Thêm/Sửa (Form View):**

**Components cần có:**

- **Form nhập liệu** với:
  - TextBox: Mã số (tự động/khóa), Tên, Thông tin bổ sung
  - ComboBox: Các trường tham chiếu
  - DatePicker: Ngày tháng
  - CheckBox: Các tùy chọn
- **Nút chức năng**:
  - Lưu (disabled sau khi lưu thành công)
  - Thêm (clear form)
  - Thoát
- **Validation**: Kiểm tra dữ liệu đầu vào

### **C. Màn hình Hồ sơ Đại lý (Tabbed Interface):**

**Tab Structure:**

1. **Tab Đăng ký**:

   - ComboBox: Đại lý thuộc đơn vị, Quản lý bởi
   - TextBox: Họ tên (readonly), Mã số CC (readonly)
   - DatePicker: Ngày sinh (readonly)
   - TextBox: Số hợp đồng (auto-generate)

2. **Tab Hợp đồng**:

   - Thông tin hợp đồng chi tiết
   - Trạng thái hợp đồng

3. **Tab Tài sản**:

   - DataGrid: Danh sách tài sản cấp phát
   - Form nhập: Thông tin tài sản

4. **Tab Lý lịch**:

   - Form: Thông tin lý lịch cá nhân

5. **Tab Đào tạo**:

   - DataGrid: Lớp đào tạo đã tham gia
   - Form: Kết quả đào tạo

6. **Tab Khen thưởng/Vi phạm**:

   - DataGrid: Danh sách khen thưởng/vi phạm
   - Form: Chi tiết khen thưởng/vi phạm

7. **Tab Thanh lý**:
   - Form: Thông tin thanh lý hợp đồng

### **D. Màn hình Đặc biệt - Loại hình Bảo hiểm:**

**Components đặc biệt:**

- **15 trường tùy chọn**: Dynamic TextBox
- **Checkbox options**:
  - Bắt buộc nhập seri
  - Bắt buộc nhập số hợp đồng
  - Quản lý ấn chỉ

## 5. KIẾN TRÚC GIAO DIỆN TỔNG QUẢN

### **Menu Structure:**

```
[Hệ thống]
├── [Danh mục dùng chung]
│   ├── [HS đại lý]
│   │   ├── Danh mục dạng đại lý
│   │   ├── Danh sách loại đại lý
│   │   └── ...
│   └── [Các danh mục khác]
└── [Hồ sơ đại lý]
    ├── Danh sách hồ sơ đại lý
    └── Đăng ký đại lý mới
```

### **Common UI Patterns:**

- **Toolbar chuẩn**: Thêm mới | Sửa | Xóa | Xuất Excel | Thoát
- **Search Panel**: Luôn ở phía trên với nút Tìm/Tìm mới
- **Grid View**: Hỗ trợ sorting, double-click edit
- **Form Validation**: Real-time validation với disable/enable buttons
- **Status Management**: Visual feedback cho trạng thái lưu/chỉnh sửa

Hệ thống SAMS được thiết kế theo mô hình quản lý master data với các chức năng CRUD chuẩn, hỗ trợ đầy đủ cho việc quản lý thông tin đại lý bảo hiểm từ cấp tổng công ty đến chi nhánh.
Dựa trên phân tích 2 file tài liệu hướng dẫn sử dụng SAMS dành cho nhóm **Quản trị hệ thống** và nhóm **Lãnh đạo**, tôi sẽ trình bày chi tiết:

# PHÂN TÍCH TÀI LIỆU HƯỚNG DẪN SAMS

## 1. BẢNG CHỨC NĂNG THEO NHÓM NGƯỜI DÙNG

### **A. NHÓM QUẢN TRỊ HỆ THỐNG (Administrator)**

| **Nhóm chức năng**          | **Chức năng chi tiết**    | **Thao tác hỗ trợ**                   |
| --------------------------- | ------------------------- | ------------------------------------- |
| **Quản lý Nhóm người dùng** | Danh sách nhóm người dùng | Thêm, sửa, xóa, phân quyền            |
| **Quản lý Người dùng**      | Danh sách người dùng      | Thêm, sửa, xóa, gán nhóm              |
| **Bảo mật hệ thống**        | Phân quyền truy cập       | Cấp/thu hồi quyền, quản lý trạng thái |
| **Tích hợp dữ liệu**        | Tích hợp từ nguồn khác    | Import từ danh sách đối tượng/đại lý  |

### **B. NHÓM LÃNH ĐẠO (Leadership)**

| **Nhóm chức năng**    | **Chức năng chi tiết**               | **Thao tác hỗ trợ**         |
| --------------------- | ------------------------------------ | --------------------------- |
| **Quản lý Ấn chỉ**    | Số liệu đầu kỳ, nhận từ tổng công ty | Xem, theo dõi, báo cáo      |
| **Cấp phát Ấn chỉ**   | Cấp phát cho cấp dưới                | Xem tình hình cấp phát      |
| **Quản lý Doanh thu** | Khai báo doanh thu phát sinh         | Xem, theo dõi phát sinh     |
| **Thu hồi Ấn chỉ**    | Thu hồi ấn chỉ                       | Xem tình hình thu hồi       |
| **Phát hành lại**     | Phát hành lại ấn chỉ                 | Xem danh sách phát hành lại |
| **Quản lý Mất mát**   | Khai báo mất ấn chỉ                  | Xem danh sách mất ấn chỉ    |
| **Kiểm kê**           | Kiểm kê ấn chỉ                       | Xem tình hình kiểm kê       |
| **Điều chỉnh**        | Tăng/giảm số lượng do chênh lệch     | Xem số liệu đã cập nhật     |
| **Quản lý Hồ sơ**     | Hồ sơ đại lý                         | Xem thông tin đại lý        |

## 2. ĐỊNH DẠNG DỮ LIỆU CHI TIẾT

### **A. Dữ liệu Quản trị hệ thống:**

**Nhóm người dùng:**

- **Mã nhóm**: Text, không trùng lặp
- **Tên nhóm**: Text mô tả
- **Trạng thái truy cập**: Boolean (Được phép/Không được phép)
- **Cây quyền**: Hierarchical structure (Tree view)
- **Quyền mặc định**: Xem → Thêm/Sửa/Xóa

**Người dùng:**

- **Tên đăng nhập**: Text (Mã nhân viên/Mã đại lý)
- **Họ tên**: Full name
- **Mật khẩu**: Optional, có thể thay đổi
- **Công ty**: ComboBox selection
- **Phòng ban**: Dependent ComboBox (theo công ty)
- **Nhóm quyền**: Multiple selection
- **Trạng thái**: Boolean (Active/Inactive)

### **B. Dữ liệu Lãnh đạo:**

**Ấn chỉ:**

- **Số seri**: Range format (21-30,35,37-40)
- **Số quyển**: Numeric
- **Số tờ**: Calculated field
- **Loại hình BH**: ComboBox selection
- **Ngày nhận/cấp**: Date range picker
- **Người cấp/nhận**: ComboBox selection
- **Trạng thái**: Multiple states (Tạm thời/Chính thức/Mất/Thu hồi)

## 3. CÁC BẢNG DỮ LIỆU TRONG HỆ THỐNG

### **A. Bảng Bảo mật:**

| **Tên bảng**        | **Trường dữ liệu chính**                       | **Quan hệ**    |
| ------------------- | ---------------------------------------------- | -------------- |
| **Nhóm người dùng** | Mã nhóm, Tên nhóm, Cờ truy cập                 | -              |
| **Quyền hệ thống**  | Mã quyền, Tên quyền, Cấp cha                   | Tree structure |
| **Nhóm-Quyền**      | ID nhóm, ID quyền                              | Many-to-many   |
| **Người dùng**      | Username, Họ tên, Password, Công ty, Phòng ban | Thuộc Công ty  |
| **Người dùng-Nhóm** | User ID, Group ID                              | Many-to-many   |

### **B. Bảng Ấn chỉ & Doanh thu:**

| **Tên bảng**            | **Trường dữ liệu chính**                                     | **Quan hệ**     |
| ----------------------- | ------------------------------------------------------------ | --------------- |
| **Số liệu đầu kỳ**      | Loại hình BH, Số lượng tồn, Ngày cập nhật                    | -               |
| **Nhận ấn chỉ**         | Ngày nhận, Người nhận, Loại hình BH, Số quyển, Seri từ-đến   | Từ tổng công ty |
| **Cấp phát ấn chỉ**     | Người cấp, Người nhận, Ngày cấp, Loại hình BH, Số lượng      | Hierarchical    |
| **Phát sinh doanh thu** | Người bán, Số seri, Loại hình BH, Trạng thái, Ngày phát sinh | -               |
| **Thu hồi ấn chỉ**      | Thu hồi về, Ngày thu hồi, Đại lý/Đối tượng, Số lượng         | -               |
| **Phát hành lại**       | Thông tin cũ, Thông tin mới, Người cấp, Người bán            | Reference cũ    |
| **Mất ấn chỉ**          | Số seri mất, Người cấp, Người nhận, Ngày cấp, Lý do          | -               |
| **Kiểm kê**             | Nơi kiểm kê, Ngày kiểm kê, Loại hình BH, Số lượng thực tế    | -               |
| **Tăng giảm**           | Ngày điều chỉnh, Loại điều chỉnh, Số lượng, Lý do            | -               |

## 4. CÁC MÀN HÌNH VÀ COMPONENT CHI TIẾT

### **A. Màn hình Quản trị hệ thống:**

#### **1. Màn hình Nhóm người dùng (PQ-04):**

**Components:**

- **DataGrid**: Danh sách nhóm với columns (Mã nhóm, Tên nhóm, Trạng thái)
- **Toolbar**: Thêm mới, Sửa thông tin, Xóa mẫu tin
- **Form thêm/sửa (PQ-05)**:
  - TextBox: Mã nhóm, Tên nhóm
  - CheckBox: "Được phép truy cập hệ thống"
  - TreeView: Cây phân quyền với checkbox
  - Buttons: Lưu, Thêm, Thoát

#### **2. Màn hình Người dùng (PQ-02):**

**Components:**

- **Search Panel**:
  - ComboBox: Thuộc công ty
  - ComboBox: Phòng ban (dependent)
  - TextBox: Tên đăng nhập, Họ tên
- **DataGrid**: Danh sách người dùng
- **Form thêm/sửa**:
  - ComboBox: Công ty, Phòng ban
  - TextBox: Username, Password, Họ tên
  - CheckBox: "Được phép truy cập"
  - ListBox: Chọn nhiều nhóm quyền
  - Buttons: Lưu, Thêm, Thoát

#### **3. Màn hình Tích hợp (PQ-03):**

**Components:**

- **Radio Buttons**: Chọn nguồn (Đối tượng/Đại lý)
- **Search Panel**: Tìm kiếm theo nguồn được chọn
- **ComboBox**: Tích hợp vào nhóm
- **TreeView**: Danh sách đối tượng/đại lý chưa tích hợp
- **Buttons**: Tìm, Lưu, Thoát

### **B. Màn hình Lãnh đạo:**

#### **1. Màn hình Số liệu đầu kỳ:**

**Components:**

- **DataGrid**: Hiển thị tồn kho theo loại hình BH
- **Summary Panel**: Tổng hợp số liệu

#### **2. Màn hình Nhận ấn chỉ:**

**Components:**

- **Search Panel**:
  - DateRangePicker: Ngày nhận từ-đến
  - ComboBox: Người nhận
- **Multi-level DataGrid**:
  - Level 1: Danh sách các lần nhận
  - Level 2: Loại hình BH (Số quyển, Số tờ)
  - Level 3: Chi tiết quyển & seri

#### **3. Màn hình Cấp phát:**

**Components:**

- **Search Panel**:
  - ComboBox: Người cấp, Cấp cho
  - DateRangePicker: Ngày cấp từ-đến
- **Hierarchical DataGrid**: 3 cấp như màn hình nhận

#### **4. Màn hình Doanh thu phát sinh:**

**Components:**

- **Search Panel**:
  - ComboBox: Loại hình BH, Người bán, Phát hành
  - TextBox: Số seri (hỗ trợ range format)
- **DataGrid**: Danh sách ấn chỉ đã khai báo

#### **5. Màn hình Thu hồi:**

**Components:**

- **Search Panel**:
  - ComboBox: Thu hồi về
  - DateRangePicker: Từ ngày-đến ngày
- **Triple DataGrid**: Lần thu hồi → Loại hình BH → Đại lý/Đối tượng

#### **6. Màn hình Phát hành lại:**

**Components:**

- **Radio Button**: "Xem các ấn chỉ đã phát hành lại"
- **Complex Search Panel**:
  - ComboBox: Người cấp, Người bán, Loại hình BH
  - TextBox: Số seri (range support)
  - DateRangePicker: Phát hành từ-đến
- **Split DataGrid**: Thông tin cũ | Thông tin mới

#### **7. Màn hình Mất ấn chỉ:**

**Components:**

- **Search Panel**: Similar to other screens
- **DataGrid**: Thông tin ấn chỉ đã mất

#### **8. Màn hình Kiểm kê:**

**Components:**

- **Search Panel**:
  - ComboBox: Kiểm kê tại (phòng ban/kho)
  - DateRangePicker: Ngày kiểm kê
- **Triple DataGrid**: Lần kiểm kê → Loại hình BH → Chi tiết ấn chỉ

#### **9. Màn hình Tăng/Giảm:**

**Components:**

- **DateRangePicker**: Ngày điều chỉnh
- **Triple DataGrid**: Lần nhập → Loại hình BH → Chi tiết thay đổi

## 5. KIẾN TRÚC MENU CHO TỪNG NHÓM

### **A. Menu Quản trị hệ thống:**

```
[Hệ thống]
└── [Bảo mật hệ thống]
    ├── Danh sách nhóm người dùng
    ├── Danh sách người dùng
    └── Tích hợp từ nguồn khác
```

### **B. Menu Lãnh đạo:**

```
[Hệ thống]
└── [Số liệu đầu kỳ]
    └── Số liệu tồn đầu kỳ

[Ấn chỉ - Doanh thu]
├── [Nhận ấn chỉ từ T.Cty]
│   └── Xem tình hình nhận ấn chỉ
├── [Cấp/điều chỉnh cấp ấn chỉ]
│   └── Xem tình hình cấp phát ấn chỉ
├── [Khai báo phát sinh]
│   └── Xem phát sinh
├── [Thu hồi ấn chỉ]
│   └── Xem tình hình thu hồi ấn chỉ
├── [Phát hành lại ấn chỉ]
├── [Mất ấn chỉ]
├── [Kiểm kê ấn chỉ]
│   └── Xem tình hình kiểm kê
└── [Tăng giảm ấn chỉ]
    └── Xem số liệu đã cập nhật

[Hồ sơ đại lý]
└── Danh sách hồ sơ đại lý
```

## 6. ĐẶC ĐIỂM THIẾT KẾ UI/UX

### **A. Pattern chung:**

- **Authentication**: Username = Mã nhân viên/Mã đại lý
- **Navigation**: Menu hierarchical structure
- **Search**: Advanced search với multiple criteria
- **Display**: Multi-level DataGrid với master-detail relationship
- **Action**: Standard CRUD operations với confirmation

### **B. Tính năng đặc biệt:**

- **Seri number support**: Range format (1-10,15,20-25)
- **Date range**: Flexible date selection
- **Hierarchical data**: Parent-child relationship display
- **Role-based access**: Different UI theo nhóm người dùng
- **Real-time validation**: Form validation với business rules

### **C. Business Rules:**

- **Security**: Multi-level permission system
- **Data integrity**: Referential integrity between entities
- **Audit trail**: Track all changes and access
- **Workflow**: Approve/reject process for critical operations

Based on the provided documents, I have extracted and summarized the key information as requested. The documents outline the functionalities of the **SAMS (System of Agency Management Support)** for different user groups, data formats, and UI components. Below is a detailed response addressing the requirements:

---

### 1. Functionalities Available to Each Group

The documents describe functionalities for three user groups: **Nhóm Xem Báo Cáo Cấp Đối Tượng**, **Nhóm Xem Báo Cáo Cấp Lãnh Đạo**, and **Nhóm Nhập Liệu**. The **Nhóm Sửa/Xóa Số Liệu Trên TCTY** is also mentioned for data correction and deletion. Below is a table summarizing the functionalities for each group:

| **Group**                          | **Functionalities**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Nhóm Xem Báo Cáo Cấp Đối Tượng** | - **Login**: Use employee ID or agent ID and password to access the system.<br>- **View Reports**: <br> - **Agent Profile Reports**: BC-HS-04 (Agent profile information).<br> - **Form Usage Reports**: BC-AC-02 (Form usage by an entity), BC-AC-03 (Company form/series usage), BC-AC-04 (Entity form/series usage), BC-AC-05 (Form usage summary by department).<br> - **Revenue Reports**: BC-DT-01 (Revenue report), BC-DT-02 (Revenue by insurance type).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| **Nhóm Xem Báo Cáo Cấp Lãnh Đạo**  | - **Login**: Use employee ID or agent ID and password to access the system.<br>- **View Leadership Reports**: <br> - **Agent Profile Reports**: BC-HS-01 (Agent statistics by region and type), BC-HS-02 (Agent list by region), BC-HS-03 (Agent statistics by region and form), BC-HS-04 (Agent profile information), BC-HS-05 (Agent list).<br> - **Form Usage Reports**: BC-AC-01 (Company form usage), BC-AC-02 (Form usage by an entity), BC-AC-03 (Company form/series usage), BC-AC-04 (Entity form/series usage), BC-AC-05 (Form usage summary by department).<br> - **Revenue Reports**: BC-DT-01 (Revenue report), BC-DT-02 (Revenue by insurance type), BC-DT-03 (Revenue by region), BC-DT-04 (Revenue by agent type), BC-DT-05 (Revenue by region and agent type), BC-DT-06 (Revenue by region and agent form), BC-DT-07 (Revenue summary by department).                                                                                                                                                                                                    |
| **Nhóm Nhập Liệu**                 | - **Login**: Use employee ID or agent ID and password to access the system.<br>- **Initial Data Entry**: Update and view initial form inventory data.<br>- **Receive Forms from Head Office**: Enter, view, edit, and delete form receipt data.<br>- **Distribute Forms to Subordinates**: Enter, view, edit, and delete form distribution data.<br>- **Declare Revenue**: Enter, view, edit, and delete revenue declaration data (temporary, official, by series).<br>- **Form Recall**: Enter, view, edit, and delete form recall data.<br>- **Reissue Forms**: Enter, view, and delete reissued form data.<br>- **Declare Lost Forms**: Enter, view, edit, and delete lost form data.<br>- **Form Inventory**: Update, view, and delete form inventory data.<br>- **Adjust Form Quantity**: Update, view, edit, and delete form quantity increase/decrease data.<br>- **Manage Agent Profiles**: View, add, update, delete agent profile data, and terminate agent contracts.<br>- **Data Transfer**: Download data to the company and upload data to the head office. |
| **Nhóm Sửa/Xóa Số Liệu Trên TCTY** | - **Login**: Use employee ID or agent ID and password to access the system.<br>- **Edit/Delete Data**: <br> - Edit or delete data related to: form receipt from head office, form distribution/adjustment, form issuance, form reissuance, form recall, lost form declaration, form inventory, form quantity increase/decrease, and agent profile data.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |

---

### 2. Data Formats

The documents specify formats for certain data entries, particularly for serial numbers and insurance contract numbers:

| **Data Type**                 | **Format**              | **Description**                                                                                                                                                                                                                                                                                                                                                                                                |
| ----------------------------- | ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Serial Number**             | `12-17,23,25`           | Serial numbers can be entered as a range (e.g., `12-17`) or individual numbers separated by commas (e.g., `23,25`). Duplicate serial numbers within the same form type are not allowed unless handled via the "Increase/Decrease Form Quantity" screen.                                                                                                                                                        |
| **Insurance Contract Number** | `ADNNNN/YYCCPPPTT/yynn` | - `AD`: Fixed prefix.<br>- `NNNN`: 4-digit contract sequence number (user-defined).<br>- `YY`: Last 2 digits of the contract issuance year.<br>- `CC`: Insurance business code (auto-assigned).<br>- `PPP`: Company code (auto-assigned).<br>- `TT`: Department code (default `00` if not specified).<br>- `yynn`: 4 characters for contract amendments/supplements (yy: year, nn: amendment sequence number). |
| **Form Book Number**          | `yyyy-xxxxx`            | - `yyyy`: Year of entry (e.g., current year).<br>- `xxxxx`: 5-digit sequence number, auto-incremented and reset annually.                                                                                                                                                                                                                                                                                      |

---

### 3. Information in Data Tables

The documents reference several tables in the appendices, which are used for tracking and reporting. Below is a summary of the tables mentioned:

| **Table Name**                                 | **Document**             | **Description**                                                          |
| ---------------------------------------------- | ------------------------ | ------------------------------------------------------------------------ |
| **Bảng theo dõi cấp phát ấn chỉ**              | TaiLieuHDSD_NhapLieu.doc | Tracks form distribution details (e.g., recipient, form type, quantity). |
| **Bảng kê khai báo phát sinh (có seri)**       | TaiLieuHDSD_NhapLieu.doc | Lists revenue declarations for forms with serial numbers.                |
| **Bảng kê khai báo phát sinh (không có seri)** | TaiLieuHDSD_NhapLieu.doc | Lists revenue declarations for forms without serial numbers.             |
| **Bảng yêu cầu thu hồi ấn chỉ**                | TaiLieuHDSD_NhapLieu.doc | Records requests for form recall.                                        |
| **Bảng kiểm kê ấn chỉ**                        | TaiLieuHDSD_NhapLieu.doc | Summarizes form inventory details (e.g., type, quantity, location).      |

---

### 4. UI Components Based on Images and Document Descriptions

The documents reference several PSD files (e.g., `_1195989156.psd`, `_1195989535.psd`, etc.), which likely represent UI designs. Since I cannot view the images, I will infer the required screens and components based on the detailed descriptions in the documents. Below is a list of **screens** and their **components** derived from the functionality descriptions:

#### Screens and Components

1. **Login Screen**

   - **Components**:
     - Text input: Username (employee ID or agent ID).
     - Text input: Password.
     - Button: "Đăng nhập" (Login).
     - Button: "Đóng" (Close).
   - **Description**: Used across all groups to authenticate users.

2. **Report Viewing Screen (Nhóm Xem Báo Cáo Cấp Đối Tượng & Cấp Lãnh Đạo)**

   - **Components**:
     - Date picker: "Từ ngày" (From date) and "Đến ngày" (To date).
     - Dropdown: "Nguyên tệ" (Currency).
     - Dropdown: "Phòng ban" (Department) for BC-DT-01, BC-DT-02.
     - Dropdown: "Loại hình bảo hiểm" (Insurance type) for BC-AC-04, BC-AC-05, BC-DT-02.
     - Dropdown: "Địa bàn huyện" (District) for BC-DT-03.
     - Button: "Chọn" (Select) for choosing agents or entities.
     - Button: "Xem báo cáo" (View Report).
     - Data grid: Displays report results (e.g., agent profiles, form usage, revenue).
   - **Description**: Displays various reports based on user-selected filters (e.g., date range, currency, department, insurance type).

3. **Data Entry Screen (Nhóm Nhập Liệu)**

   - **Sub-screens**:
     - **Initial Data Entry**:
       - Dropdown: "Loại hình bảo hiểm" (Insurance type).
       - Data grid: Lists form types, book count, and sheet count.
       - Button: "Thêm hàng" (Add Row).
       - Button: "Xóa hàng" (Delete Row).
       - Button: "Lưu thông tin" (Save Information).
     - **Receive Forms from Head Office**:
       - Date picker: "Ngày nhận" (Receipt Date).
       - Dropdown: "Người nhận" (Recipient).
       - Dropdown: "Loại hình bảo hiểm" (Insurance type).
       - Text input: "Từ seri" (From Serial) and "Đến seri" (To Serial) or "Số tờ" (Number of Sheets).
       - Button: "Tạo ấn chỉ" (Create Form).
       - Button: "Lưu thông tin" (Save Information).
       - Data grid: Lists received form books and serial numbers.
     - **Distribute Forms**:
       - Dropdown: "Người cấp" (Issuer).
       - Dropdown: "Cấp cho" (Recipient).
       - Date picker: "Ngày cấp" (Issue Date).
       - Data grid: Lists form types, books, and sheets issued.
       - Button: "Thêm hàng" (Add Row).
       - Button: "Lưu thông tin" (Save Information).
     - **Revenue Declaration**:
       - Date picker: "Từ ngày" (From Date) and "Đến ngày" (To Date).
       - Dropdown: "Loại hình bảo hiểm" (Insurance type).
       - Text input: Serial numbers or sheet count.
       - Button: "Lưu thông tin" (Save Information).
     - **Form Recall, Reissue, Lost Declaration, Inventory, Quantity Adjustment**:
       - Similar components to distribution/revenue screens, with specific fields for recall reasons, reissue details, or loss declarations.
     - **Agent Profile Management**:
       - Dropdown: "Quản lý bởi" (Managed by).
       - Dropdown: "Loại đại lý" (Agent Type).
       - Text input: "Mã số chứng chỉ" (Certificate Number), "Tên đại lý" (Agent Name).
       - Dropdown: "Tìm đại lý theo" (Search Agent By: Active, Terminated, All).
       - Date picker: "Từ ngày" (From Date) and "Đến ngày" (To Date).
       - Data grid: Lists agent profiles.
       - Button: "Sửa mẫu tin" (Edit Record).
       - Button: "Xóa mẫu tin" (Delete Record).
       - Button: "Lưu thông tin" (Save Information).
     - **Data Transfer**:
       - Checkbox: Select data types to download/upload.
       - Button: "Tải về" (Download).
       - Button: "Chuyển lên" (Upload).
   - **Description**: Comprehensive interface for entering, editing, and managing data across various processes.

4. **Data Correction/Deletion Screen (Nhóm Sửa/Xóa Số Liệu Trên TCTY)**
   - **Components**:
     - Radio buttons: "Sửa" (Edit) and "Xóa" (Delete).
     - Button: "Tiếp" (Next).
     - Dropdowns: Select data type (e.g., "Nhận ấn chỉ từ tổng công ty", "Cấp/Điều chỉnh cấp phát ấn chỉ", etc.).
     - Date picker: "Từ ngày" (From Date) and "Đến ngày" (To Date).
     - Dropdown: "Loại hình bảo hiểm" (Insurance type).
     - Text input: Serial numbers, book numbers, agent/entity codes.
     - Data grid: Displays data matching search criteria.
     - Checkbox: Select rows to edit/delete.
     - Button: "Lấy về" (Retrieve/Update).
     - Notification: "Không có dữ liệu thỏa mãn điều kiện bạn tìm" (No data found).
   - **Description**: Allows users to search, edit, or delete data entries based on specified criteria.

---

### 5. Notes on UI and Missing Information

- **PSD Files**: The documents reference several PSD files, which likely contain UI mockups for the screens described above. Without access to these files, I cannot describe the exact visual layout, colors, or specific design elements. However, the document descriptions provide sufficient detail to infer the necessary components.
- **Common UI Patterns**:
  - **Data Grids**: Used extensively to display lists of forms, agents, or transactions.
  - **Dropdowns and Combos**: For selecting predefined options like insurance types, departments, or currencies.
  - **Date Pickers**: For filtering data by date ranges.
  - **Buttons**: For actions like saving, deleting, or navigating between steps.
  - **Notifications**: To inform users of successful/failed actions or no data found.
- **Special Components**:
  - **Tree View**: Used in the correction/deletion screen for selecting entities/agents.
  - **Tabs**: Used in screens like "Increase/Decrease Form Quantity" to switch between company and agent-level data.
  - **Checkboxes**: For selecting multiple rows in grids for bulk actions.

---

### 6. Summary

- **Functionalities**: Each group has specific roles, with "Nhóm Nhập Liệu" having the most extensive data management capabilities, while reporting groups focus on viewing predefined reports. The correction/deletion group handles post-upload data modifications.
- **Data Formats**: Serial numbers and contract numbers follow strict formats to ensure consistency and avoid duplication.
- **Tables**: Appendices list tables for tracking forms, revenue, and inventory, but specific column details are not provided in the documents.
- **UI Components**: Inferred from document descriptions, the system requires a robust set of input fields, grids, and buttons to support data entry, reporting, and correction functionalities.

# Tài liệu đặc tả Module Quản lý ấn chỉ (QLAC)

## Mô hình chung hệ thống

- Hệ thống QLAC ↔ Hệ thống QLĐH: nhập ấn chỉ đã bán, A/C bảo hiểm của các nghiệp vụ đã in → ghi nhận a/c đã phát hành.

### Hệ thống quản lý đơn hàng (iBMI – phân hệ cấp đơn)

- Quản lý qui trình cấp đơn bảo hiểm: tạo YCBH, khách hàng xác nhận YCBH, phát hành chứng nhận bảo hiểm (CNBH), đối soát thanh toán các đơn BH, phân phối đơn theo tổ chức, kết xuất các báo cáo đơn hàng,…
- Đầu vào: thông tin người được bảo hiểm, người thụ hưởng, đối tượng được bảo hiểm, sản phẩm bảo hiểm (quyền lợi, số tiền BH, phí BH,…), người cấp đơn,…
- Đầu ra: YCBH đã xác nhận, CNBH/HĐBH, ghi nhận phát sinh phí BH, các báo cáo nghiệp vụ; là thông tin đầu vào cho quá trình giải quyết bồi thường.

### Hệ thống quản lý ấn chỉ - QLAC

- Đầu vào:
  - Các đơn vị/Ban-Phòng/Nhân viên quản lý đại lý/Đại lý
  - Ấn chỉ bảo hiểm lưu kho – chứng nhận bảo hiểm in ra giấy (bản cứng), nhập vào QLAC sau khi in ấn: sản phẩm bảo hiểm, số lượng (quyển, mã số a/c), đơn giá,…
  - Ấn chỉ đã sử dụng: cấp cho khách hàng, hư hỏng, hủy bỏ,…
- Đầu ra: số ấn chỉ còn tồn, số ấn chỉ được phân phối (lưu thông) trong hệ thống, số ấn chỉ đã sử dụng; các báo cáo tồn kho theo đơn vị/phòng-ban.

## Luồng dữ liệu của ấn chỉ

- Ứng dụng QLAC tương tự ứng dụng quản lý kho; hàng hóa trong kho là các ấn chỉ.
- Sau khi in, chuyển về văn phòng trụ sở TCT nhập kho; kế toán TSC quản lý các ấn chỉ này.
- Khi đơn vị có nhu cầu, đề nghị KT TSC cấp phát, lưu trữ trong kho đơn vị; Nhân viên Quản lý đại lý quản lý.
- Các phòng nghiệp vụ, khai thác, đại lý tổ chức có nhu cầu yêu cầu QLĐL cấp phát; các phòng NV, khai thác cấp phát đến khai thác viên, đại lý.
- Đại lý giữ ấn chỉ được phân phối; khi khách hàng mua ghi trên ấn chỉ thông tin người mua, đối tượng được bảo hiểm; ghi nhận ấn chỉ đã bán; định kỳ nộp lại nhân viên quản lý đại lý danh sách ấn chỉ đã bán cùng bản lưu tập ấn chỉ đã bán.
- Nhân viên quản lý đại lý:
  - Đối soát với đại lý ấn chỉ đã bán theo thông tin đại lý cung cấp và các ấn chỉ đã cấp phát.
  - Lập bảng kê quyết toán với kế toán.

## Các quy trình trong QLAC

| Mã QT | Tên quy trình |
|---|---|
| AC01 | Quy trình cấp ấn chỉ và điều chỉnh cấp phát ấn chỉ |
| AC02 | Quy trình phát hành lại ấn chỉ |
| AC03 | Quy trình thu hồi ấn chỉ |
| AC04 | Quy trình khai báo mất ấn chỉ |
| AC05 | Quy trình kiểm kê tình hình sử dụng ấn chỉ |
| AC06 | Quy trình khai báo phát sinh tạm thời |
| AC07 | Quy trình quyết toán ấn chỉ - khai báo phát sinh chính thức |
| AC08 | Quy trình mượn ấn chỉ |

### AC01 - Quy trình cấp ấn chỉ và điều chỉnh cấp phát ấn chỉ

- Gồm 2 quy trình nhỏ:
  - Quy trình cấp ấn chỉ: khi cấp trên muốn cấp ấn chỉ cho cấp dưới.
  - Quy trình điều chỉnh cấp phát ấn chỉ: khi ấn chỉ không được cấp đúng như bảng đề nghị cấp ấn chỉ đã khai báo trước đó.
- Cấp dưới có thể là: phòng khai thác, khai thác viên, tổ trưởng, cán bộ QLĐL, đại lý. Cấp trên là cấp trực tiếp quản lý và nhận báo cáo của cấp dưới (ví dụ: cấp trên của các phòng khai thác là phòng QLĐL; cấp trên của đại lý có thể là CB QLĐL, khai thác viên hay tổ trưởng).

| Mã QT | Máy/Tay | Diễn giải |
|---|---|---|
| AC01.01 | Thủ công | Cấp dưới làm Bảng đề nghị cấp ấn chỉ, nêu rõ: Tên/Mã cấp dưới; Số lượng quyển đề nghị cấp; Từ seri - đến seri (cấp trên ghi sau); Tên/mã đại lý nhận ấn chỉ |
| AC01.02 | Thủ công | Gởi bảng đề nghị cho cấp trên xem xét để duyệt cấp ấn chỉ |
| AC01.03 | Thủ công | Cấp trên nhận bảng đề nghị |
| AC01.04 | Máy/thủ công | Cấp trên xem xét cấp dưới về tình hình thanh quyết toán ấn chỉ: nếu tham gia hệ thống (ví dụ CB QLĐL) in báo cáo từ hệ thống về tình hình sử dụng ấn chỉ của cấp dưới; nếu không, kiểm tra dựa vào sổ theo dõi. Nếu cấp dưới nhận ấn chỉ giao cho đại lý mới, cấp trên kiểm tra đại lý có hợp đồng hay chưa (tra cứu tên đại lý trong hệ thống qua giao diện tìm kiếm nếu truy cập được) |
| AC01.05 | Máy/thủ công | Cấp trên cấp ấn chỉ: dùng giao diện nhập liệu nếu tham gia hệ thống, nếu không ghi vào sổ theo dõi. Cần đủ: Tên/Mã số cấp dưới; Số quyển ấn chỉ thực cấp; Số seri (từ số - đến số); Tên/Mã đại lý nhận ấn chỉ |
| AC01.06 | Máy/Thủ công | Cấp dưới ký xác nhận giao nhận ấn chỉ: confirm trong hệ thống nếu tham gia, nếu không ký tay vào sổ theo dõi của cấp trên |
| AC01.07 | Thủ công | Cấp dưới ghi vào sổ theo dõi của mình để đối chiếu, theo dõi sau này |

- Điều chỉnh cấp phát: khi số lượng hay seri giao cho đại lý khác với lúc khai báo với cấp trên trước đó.

| Mã QT | Máy/Tay | Diễn giải |
|---|---|---|
| AC01.08 | Thủ công | Cấp dưới làm bảng điều chỉnh cấp ấn chỉ, nêu rõ: Tên/mã cấp dưới; Tên/mã đại lý đã nhận ấn chỉ; Phần đã đề nghị cấp (option): số quyển, số seri từ số - đến số; Phần thực tế đã cấp: số quyển, số seri từ số - đến số; Cấp dưới ký vào bảng đề nghị |
| AC01.09 | Thủ công | Cấp dưới gởi bảng điều chỉnh lên cấp trên |
| AC01.10 | Thủ công | Cấp trên nhận đề nghị |
| AC01.11 | Máy | Cấp trên cập nhật thông tin với sự hổ trợ của hệ thống: hệ thống truy cập lại thông tin cấp ấn chỉ trước đó; người dùng nhập thông tin điều chỉnh |

### AC02 - Quy trình phát hành lại ấn chỉ

- Áp dụng khi ấn chỉ bị khách hàng làm mất hay hư hỏng trong quá trình sử dụng.

| Mã QT | Máy/Tay | Diễn giải |
|---|---|---|
| AC02.01 | Thủ công | Nếu mất: khách hàng làm đơn cớ mất có xác nhận của công an. Nếu hỏng: giao nộp lại ấn chỉ |
| AC02.02 | Thủ công | Khách hàng nộp hồ sơ: Đơn cớ mất (nếu mất); Ấn chỉ cũ (nếu hư hỏng) |
| AC02.03, AC02.04 | Thủ công | Khách hàng gởi hồ sơ cho người đã phát hành ấn chỉ (khai thác viên, đại lý) hoặc gởi trực tiếp về công ty |
| AC02.05 | Thủ công | Nếu gởi cho người đã phát hành thì người này có trách nhiệm chuyển toàn bộ hồ sơ cho người có thẩm quyền xem xét, giải quyết |
| AC02.06 | Máy và thủ công | Máy hổ trợ tìm kiếm thông tin giúp người có thẩm quyền xác minh tính chính xác; thủ công: người dùng tự quyết định có phát hành lại hay không |
| AC02.07 | Thủ công | Sau khi được đồng ý của người có thẩm quyền, người phát hành lại phát hành lại ấn chỉ cho khách hàng |
| AC02.08, AC02.09 | Thủ công | Người phát hành lại ghi nhận vào sổ theo dõi và chuyển ấn chỉ mới cho khách hàng |
| AC02.10 | Thủ công | Người phát hành chuyển thông tin cho cán bộ quản lý để nhập liệu vào hệ thống |
| AC02.11 | Máy | CB QLĐL cập nhật số liệu vào hệ thống |
| AC02.12, AC02.13 | Thủ công | Nếu yêu cầu phát hành lại không được chấp thuận, người phát hành lại phải thông báo cho khách hàng biết |

### AC03 - Quy trình thu hồi ấn chỉ

- Sử dụng khi phòng QLĐL muốn thu hồi lại ấn chỉ đã cấp cho cấp dưới; trừ tồn kho ấn chỉ của cấp dưới, tăng tồn kho ấn chỉ của cấp trên.
- Phạm vi áp dụng:
  - Tại tổng công ty: cấp trên là phòng kế toán, cấp dưới là các công ty thành viên.
  - Tại công ty thành viên: cấp trên là CB QLĐL, cấp dưới là các phòng khai thác.

| Mã QT | Máy/Tay | Diễn giải |
|---|---|---|
| AC03.01 | Máy | Cấp trên truy cập hệ thống xem tồn kho ấn chỉ của cấp dưới, quyết định số lượng cần thu hồi |
| AC03.02 | Thủ công | Cấp trên gởi bảng yêu cầu thu hồi ấn chỉ cho cấp dưới; nội dung có số lượng ấn chỉ yêu cầu thu hồi theo từng loại |
| AC03.03 | Thủ công | Cấp dưới nhận yêu cầu |
| AC03.04 | Thủ công | Cấp dưới thu hồi ấn chỉ của cấp dưới mình; nếu tham gia hệ thống (công ty thành viên) có thể in báo cáo tồn kho của các cấp dưới mình (các phòng khai thác) |
| AC03.05 | Máy và thủ công | Nếu cấp dưới tham gia hệ thống: cập nhật số liệu vào hệ thống để theo dõi; nếu không: ghi nhận vào sổ theo dõi |
| AC03.06 | Thủ công | Gởi ấn chỉ và bảng kê cho cấp trên |
| AC03.07 | Thủ công | Cấp trên nhận ấn chỉ và bảng kê |
| AC03.08 | Máy | Cấp trên cập nhật số liệu vào hệ thống dựa vào bảng kê |

### AC04 - Quy trình khai báo mất ấn chỉ

- Áp dụng khi ấn chỉ chưa được phát hành nhưng bị mất.

| Mã QT | Máy/Tay | Diễn giải |
|---|---|---|
| AC04.01, AC04.02 | Thủ công | Cấp dưới làm báo cáo mất ấn chỉ gởi cho cấp trên |
| AC04.03 | Thủ công | Cấp trên nhận báo cáo |
| AC04.04 | Thủ công | Cấp trên kiểm tra tính chính xác của thông tin và quyết định có chấp nhận khai báo mất hay không |
| AC04.05 | Máy | Nếu chấp thuận, cấp trên truy cập hệ thống cập nhật tình trạng cho ấn chỉ; hệ thống hổ trợ giao diện tìm kiếm ấn chỉ nhanh chóng, thuận tiện |
| AC04.06 | Thủ công | Sau khi tình trạng ấn chỉ đã được cập nhật, cấp trên tiến hành tiếp các bước khác như trong quy định của công ty |

### AC05 - Quy trình kiểm kê tình hình sử dụng ấn chỉ

- Sử dụng kiểm kê định kỳ hay đột xuất.
- Phạm vi áp dụng:
  - Tại tổng công ty: cấp trên là phòng kế toán, cấp dưới là các công ty thành viên.
  - Tại công ty thành viên: cấp trên là CB QLĐL, cấp dưới là các phòng khai thác.

| Mã QT | Máy/Tay | Diễn giải |
|---|---|---|
| AC05.01 | Thủ công | Thành lập ban kiểm kê: phòng kế toán thống kê, CBQLĐL, phòng bồi thường,… |
| AC05.02 | Thủ công | Lên lịch làm việc chi tiết |
| AC05.03 | Thủ công | Gởi thông báo kiểm kê cho các phòng khai thác biết trước để chẩn bị |
| AC05.04 | Thủ công | Cấp dưới nhận thông báo kiểm kê |
| AC05.05 | Máy/thủ công | Cấp dưới kiểm kê với các cấp dưới mình; máy hổ trợ in báo cáo tồn kho nếu tham gia hệ thống (công ty thành viên); thủ công: đối chiếu số liệu dựa trên sổ sách đã ghi nhận trước đó |
| AC05.06 | Thủ công | Cấp trên và cấp dưới đối chiếu số liệu; thông tin đối chiếu phải chi tiết đến từng seri ấn chỉ |
| AC05.06 | Máy | Sau khi đối chiếu, số liệu kiểm kê phải nhập vào máy; số liệu lần kiểm kê được dùng để tính tồn kho sau này |
| AC05.07 | Thủ công | Lập biên bản đối chiếu ấn chỉ có ký xác nhận giữa 2 bên |

### AC06 - Quy trình khai báo phát sinh tạm thời

- Mục đích: cập nhật kịp thời trạng thái phát hành của ấn chỉ (qua điện thoại, fax, báo cáo nhanh). Ấn chỉ ở trạng thái khai báo phát sinh tạm thời chưa có giá trị về mặt quyết toán.

| Mã QT | Máy/Tay | Diễn giải |
|---|---|---|
| AC06.01 | Thủ công | Cấp dưới là cấp trực tiếp nhận ấn chỉ từ CB QLĐL; khi có phát sinh phải báo cáo cho cấp trên. Thời gian báo cáo khác nhau tùy cấp độ quản lý và quy định từng công ty; cấp độ quản lý càng cao thì thời điểm phát hành càng được cập nhật chậm (ví dụ: đại lý báo ngay cho khai thác viên; cuối ngày khai thác viên tổng hợp báo cáo CB QLĐL) |
| AC06.02 | Thủ công | Cán bộ quản lý nhận báo cáo (fax, điện thoại, báo cáo nhanh,…) |
| AC06.03 | Máy | Cán bộ quản lý truy cập hệ thống, cập nhật trạng thái ấn chỉ là "Đã phát hành", ghi nhận thời gian phát hành và nguồn thông tin cung cấp (fax, điện thoại, báo cáo nhanh) |

### AC07 - Quy trình quyết toán ấn chỉ - khai báo phát sinh chính thức

- Sử dụng khi cấp dưới muốn thanh quyết toán ấn chỉ với CBQLĐL. Số liệu trong quy trình này có giá trị thanh quyết toán về hoa hồng, phí.

| Mã QT | Máy/Tay | Diễn giải |
|---|---|---|
| AC07.01 | Thủ công | Cấp dưới là cấp nhận trực tiếp ấn chỉ từ CB QLĐL; muốn thanh quyết toán phải nộp bảng kê tình hình sử dụng ấn chỉ và cùi cuốn ấn chỉ |
| AC07.02 | Thủ công | CB QLĐL kiểm tra cùi, bảng kê về số liệu |
| AC07.03 | Máy/thủ công | CB QLĐL tận dụng tính năng hệ thống: in báo cáo tình hình khai báo phát sinh tạm thời; in báo cáo tồn kho; dựa vào số liệu báo cáo, bảng kê, cùi để quyết định số liệu báo cáo của cấp dưới đúng hay sai |
| AC07.04 | Máy | Nếu số liệu hợp lệ, CB QLĐL cập nhật trạng thái ấn chỉ là đã phát hành, nguồn thông tin cung cấp là "bảng kê"; số liệu này dùng để tính doanh thu và chi quyết toán hoa hồng cho cấp dưới |

### AC08 - Quy trình mượn ấn chỉ

- Xảy ra khi:
  - 2 công ty thành viên muốn mượn ấn chỉ của nhau.
  - 2 phòng khai thác trong cùng một công ty muốn mượn ấn chỉ của nhau.
- a/ Mượn giữa các công ty thành viên, gồm các quy trình nhỏ:
  - Kế toán tổng công ty: thu hồi ấn chỉ của công ty cho mượn (xem AC03).
  - Kế toán tổng công ty: cấp phát ấn chỉ cho công ty cần mượn (xem AC01).
- b/ Mượn giữa các phòng trong công ty:
  - CB QLĐL của công ty: thu hồi ấn chỉ của phòng cho mượn (xem AC03).
  - CB QLĐL của công ty: cấp phát ấn chỉ cho phòng muốn mượn (xem AC01).

## Các ghi chú cho các ấn chỉ BHCN

| STT | Tên ấn chỉ | Đặc điểm | Ghi chú |
|---|---|---|---|
| 1 | BH SKGV BM Vũng Tàu (BH nhóm) | Không số. Có ghi BMVT địa chỉ liên lạc. Không nội dung | In tờ? TCT in hay đ/v in? Chi phí in ấn -> chi phí Văn phòng phẩm/ chi phí X? TCT có quan tâm khi đã khoán chi phí? |
| 2 | BH SKGV BM Long An (BH nhóm) | Không số. Có ghi BM LA địa chỉ liên lạc. Có nội dung: Số CN,… nhưng không có Số HĐBH | In tờ? TCT in hay đ/v in? Chi phí in ấn -> chi phí Văn phòng phẩm/ chi phí X? TCT có quan tâm khi đã khoán chi phí? |
| 3 | BHTN HS24/7 BM Bình Dương (BH nhóm) | Không số. Có ghi BMBD địa chỉ liên lạc. Có nội dung: Số CN, Số HĐBH,… | In tờ. TCT in hay đ/v in? Chi phí in ấn -> chi phí Văn phòng phẩm/ chi phí X? TCT có quan tâm khi đã khoán chi phí? |
| 4 | BH TD đối với HS – BM AG (BH Nhóm) | Không số. Có ghi BMAG địa chỉ liên lạc. Không nội dung | In tờ. TCT in hay đ/v in? Chi phí in ấn -> chi phí Văn phòng phẩm/ chi phí X? TCT có quan tâm khi đã khoán chi phí? |
| 5 | BH kết hợp CN | Không số trên tập (Quyển số…, từ số…, đến số…). Có nội dung: Số CNBH, HĐBH,… Có bảng kê tổng hợp CNBH (25 dòng) | In tập. TCT in hay đ/v in? |
| 6 | BH SK toàn diện | Có ghi từ 000001 đến…000800. Có nội dung: Số CNBH,… | In tập. Số này đơn vị tự in thêm hay TCT in luôn từ đầu? |
| 7 | BH TN con người | Không số trên tập (Quyển số…, từ số…, đến số…). Có nội dung: CNBH, HĐBH,… | In tập. Đ/v in hay TCT in |

## Phân tích dữ liệu

### Cấu trúc tổ chức

- Nội bộ:
  - Theo hình cây; luôn có tổ chức cao nhất là gốc. Dưới gốc là các đơn vị, Phòng/Ban/Trung tâm. Mỗi đơn vị có nhiều phòng khai thác/quản lý. Trong 01 phòng khai thác có nhiều khai thác viên (KTV). Các KTV nhận ấn chỉ đi bán hoặc giao cho các đại lý bán lẻ bán.
  - Ví dụ: Tổng Công ty → An Giang / Bắc Giang → Phòng kế toán / Phòng KT 01 → …
- Đối tác đại lý tổ chức:
  - Cũng tổ chức theo hình cây; có thể hợp tác với 01 đơn vị bảo hiểm trong công ty bảo hiểm hoặc với chính Cty bảo hiểm (gốc tổ chức).
  - Khi đại lý tổ chức hợp tác với đơn vị, họ có thể phân phối ấn chỉ xuống các tổ chức cấp con → cấu trúc phân phối của Cty bảo hiểm có thêm nhiều cấp con.
  - Khi hợp tác với Cty bảo hiểm có 02 hình thức phân phối:
    - Hình thức 01: Phân phối từ Cty bảo hiểm (gốc của tổ chức bảo hiểm) đến gốc của tổ chức đại lý.
    - Hình thức 02: Phân phối theo định nghĩa.

### Thông tin ấn chỉ

- Ấn chỉ: là chứng nhận bảo hiểm đã được in theo quyển/tập/tờ. Một ấn chỉ có mã số ấn chỉ (số series), thuộc một quyển/tập/tờ, một sản phẩm BH thuộc một nghiệp vụ BH, mẫu. Thông tin thông thường trên ấn chỉ (tùy sản phẩm BH):
  - Người thụ hưởng: họ tên, địa chỉ, số điện thoại
  - Số tiền bảo hiểm (có thể nhiều số tiền BH khác nhau cho từng nghiệp vụ BH)
  - Tổng phí bảo hiểm (có thể nhiều phí BH cho mỗi nghiệp vụ BH)
  - Hiệu lực bảo hiểm: từ ngày, giờ… đến ngày, giờ
  - Đối tượng bảo hiểm: tùy sản phẩm, có các thuộc tính mô tả khác nhau (BH xe: biển số xe, số khung, số máy; BH tai nạn con người: họ tên, ngày sinh, CCCD,…)
- Thông tin cần quản lý trong module ấn chỉ: mẫu, loại hình nghiệp vụ, số series,…, tình trạng (đã bán/phát hành, đơn vị nào quản lý, ai đang nắm giữ).
- Quản lý theo quyển/tập/tờ gồm: mẫu (ghi nhận theo quyết định ban hành mẫu), loại hình nghiệp vụ, đối tượng BH,…

Danh mục mẫu ấn chỉ:

| Mẫu | Loại hình nghiệp vụ | Đối tượng BH | Mô tả mẫu | Đơn vị | Số lượng | Còn sử dụng |
|---|---|---|---|---|---|---|
| 67/2023M | BH XeCG | Xe gắn máy | Giấy chứng nhận bảo hiểm tự nguyện mô tô - xe máy | Quyển | 10 | 1 |
| 67/2023V | BH XeCG | Xe ô tô | Giấy chứng nhận bảo hiểm bắt buộc – tự nguyện của chủ xe ô tô | Quyển | 10 | 1 |
| BHTN247 | BHCN | Con người | Giấy chứng nhận bảo hiểm tai nạn thân thể học sinh 24 giờ ngày đêm | Tờ | 8 | 1 |
| BHSKTD | BHCN | Con người | Giấy chứng bảo hiểm sức khỏe toàn diện | Tờ | 8 | 1 |

- Mỗi loại ấn chỉ được in, đưa vào quản lý, lưu hành, phát hành qua phiếu nhập. Mỗi lần in và nhập vào hệ thống quản lý có thể có nhiều mẫu ấn chỉ được in và nhập.
- Ví dụ phiếu nhập PN250001, ngày nhập 06/03/2025, có: Mã Phiếu, Ngày nhập, Loại ấn chỉ, Từ số, Đến số, S.Lượng, Đơn giá, Thành tiền, Chứng từ đính kèm. Ví dụ dòng: 67/2023M, từ số 250000001, đến số 250020000, S.Lượng 2.000, đơn giá 4.000, thành tiền 8.000.000.

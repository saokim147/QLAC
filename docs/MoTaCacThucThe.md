# Mô tả các thực thể

## Ấn phẩm

- Ấn phẩm là các sản phẩm in ấn được sử dụng quá trình vận hành của 01 tổ chức. VD giấy in sẵn Header (logo, tên tổ chức, địa chỉ liên lạc,…), phong bì, giấy khen, …
- Ấn phẩm trong Cty BH cần quản lý theo đơn vị được phân phối. VD giấy in sẵn tiêu đề theo túi (gram giấy), khi nhận của nhà cung cấp sẽ là theo thùng (thường 01 thùng có 5 gram).
- Ấn phẩm được quản lý theo đơn vị phân phối, đơn vị quản lý – tùy theo nhu cầu quản lý. VD giấy in: đơn vị phân phối theo thùng, đơn vị quản lý theo gram giấy. Thông thường quản lý số lượng theo đơn vị đóng gói của ấn phẩm (trong VD trên là gram giấy).
- Ấn phẩm sẽ được in theo một mẫu nào đó được phê duyệt. Một mẫu ấn phẩm có ngày phê duyệt từ một cấp có thẩm quyền trong tổ chức.
- Mỗi ấn phẩm có thể có nhiều lần in khác nhau (vào các ngày khác nhau, với các nhà in khác nhau), được in bởi một hoặc nhiều nhà in, được nhập về tổ chức vào các ngày khác nhau.

## Ấn chỉ

- Ấn chỉ là một loại ấn phẩm đặc biệt được sử dụng trong tổ chức cho một mục đích cụ thể.
- Ấn chỉ BH là một mẫu chứng nhận BH (CNBH) in sẵn theo một mẫu in đã được đóng dấu ký tên sẵn của tổ chức, có số CNBH,…
- Ấn chỉ BH in sẵn thông tin về 01 sản phẩm bảo hiểm. Khi ấn chỉ cấp cho người mua thì nó cũng chứng nhận cho giao kết hợp đồng BH đã được thỏa thuận giữa nhà BH và người mua BH.
- Các thông tin trên ấn chỉ phụ thuộc vào yêu cầu của một sản phẩm BH.

## Nhà in (nhà phân phối, nhà cung cấp)

Thuộc tính:
- Tên tổ chức
- Mã số thuế (số giấy phép kinh doanh): sử dụng để định danh tổ chức. Các tổ chức con được hạch toán phụ thuộc (không có MST riêng) sẽ có MST tổ chức cha & kèm phần mở rộng đánh thứ tự từ 001 trở đi.
- Địa chỉ
- Ngành nghề hoạt động

## Sản phẩm BH

Là một tài liệu mô tả các thông tin:
- Tên sản phẩm
- Các quyền lợi bảo hiểm người được BH sẽ được hưởng khi xảy ra sự kiện BH. VD tai nạn khi lưu thông trên đường, xe bị mất cắp, hàng hóa bị hư hỏng trên đường vận chuyển,…
- Mỗi sản phẩm có Số tiền BH – số tiền người mua BH được hưởng (hoặc một người khác – theo thỏa thuận) khi có tổn thất xảy ra, và phí BH (số tiền người mua BH phải đóng cho Cty BH) nhất định.
- Mỗi quyền lợi có thể có STBH và phí BH tương ứng. Phí BH được tính theo 01 công thức nào đó dựa trên STBH (VD theo tỉ lệ phần trăm của STBH).
- Phí BH thực sự ghi nhận (doanh thu) không nhất thiết bằng phí BH của sản phẩm; có thể thay đổi khi thỏa thuận với KH, hoặc giảm giá theo chiến dịch kích cầu,… Tất cả trường hợp này đều có sự phê duyệt ở cấp có thẩm quyền nhất định.
- Các điều kiện & điều khoản, phạm vi (địa lý, độ tuổi, giới tính,…).

## CNBH

- Chứng nhận BH là một ghi nhận tóm tắt cho thỏa thuận hợp đồng BH (theo 01 sản phẩm BH nào đó) giữa Cty BH & người mua BH.
- Ấn chỉ sẽ trở thành CNBH khi đã điền đầy đủ các thông tin cần thiết để ghi nhận cho một HĐBH và được cấp cho người mua BH.

Các thông tin 01 CNBH thường bao gồm:
- Tên sản phẩm, Cty BH
- Người mua BH (không bắt buộc cho một số sản phẩm)
- Người thụ hưởng (không bắt buộc)
- Đối tượng được bảo hiểm (VD: sản phẩm BH liên quan đến xe thì thông thường đối tượng BH là chiếc xe; người mua BH – người sở hữu xe – cũng thường là người thụ hưởng khi xe có tổn thất)
- Tùy theo đối tượng bảo hiểm mà có thông tin mô tả khác nhau:
  - Xe: biển số xe, số khung (bắt buộc), số máy (bắt buộc)
  - Con người: Họ tên, SĐT, ngày sinh,…
- Hiệu lực BH (cũng là hiệu lực hợp đồng BH): Ngày bắt đầu, ngày kết thúc BH
- Số tiền BH
- Phí BH, thuế VAT

## Khách hàng

Thông tin mô tả cho khách hàng (người được BH):
- Tên người được BH
- Thuộc lớp KH nào (nhà cung cấp, phân phối, KH được BH)
- Là cá nhân hay tổ chức
- Nếu là cá nhân, thông tin cần mô tả:
  - Ngày sinh, nơi sinh
  - Nghề nghiệp
  - CCCD/Passport
- Nếu là tổ chức, thông tin bắt buộc:
  - MST
  - Ngành nghề hoạt động
- Số điện thoại
- Địa chỉ

Ghi chú về sử dụng ấn chỉ BH:
- Ấn chỉ BH được in ra để nhân viên/đại lý bán các sản phẩm bảo hiểm dễ dàng hơn. Thông thường thông tin trên CNBH chỉ ghi tên người được bảo hiểm (cũng là người thụ hưởng).
- Mỗi sản phẩm BH có qui định khác nhau về người được bảo hiểm (VD BH xe: người được bảo hiểm phải là người sở hữu xe).
- Được triển khai cho các sản phẩm bảo hiểm đơn giản, STBH cố định. Để không phải tạo quá nhiều mã KH (cho các giao dịch với phí BH quá nhỏ), sẽ tạo một mã khách hàng đặc biệt (KH vãng lai) dùng chung cho các loại KH này; thông tin KH cụ thể được lưu ngay trên CNBH.

## Kho ấn phẩm, ấn chỉ

Là một thực thể cho biết số lượng:
- Các loại ấn chỉ, ấn phẩm được nhập về khi nào?
- Các loại ấn chỉ, ấn phẩm được phân phối về đơn vị/cá nhân nào quản lý? Khi nào?
- Các loại ấn chỉ được bán cho KH nào? Khi nào?
- Các loại ấn chỉ, ấn phẩm được hủy khi nào? Bởi ai?
- Các loại ấn chỉ được cấp mới (hủy CNBH cũ, cấp CNBH mới với nội dung như cũ)

Thuộc tính đề nghị cho kho:
- Mã phiếu (mỗi phiếu nhập và xuất có mã khác nhau)
- Loại phiếu
- Loại ấn chỉ/ấn phẩm
- Số lượng ấn chỉ/ấn phẩm
- Đơn vị giao
- Người giao
- Đơn vị nhận
- Người nhận
- Ngày giao dịch
- Người ghi nhận giao dịch
- Chứng từ phê duyệt đính kèm

## Báo cáo

- Số lượng ấn phẩm, ấn chỉ tồn kho (chưa bán) đang ở đơn vị, cá nhân nào lưu giữ theo tháng, quí, năm
- Số lượng ấn phẩm, ấn chỉ đã tiêu thụ (đã bán, đã hủy, sử dụng) theo ngày, tháng, quí, năm, đơn vị
- Doanh thu theo ngày, tháng, năm theo đơn vị, loại ấn chỉ

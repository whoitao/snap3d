[English](../../README.md) | [简体中文](./README.zh-CN.md) | [繁體中文](./README.zh-TW.md) | [日本語](./README.ja-JP.md) | [한국어](./README.ko-KR.md) | [Français](./README.fr-FR.md) | [Deutsch](./README.de-DE.md) | [Español](./README.es-ES.md) | [Português](./README.pt-BR.md) | [Русский](./README.ru-RU.md) | [العربية](./README.ar-SA.md) | [हिन्दी](./README.hi-IN.md) | [Bahasa Indonesia](./README.id-ID.md) | **Tiếng Việt**

# Snap3D

Công cụ mô hình hóa 3D và bố trí cảnh nhẹ, sẵn sàng sử dụng. Kéo các asset cơ bản, chỉnh thông số và lắp ghép mô hình, cảnh 3D trong vài phút, sau đó xuất ra định dạng chuẩn.

## Bản demo trực tuyến

[https://www.snap3d.top](https://www.snap3d.top)

## Tổng quan giao diện

### Loại dự án

- **Cảnh chung** (m): sản phẩm, lắp đặt, ý tưởng
- **Trưng bày thiết bị gia dụng** (cm): chi tiết sản phẩm, ảnh chính thương mại điện tử
- **Bố trí không gian** (m): không gian ở và thương mại
- **Linh kiện công nghiệp** (mm): ốc vít, bánh răng, vòng bi

Khi tạo dự án, bạn chọn loại; trình biên tập khởi tạo đơn vị, camera mặc định, vật liệu và môi trường khả dụng, danh mục asset và giới hạn cảnh (số node, tam giác, đèn đổ bóng) cho loại đó.

### Bố cục trình biên tập

![Bố cục trình biên tập Snap3D](../images/vi-VN/editor-layout.png)

Trình biên tập là không gian làm việc một trang: thanh dự án và thao tác ở trên, thư viện asset bên trái, canvas 3D cùng thanh công cụ xem ở giữa, dock phân cấp và inspector bên phải, thanh trạng thái ở dưới. Các thanh chia giữa Phân cấp và Inspector, cũng như giữa canvas và dock, có thể kéo được.

### Mô tả khu vực

- **Thanh trên** (đầu trang): tên dự án và quay lại bên trái; trạng thái lưu ở giữa; hoàn tác / làm lại, lịch sử phiên bản, lưu, xuất bản / chia sẻ, menu xuất và ảnh đại diện tài khoản bên phải.
- **Thư viện asset** (trái): bảng một cột với các tab Hình học, Asset, Vật liệu và Cảnh cùng ô tìm kiếm chung; nhấp hoặc kéo để thêm đối tượng; mặc định mở tab Vật liệu.
- **Canvas 3D** (giữa): điều hướng, chọn, xem trước điểm thả và tay nắm biến đổi chọn đơn / chọn nhiều; nút thu gọn dock phải ở góc trên bên phải.
- **Thanh công cụ xem** (trên canvas): di chuyển / xoay / thu phóng, không gian thế giới / cục bộ, bắt điểm, lưới, lấy nét lựa chọn, cùng các nút căn chỉnh, phân bố và nhóm / bỏ nhóm.
- **Dock phải** (phải): phân cấp bên trái và inspector bên phải, đều có thể thu gọn; phân cấp quản lý quan hệ cha-con, hiển thị và khóa, inspector chỉnh sửa biến đổi, tham số hình học, vật liệu, đèn, camera và môi trường.
- **Thanh trạng thái** (cuối trang): người dùng hiện tại bên trái, bản quyền ở giữa, số đối tượng / tam giác, rev dự án và trợ giúp phím tắt bên phải.

## Chỉnh sửa đối tượng

### Căn chỉnh

![Ví dụ căn chỉnh](../images/vi-VN/align.png)

Chọn hai hoặc nhiều node cấp cao nhất chưa khóa, dùng các nút căn chỉnh trên thanh công cụ xem để đưa một cạnh của mỗi mục về cùng phía của giới hạn lựa chọn: trái / phải theo X, dưới / trên theo Y, sau / trước theo Z.

### Phân bố

![Ví dụ phân bố](../images/vi-VN/distribute.png)

Chọn ba mục trở lên, dùng «Khoảng cách ngang» (X) hoặc «Khoảng cách dọc» (Y): các mục được sắp xếp theo tâm hiện tại, tâm của mục đầu và cuối được giữ cố định, các tâm ở giữa được chèn đều nhau.

## Xem trước dự án

Xuất bản / chia sẻ tạo ảnh chụp bất biến, có thể xem trên trình duyệt qua liên kết, không cần đăng nhập.

- **Xe đạp**: [Mở bản xem trước](https://www.snap3d.top/share/p1bYsYWyphMz-w0iSIBebLmBUfDC_PBk)
- **Quạt điện**: [Mở bản xem trước](https://www.snap3d.top/share/_l_-S3sWHc9zn4wkLQwqH-OlNpngK4Ru)

## Bắt đầu

Yêu cầu Node.js ≥ 22.23.4 và pnpm 12.

```bash
pnpm install
cp .env.example .env
pnpm db:bootstrap
pnpm dev
```

## Tập lệnh

```bash
pnpm dev           # Chạy song song ba ứng dụng
pnpm build         # Build toàn bộ workspace
pnpm lint          # ESLint
pnpm typecheck     # TypeScript
pnpm test          # Kiểm thử đơn vị
pnpm format        # Prettier
pnpm check         # format:check + lint + typecheck
```

Cơ sở dữ liệu và Storage:

```bash
pnpm db:bootstrap  # Migration + seed + Storage (có thể chạy lại)
pnpm db:generate   # Tạo migration từ schema
pnpm db:migrate    # Chạy migration + RLS / guard
pnpm db:seed       # Vai trò (gồm người dùng thường), super admin và dữ liệu nghiệp vụ (3 loại / 16 vật liệu / 5 môi trường / 36 asset)
pnpm db:storage    # Tạo bucket covers / thumbnails / textures và kiểm tra đọc/ghi
pnpm db:backup     # Sao lưu bằng pg_dump và diễn tập khôi phục vào DB tạm
pnpm db:reset      # Đặt lại schema public / drizzle (chỉ môi trường phát triển)
```

## Liên hệ

- Email: [whoitao@163.com](mailto:whoitao@163.com)
- WeChat: [whoitao](https://weixin.qq.com/whoitao)

## Giấy phép

Dự án được phát hành theo giấy phép [GNU AGPL v3](LICENSE).
&copy; [whoitao](https://whoitao.top)

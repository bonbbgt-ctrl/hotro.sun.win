# HOTRO.SUN.WIN

Widget chat hỗ trợ tự động, giao diện responsive theo mẫu tham khảo. Backend chạy trên Cloudflare Workers + D1.

## Chức năng hiện có
- Màn hình chào, nhập tên, khung hội thoại, nút chủ đề nhanh, gửi tin nhắn và lịch sử hội thoại.
- Tin nhắn chào và phản hồi tự động; không giả danh nhân viên thật.
- Số hàng đợi ngẫu nhiên 200–800 chỉ là mô phỏng và được thông báo rõ cho khách.
- Trang quản trị nội dung tại `/admin.html`, bảo vệ bằng secret `ADMIN_TOKEN`.

## Cài đặt Cloudflare
1. Tạo D1 database tên `hotro-sun-win`.
2. Thay `REPLACE_WITH_D1_DATABASE_ID` trong `wrangler.toml` bằng ID D1 vừa tạo.
3. Chạy migration: `npx wrangler d1 migrations apply hotro-sun-win --remote`.
4. Đặt secret quản trị: `npx wrangler secret put ADMIN_TOKEN`.
5. Deploy: `npx wrangler deploy`.

## Quản trị
Mở `https://TEN-WORKER.workers.dev/admin.html`, nhập giá trị secret ADMIN_TOKEN, sau đó tải cấu hình và chỉnh tên thương hiệu, tên trợ lý, lời chào, thông báo tự động và thông báo hàng đợi.

## API
- `GET /api/config`
- `POST /api/session` với JSON `{"name":"Tên hiển thị"}`
- `GET /api/session/:id/messages`
- `POST /api/session/:id/messages` với JSON `{"message":"..."}`
- `GET /api/admin/settings` (Bearer ADMIN_TOKEN)
- `PUT /api/admin/settings` (Bearer ADMIN_TOKEN)

Lưu ý: đây là trợ lý tự động, chưa có chức năng nhân viên thật hoặc chuyển tiếp hội thoại. Không hiển thị hàng đợi mô phỏng như lượt phục vụ thực tế.

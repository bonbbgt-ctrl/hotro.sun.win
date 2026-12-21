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

## Transaction integration API

Worker này cung cấp lớp tiếp nhận sự kiện giao dịch từ hệ thống nguồn. Nó **không tự sinh dữ liệu giao dịch** và không thể đọc trực tiếp database của một nền tảng khác nếu chưa được cấp kết nối.

### Cấu hình secret

Tạo token riêng cho webhook, không dùng ADMIN_TOKEN:
`npx wrangler secret put TRANSACTION_INGEST_TOKEN`

Hệ thống giao dịch nguồn phải gửi:
- `POST /api/integrations/transactions/events`
- Header: `Authorization: Bearer <TRANSACTION_INGEST_TOKEN>`
- JSON gồm `eventId`, `accountId`, `type`, `occurredAt`, `payload`; có thể thêm `amount`, `currency`, `status`, `reference`, `source`.

Các `type` được hỗ trợ: `deposit`, `bet`, `login`, `risk`, `prize_hold`, `prize_release`, `withdrawal`.

Ví dụ payload minh họa cấu trúc (không phải giao dịch thật):
```json
{
  "eventId": "source-event-0001",
  "accountId": "ACCOUNT_ID_FROM_SOURCE",
  "type": "deposit",
  "occurredAt": "2026-12-18T10:10:21+07:00",
  "amount": 3000000,
  "currency": "VND",
  "status": "success",
  "reference": "SOURCE_REFERENCE",
  "source": "operator-system",
  "payload": { "channel": "bank_transfer" }
}
```

Tra cứu dữ liệu đã tiếp nhận (chỉ quản trị):
`GET /api/admin/transactions/{accountId}` với `Authorization: Bearer <ADMIN_TOKEN>`.

Kiểm tra trạng thái lớp tiếp nhận:
`GET /api/integrations/transactions/health`.

Webhook có chống trùng theo `eventId`, giới hạn payload 12 KB và lưu dữ liệu nguồn cùng thời điểm tiếp nhận. API tra cứu chỉ trả những bản ghi đã được webhook gửi vào; nếu chưa kết nối nguồn, kết quả sẽ rỗng. Việc xác minh IP, cảnh báo rủi ro hoặc giữ/nhả thưởng phải dựa trên sự kiện được hệ thống nguồn gửi, không suy luận từ dữ liệu khách tự nhập.

## API
- `GET /api/config`
- `POST /api/session` với JSON `{"name":"Tên hiển thị"}`
- `GET /api/session/:id/messages`
- `POST /api/session/:id/messages` với JSON `{"message":"..."}`
- `GET /api/admin/settings` (Bearer ADMIN_TOKEN)
- `PUT /api/admin/settings` (Bearer ADMIN_TOKEN)

Lưu ý: đây là trợ lý tự động, chưa có chức năng nhân viên thật hoặc chuyển tiếp hội thoại. Không hiển thị hàng đợi mô phỏng như lượt phục vụ thực tế.

# ArizuBot V1 — Website + Backend

## Có gì trong bản này?
- Giữ website trang chủ và hai ảnh nền PC/Mobile.
- Backend Node.js + Express.
- Đăng nhập Discord OAuth2 với `identify guilds`.
- Trang dashboard hiển thị các server mà người đăng nhập là chủ sở hữu hoặc có quyền `Manage Server`.
- Đăng xuất và hủy session.
- Session lưu trong PostgreSQL; không dùng MemoryStore mặc định.

## Yêu cầu
- Node.js 20 trở lên.
- PostgreSQL database.
- Ứng dụng Discord Developer Portal.

## Cài đặt trên máy có Node.js
1. Mở thư mục `backend`.
2. Chạy `npm install`.
3. Sao chép `.env.example` thành `.env`.
4. Điền các biến môi trường.
5. Chạy `npm start`.
6. Mở `http://localhost:3000`.

## Cấu hình Discord OAuth2
Trong Discord Developer Portal, mở ứng dụng của bạn:
- OAuth2 > Redirects: thêm chính xác URL ở `DISCORD_REDIRECT_URI`.
- Ví dụ local: `http://localhost:3000/auth/discord/callback`
- Client ID và Client Secret đặt trong `backend/.env`.
- Scope được yêu cầu trong code: `identify` và `guilds`.

Không gửi Client Secret, SESSION_SECRET, token bot hoặc file `.env` cho người khác. Không commit `.env` lên GitHub.

## Dùng Acode + GitHub trên Android
Acode dùng để chỉnh sửa code và quản lý tệp. Acode không tự chạy dịch vụ Node.js công khai.
- Đẩy mã nguồn lên GitHub, nhưng tuyệt đối không đẩy `backend/.env`.
- Cần một máy chủ/hosting hỗ trợ Node.js để chạy backend.
- Cần PostgreSQL để lưu session.
- Khi deploy, đặt các biến môi trường trong phần Environment/Secrets của hosting.
- Cấu hình `DISCORD_REDIRECT_URI` thành URL HTTPS công khai của backend, rồi thêm đúng URL đó trong Discord Developer Portal.

## Ghi chú an toàn và phạm vi
- Đây là backend khởi đầu, chưa phải bản production hoàn chỉnh.
- Chưa có kết nối nhạc, AFK 24/7, quản lý bot bằng token, hệ thống thanh toán hay chỉnh avatar.
- Không bao giờ đặt bot token hoặc Discord Client Secret trong HTML/JS chạy trên trình duyệt.
- Trước khi mở công khai, cần bổ sung kiểm thử, giới hạn truy cập quản trị, giám sát lỗi và rà soát cấu hình bảo mật.

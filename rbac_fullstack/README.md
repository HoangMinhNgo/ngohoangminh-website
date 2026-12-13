# Ex3 – Fullstack RBAC (Node.js + Express + MongoDB + React CDN)

Bộ project này được dựng theo cấu trúc, tên trường, URI, Permission và mã lỗi trong tài liệu `Ex3. Fullstack RBAC - 20261.pdf`. Backend dùng Express 5, Mongoose, bcryptjs và JWT. Frontend dùng React 18 CDN, Babel Standalone và Axios như đề bài.

> **Lưu ý về dữ liệu seed:** `backend/seed.js` xóa dữ liệu hiện có trong ba collection `users`, `roles`, `permissions` của database được cấu hình trước khi tạo dữ liệu mẫu. Chỉ chạy khi `MONGODB_URI` trỏ tới database riêng `it4409_rbac` và ông chấp nhận reset dữ liệu trong database đó.

## 1. Yêu cầu môi trường

- Node.js 20 trở lên (đề xuất Node.js 22).
- npm.
- Tài khoản MongoDB Atlas và một Cluster đang hoạt động.
- VS Code, khuyến nghị cài extension **Live Server**.
- Trình duyệt Chrome hoặc Edge.

## 2. Cấu hình MongoDB Atlas

1. Đăng nhập MongoDB Atlas và tạo/chọn một Project.
2. Tạo một Cluster (nếu chưa có).
3. Vào **Database Access** → tạo Database User với username/password riêng cho bài tập.
4. Vào **Network Access** → Add IP Address → thêm IP hiện tại của máy đang chạy Backend. Khi chuyển Backend lên Render, cần bổ sung outbound IP của Render theo hướng dẫn Render; không nên giữ `0.0.0.0/0` trong production.
5. Chọn **Database** → **Connect** → **Drivers** → Node.js để lấy connection string.
6. Dùng database name `it4409_rbac` trong connection string. Ví dụ:

```text
mongodb+srv://DB_USERNAME:DB_PASSWORD@cluster0.xxxxx.mongodb.net/it4409_rbac?retryWrites=true&w=majority
```

Nếu mật khẩu có ký tự đặc biệt như `@`, `#`, `/`, `?`, cần URL-encode phần mật khẩu. Không chia sẻ connection string hoặc mật khẩu thật.

## 3. Cấu hình Backend

Mở PowerShell tại thư mục project:

```powershell
cd backend
Copy-Item .env.example .env
npm install
```

Mở `backend/.env`, sửa ít nhất các biến:

```env
PORT=3001
MONGODB_URI=mongodb+srv://.../it4409_rbac?retryWrites=true&w=majority
JWT_SECRET=CHUOI_NGAU_NHIEN_DAI_IT_NHAT_32_KY_TU
ACCESS_TOKEN_TTL=3600
CORS_ORIGINS=http://127.0.0.1:5500,http://localhost:5500
```

Có thể tạo JWT secret ngẫu nhiên bằng PowerShell:

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

### Thông tin seed

Trong `.env`, thay email, họ tên và mật khẩu demo bằng thông tin đúng theo nhóm/giảng viên yêu cầu. Các biến gồm:

- `SEED_ADMIN_EMAIL`, `SEED_ADMIN_NAME`, `SEED_ADMIN_PASSWORD`
- `SEED_MANAGER_EMAIL`, `SEED_MANAGER_NAME`, `SEED_MANAGER_PASSWORD`
- `SEED_AUDITOR_EMAIL`, `SEED_AUDITOR_NAME`, `SEED_AUDITOR_PASSWORD`
- `SEED_MEMBER_EMAIL`, `SEED_MEMBER_NAME`, `SEED_MEMBER_PASSWORD`

Mật khẩu mẫu cần có tối thiểu 8 ký tự, chữ hoa, chữ số và ký tự đặc biệt.

Sau khi kiểm tra chắc chắn database đang dùng là `it4409_rbac`, chạy seed:

```powershell
npm run seed
```

Seed tạo 10 Permission, 5 Role mặc định/mẫu và 4 User. Role `tro-giang` là role tùy chỉnh và được gán cho tài khoản Member để đáp ứng yêu cầu dữ liệu tối thiểu. Lệnh seed in ra ID User và Role trong Terminal; dùng các ID đó khi chạy Postman.

Khởi động Backend:

```powershell
npm run dev
```

Mở `http://localhost:3001/health`; kết quả mong đợi:

```json
{"status":"ok"}
```

Nếu không kết nối MongoDB, kiểm tra `MONGODB_URI`, username/password, Network Access và trạng thái Cluster.

## 4. Chạy Frontend

1. Mở thư mục `frontend` trong VS Code.
2. Mở `index.html`.
3. Nhấp chuột phải → **Open with Live Server**.
4. Trang thường chạy tại `http://127.0.0.1:5500`.
5. Đảm bảo Backend đang chạy ở cổng 3001.

**Không mở `index.html` bằng cách nhấp đúp (`file://`)**. Origin `null` có thể bị CORS chặn; tài liệu yêu cầu dùng Live Server.

Trong `frontend/index.html`, biến cấu hình nằm ở đầu script:

```javascript
const API_BASE = "http://localhost:3001/api/v1";
```

Khi deploy Backend, đổi thành URL thực tế của Backend, ví dụ `https://your-api.onrender.com/api/v1` và cập nhật `CORS_ORIGINS` ở Backend bằng Origin Frontend chính xác (không thêm dấu `/` cuối).

## 5. Tài khoản demo sau khi seed

Dùng email/mật khẩu đã cấu hình trong `.env`. Mặc định file `.env.example` có:

| Vai trò | Email mặc định | Mật khẩu mặc định |
|---|---|---|
| Super Admin | `admin@example.com` | `Admin@2026` |
| User Manager | `manager@example.com` | `Manager@2026` |
| Auditor | `auditor@example.com` | `Auditor@2026` |
| Member | `member@example.com` | `Member@2026` |

Đây chỉ là thông tin demo. Đổi mật khẩu và email trước khi dùng với dữ liệu thật.

## 6. Postman

Import hai file trong `postman/`:

- `RBAC-Ex3.postman_collection.json`
- `RBAC-Local.postman_environment.json`

Chọn environment **RBAC Local**. Cập nhật token và ID sau khi seed:

- `superAdminToken`, `userManagerToken`, `auditorToken`, `memberToken`
- `superAdminUserId`, `userManagerUserId`, `auditorUserId`, `memberUserId`
- `superAdminRoleId`, `userManagerRoleId`, `auditorRoleId`, `memberRoleId`, `customRoleId`

Nếu muốn lấy token thủ công, gửi request `POST /auth/tokens` cho từng email/password. Mẫu body:

```json
{
  "grantType": "password",
  "email": "admin@example.com",
  "password": "Admin@2026"
}
```

Lấy ID User/Role từ output `console.table` của `seed.js` hoặc qua API tương ứng. Collection có sẵn các request T01–T24 và kiểm tra status/error code cơ bản. Một số test phụ thuộc ID/Token cần được cập nhật trong environment trước khi chạy.

## 7. Endpoint theo đề

Base URL: `http://localhost:3001/api/v1`

| Method | Endpoint | Permission |
|---|---|---|
| POST | `/auth/tokens` | Công khai |
| GET | `/me` | Đã đăng nhập |
| GET | `/users` | `users:read` |
| POST | `/users` | `users:create` |
| GET | `/users/:userId` | `users:read` |
| PATCH | `/users/:userId` | `users:update` |
| DELETE | `/users/:userId` | `users:delete` |
| GET | `/users/:userId/roles` | `users:read` |
| PUT | `/users/:userId/roles/:roleId` | `roles:assign` |
| DELETE | `/users/:userId/roles/:roleId` | `roles:assign` |
| GET | `/users/:userId/permissions` | `users:read` (mở rộng) |
| GET | `/roles` | `roles:read` |
| POST | `/roles` | `roles:create` |
| GET | `/roles/:roleId` | `roles:read` |
| PATCH | `/roles/:roleId` | `roles:update` |
| DELETE | `/roles/:roleId` | `roles:delete` |
| GET | `/roles/:roleId/permissions` | `roles:read` |
| PUT | `/roles/:roleId/permissions` | `roles:update` |
| GET | `/roles/:roleId/users` | `roles:read` (mở rộng) |
| GET | `/permissions` | `permissions:read` |

## 8. Những điểm triển khai cần nhớ

- Backend nạp quyền hiện tại từ MongoDB ở mỗi request; JWT chỉ chứa `sub`, không chứa permissions.
- API không tin bất kỳ `role` hoặc `X-User-Role` nào do client gửi.
- `passwordHash` có `select: false` và không có trong resource view.
- `PATCH /users/:userId` chỉ nhận `fullName`, `phone`, `email`, `status`; không nhận `roles` hoặc `password`.
- Xóa User là xóa mềm (`status = deleted`).
- Gán Role sử dụng `$addToSet` và gỡ Role sử dụng `$pull`.
- Frontend ẩn/hiện nút theo `me.permissions`, nhưng Backend vẫn là nơi quyết định quyền thực sự.
- Tài liệu bài tập yêu cầu `async/await`; project không dùng `.then()` trong route/component xử lý API.

## 9. Cấu trúc thư mục

```text
rbac_fullstack/
├── backend/
│   ├── models/
│   ├── middleware/
│   ├── routes/
│   ├── utils/
│   ├── .env.example
│   ├── package.json
│   ├── seed.js
│   └── server.js
├── frontend/
│   └── index.html
├── postman/
│   ├── RBAC-Ex3.postman_collection.json
│   └── RBAC-Local.postman_environment.json
└── README.md
```

## 10. Kiểm tra trước khi nộp

- [ ] Backend kết nối Atlas và `/health` trả 200.
- [ ] Seed tạo đủ 4 tài khoản và 5 role.
- [ ] Đăng nhập được bằng cả 4 vai trò.
- [ ] `/me` trả `permissions` đúng, không có `passwordHash`.
- [ ] Chạy các test T01–T24 trong Postman và chụp kết quả.
- [ ] Kiểm tra giao diện bằng Super Admin, User Manager, Auditor/Member.
- [ ] `.env` không được commit; chỉ nộp `.env.example`.
- [ ] Chụp ảnh giao diện theo yêu cầu và không để lộ mật khẩu/token.

### Phạm vi và lưu ý

Đây là project khởi tạo để ông chạy thử và tiếp tục kiểm tra theo bộ test của giảng viên. Tui đã kiểm tra cú pháp JavaScript của toàn bộ Backend bằng `node --check`; chưa thể kiểm tra kết nối Atlas hay chạy Postman trên tài khoản/mạng máy của ông. Phần Frontend dùng React/Babel CDN nên cần Internet và Live Server. Hãy chạy các test T01–T24 sau khi cấu hình database và rà lại các khác biệt nếu mock server của giảng viên có quy tắc triển khai cụ thể hơn.

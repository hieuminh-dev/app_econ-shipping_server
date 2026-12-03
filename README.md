# Backend App GHTK

Express API dùng Firebase Authentication/Realtime Database và Cloudinary. Ảnh đơn hàng mới được upload lên Cloudinary; Firebase chỉ lưu URL HTTPS, không lưu ảnh trên filesystem của backend.

## Chạy backend local trên Windows

### 1. Chuẩn bị Firebase

Backend cần Firebase Authentication và Realtime Database. Tạo hoặc chọn Firebase project, bật các dịch vụ cần thiết, rồi tạo service-account key trong Firebase Console.

Đặt JSON key tại:

```text
src/config/firebaseServiceAccountKey.json
```

File này đã được thêm vào `.gitignore`; tuyệt đối không commit hoặc tải file lên frontend. Nếu key từng được chia sẻ/commit, hãy thu hồi key cũ trong Google Cloud IAM và tạo key mới.

### 2. Cấu hình môi trường

Sao chép `.env.example` thành `.env` tại thư mục backend rồi điền:

```env
PORT=3000
FIREBASE_DATABASE_URL=https://<project-id>-default-rtdb.firebaseio.com
FIREBASE_SERVICE_ACCOUNT_PATH=./src/config/firebaseServiceAccountKey.json
JWT_SECRET=<chuỗi bí mật ngẫu nhiên dài>
CLOUDINARY_CLOUD_NAME=<cloud name>
CLOUDINARY_API_KEY=<api key>
CLOUDINARY_API_SECRET=<api secret>
```

Tạo JWT secret bằng PowerShell:

```powershell
node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"
```

Lấy `cloud name`, `API Key` và `API Secret` trong Cloudinary Console. Chỉ giữ `API Secret` trong backend; không đặt các thông tin này trong app di động.

### 3. Cài và chạy

Mở PowerShell tại thư mục backend:

```powershell
cd "E:\ĐNT\AppMobile_server-main"
npm ci
npm start
```

Chế độ tự khởi động lại khi sửa code:

```powershell
npm run dev
```

Kiểm tra:

```powershell
curl.exe http://localhost:3000/
```

Server trả JSON chào mừng nếu khởi động thành công. Nếu Firebase báo không tìm thấy key, kiểm tra đường dẫn `FIREBASE_SERVICE_ACCOUNT_PATH`; nếu không kết nối được database, kiểm tra `FIREBASE_DATABASE_URL` và quyền service account.

## Tạo dịch vụ miễn phí trên Cloudinary

1. Tạo tài khoản Cloudinary và chọn gói miễn phí nếu gói này còn được cung cấp cho tài khoản/khu vực của bạn.
2. Trong Console, ghi lại `Cloud name` và `API Key`, sau đó lấy `API Secret`.
3. Không chia sẻ API Secret, không commit secret và không đưa secret vào Expo app.
4. Theo dõi phần usage trong Cloudinary Console. Dịch vụ miễn phí có hạn mức và điều kiện riêng; không bật/nâng cấp gói trả phí nếu mục tiêu là không phát sinh chi phí.
5. Backend upload ảnh vào folder `ghtk/orders`. Ảnh phải là JPEG, PNG hoặc WebP; tối đa 4 ảnh mỗi đơn và tối đa 7 MB mỗi ảnh. Ứng dụng hiện nén ảnh trước khi gửi.

## Deploy backend trên Render Free

Render Free phù hợp để demo/thử nghiệm. Web service có thể ngủ khi không có request và filesystem của máy chủ không phải nơi lưu trữ bền vững. Vì vậy ảnh mới được gửi thẳng lên Cloudinary, không lưu trên server. Gói miễn phí và giới hạn có thể thay đổi; kiểm tra giá/usage trong dashboard và chỉ tạo tài nguyên được ghi rõ là Free.

### 1. Xoay khóa và kiểm tra repo

Trước khi đưa mã lên GitHub:

- Thu hồi service-account key Firebase đã từng được chia sẻ/đưa vào workspace và tạo key mới.
- Không commit `.env`, Firebase JSON key, Cloudinary API Secret hoặc các credential khác.
- Nếu key từng nằm trong Git history, xóa file khỏi repo là chưa đủ: phải thu hồi key cũ.
- Backend hiện lưu mật khẩu người dùng dạng rõ trong Realtime Database. Không dùng cho người dùng/dữ liệu thật trước khi chuyển sang Firebase Authentication hoặc cơ chế lưu mật khẩu an toàn.

### 2. Đưa backend lên GitHub

Khuyến nghị tạo repo **chỉ chứa backend**. Nếu thư mục backend chưa là Git repository:

```powershell
cd "E:\ĐNT\AppMobile_server-main"
git init
git add .
git status --short
```

Kiểm tra danh sách staged files, chắc chắn không có `.env` hoặc `src/config/firebaseServiceAccountKey.json`, rồi mới commit và push:

```powershell
git commit -m "Prepare backend for deployment"
git branch -M main
git remote add origin https://github.com/<account>/<backend-repo>.git
git push -u origin main
```

Nếu dùng repo chứa cả frontend và backend, giữ cấu trúc thư mục hiện tại; ở bước Render đặt Root Directory là `AppMobile_server-main`.

### 3. Tạo Render Web Service

1. Đăng nhập Render và chọn **New → Web Service**.
2. Kết nối GitHub và chọn repository vừa push.
3. Cấu hình:
   - Nếu repo chỉ có backend: **Root Directory** để trống (repo root).
   - Nếu repo chứa cả hai project: **Root Directory** là `AppMobile_server-main`.
   - **Runtime:** Node.
   - **Build Command:** `npm ci`.
   - **Start Command:** `npm start`.
   - **Instance Type:** chọn mục **Free**, không chọn gói trả phí.
4. Tạo Web Service. Nếu deployment thất bại, mở tab **Logs** để xem lỗi build/start.

### 4. Thêm Firebase service account dưới dạng Secret File

Trong trang service của Render:

1. Mở **Environment**.
2. Tại **Secret Files**, thêm file tên `firebaseServiceAccountKey.json`.
3. Dán nội dung JSON của service-account key mới vào nội dung secret file.
4. Thêm environment variable:

```text
FIREBASE_SERVICE_ACCOUNT_PATH=/etc/secrets/firebaseServiceAccountKey.json
```

Không thêm file key vào GitHub. Code backend đọc đường dẫn được cấu hình qua biến trên.

### 5. Thêm Environment Variables

Trong cùng trang **Environment**, thêm các biến sau (dùng giá trị thật từ Firebase/Cloudinary, không dùng dấu ngoặc nhọn):

| Key | Giá trị |
|---|---|
| `FIREBASE_DATABASE_URL` | URL Realtime Database của Firebase project |
| `FIREBASE_SERVICE_ACCOUNT_PATH` | `/etc/secrets/firebaseServiceAccountKey.json` |
| `JWT_SECRET` | Chuỗi ngẫu nhiên dài, tạo riêng cho production |
| `CLOUDINARY_CLOUD_NAME` | Cloud name trong Cloudinary Console |
| `CLOUDINARY_API_KEY` | API Key trong Cloudinary Console |
| `CLOUDINARY_API_SECRET` | API Secret trong Cloudinary Console |

Không cần tự đặt `PORT`; Render cấp cổng và server đã đọc `process.env.PORT`. Chọn **Save, rebuild, and deploy** sau khi cập nhật cấu hình.

### 6. Kiểm tra API sau deploy

Render cấp một URL HTTPS dạng `https://<service-name>.onrender.com`. Mở URL gốc:

```text
https://<service-name>.onrender.com/
```

Kết quả mong đợi là JSON chào mừng. Nếu service thức dậy chậm ở request đầu, đợi service khởi động rồi thử lại. Kiểm tra Logs để xử lý lỗi Firebase hoặc Cloudinary.

Route API được đăng ký tại `server.js`:

- `POST /api/register`, `POST /api/login`
- `POST /api/orders` (cần JWT; ảnh đơn hàng được upload lên Cloudinary)
- `/api/admin/*`, `/api/customer/*`, `/api/shipper/*`, `/api/user/*`

Sau khi tạo một đơn có ảnh, kiểm tra response có `packagePhotos` là các URL HTTPS Cloudinary; kiểm tra folder `ghtk/orders` trong Cloudinary Console.

### 7. Kết nối ứng dụng di động

Frontend trước đây có URL backend cũ viết trực tiếp trong service và màn hình ảnh. Khi backend đã deploy, cập nhật chúng sang URL Render tương ứng, ví dụ:

```text
https://<service-name>.onrender.com/api
```

Base URL API phải được cập nhật trong các file service; các màn hình hiển thị ảnh cũng cần giữ nguyên URL HTTPS trả về từ Cloudinary. Sau khi đổi, build lại app Android/iOS để URL mới nằm trong bản build. Không đặt Firebase service-account key hoặc Cloudinary API Secret trong frontend.

Các đơn cũ có ảnh lưu cục bộ/URL server cũ không tự chuyển sang Cloudinary. Cần chuyển những ảnh đó riêng nếu muốn tiếp tục hiển thị; ảnh của đơn tạo mới sẽ dùng URL Cloudinary.

## Lưu ý bảo mật và vận hành

- Không commit `.env`, Firebase service-account JSON hoặc Cloudinary API Secret.
- Thu hồi credential đã bị lộ; tạo secret mới không làm credential cũ mất hiệu lực.
- CORS hiện mở cho mọi origin; nếu mở rộng thành web app, giới hạn origin theo nhu cầu.
- Render Free có thể ngủ và không phù hợp làm production backend có yêu cầu sẵn sàng cao.
- Cloudinary là dịch vụ độc lập; theo dõi quota miễn phí và backup/xuất dữ liệu quan trọng theo yêu cầu ứng dụng.

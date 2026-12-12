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
# DELIVERY_OTP_SECRET=<bí mật HMAC riêng, tùy chọn; mặc định dùng JWT_SECRET>
CLOUDINARY_CLOUD_NAME=<cloud name>
CLOUDINARY_API_KEY=<api key>
CLOUDINARY_API_SECRET=<api secret>
GEMINI_API_KEY=<Gemini API key>
GEMINI_MODEL=gemini-3.8-flash
# NOMINATIM_CONTACT_EMAIL=<contact email, optional>
```

Tạo JWT secret bằng PowerShell:

```powershell
node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"
```

Lấy `cloud name`, `API Key` và `API Secret` trong Cloudinary Console. Chỉ giữ `API Secret` trong backend; không đặt các thông tin này trong app di động.
Lấy `GEMINI_API_KEY` từ Google AI Studio. Geocoding dùng OpenStreetMap Nominatim và tìm tuyến dùng OSRM công cộng, không cần API key hoặc thẻ thanh toán. Có thể đặt `NOMINATIM_CONTACT_EMAIL` để kèm email liên hệ trong User-Agent. Nominatim giới hạn tối đa một yêu cầu mỗi giây; dịch vụ công cộng không có SLA và chỉ phù hợp lưu lượng thấp/thử nghiệm. Nếu cần vận hành production, hãy dùng nhà cung cấp có SLA hoặc tự host dịch vụ bản đồ. Trợ lý chỉ nhận mã đơn, tên đơn, phí, trạng thái và ngày tạo của tối đa 20 đơn thuộc khách hàng đang đăng nhập. ETA dùng địa chỉ người nhận cùng vị trí GPS shipper được cập nhật trong 15 phút gần nhất; đây là ước tính, không phải cam kết.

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
5. Backend upload ảnh vào folder `ghtk/orders/<orderId>` (mỗi đơn một folder; ảnh tên `package-photo-1`, `package-photo-2`, ...). Cloudinary tạo folder khi ảnh upload đầu tiên thành công. Ảnh phải là JPEG, PNG hoặc WebP; tối đa 4 ảnh mỗi đơn và tối đa 7 MB mỗi ảnh. Ứng dụng hiện nén ảnh trước khi gửi.

## Deploy backend trên Render Free

Render Free phù hợp để demo/thử nghiệm. Web service có thể ngủ khi không có request và filesystem của máy chủ không phải nơi lưu trữ bền vững. Vì vậy ảnh mới được gửi thẳng lên Cloudinary, không lưu trên server. Gói miễn phí và giới hạn có thể thay đổi; kiểm tra giá/usage trong dashboard và chỉ tạo tài nguyên được ghi rõ là Free.

### 1. Xoay khóa và kiểm tra repo

Trước khi đưa mã lên GitHub:

- Thu hồi service-account key Firebase đã từng được chia sẻ/đưa vào workspace và tạo key mới.
- Nếu HERE API key cũ từng được nhúng trong ứng dụng di động hoặc bị lộ, hãy thu hồi key đó.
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

Không thêm `.env` hoặc `src/config/firebaseServiceAccountKey.json` vào Git. Nếu dùng repo riêng cho backend, chỉ push nội dung trong `AppMobile_server-main`; nếu dùng monorepo, kết nối repo cha và chọn đúng Root Directory như hướng dẫn Render bên dưới.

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
| `DELIVERY_OTP_SECRET` | (Tùy chọn) bí mật HMAC riêng để tạo OTP; nếu bỏ trống, dùng `JWT_SECRET` |
| `CLOUDINARY_CLOUD_NAME` | Cloud name trong Cloudinary Console |
| `CLOUDINARY_API_KEY` | API Key trong Cloudinary Console |
| `CLOUDINARY_API_SECRET` | API Secret trong Cloudinary Console |
| `GEMINI_API_KEY` | Gemini API key; chỉ lưu trong Environment của Render |
| `GEMINI_MODEL` | (Tùy chọn) mặc định `gemini-3.8-flash`; tự thử model dự phòng nếu model cấu hình bị Gemini trả 404/quá tải |
| `NOMINATIM_CONTACT_EMAIL` | (Tùy chọn) email liên hệ được gửi kèm User-Agent tới Nominatim |

OTP giao hàng được hiển thị trong chi tiết đơn của khách hàng sau khi đã phân công shipper; khách hàng cần chia sẻ riêng mã với người nhận. Backend không gửi SMS và không trả OTP cho shipper. Giữ `DELIVERY_OTP_SECRET` ổn định trong suốt các đơn đang giao để mã không đổi sau khi deploy. Khi hoàn tất đơn, shipper phải cung cấp OTP, ảnh và GPS trong phạm vi 500 m từ địa chỉ nhận; năm lần nhập sai sẽ khóa xác nhận trong 10 phút. Tuyến gợi ý ưu tiên đơn đang giao, nguy cơ SLA và khoảng cách; shipper có thể tự đổi thứ tự. ETA là ước tính theo OSRM/Nominatim công cộng, không bao gồm dữ liệu giao thông trực tiếp.

`GEMINI_API_KEY` phải được đặt trong Environment của chính backend service trên Render; `.env.example` chỉ là file mẫu và không được server nạp trực tiếp. Log khởi động chỉ báo `configured` hoặc `missing`, không in API key. Sau khi thay đổi biến hoặc code, lưu và deploy lại đúng Web Service. Lỗi trợ lý ghi một dòng bắt đầu bằng `[Gemini][customer-assistant]` vào terminal của backend chạy local hoặc mục **Render → Web Service → Logs**; dòng này có `requestId`, `phase`, model đã thử, HTTP/provider status và thông điệp provider đã lọc, không ghi key/câu hỏi. Backend retry lỗi mạng/timeout, 429 và 5xx có giới hạn thời gian; nếu model vẫn quá tải, tự chuyển qua model dự phòng. Đối chiếu `requestId` trên app với trường cùng tên trong JSON log. Terminal Expo/Metro chỉ hiển thị frontend, không phải log backend.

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
- `GET/PUT /api/user/customer/profile` (JWT customer) and `GET/PUT /api/user/shipper/profile` (JWT shipper) for updating display name, phone, and contact address. Email remains read-only.
- `POST /api/customer/assistant` (JWT customer; Gemini trả lời dựa trên đơn của tài khoản)
- `GET /api/customer/orders/:orderId/destination` (JWT customer; chỉ geocode địa chỉ thuộc đơn của khách hàng đó)
- `GET /api/customer/location/geocode?address=...` and `/api/customer/location/reverse-geocode?lat=...&long=...` (JWT customer; tra địa chỉ qua OpenStreetMap Nominatim)
- `GET /api/customer/orders/:orderId/estimate` (JWT customer; trả ETA và polyline tuyến, yêu cầu GPS shipper cập nhật trong vòng 15 phút)
- `GET /api/admin/insights/sla` (JWT admin; SLA, mức sử dụng SLA, trạng thái GPS đủ điều kiện ETA, điểm nóng và khu vực có nhiều đơn mở)
- `GET /api/admin/orders/:orderId/estimate` (JWT admin; tính ETA tuyến đường theo yêu cầu, cần đơn đang giao và vị trí GPS shipper mới)
- `POST /api/admin/copilot/query` (JWT admin; truy vấn số liệu đơn trễ, khu vực và shipper có dẫn chứng; Gemini chỉ tóm tắt câu hỏi tổng quát từ số liệu tổng hợp)
- `GET /api/shipper/map/geocode?address=...`, `/api/shipper/map/reverse-geocode?lat=...&long=...` and `/api/shipper/map/directions?...` (JWT shipper; dùng OpenStreetMap Nominatim và OSRM)

Sau khi tạo một đơn có ảnh, kiểm tra response có `packagePhotos` là các URL HTTPS Cloudinary; vào **Media Library → ghtk → orders → <orderId>** để xem ảnh. Cấu trúc folder được Cloudinary tạo tự động khi upload thành công, không cần tạo thủ công trước.
Nếu API tạo đơn trả `CLOUDINARY_NOT_CONFIGURED` hoặc `CLOUDINARY_UPLOAD_FAILED`, kiểm tra ba biến Cloudinary trong Render Environment và xem log của Web Service để biết mã lỗi provider. Không đưa API Secret vào log hoặc ứng dụng di động.
Shipper chỉ có thể hoàn tất đơn đang giao sau khi đính kèm ảnh JPEG/PNG/WebP tối đa 5 MB; ảnh được lưu vào `ghtk/delivery-proof/<orderId>`. Tính SLA dùng hạn tham chiếu 48 giờ từ lúc tạo đơn, kèm phần trăm SLA đã sử dụng và lý do cảnh báo. Đây là quy tắc vận hành minh bạch, không phải xác suất của mô hình ML hay ETA theo tuyến. ETA theo tuyến chỉ khả dụng khi đơn đang giao có tọa độ GPS hợp lệ, cập nhật trong vòng 15 phút và có địa chỉ nhận. Tỷ lệ đúng hạn chỉ tính các đơn đã giao có đủ mốc thời gian.
Admin Control Tower hiển thị khu vực có nhiều đơn mở và điểm nóng ưu tiên theo số đơn trễ/nguy cơ. Các câu hỏi Copilot về trễ SLA, khu vực và shipper được truy vấn trực tiếp từ số liệu đã tính, trả kèm nguồn/thời điểm; câu hỏi tổng quát mới dùng Gemini để tóm tắt các chỉ số tổng hợp. Gemini không nhận mã đơn, địa chỉ, tên hoặc ID shipper. Copilot chỉ đọc và không có công cụ thay đổi dữ liệu; mọi thao tác cần admin tự kiểm tra và xác nhận trong màn quản lý.
Thông báo đẩy dùng Expo Push: khách nhận khi trạng thái đơn thay đổi, shipper nhận khi được phân công, và admin nhận khi có đơn mới/trạng thái đổi. Admin web hiển thị thông báo đơn mới ngay trong giao diện. Người dùng phải cấp quyền notification và đăng nhập trên ứng dụng di động; kiểm thử push thực tế nên dùng development/production build có cấu hình EAS project ID.

### 7. Kết nối ứng dụng di động

Sau khi deploy, sao chép URL HTTPS của Render. Trong `App_ghtk-main/.env`, đặt biến công khai:

```text
EXPO_PUBLIC_API_URL=https://<service-name>.onrender.com
```

Không thêm `/api` vào giá trị; frontend tự nối path API. Khởi động lại Expo và quét QR mới để URL được bundle vào app. Với Expo Go, không cần build lại native app. Hướng dẫn chi tiết nằm trong `App_ghtk-main/README.md`.

Các đơn cũ có ảnh lưu cục bộ/URL server cũ không tự chuyển sang Cloudinary. Cần chuyển những ảnh đó riêng nếu muốn tiếp tục hiển thị; ảnh của đơn tạo mới sẽ dùng URL Cloudinary.

## Lưu ý bảo mật và vận hành

- Không commit `.env`, Firebase service-account JSON hoặc Cloudinary API Secret.
- Thu hồi credential đã bị lộ; tạo secret mới không làm credential cũ mất hiệu lực.
- CORS hiện mở cho mọi origin; nếu mở rộng thành web app, giới hạn origin theo nhu cầu.
- Render Free có thể ngủ và không phù hợp làm production backend có yêu cầu sẵn sàng cao.
- Trợ lý đơn hàng cần `GEMINI_API_KEY`; ETA cần dịch vụ định tuyến công cộng và dữ liệu GPS mới của shipper. Dịch vụ bản đồ có giới hạn tốc độ và không có SLA.
- Cloudinary là dịch vụ độc lập; theo dõi quota miễn phí và backup/xuất dữ liệu quan trọng theo yêu cầu ứng dụng.

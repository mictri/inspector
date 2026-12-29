# Site Inspector (vue-tailwind-node-inspector)

Tool kiểm tra website: Meta/OGP/H1, `<img>`/`<a>` rỗng, SEO & Tracking,
chuẩn W3C và điểm Google PageSpeed (mobile + desktop).

- Kiểm tra nhiều URL cùng lúc: nhập mỗi dòng 1 URL (tối đa 20), bảng tổng hợp
  hiện trạng thái tải, số lỗi gtag và điểm PageSpeed từng URL.
- Tag 3 kiểm tra cấu trúc gtag theo list_gtag
  (`src/analyzers/gtagValidator.js`): chuẩn
  `onClick="gtag('event','<tên>',{transport_type:'beacon'});"` (tên linh động),
  ngoại lệ `gtag('event','copy_url');` và gtag trong EFO/mailform.

- Trang riêng `/responsive.html` xem một trang trên PC (1500 × 912) và SP (390 × 844)
  cùng lúc, iPad (768 × 1024) ở khung riêng. Thêm/sửa kích thước ở `src/extensions/deviceRegistry.js`.

- Frontend: Vue 3 + Vite + Tailwind CSS 4 (`src/`)
- Backend: Express (`server/`) — chạy local bằng `node server/index.js`,
  trên Vercel chạy dạng Serverless Function qua `api/index.js`
  (mọi `/api/*` được rewrite về một function duy nhất, xem `vercel.json`).

## Chạy local

```bash
npm install
cp .env.example .env   # điền PAGESPEED_API_KEY thật (không commit .env)
npm run dev            # frontend :5173 (proxy /api -> :3001) + server :3001
```

## Deploy lên Vercel

Cách 1 — Vercel CLI (từ thư mục dự án):

```bash
npx vercel login       # hoặc: npm i -g vercel
npx vercel --prod
```

Cách 2 — Import từ GitHub: Vercel Dashboard → Add New → Project →
chọn repo `mictri/inspector`. Framework tự nhận diện là Vite
theo `vercel.json`, không cần sửa Root Directory.

Biến môi trường bắt buộc trên Vercel
(Project Settings → Environment Variables, cả Production):

| Tên | Giá trị |
| --- | --- |
| `PAGESPEED_API_KEY` | API key Google PageSpeed Insights API (server-side, không lộ ra client) |

**Thiếu key này là nguyên nhân chính khiến Tag 5 báo hết lượt gọi trên Vercel**:
không có key, Google dùng hạn mức chung "keyless" (rất thấp, chia sẻ với mọi
người gọi từ cùng IP Vercel) nên thường bị từ chối ngay từ lượt đầu.
`GET /api/health` trả `pagespeedKeyConfigured` để biết server đã nhận key chưa.

Tạo key: Google Cloud Console → APIs & Services → Library → bật
**PageSpeed Insights API** → Credentials → Create credentials → API key.
Application restrictions để **None** (key bị giới hạn theo HTTP referrer sẽ bị
chặn vì lời gọi đi từ server). Sau khi thêm/sửa biến trên Vercel phải
**Redeploy** thì biến mới có hiệu lực.

Giảm số lượt gọi Google:
- Server cache kết quả mỗi URL 30 phút (RAM) và gửi `Cache-Control: s-maxage=1800`
  để Vercel CDN cache response thành công.
- Client chạy PageSpeed lần lượt từng URL (hàng đợi), không gọi lại khi chuyển tab.
  Nút "Chạy lại PageSpeed" gửi `fresh=1` để bỏ qua cache.

Lưu ý: `api/index.js` đặt `maxDuration: 60` vì PageSpeed/W3C thường
mất 15–50 giây — vượt giới hạn mặc định của Serverless Function.

## Trang kiểm tra responsive

Mở `/responsive.html` (hoặc nút "Kiểm tra responsive" ở trang chính), có thể truyền
sẵn URL: `/responsive.html?url=https://example.com`.

- Ô chọn liệt kê các trang cùng site và các mục `#neo` tìm thấy trong HTML. Chọn một
  mục thì mọi màn hình chuyển theo.
- Site có mật khẩu (HTTP Basic auth, hoặc form mật khẩu nằm trong trang như plugin
  Password Protected của WordPress): nhập user / pass ở thanh trên, hoặc nhập ngay trong
  khung. Link và form cùng site mở ngay trong khung, mọi màn hình chuyển theo. Server giữ
  cookie trong token, tải HTML và các file
  CSS/ảnh/JS cùng site qua `/api/preview/<token>`; token mã hóa, hết hạn sau 2 giờ,
  khóa suy ra từ `PREVIEW_SECRET` hoặc `PAGESPEED_API_KEY`. Không lưu user / pass.
- **Trực tiếp**: nhúng trang thật vào iframe đúng kích thước từng thiết bị.
- **Bản sao HTML**: tự dùng khi trang cấm nhúng (`X-Frame-Options`,
  CSP `frame-ancestors`) hoặc khi tool chạy HTTPS còn trang là HTTP. HTML tải qua
  `/api/fetch-html` và chạy trong iframe sandbox, nên cookie/localStorage và một số
  font/JS có thể không hoạt động như trang thật.
- Site trên máy (`localhost`, `*.test`) xem được khi chạy tool bằng `npm run dev`.
- Iframe chỉ đổi kích thước màn hình, không giả lập User-Agent hay cảm ứng. Vẫn cần
  kiểm tra lại trên máy thật trước khi bàn giao.

## API

| Endpoint | Mô tả |
| --- | --- |
| `GET /api/health` | Kiểm tra server |
| `GET /api/fetch-html?url=...` | Tải HTML của URL công khai, kèm `frameBlockReason` nếu trang cấm nhúng iframe (chặn SSRF vào mạng nội bộ, giới hạn 5MB, timeout 12s) |
| `POST /api/fetch-html` `{ url, username?, password?, session?, form? }` | Như trên, cho site có mật khẩu: gửi Basic auth hoặc form đăng nhập, trả thêm `session` và `proxyBase` |
| `GET /api/preview/<token>/<path>` | CSS/ảnh/JS của site có mật khẩu, chỉ cho origin ghi trong token |
| `POST /api/w3c` `{ url?, rawHtml? }` | Kiểm tra chuẩn W3C Nu Validator |
| `GET /api/pagespeed?url=...[&fresh=1]` | Điểm PageSpeed mobile + desktop (cache 30 phút; `fresh=1` bỏ qua cache) |

# Site Inspector (vue-tailwind-node-inspector)

Tool kiểm tra website: Meta/OGP/H1, `<img>`/`<a>` rỗng, SEO & Tracking,
chuẩn W3C và điểm Google PageSpeed (mobile + desktop).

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

Không có key này PageSpeed vẫn chạy được ở hạn mức thấp của Google,
nhưng dễ bị lỗi quota theo ngày.

Lưu ý: `api/index.js` đặt `maxDuration: 60` vì PageSpeed/W3C thường
mất 15–50 giây — vượt giới hạn mặc định của Serverless Function.

## API

| Endpoint | Mô tả |
| --- | --- |
| `GET /api/health` | Kiểm tra server |
| `GET /api/fetch-html?url=...` | Tải HTML của URL công khai (chặn SSRF vào mạng nội bộ, giới hạn 5MB, timeout 12s) |
| `POST /api/w3c` `{ url?, rawHtml? }` | Kiểm tra chuẩn W3C Nu Validator |
| `GET /api/pagespeed?url=...` | Điểm PageSpeed mobile + desktop |

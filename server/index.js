import express from 'express';
import cors from 'cors';
import { pathToFileURL } from 'node:url';
import fetchHtmlRouter from './routes/fetch-html.js';
import previewAssetRouter from './routes/preview-asset.js';
import w3cRouter from './routes/w3c.js';
import pagespeedRouter, { isPageSpeedKeyConfigured } from './routes/pagespeed.js';

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json({ limit: '5mb' }));

// Trên Vercel, request được rewrite về /api/index.js.
// Nếu path gốc bị cắt còn /health, /fetch-html... thì các mount "/" bên dưới vẫn khớp.
app.get(['/api/health', '/health'], (req, res) => {
  res.json({
    ok: true,
    message: 'Server is running',
    pagespeedKeyConfigured: isPageSpeedKeyConfigured(),
  });
});

app.use('/api', fetchHtmlRouter);
app.use('/api', previewAssetRouter);
app.use('/api', w3cRouter);
app.use('/api', pagespeedRouter);
app.use('/', fetchHtmlRouter);
app.use('/', previewAssetRouter);
app.use('/', w3cRouter);
app.use('/', pagespeedRouter);

app.use('/api', (req, res) => {
  res.status(404).json({ ok: false, error: 'Endpoint không tồn tại.' });
});

export default app;

// Chỉ listen khi chạy trực tiếp bằng `node server/index.js` (local dev).
// Khi được Vercel import qua api/index.js thì không listen — Vercel tự gọi app làm handler.
const isDirectRun =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectRun) {
  app.listen(PORT, () => {
    console.log(`Node.js server listening on http://localhost:${PORT}`);
  });
}

import { Router } from 'express';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { readPreviewToken } from '../lib/previewToken.js';
import { FetchRefusedError, safeFetch } from '../lib/safeFetch.js';
import { rewriteCssUrls } from '../../shared/rewriteCssUrls.js';

const router = Router();
const PASS_HEADERS = ['content-type', 'content-range', 'accept-ranges'];

// Tải CSS / ảnh / JS của site có mật khẩu cho bản sao HTML ở trang responsive.
// Token do /fetch-html cấp, chỉ dùng được cho đúng một origin.
router.get(/^\/preview\/([^/]+)\/.*$/, async (req, res) => {
  const token = req.params[0];
  const session = readPreviewToken(token);
  if (!session) {
    return res.status(403).json({ ok: false, error: 'Phiên xem đã hết hạn, hãy bấm Xem lại.' });
  }

  const target = new URL(session.origin + req.url.slice(`/preview/${token}`.length));
  try {
    const { response } = await safeFetch(target, {
      signal: AbortSignal.timeout(30000),
      authorization: session.authorization,
      headers: req.headers.range ? { Range: req.headers.range } : {},
    });

    res.status(response.status);
    PASS_HEADERS.forEach((name) => {
      const value = response.headers.get(name);
      if (value) res.setHeader(name, value);
    });
    res.set({
      'Cache-Control': 'private, max-age=600',
      // Nội dung của site lạ không được chạy với quyền của tool khi mở thẳng URL này
      'Content-Security-Policy': 'sandbox allow-scripts',
      'X-Content-Type-Options': 'nosniff',
    });

    if (/^text\/css/i.test(response.headers.get('content-type') || '')) {
      // latin1 giữ nguyên từng byte, không làm hỏng CSS Shift_JIS / EUC-JP
      const css = Buffer.from(await response.arrayBuffer()).toString('latin1');
      return res.end(rewriteCssUrls(css, session.origin, `/api/preview/${token}`), 'latin1');
    }
    if (!response.body) return res.end();
    await pipeline(Readable.fromWeb(response.body), res);
  } catch (err) {
    if (res.headersSent) return res.destroy();
    const status = err instanceof FetchRefusedError ? err.status : 502;
    res.status(status).json({ ok: false, error: `Không tải được tài nguyên: ${err.message}` });
  }
});

export default router;

import { Router } from 'express';
import { decodeHtml } from '../lib/decodeHtml.js';
import { getFrameBlockReason } from '../lib/framePolicy.js';
import { createPreviewToken } from '../lib/previewToken.js';
import { FetchRefusedError, canSendAuth, parseHttpUrl, safeFetch } from '../lib/safeFetch.js';

const router = Router();

const MAX_HTML_BYTES = 5 * 1024 * 1024;

async function handleFetchHtml(req, res, { url, username = '', password = '' }) {
  const targetUrl = String(url || '').trim();
  const parsedTarget = targetUrl ? parseHttpUrl(targetUrl) : null;

  if (!parsedTarget) {
    return res.status(400).json({
      ok: false,
      error: 'URL không hợp lệ. Vui lòng cung cấp URL bắt đầu bằng http:// hoặc https://.',
    });
  }

  const authorization =
    username || password
      ? `Basic ${Buffer.from(`${username}:${password}`, 'utf8').toString('base64')}`
      : '';

  try {
    const { response, finalUrl } = await safeFetch(parsedTarget, {
      signal: AbortSignal.timeout(12000),
      authorization,
      headers: { Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8' },
    });

    if (!response.ok) {
      return res.status(502).json({
        ok: false,
        upstreamStatus: response.status,
        error: `Máy chủ đích trả về mã trạng thái ${response.status}.`,
      });
    }

    const declaredSize = Number(response.headers.get('content-length') || 0);
    const bytes =
      declaredSize > MAX_HTML_BYTES ? null : new Uint8Array(await response.arrayBuffer());
    if (!bytes || bytes.length > MAX_HTML_BYTES) {
      return res.status(502).json({
        ok: false,
        error: 'Trang đích quá lớn (giới hạn 5MB).',
      });
    }

    const html = decodeHtml(bytes, response.headers.get('content-type'));
    return res.json({
      ok: true,
      url: targetUrl,
      finalUrl: finalUrl.toString(),
      html,
      // Khác rỗng = trình duyệt sẽ không cho nhúng trang này vào iframe
      frameBlockReason: getFrameBlockReason(response.headers),
      // Có user/pass: CSS, ảnh, JS của site phải tải qua server (xem preview-asset.js)
      proxyBase:
        authorization && canSendAuth(parsedTarget, finalUrl)
          ? `/api/preview/${createPreviewToken(finalUrl.origin, authorization)}`
          : '',
    });
  } catch (err) {
    if (err instanceof FetchRefusedError) {
      return res.status(err.status).json({ ok: false, error: err.message });
    }
    return res.status(504).json({
      ok: false,
      error:
        err.name === 'TimeoutError' || err.name === 'AbortError'
          ? 'Quá thời gian chờ (12s) khi tải HTML từ URL.'
          : `Không thể tải HTML: ${err.message}`,
    });
  }
}

router.get('/fetch-html', (req, res) => handleFetchHtml(req, res, { url: req.query.url }));

// Dùng POST khi có user/pass để thông tin đăng nhập không nằm trong URL / log.
router.post('/fetch-html', (req, res) => {
  const { url, username, password } = req.body || {};
  res.set('Cache-Control', 'no-store');
  return handleFetchHtml(req, res, {
    url,
    username: String(username || ''),
    password: String(password || ''),
  });
});

export default router;

import { Router } from 'express';
import { decodeHtml } from '../lib/decodeHtml.js';
import { getFrameBlockReason } from '../lib/framePolicy.js';
import { createPreviewToken, readPreviewToken } from '../lib/previewToken.js';
import { FetchRefusedError, canSendAuth, createSession, parseHttpUrl, safeFetch } from '../lib/safeFetch.js';

const router = Router();

const MAX_HTML_BYTES = 5 * 1024 * 1024;

function parseForm(form) {
  const fields = Array.isArray(form?.fields)
    ? form.fields.filter((f) => Array.isArray(f) && f.length === 2).map((f) => f.map(String))
    : [];
  return { fields, pageUrl: parseHttpUrl(form?.pageUrl)?.toString() || '' };
}

// Dùng lại phiên cũ nếu cùng host; có user/pass thì gắn thêm Basic auth.
function openSession(url, token, username, password) {
  const saved = token ? readPreviewToken(token) : null;
  const session =
    saved && new URL(saved.origin).hostname === url.hostname ? saved : createSession(url);
  if (username || password) {
    session.authorization = `Basic ${Buffer.from(`${username}:${password}`, 'utf8').toString('base64')}`;
    session.loggedIn = true;
  }
  return session;
}

async function handleFetchHtml(req, res, { url, username = '', password = '', token = '', form }) {
  const targetUrl = String(url || '').trim();
  const parsedTarget = targetUrl ? parseHttpUrl(targetUrl) : null;

  if (!parsedTarget) {
    return res.status(400).json({
      ok: false,
      error: 'URL không hợp lệ. Vui lòng cung cấp URL bắt đầu bằng http:// hoặc https://.',
    });
  }

  const session = openSession(parsedTarget, token, username, password);
  if (form) session.loggedIn = true;

  try {
    const { response, finalUrl } = await safeFetch(parsedTarget, {
      signal: AbortSignal.timeout(12000),
      session,
      form: form ? parseForm(form) : undefined,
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

    // Phiên đã lên https thì các lần sau cũng chỉ gửi cookie qua https
    if (canSendAuth(new URL(session.origin), finalUrl)) session.origin = finalUrl.origin;
    const sessionToken = createPreviewToken(session);
    const html = decodeHtml(bytes, response.headers.get('content-type'));
    return res.json({
      ok: true,
      url: targetUrl,
      finalUrl: finalUrl.toString(),
      html,
      // Khác rỗng = trình duyệt sẽ không cho nhúng trang này vào iframe
      frameBlockReason: getFrameBlockReason(response.headers),
      session: sessionToken,
      // Đã đăng nhập: CSS, ảnh, JS của site phải tải qua server (xem preview-asset.js)
      proxyBase:
        session.loggedIn && session.origin === finalUrl.origin ? `/api/preview/${sessionToken}` : '',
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

// Dùng POST khi có user/pass, phiên hoặc form để thông tin đăng nhập không nằm trong URL / log.
router.post('/fetch-html', (req, res) => {
  const { url, username, password, session, form } = req.body || {};
  res.set('Cache-Control', 'no-store');
  return handleFetchHtml(req, res, {
    url,
    username: String(username || ''),
    password: String(password || ''),
    token: String(session || ''),
    form,
  });
});

export default router;

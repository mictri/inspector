import { Router } from 'express';
import { getFrameBlockReason } from '../lib/framePolicy.js';

const router = Router();

const MAX_HTML_BYTES = 5 * 1024 * 1024;
const MAX_REDIRECTS = 5;

function parseHttpUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed;
  } catch {
    return null;
  }
}

// Chặn SSRF: tool chạy public nên chỉ được fetch website công khai,
// không được trỏ vào localhost/mạng nội bộ/link-local metadata endpoint.
function isBlockedHostname(hostname) {
  const host = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '');

  if (!host || host === 'localhost' || host === '::1' || host.endsWith('.local')) {
    return true;
  }
  // Tên máy nội bộ không có dấu chấm (vd: "intranet", "router")
  if (!host.includes('.')) return true;

  const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const [a, b] = [Number(ipv4[1]), Number(ipv4[2])];
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 169 && b === 254) return true;
  }
  return false;
}

const BLOCKED_BODY = {
  ok: false,
  error: 'URL thuộc mạng nội bộ riêng tư, không được phép tải từ máy chủ công khai.',
};

router.get('/fetch-html', async (req, res) => {
  const targetUrl = String(req.query.url || '').trim();
  const parsedTarget = targetUrl ? parseHttpUrl(targetUrl) : null;

  if (!parsedTarget) {
    return res.status(400).json({
      ok: false,
      error: 'URL không hợp lệ. Vui lòng cung cấp URL bắt đầu bằng http:// hoặc https://.',
    });
  }
  if (isBlockedHostname(parsedTarget.hostname)) {
    return res.status(403).json(BLOCKED_BODY);
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 12000);

  try {
    let currentUrl = parsedTarget;
    let response = null;

    // redirect: 'manual' để kiểm tra từng điểm đến trước khi follow.
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      response = await fetch(currentUrl, {
        signal: controller.signal,
        redirect: 'manual',
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        },
      });

      const isRedirect = response.status >= 300 && response.status < 400;
      const location = response.headers.get('location');
      if (!isRedirect || !location) break;

      const nextUrl = parseHttpUrl(new URL(location, currentUrl).toString());
      if (!nextUrl || isBlockedHostname(nextUrl.hostname)) {
        return res.status(403).json(BLOCKED_BODY);
      }
      currentUrl = nextUrl;
      if (hop === MAX_REDIRECTS) {
        return res.status(502).json({
          ok: false,
          error: 'URL chuyển hướng quá nhiều lần (tối đa 5).',
        });
      }
    }

    if (!response.ok) {
      return res.status(502).json({
        ok: false,
        error: `Máy chủ đích trả về mã trạng thái ${response.status}.`,
      });
    }

    const declaredSize = Number(response.headers.get('content-length') || 0);
    if (declaredSize > MAX_HTML_BYTES) {
      return res.status(502).json({
        ok: false,
        error: 'Trang đích quá lớn (giới hạn 5MB).',
      });
    }

    const html = await response.text();
    if (html.length > MAX_HTML_BYTES) {
      return res.status(502).json({
        ok: false,
        error: 'Trang đích quá lớn (giới hạn 5MB).',
      });
    }

    return res.json({
      ok: true,
      url: targetUrl,
      finalUrl: currentUrl.toString(),
      html,
      // Khác rỗng = trình duyệt sẽ không cho nhúng trang này vào iframe
      frameBlockReason: getFrameBlockReason(response.headers),
    });
  } catch (err) {
    const isTimeout = err.name === 'AbortError';
    return res.status(504).json({
      ok: false,
      error: isTimeout
        ? 'Quá thời gian chờ (12s) khi tải HTML từ URL.'
        : `Không thể tải HTML: ${err.message}`,
    });
  } finally {
    clearTimeout(timeoutId);
  }
});

export default router;

import { Router } from 'express';

const router = Router();
const W3C_ENDPOINT = 'https://validator.w3.org/nu/?out=json';

router.post('/w3c', async (req, res) => {
  const { url = '', rawHtml = '' } = req.body || {};
  const trimmedUrl = String(url || '').trim();
  const hasHtml = typeof rawHtml === 'string' && rawHtml.trim().length > 0;

  if (!trimmedUrl && !hasHtml) {
    return res.status(400).json({
      ok: false,
      error: 'Cần cung cấp url hoặc rawHtml để kiểm tra W3C.',
    });
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 20000);

  try {
    let validatorRes;

    if (hasHtml) {
      validatorRes = await fetch(W3C_ENDPOINT, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          'User-Agent': 'SiteInspector-Node/1.0',
        },
        body: rawHtml,
      });
    } else {
      const checkUrl = `${W3C_ENDPOINT}&doc=${encodeURIComponent(trimmedUrl)}`;
      validatorRes = await fetch(checkUrl, {
        method: 'GET',
        signal: controller.signal,
        headers: {
          'User-Agent': 'SiteInspector-Node/1.0',
        },
      });
    }

    if (!validatorRes.ok) {
      return res.status(502).json({
        ok: false,
        error:
          validatorRes.status === 429
            ? 'W3C Validator đang giới hạn tần suất truy cập (HTTP 429) với máy chủ hiện tại. Kiểm tra bằng HTML thô thường không bị ảnh hưởng — vui lòng thử lại sau ít phút.'
            : `W3C Validator trả về lỗi HTTP ${validatorRes.status}.`,
      });
    }

    const data = await validatorRes.json();
    const messages = Array.isArray(data.messages) ? data.messages : [];

    const errors = messages.filter((m) => m.type === 'error');
    const warnings = messages.filter((m) => m.type === 'info' && m.subType === 'warning');

    return res.json({
      ok: true,
      source: hasHtml ? 'rawHtml' : 'url',
      errorCount: errors.length,
      warningCount: warnings.length,
      messages: messages.map((m) => ({
        type: m.type,
        subType: m.subType || '',
        message: m.message || '',
        extract: m.extract || '',
        lastLine: m.lastLine ?? null,
      })),
    });
  } catch (err) {
    const isTimeout = err.name === 'AbortError';
    return res.status(504).json({
      ok: false,
      error: isTimeout
        ? 'W3C Validator phản hồi quá lâu (timeout 20s).'
        : `Lỗi gọi W3C Validator: ${err.message}`,
    });
  } finally {
    clearTimeout(timeoutId);
  }
});

export default router;
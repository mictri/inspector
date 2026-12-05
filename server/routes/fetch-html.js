import { Router } from 'express';

const router = Router();

function isValidHttpUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

router.get('/fetch-html', async (req, res) => {
  const targetUrl = String(req.query.url || '').trim();

  if (!targetUrl || !isValidHttpUrl(targetUrl)) {
    return res.status(400).json({
      ok: false,
      error: 'URL không hợp lệ. Vui lòng cung cấp URL bắt đầu bằng http:// hoặc https://.',
    });
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 12000);

  try {
    const response = await fetch(targetUrl, {
      signal: controller.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      },
    });

    if (!response.ok) {
      return res.status(502).json({
        ok: false,
        error: `Máy chủ đích trả về mã trạng thái ${response.status}.`,
      });
    }

    const html = await response.text();
    return res.json({
      ok: true,
      url: targetUrl,
      finalUrl: response.url || targetUrl,
      html,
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
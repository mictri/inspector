import { Router } from 'express';

const router = Router();
const PSI_API = 'https://www.googleapis.com/pagespeedonline/v5/runPagespeed';

async function fetchStrategyScore(url, strategy, apiKey) {
  const params = new URLSearchParams({
    url,
    strategy,
    category: 'performance',
  });
  if (apiKey) {
    params.set('key', apiKey);
  }

  const res = await fetch(`${PSI_API}?${params.toString()}`);
  const json = await res.json();

  if (!res.ok || json.error) {
    const rawMsg = json.error?.message || `PageSpeed ${strategy} lỗi HTTP ${res.status}`;
    if (/quota exceeded/i.test(rawMsg)) {
      throw new Error(
        `Hết hạn mức truy vấn ngày (Queries per day) của Google PageSpeed Insights API (${strategy}). Hãy cấu hình PAGESPEED_API_KEY mới hoặc đợi reset hạn mức.`
      );
    }
    throw new Error(rawMsg);
  }

  const perfCategory = json.lighthouseResult?.categories?.performance;
  const rawScore = typeof perfCategory?.score === 'number' ? perfCategory.score : null;

  return {
    strategy,
    score: rawScore !== null ? Math.round(rawScore * 100) : null,
    title: json.lighthouseResult?.finalDisplayedUrl || url,
  };
}

router.get('/pagespeed', async (req, res) => {
  const targetUrl = String(req.query.url || '').trim();
  if (!targetUrl) {
    return res.status(400).json({
      ok: false,
      error: 'Thiếu tham số url để kiểm tra PageSpeed Insights.',
    });
  }

  const apiKey = process.env.PAGESPEED_API_KEY || '';

  try {
    const [mobile, desktop] = await Promise.all([
      fetchStrategyScore(targetUrl, 'mobile', apiKey),
      fetchStrategyScore(targetUrl, 'desktop', apiKey),
    ]);

    return res.json({
      ok: true,
      url: targetUrl,
      mobile,
      desktop,
    });
  } catch (err) {
    return res.status(502).json({
      ok: false,
      error: err.message || 'Không lấy được dữ liệu PageSpeed Insights.',
    });
  }
});

export default router;
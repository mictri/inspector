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

  // PageSpeed thường mất 15-50s; giới hạn 55s để vẫn trong maxDuration 60s của Vercel Function.
  const res = await fetch(`${PSI_API}?${params.toString()}`, {
    signal: AbortSignal.timeout(55000),
  });
  // Google đôi khi trả HTML (429/5xx) thay vì JSON — đọc text trước, parse sau,
  // để không nổ lỗi khó hiểu "Unexpected token '<'... is not valid JSON".
  const rawBody = await res.text();
  let json = null;
  try {
    json = JSON.parse(rawBody);
  } catch {
    json = null;
  }

  if (!res.ok || json?.error) {
    const rawMsg =
      json?.error?.message ||
      `PageSpeed ${strategy} lỗi HTTP ${res.status}${
        res.status === 429 ? ' (quá nhiều request/quota Google, thử lại sau ít phút)' : ''
      }`;
    if (/quota exceeded/i.test(rawMsg)) {
      // Google có cả giới hạn theo đợt ngắn (vd "Queries per day per 100 seconds
      // per user": gọi dồn dập) lẫn hạn mức ngày. Tên limit nằm trong message
      // của Google ('...and limit '<tên>''), nên phân biệt để hướng dẫn đúng:
      // loại theo 100 giây chỉ cần đợi ~1-2 phút, tạo key mới cũng không reset
      // được vì quota tính theo Google Cloud project chứ không theo từng key.
      const limitName = /limit '([^']+)'/i.exec(rawMsg)?.[1] || '';
      if (/per 100 seconds|per minute/i.test(limitName)) {
        throw new Error(
          `Google đang giới hạn tốc độ gọi PageSpeed API trong thời gian ngắn (${limitName}, ${strategy}). Hãy đợi 1-2 phút rồi thử lại, tránh bấm "Chạy lại" liên tục — mỗi lần kiểm tra tốn 2 lượt gọi (mobile + desktop).`
        );
      }
      throw new Error(
        `Hết hạn mức truy vấn ngày của Google PageSpeed Insights API (${strategy}${limitName ? `, giới hạn: ${limitName}` : ''}). Tạo API key mới trong cùng Google Cloud project không reset hạn mức — cần đợi reset (nửa đêm giờ Thái Bình Dương), tăng quota trong Google Cloud Console, hoặc dùng project Google Cloud mới.`
      );
    }
    throw new Error(rawMsg);
  }

  const perfCategory = json?.lighthouseResult?.categories?.performance;
  const rawScore = typeof perfCategory?.score === 'number' ? perfCategory.score : null;

  return {
    strategy,
    score: rawScore !== null ? Math.round(rawScore * 100) : null,
    title: json?.lighthouseResult?.finalDisplayedUrl || url,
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
  try {
    const parsed = new URL(targetUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new Error('bad protocol');
  } catch {
    return res.status(400).json({
      ok: false,
      error: 'URL không hợp lệ. Vui lòng cung cấp URL bắt đầu bằng http:// hoặc https://.',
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
    const isTimeout = err.name === 'TimeoutError' || err.name === 'AbortError';
    return res.status(502).json({
      ok: false,
      error: isTimeout
        ? 'Google PageSpeed Insights phản hồi quá lâu (timeout 55s). Vui lòng thử lại hoặc mở trang PageSpeed chính thức.'
        : err.message || 'Không lấy được dữ liệu PageSpeed Insights.',
    });
  }
});

export default router;
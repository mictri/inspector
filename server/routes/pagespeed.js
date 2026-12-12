import { Router } from 'express';

const router = Router();
const PSI_API = 'https://www.googleapis.com/pagespeedonline/v5/runPagespeed';
const STRATEGIES = ['mobile', 'desktop'];

// Cache kết quả theo URL + strategy trong RAM của function.
// Trên Vercel, instance có thể được tái sử dụng giữa các request (warm), nên cache
// này giúp giảm số lượt gọi Google. Ngoài ra response thành công còn gửi header
// Cache-Control s-maxage để Vercel CDN cache luôn (bền hơn cache RAM).
const CACHE_TTL_MS = 30 * 60 * 1000;
const CACHE_MAX_ENTRIES = 300;
const resultCache = new Map();
const inFlight = new Map();

export function isPageSpeedKeyConfigured() {
  return Boolean(String(process.env.PAGESPEED_API_KEY || '').trim());
}

function cacheGet(key) {
  const hit = resultCache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    resultCache.delete(key);
    return null;
  }
  return hit.value;
}

function cacheSet(key, value) {
  if (resultCache.size >= CACHE_MAX_ENTRIES) {
    const oldestKey = resultCache.keys().next().value;
    resultCache.delete(oldestKey);
  }
  resultCache.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS });
}

function explainGoogleError(rawMsg, status, strategy, keyConfigured) {
  const msg = String(rawMsg || '');
  const noKeyHint = keyConfigured
    ? ''
    : ' Server CHƯA cấu hình biến môi trường PAGESPEED_API_KEY nên đang dùng hạn mức chung không có key của Google (rất thấp, bị chia sẻ với mọi người gọi từ cùng IP server, vd Vercel) — hãy thêm PAGESPEED_API_KEY trong Vercel → Settings → Environment Variables rồi Redeploy.';

  if (/referer|referrer/i.test(msg)) {
    return `API key PageSpeed đang bị giới hạn theo "HTTP referrers (web sites)" nên lời gọi từ server bị chặn. Vào Google Cloud Console → Credentials → chọn key → Application restrictions: chọn "None" (vẫn có thể giữ API restrictions = PageSpeed Insights API).`;
  }
  if (/api key not valid|API_KEY_INVALID|invalid api key/i.test(msg)) {
    return `PAGESPEED_API_KEY không hợp lệ. Kiểm tra lại giá trị biến môi trường trên Vercel (không có khoảng trắng / dấu nháy thừa) rồi Redeploy.`;
  }
  if (/has not been used|is disabled|SERVICE_DISABLED|accessNotConfigured/i.test(msg)) {
    return `PageSpeed Insights API chưa được bật trong Google Cloud project của API key. Vào Google Cloud Console → APIs & Services → Library → "PageSpeed Insights API" → Enable.`;
  }
  if (/quota exceeded|rate limit|too many requests/i.test(msg) || status === 429) {
    const limitName = /limit '([^']+)'/i.exec(msg)?.[1] || '';
    if (!keyConfigured) {
      return `Google PageSpeed từ chối vì vượt hạn mức${limitName ? ` (${limitName})` : ''}.${noKeyHint}`;
    }
    if (/per 100 seconds|per minute/i.test(limitName) || !/per day/i.test(limitName)) {
      return `Google đang giới hạn tốc độ gọi PageSpeed API trong thời gian ngắn (${strategy}${limitName ? `, ${limitName}` : ''}). Đợi 1-2 phút rồi thử lại; mỗi URL tốn 2 lượt gọi (mobile + desktop).`;
    }
    return `Hết hạn mức truy vấn ngày của PageSpeed Insights API (${strategy}, ${limitName}). Hạn mức tính theo Google Cloud project nên tạo key mới trong cùng project không giúp được — đợi reset (nửa đêm giờ Thái Bình Dương) hoặc dùng project khác.`;
  }
  return msg || `PageSpeed ${strategy} lỗi HTTP ${status}`;
}

async function callGoogle(url, strategy, apiKey) {
  const params = new URLSearchParams({ url, strategy, category: 'performance' });
  if (apiKey) params.set('key', apiKey);

  // PageSpeed thường mất 15-50s; giới hạn 55s để vẫn trong maxDuration 60s của Vercel Function.
  const res = await fetch(`${PSI_API}?${params.toString()}`, {
    signal: AbortSignal.timeout(55000),
  });
  // Google đôi khi trả HTML (429/5xx) thay vì JSON — đọc text trước, parse sau.
  const rawBody = await res.text();
  let json = null;
  try {
    json = JSON.parse(rawBody);
  } catch {
    json = null;
  }

  if (!res.ok || json?.error) {
    const reason = json?.error?.errors?.[0]?.reason || json?.error?.status || '';
    const rawMsg = `${json?.error?.message || ''} ${reason}`.trim();
    const err = new Error(explainGoogleError(rawMsg, res.status, strategy, Boolean(apiKey)));
    err.status = res.status;
    throw err;
  }

  const perfCategory = json?.lighthouseResult?.categories?.performance;
  const rawScore = typeof perfCategory?.score === 'number' ? perfCategory.score : null;
  return {
    strategy,
    score: rawScore !== null ? Math.round(rawScore * 100) : null,
    title: json?.lighthouseResult?.finalDisplayedUrl || url,
    fetchedAt: new Date().toISOString(),
  };
}

async function getStrategyScore(url, strategy, apiKey, fresh) {
  const key = `${strategy}|${url}`;
  if (!fresh) {
    const cached = cacheGet(key);
    if (cached) return { ...cached, cached: true };
  }
  if (inFlight.has(key)) return inFlight.get(key);

  const promise = callGoogle(url, strategy, apiKey)
    .then((value) => {
      cacheSet(key, value);
      return value;
    })
    .finally(() => inFlight.delete(key));
  inFlight.set(key, promise);
  return promise;
}

router.get('/pagespeed', async (req, res) => {
  const keyConfigured = isPageSpeedKeyConfigured();
  const targetUrl = String(req.query.url || '').trim();
  res.set('Cache-Control', 'no-store');

  if (!targetUrl) {
    return res.status(400).json({
      ok: false,
      keyConfigured,
      error: 'Thiếu tham số url để kiểm tra PageSpeed Insights.',
    });
  }
  try {
    const parsed = new URL(targetUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new Error('bad protocol');
  } catch {
    return res.status(400).json({
      ok: false,
      keyConfigured,
      error: 'URL không hợp lệ. Vui lòng cung cấp URL bắt đầu bằng http:// hoặc https://.',
    });
  }

  const apiKey = String(process.env.PAGESPEED_API_KEY || '').trim();
  const fresh = req.query.fresh === '1';

  const settled = await Promise.allSettled(
    STRATEGIES.map((s) => getStrategyScore(targetUrl, s, apiKey, fresh))
  );

  const result = { ok: true, url: targetUrl, keyConfigured };
  const errors = [];
  settled.forEach((r, i) => {
    const strategy = STRATEGIES[i];
    if (r.status === 'fulfilled') {
      result[strategy] = r.value;
    } else {
      const err = r.reason || {};
      const isTimeout = err.name === 'TimeoutError' || err.name === 'AbortError';
      const message = isTimeout
        ? `Google PageSpeed Insights phản hồi quá lâu (${strategy}, timeout 55s). Vui lòng thử lại.`
        : err.message || `Không lấy được dữ liệu PageSpeed (${strategy}).`;
      result[strategy] = { strategy, score: null, error: message };
      errors.push(message);
    }
  });

  if (errors.length === STRATEGIES.length) {
    // Gộp lỗi trùng nhau (thường mobile & desktop cùng lý do)
    const unique = [...new Set(errors)];
    return res.status(502).json({ ...result, ok: false, error: unique.join('\n') });
  }

  if (!errors.length) {
    // Cho Vercel CDN cache 30 phút: các lần mở lại cùng URL không tốn lượt gọi Google.
    res.set('Cache-Control', 'public, max-age=0, s-maxage=1800, stale-while-revalidate=600');
  }
  return res.json(result);
});

export default router;

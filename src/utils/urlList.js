export const MAX_URLS = 20;

// Site chạy trên máy (localhost, *.test của Laragon...) thường không có HTTPS.
const LOCAL_HOST = /^(localhost|127\.0\.0\.1|[^/:?#]+\.(test|local|localhost))(?=[/:?#]|$)/i;

export function normalizeUrl(raw = '') {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `${LOCAL_HOST.test(trimmed) ? 'http' : 'https'}://${trimmed}`;
}

export function parseUrlList(raw = '') {
  return String(raw || '')
    .split(/[\s,]+/)
    .map((line) => line.trim())
    .filter(Boolean);
}

/** Chuẩn hóa + bỏ trùng danh sách URL người dùng nhập. */
export function collectUrls(raw = '') {
  const urls = [];
  const invalid = [];
  for (const item of parseUrlList(raw)) {
    const normalized = normalizeUrl(item);
    if (!URL.canParse(normalized)) invalid.push(item);
    else if (!urls.includes(normalized)) urls.push(normalized);
  }

  let error = '';
  if (invalid.length) {
    error = `URL không hợp lệ: ${invalid.join(', ')}. Vui lòng kiểm tra lại địa chỉ.`;
  } else if (urls.length > MAX_URLS) {
    error = `Tối đa ${MAX_URLS} URL mỗi lần kiểm tra (đang nhập ${urls.length}).`;
  }
  return { urls, error };
}

// Các nguồn frame-ancestors cho phép mọi website nhúng.
const OPEN_SOURCES = new Set(['*', 'http:', 'https:']);

/**
 * Đọc header của trang đích, trả về lý do trình duyệt sẽ chặn nhúng iframe
 * (chuỗi rỗng = nhúng được). frame-ancestors được ưu tiên hơn X-Frame-Options.
 */
export function getFrameBlockReason(headers) {
  const directives = (headers.get('content-security-policy') || '')
    .split(/[,;]/)
    .map((d) => d.trim().toLowerCase().split(/\s+/))
    .filter(([name]) => name === 'frame-ancestors');

  if (directives.length) {
    const closed = directives.find(([, ...sources]) => !sources.some((s) => OPEN_SOURCES.has(s)));
    return closed ? `CSP ${closed.join(' ')}` : '';
  }

  const xfo = (headers.get('x-frame-options') || '')
    .split(',')
    .map((v) => v.trim().toUpperCase())
    .find((v) => v === 'DENY' || v === 'SAMEORIGIN');
  return xfo ? `X-Frame-Options: ${xfo}` : '';
}

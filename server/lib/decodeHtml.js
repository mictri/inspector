const META_SCAN_BYTES = 4096;

function createDecoder(label) {
  try {
    return label ? new TextDecoder(label.trim()) : null;
  } catch {
    return null; // tên bảng mã không hợp lệ
  }
}

/**
 * Giải mã HTML theo đúng bảng mã (Shift_JIS, EUC-JP...) thay vì luôn dùng UTF-8.
 * Thứ tự ưu tiên giống trình duyệt: BOM, header Content-Type, thẻ <meta charset>.
 */
export function decodeHtml(bytes, contentType = '') {
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return new TextDecoder('utf-8').decode(bytes);
  }
  const headerCharset = /charset\s*=\s*["']?([^\s"';]+)/i.exec(contentType || '')?.[1];
  const head = Buffer.from(bytes.subarray(0, META_SCAN_BYTES)).toString('latin1');
  const metaCharset = /<meta[^>]+charset\s*=\s*["']?([^\s"'/>;]+)/i.exec(head)?.[1];
  const decoder =
    createDecoder(headerCharset) || createDecoder(metaCharset) || new TextDecoder('utf-8');
  return decoder.decode(bytes);
}

import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

const TTL_MS = 2 * 60 * 60 * 1000;

// Mỗi request trên Vercel có thể rơi vào một instance khác nhau nên khóa phải suy ra
// từ secret sẵn có của server. Chạy trên máy không có secret thì dùng khóa ngẫu nhiên.
const secret = String(process.env.PREVIEW_SECRET || process.env.PAGESPEED_API_KEY || '').trim();
const KEY = secret
  ? createHash('sha256').update(`site-inspector/preview-token:${secret}`).digest()
  : randomBytes(32);

/**
 * Mã hóa phiên { origin, authorization, cookies, loggedIn } để user/pass và cookie
 * không lộ trong URL.
 */
export function createPreviewToken(session) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', KEY, iv);
  const payload = JSON.stringify({ ...session, expiresAt: Date.now() + TTL_MS });
  const encrypted = Buffer.concat([cipher.update(payload, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64url');
}

/** Trả về phiên đã mã hóa hoặc null nếu token sai / hết hạn. */
export function readPreviewToken(token) {
  try {
    const raw = Buffer.from(token, 'base64url');
    const decipher = createDecipheriv('aes-256-gcm', KEY, raw.subarray(0, 12), { authTagLength: 16 });
    decipher.setAuthTag(raw.subarray(12, 28));
    const payload = JSON.parse(
      Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8')
    );
    return payload.expiresAt > Date.now() ? payload : null;
  } catch {
    return null;
  }
}

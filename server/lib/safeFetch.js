import { lookup } from 'node:dns/promises';
import { BlockList } from 'node:net';

const MAX_REDIRECTS = 5;
const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

const BLOCKED_MESSAGE =
  'URL thuộc mạng nội bộ riêng tư, không được phép tải từ máy chủ công khai.';

/** Lỗi có sẵn mã HTTP để route trả thẳng về client. */
export class FetchRefusedError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function parseHttpUrl(rawUrl) {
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

const privateRanges = new BlockList();
[
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.168.0.0', 16],
].forEach(([net, prefix]) => privateRanges.addSubnet(net, prefix, 'ipv4'));
[
  ['::', 127],
  ['fc00::', 7],
  ['fe80::', 10],
].forEach(([net, prefix]) => privateRanges.addSubnet(net, prefix, 'ipv6'));

export function isPrivateAddress({ address, family }) {
  return privateRanges.check(address, family === 6 ? 'ipv6' : 'ipv4');
}

async function assertAllowed(url) {
  if (isBlockedHostname(url.hostname)) throw new FetchRefusedError(403, BLOCKED_MESSAGE);
  // Trên Vercel: tên miền công khai cũng có thể trỏ về IP nội bộ. Khi chạy trên máy
  // thì bỏ qua để vẫn xem được các site *.test của Laragon.
  if (!process.env.VERCEL) return;
  const addresses = await lookup(url.hostname, { all: true });
  if (addresses.some(isPrivateAddress)) throw new FetchRefusedError(403, BLOCKED_MESSAGE);
}

// Chỉ gửi user/pass tới đúng host đã nhập (cho phép http -> https).
export function canSendAuth(from, to) {
  return from.origin === to.origin || (from.hostname === to.hostname && to.protocol === 'https:');
}

/** fetch() có kiểm tra từng điểm đến trước khi follow redirect. */
export async function safeFetch(startUrl, { signal, headers = {}, authorization = '' } = {}) {
  let currentUrl = startUrl;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    await assertAllowed(currentUrl);
    const response = await fetch(currentUrl, {
      signal,
      redirect: 'manual',
      headers: {
        'User-Agent': USER_AGENT,
        ...headers,
        ...(authorization && canSendAuth(startUrl, currentUrl) ? { Authorization: authorization } : {}),
      },
    });

    const isRedirect = response.status >= 300 && response.status < 400;
    const location = response.headers.get('location');
    if (!isRedirect || !location) return { response, finalUrl: currentUrl };

    const nextUrl = parseHttpUrl(new URL(location, currentUrl).toString());
    if (!nextUrl) throw new FetchRefusedError(403, BLOCKED_MESSAGE);
    currentUrl = nextUrl;
  }
  throw new FetchRefusedError(502, 'URL chuyển hướng quá nhiều lần (tối đa 5).');
}

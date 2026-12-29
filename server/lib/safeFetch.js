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

/**
 * Phiên với một site. Object này được safeFetch cập nhật cookie trực tiếp.
 * loggedIn: phiên có user/pass hoặc đã gửi form đăng nhập.
 */
export function createSession(url) {
  return { origin: url.origin, authorization: '', cookies: {}, loggedIn: false };
}

function sessionHeaders(session) {
  const cookie = Object.entries(session.cookies)
    .map(([name, value]) => `${name}=${value}`)
    .join('; ');
  return {
    ...(session.authorization ? { Authorization: session.authorization } : {}),
    ...(cookie ? { Cookie: cookie } : {}),
  };
}

function storeCookies(session, response) {
  for (const line of response.headers.getSetCookie()) {
    const [pair, ...attributes] = line.split(';').map((part) => part.trim());
    const at = pair.indexOf('=');
    if (at < 1) continue;
    const attribute = (name) =>
      attributes.find((x) => x.toLowerCase().startsWith(`${name}=`))?.slice(name.length + 1);
    const maxAge = attribute('max-age');
    const expired =
      maxAge !== undefined ? Number(maxAge) <= 0 : Date.parse(attribute('expires')) <= Date.now();
    if (expired) delete session.cookies[pair.slice(0, at)];
    else session.cookies[pair.slice(0, at)] = pair.slice(at + 1);
  }
}

/** fetch() có kiểm tra từng điểm đến trước khi follow redirect, giữ cookie theo phiên. */
export async function safeFetch(startUrl, { signal, headers = {}, session, form } = {}) {
  let currentUrl = startUrl;
  let body = form ? new URLSearchParams(form.fields).toString() : undefined;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    await assertAllowed(currentUrl);
    // Chưa đăng nhập mà bị chuyển sang host khác (vd thêm www): bắt đầu phiên ở host đó
    if (!session.loggedIn && new URL(session.origin).hostname !== currentUrl.hostname) {
      Object.assign(session, createSession(currentUrl));
    }
    const trusted = canSendAuth(new URL(session.origin), currentUrl);
    if (body !== undefined && !trusted) {
      throw new FetchRefusedError(403, 'Form đăng nhập gửi sang website khác nên đã bị chặn.');
    }

    const response = await fetch(currentUrl, {
      method: body === undefined ? 'GET' : 'POST',
      body,
      signal,
      redirect: 'manual',
      headers: {
        'User-Agent': USER_AGENT,
        ...headers,
        ...(body === undefined ? {} : { 'Content-Type': 'application/x-www-form-urlencoded' }),
        ...(form && trusted ? { Referer: form.pageUrl } : {}),
        ...(trusted ? sessionHeaders(session) : {}),
      },
    });
    if (trusted) storeCookies(session, response);

    const isRedirect = response.status >= 300 && response.status < 400;
    const location = response.headers.get('location');
    if (!isRedirect || !location) return { response, finalUrl: currentUrl };

    const nextUrl = parseHttpUrl(new URL(location, currentUrl).toString());
    if (!nextUrl) throw new FetchRefusedError(403, BLOCKED_MESSAGE);
    currentUrl = nextUrl;
    if (response.status !== 307 && response.status !== 308) body = undefined;
  }
  throw new FetchRefusedError(502, 'URL chuyển hướng quá nhiều lần (tối đa 5).');
}

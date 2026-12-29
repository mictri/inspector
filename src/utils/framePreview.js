import { rewriteCssUrls } from '../../shared/rewriteCssUrls.js';

export const SCROLL_MESSAGE = 'site-inspector:scroll-to';
export const NAVIGATE_MESSAGE = 'site-inspector:navigate';
export const SUBMIT_MESSAGE = 'site-inspector:submit';

// Chạy bên trong bản sao HTML. Link và form cùng site được báo cho tool để mọi
// khung cùng chuyển trang; link sang site khác mở tab mới nhờ <base target>.
function snapshotScript({ hash, pageUrl, siteHosts, messages }) {
  // Iframe sandbox cấm cookie / storage và ném lỗi làm dừng JS của trang: thay bằng bộ nhớ tạm
  const createStorage = () => {
    const data = new Map();
    return {
      getItem: (key) => data.get(String(key)) ?? null,
      setItem: (key, value) => void data.set(String(key), String(value)),
      removeItem: (key) => void data.delete(String(key)),
      clear: () => data.clear(),
      key: (index) => [...data.keys()][index] ?? null,
      get length() {
        return data.size;
      },
    };
  };
  for (const name of ['localStorage', 'sessionStorage']) {
    Object.defineProperty(window, name, { value: createStorage(), configurable: true });
  }
  const cookies = new Map();
  Object.defineProperty(document, 'cookie', {
    configurable: true,
    get: () => [...cookies].map(([name, value]) => `${name}=${value}`).join('; '),
    set: (line) => {
      const [name, ...value] = String(line).split(';')[0].split('=');
      cookies.set(name.trim(), value.join('='));
    },
  });

  const go = (rawHash) => {
    let id = rawHash.slice(1);
    try {
      id = decodeURIComponent(id);
    } catch {
      // giữ nguyên id nếu không decode được
    }
    const el = id && document.getElementById(id);
    if (el) el.scrollIntoView();
    else if (!id || id === 'top') window.scrollTo(0, 0);
  };
  const isSite = (url) => /^https?:$/.test(url.protocol) && siteHosts.includes(url.host);
  const resolve = (raw) => (URL.canParse(raw, document.baseURI) ? new URL(raw, document.baseURI) : null);
  const send = (type, data) => window.parent.postMessage({ type, ...data }, '*');

  // Gắn ở window để chạy sau các handler của trang (menu, tab, slider... tự preventDefault)
  window.addEventListener('click', (event) => {
    const link = event.target.closest?.('a[href]');
    if (!link || event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const href = link.getAttribute('href').trim();
    if (href.startsWith('#')) {
      event.preventDefault();
      go(href);
      return;
    }
    const url = resolve(href);
    const isFile = /\.(pdf|zip|docx?|xlsx?|pptx?|csv|jpe?g|png|gif|webp|svg|mp4)$/i.test(url?.pathname);
    if (!url || !isSite(url) || isFile || link.hasAttribute('download')) return;
    event.preventDefault();
    send(messages.navigate, { url: url.toString() });
  });

  window.addEventListener('submit', (event) => {
    const form = event.target;
    if (event.defaultPrevented) return;
    const { submitter } = event;
    const action = resolve(submitter?.getAttribute('formaction') || form.getAttribute('action') || pageUrl);
    if (!action || !isSite(action)) return;
    event.preventDefault();
    const fields = [...new FormData(form, submitter)].filter(([, value]) => typeof value === 'string');
    if ((form.getAttribute('method') || 'get').toLowerCase() === 'post') {
      send(messages.submit, { url: action.toString(), fields });
    } else {
      action.search = new URLSearchParams(fields).toString();
      send(messages.navigate, { url: action.toString() });
    }
  });

  window.addEventListener('message', (event) => {
    if (event.source === window.parent && event.data?.type === messages.scroll) go(event.data.hash);
  });
  if (hash) window.addEventListener('load', () => go(hash));
}

const URL_ATTRIBUTES = ['src', 'poster', 'data-src', 'data-original', 'data-lazy'];
const SRCSET_ATTRIBUTES = ['srcset', 'data-srcset', 'imagesrcset'];

// Site có mật khẩu: trình duyệt không tự gửi user/pass cho CSS/ảnh trong iframe,
// nên các file cùng site được đổi sang tải qua server.
function routeAssetsThroughProxy(doc, baseUrl, proxyUrl) {
  const resolve = (raw) => (URL.canParse(raw, baseUrl) ? new URL(raw, baseUrl) : null);
  const toProxy = (raw) => {
    const url = resolve(raw);
    if (!url || url.origin !== baseUrl.origin) return raw;
    return proxyUrl + url.pathname + url.search + url.hash;
  };
  const rewriteAttribute = (el, name, rewrite) => {
    const value = el.getAttribute(name)?.trim();
    if (value) el.setAttribute(name, rewrite(value));
  };
  const rewriteCss = (css) => rewriteCssUrls(css, baseUrl.origin, proxyUrl);

  URL_ATTRIBUTES.forEach((name) =>
    doc.querySelectorAll(`[${name}]`).forEach((el) => rewriteAttribute(el, name, toProxy))
  );
  SRCSET_ATTRIBUTES.forEach((name) =>
    doc.querySelectorAll(`[${name}]`).forEach((el) =>
      rewriteAttribute(el, name, (value) =>
        value
          .split(/,\s+/)
          .map((entry) => entry.trim().replace(/^\S+/, toProxy))
          .join(', ')
      )
    )
  );
  doc.querySelectorAll('link[href]').forEach((el) => rewriteAttribute(el, 'href', toProxy));
  doc.querySelectorAll('[style]').forEach((el) => rewriteAttribute(el, 'style', rewriteCss));
  doc.querySelectorAll('style').forEach((el) => {
    el.textContent = rewriteCss(el.textContent);
  });

  // Link và form vẫn trỏ về trang thật
  const toOriginal = (raw) => resolve(raw)?.toString() ?? raw;
  doc
    .querySelectorAll('a[href]:not([href^="#"]), area[href]')
    .forEach((el) => rewriteAttribute(el, 'href', toOriginal));
  doc.querySelectorAll('form[action]').forEach((el) => rewriteAttribute(el, 'action', toOriginal));
}

/** Tạo srcdoc từ kết quả /api/fetch-html. */
export function buildSnapshot({ html, finalUrl, proxyBase }, hash = '') {
  const doc = new DOMParser().parseFromString(html, 'text/html');

  const base = doc.querySelector('base[href]') || doc.createElement('base');
  let baseUrl = new URL(base.getAttribute('href') || '', finalUrl);
  if (proxyBase && baseUrl.origin === new URL(finalUrl).origin) {
    const proxyUrl = window.location.origin + proxyBase;
    routeAssetsThroughProxy(doc, baseUrl, proxyUrl);
    baseUrl = proxyUrl + baseUrl.pathname;
  }
  base.setAttribute('href', baseUrl.toString());
  base.setAttribute('target', '_blank');

  const script = doc.createElement('script');
  const options = {
    hash,
    pageUrl: finalUrl,
    // Link do JS của trang tạo ra có thể trỏ vào địa chỉ proxy của tool
    siteHosts: [new URL(finalUrl).host, ...(proxyBase ? [window.location.host] : [])],
    messages: { scroll: SCROLL_MESSAGE, navigate: NAVIGATE_MESSAGE, submit: SUBMIT_MESSAGE },
  };
  script.textContent = `(${snapshotScript.toString()})(${JSON.stringify(options).replace(/</g, '\\u003c')});`;

  doc.head.prepend(base, script);
  const doctype = doc.doctype ? new XMLSerializer().serializeToString(doc.doctype) : '';
  return doctype + doc.documentElement.outerHTML;
}

/**
 * Đổi URL nhận từ bản sao về URL thật của site; trả về '' nếu không thuộc site đó.
 * Trang trong khung là nội dung lạ nên phải kiểm tra lại ở đây.
 */
export function toSiteUrl(rawUrl, { finalUrl, proxyBase }) {
  if (!URL.canParse(rawUrl)) return '';
  const site = new URL(finalUrl);
  let url = new URL(rawUrl);
  const proxyUrl = proxyBase && window.location.origin + proxyBase;
  if (proxyUrl && url.toString().startsWith(`${proxyUrl}/`)) {
    url = new URL(site.origin + url.toString().slice(proxyUrl.length));
  }
  return /^https?:$/.test(url.protocol) && url.host === site.host ? url.toString() : '';
}

function isLocalHost(hostname) {
  return /^(localhost|127\.0\.0\.1|\[::1\])$|\.localhost$/i.test(hostname);
}

/** Trang HTTP nhúng trong tool HTTPS bị trình duyệt chặn (mixed content). */
export function isMixedContent(url) {
  const { protocol, hostname } = new URL(url);
  return window.location.protocol === 'https:' && protocol === 'http:' && !isLocalHost(hostname);
}

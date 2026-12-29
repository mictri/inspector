import { rewriteCssUrls } from '../../shared/rewriteCssUrls.js';

export const SCROLL_MESSAGE = 'site-inspector:scroll-to';

// Chạy bên trong bản sao HTML: link #neo cuộn tại chỗ (vì <base> khiến chúng
// trỏ ra trang gốc), và cuộn tới #neo khi tải xong hoặc khi tool yêu cầu.
function snapshotScript(hash, scrollMessage) {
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
  document.addEventListener('click', (event) => {
    const link = event.target.closest?.('a[href^="#"]');
    if (!link || event.defaultPrevented) return;
    event.preventDefault();
    go(link.getAttribute('href'));
  });
  window.addEventListener('message', (event) => {
    if (event.source === window.parent && event.data?.type === scrollMessage) go(event.data.hash);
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

/** Tạo srcdoc từ kết quả /api/fetch-html; link sang trang khác mở tab mới. */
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
  const args = [hash, SCROLL_MESSAGE].map((v) => JSON.stringify(v).replace(/</g, '\\u003c'));
  script.textContent = `(${snapshotScript.toString()})(${args.join(',')});`;

  doc.head.prepend(base, script);
  const doctype = doc.doctype ? new XMLSerializer().serializeToString(doc.doctype) : '';
  return doctype + doc.documentElement.outerHTML;
}

function isLocalHost(hostname) {
  return /^(localhost|127\.0\.0\.1|\[::1\])$|\.localhost$/i.test(hostname);
}

/** Trang HTTP nhúng trong tool HTTPS bị trình duyệt chặn (mixed content). */
export function isMixedContent(url) {
  const { protocol, hostname } = new URL(url);
  return window.location.protocol === 'https:' && protocol === 'http:' && !isLocalHost(hostname);
}

// Chạy bên trong bản sao HTML: link #neo cuộn tại chỗ (vì <base> khiến chúng
// trỏ ra trang gốc), và cuộn tới #neo của URL đang xem khi tải xong.
function snapshotScript(hash) {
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
  if (hash) window.addEventListener('load', () => go(hash));
}

/** Tạo srcdoc từ HTML đã tải: giữ đường dẫn CSS/ảnh tương đối, link khác mở tab mới. */
export function buildSnapshot(html, pageUrl, hash = '') {
  const doc = new DOMParser().parseFromString(html, 'text/html');

  const base = doc.querySelector('base[href]') || doc.createElement('base');
  base.setAttribute('href', new URL(base.getAttribute('href') || '', pageUrl).toString());
  base.setAttribute('target', '_blank');

  const script = doc.createElement('script');
  const hashLiteral = JSON.stringify(hash).replace(/</g, '\\u003c');
  script.textContent = `(${snapshotScript.toString()})(${hashLiteral});`;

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

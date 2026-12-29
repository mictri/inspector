import { cleanText, parseHtmlDocument } from '../analyzers/domParser.js';

const FILE_EXTENSION = /\.(?!html?$|php$|aspx?$|jsp$|cgi$)[a-z0-9]{2,5}$/i;
const MAX_LABEL = 50;

// index.html và "/" là cùng một trang
const pageKey = (url) => url.origin + url.pathname.replace(/\/index\.(html?|php)$/i, '/') + url.search;

function linkLabel(link) {
  return (
    cleanText(link.textContent) ||
    cleanText(link.querySelector('img[alt]')?.getAttribute('alt')) ||
    cleanText(link.getAttribute('aria-label'))
  );
}

/**
 * Lấy các trang cùng site và các mục #neo có trong HTML, gộp vào danh sách đã có.
 * Trả về [{ key, url, label, sections: [{ url, label }] }]
 */
export function collectSitePages(html, finalUrl, known = []) {
  const doc = parseHtmlDocument(html);
  const current = new URL(finalUrl);
  const base = new URL(doc.querySelector('base[href]')?.getAttribute('href') || '', current);
  const pages = new Map(known.map((page) => [page.key, { ...page, sections: [...page.sections] }]));

  const ensurePage = (url, label) => {
    const key = pageKey(url);
    if (!pages.has(key)) {
      pages.set(key, { key, url: url.origin + url.pathname + url.search, label: '', sections: [] });
    }
    const page = pages.get(key);
    page.label ||= label.slice(0, MAX_LABEL);
    return page;
  };
  const addSection = (page, hash, label) => {
    const url = page.url + hash;
    if (!page.sections.some((s) => s.url === url)) {
      page.sections.push({ url, label: (label || hash).slice(0, MAX_LABEL) });
    }
  };

  const currentPage = ensurePage(current, '');
  // Tên trang đang mở: ưu tiên <title> vì link về chính nó thường chỉ là logo
  currentPage.label ||= cleanText(doc.title).slice(0, MAX_LABEL);

  for (const link of doc.querySelectorAll('a[href]')) {
    const href = link.getAttribute('href').trim();
    if (!href || href === '#' || !URL.canParse(href, base)) continue;
    const url = new URL(href, href.startsWith('#') ? current : base);
    if (url.origin !== current.origin || FILE_EXTENSION.test(url.pathname)) continue;

    if (url.hash.length > 1) addSection(ensurePage(url, ''), url.hash, linkLabel(link));
    else ensurePage(url, linkLabel(link));
  }

  for (const el of doc.querySelectorAll('section[id], article[id], h2[id], h3[id]')) {
    const heading = el.matches('h2, h3') ? el : el.querySelector('h1, h2, h3');
    addSection(currentPage, `#${encodeURIComponent(el.id)}`, cleanText(heading?.textContent) || `#${el.id}`);
  }

  return [...pages.values()].map((page) => ({
    ...page,
    label: page.label || decodePath(page.url),
  }));
}

function decodePath(url) {
  const { pathname, search } = new URL(url);
  try {
    return decodeURIComponent(pathname) + search;
  } catch {
    return pathname + search;
  }
}

export function isSamePage(a, b) {
  return pageKey(new URL(a)) === pageKey(new URL(b));
}

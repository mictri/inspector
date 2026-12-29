import { parseHtmlDocument, cleanText } from './domParser.js';

function hasWebSiteSchema(node) {
  if (!node || typeof node !== 'object') return false;
  if (Array.isArray(node)) {
    return node.some((item) => hasWebSiteSchema(item));
  }
  const type = node['@type'];
  if (type === 'WebSite' || (Array.isArray(type) && type.includes('WebSite'))) {
    return true;
  }
  if (node['@graph']) {
    return hasWebSiteSchema(node['@graph']);
  }
  return false;
}


// Từ khóa bắt buộc aria-label cho thẻ <a> (so khớp theo từng "từ" để tránh
// bắt nhầm, vd "online" không bị tính là "line", "inside" không phải "ins").
const ARIA_KEYWORDS = [
  'ins', 'insta', 'instagram', 'web', 'reserve', 'fb', 'face', 'facebook',
  'line', 'lin', 'tik', 'tiktok',
];
const ARIA_DOMAINS = [
  ['instagram.com', 'instagram'],
  ['facebook.com', 'facebook'],
  ['fb.com', 'fb'],
  ['fb.me', 'fb'],
  ['line.me', 'line'],
  ['lin.ee', 'line'],
  ['tiktok.com', 'tiktok'],
];

function findAriaKeywords(a) {
  const blob = [
    a.getAttribute('href'),
    a.textContent,
    a.getAttribute('class'),
    a.getAttribute('id'),
    a.getAttribute('title'),
    a.getAttribute('onclick'),
    ...Array.from(a.querySelectorAll('img')).flatMap((img) => [
      img.getAttribute('src'),
      img.getAttribute('alt'),
      img.getAttribute('class'),
    ]),
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  const found = new Set();
  ARIA_DOMAINS.forEach(([domain, kw]) => {
    if (blob.includes(domain)) found.add(kw);
  });
  // Tách theo ký tự không phải chữ/số; tách thêm camelCase/số (vd "iconFb", "line01")
  const tokens = blob
    .replace(/([a-z])([0-9])/g, '$1 $2')
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  tokens.forEach((t) => {
    if (ARIA_KEYWORDS.includes(t)) found.add(t);
  });
  return [...found];
}

// Không bắt buộc aria-label: link logo (chữ "logo" / "lgo" trong href, class, id,
// src / alt / class của ảnh) hoặc link số điện thoại (href tel: hoặc alt / text chứa số).
function getAriaExemptReason(a, imgAlts = []) {
  const href = a.getAttribute('href') || '';
  if (/^\s*tel:/i.test(href)) return 'Link số điện thoại (tel:)';
  const logoBlob = [
    href,
    a.getAttribute('class'),
    a.getAttribute('id'),
    ...Array.from(a.querySelectorAll('img')).flatMap((img) => [
      img.getAttribute('src'),
      img.getAttribute('alt'),
      img.getAttribute('class'),
    ]),
  ]
    .filter(Boolean)
    .join(' ');
  if (/logo|lgo/i.test(logoBlob)) return 'Link logo';
  const text = cleanText(a.textContent);
  if ([...imgAlts, text].some((t) => extractPhones(t).length)) return 'Chứa số điện thoại';
  return '';
}

function toHalfWidthDigits(value = '') {
  return String(value || '').replace(/[\uFF10-\uFF19]/g, (ch) =>
    String.fromCharCode(ch.charCodeAt(0) - 0xff10 + 48)
  );
}

// Chuẩn hóa số điện thoại về dãy chữ số, +81xxxxxxxxx -> 0xxxxxxxxx
function normalizePhoneDigits(value = '') {
  const half = toHalfWidthDigits(value);
  let digits = half.replace(/\D/g, '');
  if (/^\s*\+?81/.test(half.trim()) && digits.startsWith('81') && digits.length >= 11) {
    digits = `0${digits.slice(2)}`;
  }
  return digits;
}

// Số chữ số của một số điện thoại Nhật: 0x (10), 050/070/080/090/0800 (11), +81 (bỏ số 0 đầu)
function phoneDigitCount(digits, isInternational) {
  if (isInternational) return /^81[5789]0/.test(digits) ? 12 : 11;
  return /^(0[5789]0|0800)/.test(digits) ? 11 : 10;
}

// Tách phần dính sau số điện thoại, vd "06-6251-5077 10" (10時) hoặc 2 số liền nhau.
// Chỉ tách ở khoảng trắng / ngoặc, nên số gõ thừa chữ số vẫn bị báo không khớp.
function splitPhoneCandidate(candidate) {
  const digits = candidate.replace(/\D/g, '');
  const limit = phoneDigitCount(digits, candidate.startsWith('+'));
  if (digits.length <= limit) return [candidate];

  let end = 0;
  for (let seen = 0; seen < limit; end += 1) {
    if (/\d/.test(candidate[end])) seen += 1;
  }
  if (!/^\)?[\s(]/.test(candidate.slice(end))) return [candidate];
  const rest = candidate.slice(end).replace(/^[^\d+]+/, '');
  return [candidate.slice(0, end), ...(rest ? splitPhoneCandidate(rest) : [])];
}

// Lấy các chuỗi giống số điện thoại (>= 9 chữ số) trong alt / text
function extractPhones(text = '') {
  const half = toHalfWidthDigits(text)
    .replace(/[－‐―ー−]/g, '-')
    // Bỏ giờ mở cửa (10:00) để không dính vào số điện thoại đứng cạnh
    .replace(/\d{1,2}\s*[:：]\s*\d{2}/g, '|');
  const matches = half.match(/\+?\(?\d[\d\s\-().]{7,}\d/g) || [];
  return matches
    .flatMap((m) => splitPhoneCandidate(m.trim()))
    .filter((m) => m.replace(/\D/g, '').length >= 9);
}

export function analyzeSeoAndTracking(html = '') {
  const doc = parseHtmlDocument(html);

  // 1. JSON-LD WebSite
  const jsonLdScripts = Array.from(doc.querySelectorAll('script[type="application/ld+json"]'));
  const parsedSchemas = [];
  let hasWebsiteJsonLd = false;

  jsonLdScripts.forEach((script, idx) => {
    const raw = (script.textContent || '').trim();
    try {
      const data = JSON.parse(raw);
      const matchedWebSite = hasWebSiteSchema(data);
      if (matchedWebSite) hasWebsiteJsonLd = true;
      parsedSchemas.push({
        index: idx + 1,
        validJson: true,
        hasWebSite: matchedWebSite,
        preview: raw.slice(0, 160),
      });
    } catch {
      parsedSchemas.push({
        index: idx + 1,
        validJson: false,
        hasWebSite: false,
        preview: raw.slice(0, 160),
      });
    }
  });

  // 2. Canonical
  const canonicalEl = doc.querySelector('link[rel="canonical"]');
  const canonicalHref = canonicalEl ? cleanText(canonicalEl.getAttribute('href')) : '';

  // 3. gtag & event handlers trên a, button, textarea, input
  const hasGtagScriptOrCall =
    Boolean(doc.querySelector('script[src*="googletagmanager.com/gtag"]')) ||
    Array.from(doc.querySelectorAll('script')).some((s) => /\bgtag\s*\(/.test(s.textContent || ''));

  const interactiveElements = Array.from(doc.querySelectorAll('a, button, textarea, input'))
    .map((el, idx) => {
      const attrs = Array.from(el.attributes);
      const matchedAttrs = attrs
        .filter((attr) => {
          const name = attr.name.toLowerCase();
          const val = attr.value || '';
          return (
            name.startsWith('on') ||
            /\bgtag\s*\(/.test(val) ||
            /data-gtag|data-event/i.test(name)
          );
        })
        .map((attr) => `${attr.name}="${attr.value}"`);

      if (matchedAttrs.length === 0) return null;

      return {
        index: idx + 1,
        tag: el.tagName.toLowerCase(),
        text: cleanText(el.textContent).slice(0, 60),
        hooks: matchedAttrs,
      };
    })
    .filter(Boolean);

  // 4. Danh mục thẻ <a> chứa <img> hoặc khớp từ khóa MXH / web / reserve -> bắt buộc aria-label
  const imageLinks = Array.from(doc.querySelectorAll('a'))
    .map((a) => {
      const hasImg = a.querySelector('img') !== null;
      const keywords = findAriaKeywords(a);
      if (!hasImg && !keywords.length) return null;
      const ariaLabelRaw = a.getAttribute('aria-label');
      const ariaLabel = ariaLabelRaw === null ? '' : cleanText(ariaLabelRaw);
      const imgAlts = Array.from(a.querySelectorAll('img'))
        .map((img) => cleanText(img.getAttribute('alt')))
        .filter(Boolean);
      return {
        href: cleanText(a.getAttribute('href')) || '(không có)',
        text: cleanText(a.textContent).slice(0, 60),
        imgAlt: imgAlts.join(' | '),
        hasImg,
        keywords,
        ariaLabel,
        hasAriaLabel: ariaLabel.length > 0,
        exemptReason: getAriaExemptReason(a, imgAlts),
        outerHtml: (a.outerHTML || '').slice(0, 400),
      };
    })
    .filter(Boolean)
    .map((item, idx) => ({ index: idx + 1, ...item }));

  // 5. Số tel: so sánh số trong href với số hiển thị (alt của <img>, text / <span>)
  const telLinks = Array.from(doc.querySelectorAll('a[href]')).filter((a) => /^\s*tel:/i.test(a.getAttribute('href') || '')).map((a, idx) => {
    const href = cleanText(a.getAttribute('href'));
    const hrefDigits = normalizePhoneDigits(href.replace(/^tel:/i, ''));
    const imgAlts = Array.from(a.querySelectorAll('img'))
      .map((img) => cleanText(img.getAttribute('alt')))
      .filter(Boolean);
    const text = cleanText(a.textContent);

    const displayed = [];
    imgAlts.forEach((alt) =>
      extractPhones(alt).forEach((num) => displayed.push({ source: 'alt', raw: alt, number: num }))
    );
    extractPhones(text).forEach((num) =>
      displayed.push({
        source: a.querySelector('span') ? 'span/text' : 'text',
        raw: text,
        number: num,
      })
    );
    displayed.forEach((d) => {
      d.digits = normalizePhoneDigits(d.number);
      d.matches = Boolean(hrefDigits) && d.digits === hrefDigits;
    });

    let status = 'ok';
    if (!hrefDigits) status = 'error';
    else if (!displayed.length) status = 'nodisplay';
    else if (displayed.some((d) => !d.matches)) status = 'mismatch';

    return {
      index: idx + 1,
      href,
      hrefNumber: href.replace(/^tel:/i, ''),
      hrefDigits,
      label: text,
      imgAlts,
      displayed,
      status,
      outerHtml: (a.outerHTML || '').slice(0, 400),
    };
  });

  return {
    jsonLd: {
      scriptCount: jsonLdScripts.length,
      hasWebsiteJsonLd,
      items: parsedSchemas,
    },
    canonical: {
      exists: Boolean(canonicalEl),
      href: canonicalHref,
    },
    tracking: {
      hasGtagScriptOrCall,
      interactiveCount: interactiveElements.length,
      interactiveElements,
    },
    imageLinks: {
      total: imageLinks.length,
      missingAriaLabelCount: imageLinks.filter((i) => !i.hasAriaLabel && !i.exemptReason).length,
      exemptCount: imageLinks.filter((i) => i.exemptReason).length,
      items: imageLinks,
    },
    telLinks: {
      total: telLinks.length,
      mismatchCount: telLinks.filter((t) => t.status === 'mismatch' || t.status === 'error').length,
      noDisplayCount: telLinks.filter((t) => t.status === 'nodisplay').length,
      items: telLinks,
    },
  };
}
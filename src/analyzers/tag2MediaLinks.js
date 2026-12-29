import { parseHtmlDocument, cleanText } from './domParser.js';

const TRACKED_KEYWORDS = [
  'fb',
  'facebook',
  'ins',
  'instagram',
  'gg',
  'google',
  'tiktok',
  'line',
  'gmap',
  'mailform',
  'mail',
  'web',
  'reserve',
];

function getClickHandlerValue(el) {
  for (const attr of Array.from(el.attributes)) {
    if (attr.name.toLowerCase() === 'onclick') {
      return attr.value || '';
    }
  }
  return '';
}

function findMatchedKeywords(anchorEl, href, text, ariaLabel) {
  const imgAlts = Array.from(anchorEl.querySelectorAll('img'))
    .map((img) => img.getAttribute('alt') || '')
    .join(' ');

  const searchableTarget = [
    text,
    href,
    ariaLabel || '',
    imgAlts,
    anchorEl.outerHTML || '',
  ]
    .join(' ')
    .toLowerCase()
    // Đuôi ảnh .webp không phải từ khóa "web"
    .replace(/webp/g, '');

  return TRACKED_KEYWORDS.filter((kw) => searchableTarget.includes(kw.toLowerCase()));
}

function extractAllAnchors(doc) {
  return Array.from(doc.querySelectorAll('a')).map((a, index) => {
    const hrefRaw = a.getAttribute('href');
    const href = hrefRaw === null ? '(không có)' : hrefRaw;
    const hrefTrimmed = hrefRaw === null ? null : hrefRaw.trim();
    const target = a.getAttribute('target') || '';
    const rel = a.getAttribute('rel') || '';
    const onclick = getClickHandlerValue(a);
    const ariaLabelRaw = a.getAttribute('aria-label');
    const ariaLabel = ariaLabelRaw === null ? null : ariaLabelRaw;
    const hasAriaLabel = ariaLabel !== null && cleanText(ariaLabel) !== '';
    const hasImg = a.querySelector('img') !== null;
    const text = cleanText(a.textContent);
    const hasInnerElement = a.children.length > 0;

    // Điều kiện "Thẻ <a> rỗng / thiếu href / chỉ có '#'"
    const reasons = [];
    if (hrefTrimmed === null || hrefTrimmed === '') {
      reasons.push('thiếu hoặc rỗng href');
    } else if (hrefTrimmed === '#') {
      reasons.push('href chỉ là "#"');
    }

    if (!text && !hasInnerElement) {
      reasons.push('không có nội dung hiển thị');
    }

    // Cảnh báo từ khóa liên kết/kênh cần chú ý (không phân biệt hoa/thường)
    const matchedKeywords = findMatchedKeywords(a, href, text, ariaLabel);

    return {
      index: index + 1,
      href,
      text,
      hasImg,
      target,
      rel,
      onclick,
      ariaLabel,
      hasAriaLabel,
      reasons,
      isEmptyOrInvalid: reasons.length > 0,
      matchedKeywords,
      hasKeywordWarning: matchedKeywords.length > 0,
      outerHtml: a.outerHTML,
    };
  });
}

function auditIframeTag(iframe, index) {
  const src = cleanText(iframe.getAttribute('src'));
  const loading = cleanText(iframe.getAttribute('loading')).toLowerCase();
  const titleRaw = iframe.getAttribute('title');
  const title = titleRaw === null ? '' : cleanText(titleRaw);

  const missingAttrs = [];
  if (loading !== 'lazy') missingAttrs.push('loading="lazy"');
  if (!title) missingAttrs.push('title');

  return {
    index: index + 1,
    src: src || '(trống)',
    loading: loading || '(trống)',
    title,
    hasTitle: title.length > 0,
    missingAttrs,
    hasError: missingAttrs.length > 0,
    outerHtml: iframe.outerHTML.slice(0, 220),
  };
}

export function analyzeMediaAndLinks(html = '') {
  const doc = parseHtmlDocument(html);

  const images = Array.from(doc.querySelectorAll('img')).map((img, idx) => {
    const src = img.getAttribute('src') || '';

    const rawWidth = img.getAttribute('width');
    const rawHeight = img.getAttribute('height');
    const rawAlt = img.getAttribute('alt');

    const width = rawWidth === null ? '' : rawWidth;
    const height = rawHeight === null ? '' : rawHeight;
    const alt = rawAlt === null ? '' : rawAlt;

    const hasWidth = rawWidth !== null && cleanText(rawWidth) !== '';
    const hasHeight = rawHeight !== null && cleanText(rawHeight) !== '';
    const hasAlt = rawAlt !== null && cleanText(rawAlt) !== '';

    const missing = [];
    if (!hasWidth) missing.push('width');
    if (!hasHeight) missing.push('height');
    if (!hasAlt) missing.push('alt');

    return {
      index: idx + 1,
      src,
      width,
      height,
      alt,
      hasWidth,
      hasHeight,
      hasAlt,
      missing,
      isOk: missing.length === 0,
    };
  });

  const allAnchors = extractAllAnchors(doc);
  const emptyOrInvalidLinks = allAnchors.filter((a) => a.isEmptyOrInvalid);
  const keywordWarningLinks = allAnchors.filter((a) => a.hasKeywordWarning);

  const iframeAudits = Array.from(doc.querySelectorAll('iframe')).map((f, idx) =>
    auditIframeTag(f, idx)
  );
  const iframeIssues = iframeAudits.filter((item) => item.hasError);

  return {
    totalImages: images.length,
    imagesWithIssues: images.filter((i) => !i.isOk),
    images,
    totalLinks: allAnchors.length,
    allAnchors,
    emptyOrInvalidLinks,
    keywordWarningLinks,
    iframeAudit: {
      total: iframeAudits.length,
      issueCount: iframeIssues.length,
      issues: iframeIssues,
      all: iframeAudits,
    },
  };
}
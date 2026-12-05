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

  // 4. Danh mục thẻ <a> chứa <img> & aria-label
  const imageLinks = Array.from(doc.querySelectorAll('a'))
    .filter((a) => a.querySelector('img') !== null)
    .map((a, idx) => {
      const ariaLabelRaw = a.getAttribute('aria-label');
      const ariaLabel = ariaLabelRaw === null ? '' : cleanText(ariaLabelRaw);
      return {
        index: idx + 1,
        href: cleanText(a.getAttribute('href')) || '(không có)',
        ariaLabel,
        hasAriaLabel: ariaLabel.length > 0,
      };
    });

  // 5. Số tel:
  const telLinks = Array.from(doc.querySelectorAll('a[href^="tel:"]')).map((a, idx) => ({
    index: idx + 1,
    href: cleanText(a.getAttribute('href')),
    label: cleanText(a.textContent),
  }));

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
      missingAriaLabelCount: imageLinks.filter((i) => !i.hasAriaLabel).length,
      items: imageLinks,
    },
    telLinks,
  };
}
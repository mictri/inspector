import { parseHtmlDocument, cleanText } from './domParser.js';

const SAMPLE_PATTERNS = [
  /__TITLE__/i,
  /__DESCRIPTION__/i,
  /__sitename__/i,
  /https?:\/\/(www\.)?a{5,}\./i,
  /テキストデモ/,
  /z{5,}/i,
];

const OG_PROPERTIES = [
  'og:type',
  'og:url',
  'og:image',
  'og:title',
  'og:site_name',
  'og:description',
];

function checkSampleValue(value = '') {
  return SAMPLE_PATTERNS.some((pattern) => pattern.test(value));
}

function extractJsonLdScripts(doc) {
  return Array.from(doc.querySelectorAll('script[type="application/ld+json"]')).map(
    (script, index) => {
      const rawContent = (script.textContent || '').trim();
      let parsed = null;
      let isValidJson = false;
      let isWebSite = false;
      let name = '';
      let url = '';

      try {
        parsed = JSON.parse(rawContent);
        isValidJson = true;

        const candidates = Array.isArray(parsed)
          ? parsed
          : Array.isArray(parsed?.['@graph'])
            ? parsed['@graph']
            : [parsed];

        const webSiteNode = candidates.find((item) => {
          if (!item || typeof item !== 'object') return false;
          const t = item['@type'];
          return t === 'WebSite' || (Array.isArray(t) && t.includes('WebSite'));
        });

        isWebSite = Boolean(webSiteNode);
        const infoNode = webSiteNode || candidates[0];
        if (infoNode && typeof infoNode === 'object') {
          name = typeof infoNode.name === 'string' ? infoNode.name : '';
          url = typeof infoNode.url === 'string' ? infoNode.url : '';
        }
      } catch {
        isValidJson = false;
      }

      return {
        index: index + 1,
        rawContent,
        outerHtml: script.outerHTML,
        isValidJson,
        isWebSite,
        name,
        url,
      };
    }
  );
}

export function analyzeMetaOgpAndH1(html = '') {
  const doc = parseHtmlDocument(html);

  const ogItems = OG_PROPERTIES.map((prop) => {
    const el = doc.querySelector(`meta[property="${prop}"]`);
    const exists = Boolean(el);
    const content = exists ? (el.getAttribute('content') ?? '') : null;

    return {
      property: prop,
      exists,
      content,
      length: content !== null ? content.length : 0,
      isSample: content !== null ? checkSampleValue(content) : false,
      rawTag: exists ? el.outerHTML : '',
    };
  });

  const titleEl = doc.querySelector('title');
  const titleExists = Boolean(titleEl);
  const titleText = titleExists ? cleanText(titleEl.textContent) : null;

  const metaTitle = {
    exists: titleExists,
    content: titleText,
    length: titleText !== null ? titleText.length : 0,
    isSample: titleText !== null ? checkSampleValue(titleText) : false,
    rawTag: titleExists ? titleEl.outerHTML : '',
  };

  const descEl = doc.querySelector('meta[name="description"]');
  const descExists = Boolean(descEl);
  const descContent = descExists ? (descEl.getAttribute('content') ?? '') : null;

  const metaDescription = {
    exists: descExists,
    content: descContent,
    length: descContent !== null ? descContent.length : 0,
    isSample: descContent !== null ? checkSampleValue(descContent) : false,
    rawTag: descExists ? descEl.outerHTML : '',
  };

  const h1List = Array.from(doc.querySelectorAll('h1')).map((el, idx) => {
    const text = cleanText(el.textContent);
    return {
      index: idx + 1,
      text,
      length: text.length,
      isSample: checkSampleValue(text),
      rawTag: el.outerHTML,
    };
  });

  const jsonLdScripts = extractJsonLdScripts(doc);

  return {
    ogItems,
    metaTitle,
    metaDescription,
    h1List,
    jsonLdScripts,
  };
}
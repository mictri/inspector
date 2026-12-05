export function parseHtmlDocument(html = '') {
  const parser = new DOMParser();
  return parser.parseFromString(String(html || ''), 'text/html');
}

export function cleanText(value = '') {
  return String(value || '').replace(/\s+/g, ' ').trim();
}
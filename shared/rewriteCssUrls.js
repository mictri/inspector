const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Đổi các đường dẫn bắt đầu bằng "/" hoặc bằng origin của site trong CSS sang
 * prefix của proxy. Đường dẫn tương đối tự đúng nên giữ nguyên.
 */
export function rewriteCssUrls(css, siteOrigin, prefix) {
  const pattern = new RegExp(
    `(url\\(\\s*['"]?|@import\\s+['"])(?:${escapeRegExp(siteOrigin)}/|/(?!/))`,
    'gi'
  );
  return css.replace(pattern, (_, lead) => `${lead}${prefix}/`);
}

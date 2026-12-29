import { parseHtmlDocument } from '../analyzers/domParser.js';

const PASSWORD_INPUT = 'input[type="password" i]';
const USER_INPUT = 'input[type="text" i], input[type="email" i], input:not([type])';
const MAX_GATE_LINKS = 5;

/**
 * Tìm form mật khẩu nằm trong trang (vd plugin Password Protected của WordPress).
 * isGate: cả trang chỉ là màn hình chặn, không phải trang thường có ô đăng nhập.
 */
export function findPasswordForm(html, finalUrl) {
  const doc = parseHtmlDocument(html);
  const input = doc.querySelector(`form ${PASSWORD_INPUT}`);
  if (!input) return null;
  const form = input.closest('form');
  const base = new URL(doc.querySelector('base[href]')?.getAttribute('href') || '', finalUrl);
  const action = form.getAttribute('action') || finalUrl;

  return {
    action: URL.canParse(action, base) ? new URL(action, base).toString() : finalUrl,
    isPost: (form.getAttribute('method') || '').toLowerCase() === 'post',
    isGate:
      input.name === 'post_password' || doc.querySelectorAll('a[href]').length <= MAX_GATE_LINKS,
    fill(username, password) {
      input.setAttribute('value', password);
      if (username) form.querySelector(USER_INPUT)?.setAttribute('value', username);
      const fields = [...new FormData(form)].filter(([, value]) => typeof value === 'string');
      const button = form.querySelector('button[name]:not([type="button"]), input[type="submit" i][name]');
      if (button) fields.push([button.name, button.value]);
      return fields;
    },
  };
}

import { parseHtmlDocument, cleanText } from './domParser.js';

// Kiểm tra cú pháp gtag gắn trong thuộc tính HTML (onClick, onblur, onchange...)
// theo list_gtag:
//   Chuẩn:     gtag('event','<tên>',{transport_type:'beacon'});
//              (có thể thêm key khác, vd event_category:'Phone Call')
//   Ngoại lệ:  gtag('event','copy_url');
//              gtag ở EFO / mailform (input, select, textarea, button, form...):
//              chỉ cần có gtag đúng cú pháp JS, không bắt buộc {transport_type:'beacon'}.
// Tên event linh động (btn_reserve, header_btn_reserve, shopping_ハンバーグ, 送信ボタン...).

const NO_PARAMS_EVENTS = ['copy_url'];
const MAILFORM_CONTAINER_SELECTOR = [
  'form',
  '[class*="mailform" i]',
  '[id*="mailform" i]',
  '[class*="mail-form" i]',
  '[id*="mail-form" i]',
  '[class*="efo" i]',
  '[id*="efo" i]',
  '[class*="eft" i]',
  '[id*="eft" i]',
].join(',');
const FORM_CONTROL_TAGS = new Set(['input', 'select', 'textarea', 'option', 'label']);
const SMART_QUOTES = /[‘’‚‛“”„‟′″＇＂]/;

// ---------- Parser nhỏ cho lời gọi gtag(...) ----------

class GtagSyntaxError extends Error {}

function createReader(src, start) {
  let pos = start;
  const reader = {
    get pos() {
      return pos;
    },
    peek() {
      return src[pos];
    },
    eof() {
      return pos >= src.length;
    },
    skipWs() {
      while (pos < src.length && /\s/.test(src[pos])) pos += 1;
    },
    expect(ch, message) {
      reader.skipWs();
      if (src[pos] !== ch) {
        throw new GtagSyntaxError(
          `${message} (tại vị trí ${pos + 1}: gặp ${src[pos] ? `"${src[pos]}"` : 'hết chuỗi'})`
        );
      }
      pos += 1;
    },
    readString() {
      reader.skipWs();
      const quote = src[pos];
      if (quote !== "'" && quote !== '"') {
        if (src[pos] && SMART_QUOTES.test(src[pos])) {
          throw new GtagSyntaxError(
            `Dùng dấu nháy sai kiểu "${src[pos]}" (nháy cong / full-width) — phải là nháy đơn ' thẳng`
          );
        }
        throw new GtagSyntaxError(
          `Cần chuỗi trong dấu nháy '...' (tại vị trí ${pos + 1}: gặp ${src[pos] ? `"${src[pos]}"` : 'hết chuỗi'})`
        );
      }
      pos += 1;
      let value = '';
      while (pos < src.length && src[pos] !== quote) {
        if (src[pos] === '\\') {
          value += src[pos + 1] ?? '';
          pos += 2;
          continue;
        }
        value += src[pos];
        pos += 1;
      }
      if (src[pos] !== quote) {
        throw new GtagSyntaxError(`Chuỗi mở bằng ${quote} nhưng không đóng lại`);
      }
      pos += 1;
      return value;
    },
    readKey() {
      reader.skipWs();
      if (src[pos] === "'" || src[pos] === '"') return reader.readString();
      const m = /^[A-Za-z_$][\w$]*/.exec(src.slice(pos));
      if (!m) {
        throw new GtagSyntaxError(
          `Tên thuộc tính trong {...} không hợp lệ (tại vị trí ${pos + 1})`
        );
      }
      pos += m[0].length;
      return m[0];
    },
    readValue() {
      reader.skipWs();
      const ch = src[pos];
      if (ch === "'" || ch === '"' || (ch && SMART_QUOTES.test(ch))) return reader.readString();
      if (ch === '{') return reader.readObject();
      const m = /^(-?\d+(\.\d+)?|true|false|null|[A-Za-z_$][\w$.]*)/.exec(src.slice(pos));
      if (!m) {
        throw new GtagSyntaxError(`Giá trị không hợp lệ (tại vị trí ${pos + 1})`);
      }
      pos += m[0].length;
      return { __raw: m[0] };
    },
    readObject() {
      reader.expect('{', 'Thiếu dấu {');
      const obj = {};
      reader.skipWs();
      if (src[pos] === '}') {
        pos += 1;
        return obj;
      }
      for (;;) {
        const key = reader.readKey();
        reader.expect(':', `Thiếu dấu ":" sau "${key}"`);
        obj[key] = reader.readValue();
        reader.skipWs();
        if (src[pos] === ',') {
          pos += 1;
          reader.skipWs();
          if (src[pos] === '}') {
            pos += 1;
            return obj;
          }
          continue;
        }
        if (src[pos] === '}') {
          pos += 1;
          return obj;
        }
        throw new GtagSyntaxError(
          `Thiếu dấu "," hoặc "}" trong {...} (tại vị trí ${pos + 1}: gặp ${src[pos] ? `"${src[pos]}"` : 'hết chuỗi'})`
        );
      }
    },
  };
  return reader;
}

/**
 * Tách & parse mọi lời gọi gtag(...) trong một chuỗi JS ngắn (giá trị thuộc tính on*).
 * Trả về [{ raw, args, hasSemicolon, syntaxError }]
 */
export function parseGtagCalls(code = '') {
  const src = String(code || '');
  const calls = [];
  const re = /\bgtag\b/g;
  let m;
  while ((m = re.exec(src))) {
    const start = m.index;
    const reader = createReader(src, start + 4);
    const call = { raw: '', args: [], hasSemicolon: false, syntaxError: '' };
    try {
      reader.expect('(', 'Thiếu dấu "(" sau gtag');
      reader.skipWs();
      if (reader.peek() !== ')') {
        for (;;) {
          call.args.push(reader.readValue());
          reader.skipWs();
          if (reader.peek() === ',') {
            reader.expect(',', '');
            continue;
          }
          break;
        }
      }
      reader.expect(')', 'Thiếu dấu ")" đóng gtag hoặc thiếu dấu "," giữa các tham số');
      reader.skipWs();
      if (reader.peek() === ';') {
        call.hasSemicolon = true;
        reader.expect(';', '');
      }
      call.raw = src.slice(start, reader.pos).trim();
      re.lastIndex = reader.pos;
    } catch (err) {
      if (!(err instanceof GtagSyntaxError)) throw err;
      call.syntaxError = err.message;
      call.raw = src.slice(start, Math.min(src.length, start + 160)).trim();
      re.lastIndex = src.length; // phần sau đã hỏng, dừng
    }
    calls.push(call);
  }
  return calls;
}

function valueText(v) {
  return typeof v === 'string' ? v : null;
}

/**
 * Đánh giá 1 lời gọi gtag đã parse.
 * context: { isMailform, isTel }
 * Trả về { status: 'ok' | 'exception' | 'error', eventName, errors[], warnings[], note }
 */
export function evaluateGtagCall(call, context = {}) {
  const errors = [];
  const warnings = [];
  let note = '';

  if (call.syntaxError) {
    return { status: 'error', eventName: '', errors: [`Sai cú pháp: ${call.syntaxError}`], warnings, note };
  }

  const [first, second, third, ...rest] = call.args;
  const eventName = valueText(second) ?? '';

  if (valueText(first) !== 'event') {
    errors.push(
      `Tham số 1 phải là 'event' (đang là ${
        valueText(first) !== null ? `'${first}'` : first ? 'không phải chuỗi' : 'trống'
      })`
    );
  }
  if (valueText(second) === null) {
    errors.push('Tham số 2 (tên event) phải là chuỗi trong dấu nháy, ví dụ \'btn_reserve\'');
  } else if (!eventName.trim()) {
    errors.push('Tên event đang rỗng');
  } else if (/\s/.test(eventName)) {
    errors.push(`Tên event "${eventName}" chứa khoảng trắng`);
  }
  if (rest.length) {
    errors.push(`Thừa ${rest.length} tham số sau {...}`);
  }

  const isNoParamsEvent = NO_PARAMS_EVENTS.includes(eventName);

  if (context.isTel) {
    // Link tel: bắt buộc đúng mẫu, chỉ tên event được tùy biến:
    // gtag('event','<tên>',{event_category:'Phone Call',transport_type:'beacon'});
    const TEL_HINT = "{event_category:'Phone Call',transport_type:'beacon'}";
    if (third === undefined) {
      errors.push(`Link tel: thiếu tham số 3 ${TEL_HINT}`);
    } else if (typeof third !== 'object' || third === null || '__raw' in third) {
      errors.push(`Link tel: tham số 3 phải là ${TEL_HINT}`);
    } else {
      const keys = Object.keys(third);
      if (valueText(third.event_category) !== 'Phone Call') {
        errors.push(
          `Link tel: event_category phải là 'Phone Call' (đang là ${
            third.event_category === undefined
              ? 'thiếu'
              : valueText(third.event_category) !== null
                ? `'${third.event_category}'`
                : 'không phải chuỗi'
          })`
        );
      }
      if (valueText(third.transport_type) !== 'beacon') {
        errors.push(
          `Link tel: transport_type phải là 'beacon' (đang là ${
            third.transport_type === undefined
              ? 'thiếu'
              : valueText(third.transport_type) !== null
                ? `'${third.transport_type}'`
                : 'không phải chuỗi'
          })`
        );
      }
      keys
        .filter((k) => k !== 'event_category' && k !== 'transport_type')
        .forEach((k) => errors.push(`Link tel: thừa key "${k}" — chỉ được có event_category và transport_type`));
      if (!errors.length && keys.join(',') !== 'event_category,transport_type') {
        errors.push("Link tel: sai thứ tự, phải đúng {event_category:'Phone Call',transport_type:'beacon'}");
      }
    }
    if (!call.hasSemicolon) warnings.push('Thiếu dấu ";" ở cuối lời gọi gtag(...)');
    if (errors.length) return { status: 'error', eventName, errors, warnings, note: '' };
    return { status: 'ok', eventName, errors, warnings, note: '' };
  }

  if (third === undefined) {
    if (isNoParamsEvent) {
      note = `Ngoại lệ: '${eventName}' không cần {transport_type:'beacon'}`;
    } else if (context.isMailform) {
      note = 'Ngoại lệ: gtag trong EFO / mailform';
    } else {
      errors.push("Thiếu tham số 3 {transport_type:'beacon'}");
    }
  } else if (typeof third !== 'object' || third === null || '__raw' in third) {
    errors.push("Tham số 3 phải là object, ví dụ {transport_type:'beacon'}");
  } else {
    const transport = third.transport_type;
    if (transport === undefined) {
      if (context.isMailform) note = 'Ngoại lệ: gtag trong EFO / mailform';
      else if (!isNoParamsEvent) errors.push("Trong {...} thiếu transport_type:'beacon'");
    } else if (valueText(transport) !== 'beacon') {
      errors.push(
        `transport_type phải là 'beacon' (đang là ${
          valueText(transport) !== null ? `'${transport}'` : 'không phải chuỗi'
        })`
      );
    }
    const knownKeys = ['transport_type', 'event_category', 'event_label', 'value'];
    Object.keys(third)
      .filter((k) => !knownKeys.includes(k))
      .forEach((k) => warnings.push(`Key lạ trong {...}: "${k}" (kiểm tra lỗi chính tả)`));
  }

  if (!call.hasSemicolon) {
    warnings.push('Thiếu dấu ";" ở cuối lời gọi gtag(...)');
  }

  if (errors.length) return { status: 'error', eventName, errors, warnings, note: '' };
  return { status: note ? 'exception' : 'ok', eventName, errors, warnings, note };
}

function isInMailform(el) {
  const tag = el.tagName.toLowerCase();
  if (FORM_CONTROL_TAGS.has(tag)) return true;
  if (tag === 'button' && el.closest('form')) return true;
  try {
    return Boolean(el.closest(MAILFORM_CONTAINER_SELECTOR));
  } catch {
    // Trình duyệt cũ không hỗ trợ cờ " i" trong selector
    return Boolean(el.closest('form'));
  }
}

function shortOuterHtml(el) {
  const html = el.outerHTML || '';
  const openTagEnd = html.indexOf('>');
  if (html.length <= 400) return html;
  return `${html.slice(0, Math.max(openTagEnd + 1, 300))} …`;
}

/**
 * Quét toàn bộ HTML, tìm mọi thuộc tính có chứa "gtag" và đánh giá cấu trúc.
 */
export function analyzeGtagUsage(htmlOrDoc = '') {
  const doc = typeof htmlOrDoc === 'string' ? parseHtmlDocument(htmlOrDoc) : htmlOrDoc;
  const items = [];
  let index = 0;

  const all = doc.body ? doc.body.querySelectorAll('*') : doc.querySelectorAll('*');
  const BROKEN_QUOTE_HINT =
    'HTML vỡ dấu nháy: thuộc tính onClick dùng nháy kép " bên ngoài thì bên trong gtag(...) phải dùng nháy đơn \'';

  for (const el of Array.from(all)) {
    const attrs = Array.from(el.attributes);
    // Thuộc tính rác do HTML vỡ dấu nháy: vd onClick="gtag("event",...)" => sinh thuộc tính tên event",...
    const strayAttrs = attrs.filter((a) => /gtag|transport_type|beacon|event['"]/i.test(a.name));
    const gtagAttrs = attrs.filter(
      (a) => a.name.toLowerCase().startsWith('on') && /gtag/i.test(a.value || '')
    );
    if (!gtagAttrs.length && !strayAttrs.length) continue;

    const tag = el.tagName.toLowerCase();
    const href = el.getAttribute('href') || '';
    const context = {
      isMailform: isInMailform(el),
      isTel: /^\s*tel:/i.test(href),
    };
    const makeBase = (attr) => ({
      index: (index += 1),
      tag,
      attr: attr.name,
      attrValue: attr.value || '',
      text: cleanText(
        el.textContent || el.getAttribute('value') || el.getAttribute('name') || ''
      ).slice(0, 60),
      href,
      isMailform: context.isMailform,
      outerHtml: shortOuterHtml(el),
    });

    if (!gtagAttrs.length) {
      const attr = strayAttrs[0];
      items.push({
        ...makeBase(attr),
        status: 'error',
        eventName: '',
        raw: attr.name,
        errors: [BROKEN_QUOTE_HINT],
        warnings: [],
        note: '',
      });
      continue;
    }

    for (const attr of gtagAttrs) {
      const value = attr.value || '';
      const calls = parseGtagCalls(value);
      if (!calls.length) {
        items.push({
          ...makeBase(attr),
          status: 'error',
          eventName: '',
          raw: value,
          errors: ['Có chữ "gtag" nhưng không phải lời gọi gtag(...) hợp lệ'],
          warnings: [],
          note: '',
        });
        continue;
      }
      for (const call of calls) {
        const result = evaluateGtagCall(call, context);
        if (strayAttrs.length) {
          result.status = 'error';
          result.errors = [BROKEN_QUOTE_HINT];
          result.note = '';
        }
        items.push({ ...makeBase(attr), raw: call.raw, ...result });
      }
    }
  }

  const errorCount = items.filter((i) => i.status === 'error').length;
  const exceptionCount = items.filter((i) => i.status === 'exception').length;
  const warningCount = items.filter((i) => i.warnings.length).length;

  return {
    total: items.length,
    okCount: items.length - errorCount - exceptionCount,
    exceptionCount,
    errorCount,
    warningCount,
    items,
  };
}

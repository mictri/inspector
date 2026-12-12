<script setup>
import { computed } from 'vue';
import { analyzeSeoAndTracking } from '../../analyzers/tag4SeoTracking.js';
import GtagValidationBlock from './GtagValidationBlock.vue';

const props = defineProps({
  item: {
    type: Object,
    required: true,
  },
});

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
  'お問い合わせ',
];

const REQUIRED_SOCIAL_ATTRS_SNIPPET =
  'target="_blank" rel="nofollow" onClick="gtag(\'event\',\'gtag__name\',{transport_type:\'beacon\'});" aria-label="__NAME__Social"';

const seo = computed(() => analyzeSeoAndTracking(props.item.rawHtml || ''));

function hasMatchedKeyword(text) {
  const haystack = String(text || '').toLowerCase();
  if (!haystack) return false;
  return TRACKED_KEYWORDS.some((kw) => haystack.includes(kw.toLowerCase()));
}

function isTelHref(hrefValue) {
  return /^tel\s*:/i.test(String(hrefValue || '').trim());
}

function isMissingOrHashOnlyHref(hrefValue) {
  const trimmed = String(hrefValue || '').trim();
  return !trimmed || trimmed === '#';
}

const anchorTrackingItems = computed(() => {
  const html = String(props.item?.rawHtml || '');
  if (!html.trim() || typeof DOMParser === 'undefined') return [];

  const doc = new DOMParser().parseFromString(html, 'text/html');
  const anchors = Array.from(doc.querySelectorAll('a'));

  return anchors
    .map((aEl, idx) => {
      const href = (aEl.getAttribute('href') || '').trim();
      const text = (aEl.textContent || '').trim();
      const ariaLabel = (aEl.getAttribute('aria-label') || '').trim();
      const className = (aEl.getAttribute('class') || '').trim();
      const id = (aEl.getAttribute('id') || '').trim();
      const target = (aEl.getAttribute('target') || '').trim();
      const rel = (aEl.getAttribute('rel') || '').trim();
      const onClickRaw =
        aEl.getAttribute('onclick') || aEl.getAttribute('onClick') || '';
      const outerHtml = aEl.outerHTML || '';

      const isTelLink = isTelHref(href);

      const searchBlob = [
        href,
        text,
        ariaLabel,
        className,
        id,
        target,
        rel,
        onClickRaw,
        outerHtml,
      ].join(' ');

      const matchedKeyword = hasMatchedKeyword(searchBlob);
      const hasGtagOnClick = /gtag\s*\(/i.test(onClickRaw) || /gtag\s*\(/i.test(outerHtml);

      if (!isTelLink && !matchedKeyword && !hasGtagOnClick) {
        return null;
      }

      const hasInvalidHref = isMissingOrHashOnlyHref(href);
      const missingItems = [];

      if (isTelLink) {
        // Với số điện thoại (href="tel:..."), chỉ cần onClick gtag (không yêu cầu target / rel)
        if (!hasGtagOnClick) missingItems.push('onClick');
        if (hasInvalidHref) missingItems.push('href thiếu / chỉ có "#"');
      } else {
        const hasTargetBlank = target.toLowerCase() === '_blank';
        const hasRelNofollow = /\bnofollow\b/i.test(rel);

        if (!hasGtagOnClick) missingItems.push('onClick');
        if (!hasTargetBlank) missingItems.push('target');
        if (!hasRelNofollow) missingItems.push('rel');
        if (hasInvalidHref) missingItems.push('href thiếu / chỉ có "#"');
      }

      const hooks = [];
      if (onClickRaw) hooks.push(`onClick: ${onClickRaw}`);
      if (!isTelLink && target) hooks.push(`target: ${target}`);
      if (!isTelLink && rel) hooks.push(`rel: ${rel}`);
      if (hasInvalidHref) hooks.push(`href: ${href || '(trống)'}`);

      return {
        index: idx + 1,
        tag: 'a',
        href,
        text,
        isTelLink,
        hooks,
        outerHtml,
        hasGtagOnClick,
        hasInvalidHref,
        missingItems,
        hasMissingWarning: missingItems.length > 0,
      };
    })
    .filter(Boolean);
});

const missingWarningCount = computed(
  () => anchorTrackingItems.value.filter((el) => el.hasMissingWarning).length
);
</script>

<template>
  <div class="space-y-5 text-sm">
    <!-- Hàng trên: Thẻ Canonical & Liên kết số điện thoại (tel:) -->
    <div class="grid grid-cols-1 gap-4 md:grid-cols-2">
      <div class="rounded-lg border border-slate-200 p-4">
        <h3 class="font-semibold text-slate-900">Thẻ Canonical</h3>
        <p class="mt-1 text-xs text-slate-600">
          Trạng thái:
          <strong :class="seo.canonical.exists ? 'text-emerald-700' : 'text-amber-700'">
            {{ seo.canonical.exists ? 'Có thẻ canonical' : 'Thiếu thẻ canonical' }}
          </strong>
        </p>
        <p v-if="seo.canonical.exists" class="mt-2 break-all font-mono text-xs text-slate-800">
          {{ seo.canonical.href || '(href đang rỗng)' }}
        </p>
      </div>

      <div class="rounded-lg border border-slate-200 p-4">
        <h3 class="font-semibold text-slate-900">Liên kết số điện thoại (tel:)</h3>
        <p class="mt-1 text-xs text-slate-600">
          Số lượng tìm thấy: <strong>{{ seo.telLinks.length }}</strong>
        </p>
        <ul v-if="seo.telLinks.length" class="mt-2 space-y-1 text-xs">
          <li v-for="t in seo.telLinks" :key="t.index" class="rounded bg-slate-50 px-2.5 py-1.5 font-mono">
            {{ t.href }} <span v-if="t.label" class="font-sans text-slate-500">({{ t.label }})</span>
          </li>
        </ul>
      </div>
    </div>

    <!-- Kiểm tra cấu trúc gtag -->
    <GtagValidationBlock :raw-html="item.rawHtml || ''" />

    <!-- gtag & Event Handlers -->
    <div class="rounded-lg border border-slate-200 p-4">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h3 class="font-semibold text-slate-900">gtag &amp; Event Handlers (Thẻ &lt;a&gt;)</h3>
        <span
          class="rounded-full px-2.5 py-0.5 text-xs font-semibold"
          :class="
            missingWarningCount > 0
              ? 'bg-rose-600 text-white'
              : 'bg-emerald-100 text-emerald-800'
          "
        >
          Thiếu onClick / target / rel / href: {{ missingWarningCount }}
        </span>
      </div>

      <p class="mt-1 text-xs text-slate-600">
        Phát hiện <code>gtag</code> trong script:
        <strong>{{ seo.tracking.hasGtagScriptOrCall ? 'Có' : 'Không thấy' }}</strong>
        | Link &lt;a&gt; có gtag / tel / từ khóa theo dõi:
        <strong>{{ anchorTrackingItems.length }}</strong>
      </p>

      <div class="mt-2">
        <code
          class="inline-block break-all rounded bg-rose-600 px-2.5 py-1 font-mono text-xs text-white"
        >
          {{ REQUIRED_SOCIAL_ATTRS_SNIPPET }}
        </code>
      </div>

      <div
        v-if="anchorTrackingItems.length === 0"
        class="mt-3 rounded-lg bg-slate-50 p-3 text-xs text-slate-500"
      >
        Không tìm thấy thẻ &lt;a&gt; nào có <code>gtag</code>, <code>tel:</code> hoặc khớp từ khóa theo dõi.
      </div>

      <ul v-else class="mt-3 divide-y divide-slate-100 text-xs">
        <li
          v-for="el in anchorTrackingItems"
          :key="el.index"
          class="space-y-1.5 rounded px-2.5 py-2.5"
          :class="el.hasMissingWarning ? 'bg-rose-50/70' : ''"
        >
          <div class="flex flex-wrap items-center gap-2">
            <span
              class="rounded px-1.5 py-0.5 font-mono text-[11px] font-semibold"
              :class="
                el.hasMissingWarning
                  ? 'bg-rose-600 text-white'
                  : 'bg-slate-100 text-slate-800'
              "
            >
              #{{ el.index }} &lt;a&gt;
            </span>

            <span
              v-if="el.hasMissingWarning"
              class="rounded bg-rose-600 px-2 py-0.5 text-[11px] font-semibold text-white"
            >
              Thiếu {{ el.missingItems.join(' · ') }}
            </span>

            <span
              v-else
              class="rounded bg-emerald-100 px-2 py-0.5 text-[11px] font-medium text-emerald-800"
            >
              {{ el.isTelLink ? 'Đủ onClick gtag' : 'Đủ onClick / target / rel & href hợp lệ' }}
            </span>

            <span v-if="el.text" class="text-slate-600">"{{ el.text }}"</span>
          </div>

          <div
            class="break-all font-mono text-[11px]"
            :class="el.hasInvalidHref ? 'font-semibold text-rose-600' : 'text-slate-600'"
          >
            href: {{ el.href || '(trống)' }}
          </div>

          <div v-if="el.hooks?.length" class="font-mono text-[11px] text-sky-800">
            {{ el.hooks.join(' | ') }}
          </div>

          <pre
            class="overflow-x-auto rounded bg-slate-900 p-2 font-mono text-[11px] text-slate-100"
          >{{ el.outerHtml }}</pre>
        </li>
      </ul>
    </div>

    <!-- Full width: Danh mục <a> có <img> (aria-label) -->
    <div class="w-full rounded-lg border border-slate-200 p-4">
      <h3 class="font-semibold text-slate-900">Danh mục &lt;a&gt; có &lt;img&gt; (aria-label)</h3>
      <p class="mt-1 text-xs text-slate-600">
        Tổng: <strong>{{ seo.imageLinks.total }}</strong> | Thiếu
        <code>aria-label</code>:
        <strong :class="seo.imageLinks.missingAriaLabelCount ? 'text-rose-600' : 'text-emerald-700'">
          {{ seo.imageLinks.missingAriaLabelCount }}
        </strong>
      </p>
      <ul v-if="seo.imageLinks.items.length" class="mt-2 space-y-1.5 text-xs">
        <li v-for="imgLink in seo.imageLinks.items" :key="imgLink.index" class="rounded bg-slate-50 p-2">
          <div class="break-all">href: <span class="font-mono">{{ imgLink.href }}</span></div>
          <div>
            aria-label:
            <span
              class="font-mono"
              :class="
                imgLink.hasAriaLabel
                  ? 'text-slate-800'
                  : 'font-semibold text-rose-600'
              "
            >
              {{ imgLink.hasAriaLabel ? `"${imgLink.ariaLabel}"` : '(trống)' }}
            </span>
          </div>
        </li>
      </ul>
    </div>
  </div>
</template>
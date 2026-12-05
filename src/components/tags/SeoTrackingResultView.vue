<script setup>
import { computed } from 'vue';
import { analyzeSeoAndTracking } from '../../analyzers/tag4SeoTracking.js';

const props = defineProps({
  item: {
    type: Object,
    required: true,
  },
});

const seo = computed(() => analyzeSeoAndTracking(props.item.rawHtml || ''));
</script>

<template>
  <div class="space-y-5 text-sm">
    <!-- JSON-LD WebSite & Canonical -->
    <div class="grid grid-cols-1 gap-4 md:grid-cols-2">
      <div class="rounded-lg border border-slate-200 p-4">
        <h3 class="font-semibold text-slate-900">JSON-LD Schema (WebSite)</h3>
        <p class="mt-1 text-xs text-slate-600">
          Số script JSON-LD: <strong>{{ seo.jsonLd.scriptCount }}</strong> | Có
          <code>WebSite</code>:
          <strong :class="seo.jsonLd.hasWebsiteJsonLd ? 'text-emerald-700' : 'text-amber-700'">
            {{ seo.jsonLd.hasWebsiteJsonLd ? 'Có' : 'Không thấy' }}
          </strong>
        </p>
        <div v-if="seo.jsonLd.items.length" class="mt-2 space-y-1.5">
          <div
            v-for="sc in seo.jsonLd.items"
            :key="sc.index"
            class="rounded bg-slate-50 p-2 font-mono text-[11px] text-slate-700"
          >
            #{{ sc.index }} | validJson: {{ sc.validJson }} | WebSite: {{ sc.hasWebSite }} — {{ sc.preview }}
          </div>
        </div>
      </div>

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
    </div>

    <!-- gtag & event handlers -->
    <div class="rounded-lg border border-slate-200 p-4">
      <h3 class="font-semibold text-slate-900">gtag &amp; Event Handlers (a, button, textarea, input)</h3>
      <p class="mt-1 text-xs text-slate-600">
        Phát hiện <code>gtag</code> trong script:
        <strong>{{ seo.tracking.hasGtagScriptOrCall ? 'Có' : 'Không thấy' }}</strong> | Phần tử có
        event/tracking hook: <strong>{{ seo.tracking.interactiveCount }}</strong>
      </p>
      <ul v-if="seo.tracking.interactiveElements.length" class="mt-2 divide-y divide-slate-100 text-xs">
        <li v-for="el in seo.tracking.interactiveElements" :key="el.index" class="py-1.5">
          <span class="font-mono font-semibold text-slate-800">&lt;{{ el.tag }}&gt;</span>
          <span v-if="el.text" class="ml-1 text-slate-500">"{{ el.text }}"</span>
          <div class="mt-0.5 font-mono text-[11px] text-sky-800">{{ el.hooks.join(' | ') }}</div>
        </li>
      </ul>
    </div>

    <!-- Danh mục thẻ a chứa img & tel -->
    <div class="grid grid-cols-1 gap-4 md:grid-cols-2">
      <div class="rounded-lg border border-slate-200 p-4">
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
            <div>href: <span class="font-mono">{{ imgLink.href }}</span></div>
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
  </div>
</template>
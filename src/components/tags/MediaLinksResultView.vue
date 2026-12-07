<script setup>
import { computed, ref, watch } from 'vue';
import { analyzeMediaAndLinks } from '../../analyzers/tag2MediaLinks.js';

const props = defineProps({
  item: {
    type: Object,
    required: true,
  },
});

const result = computed(() => analyzeMediaAndLinks(props.item.rawHtml || ''));

// Lưu index các ảnh bị lỗi tải (@error) để fallback sang nền xám
const failedImageIndices = ref(new Set());

watch(
  () => props.item.rawHtml,
  () => {
    failedImageIndices.value = new Set();
  }
);

function getBaseUrl() {
  const rawBase = String(props.item?.finalUrl || props.item?.url || '').trim();
  if (!rawBase) return '';
  try {
    const parsed = new URL(rawBase);
    // Nếu URL cuối không có dấu '/' và không có đuôi file (vd: .../www), thêm '/' để resolve đường dẫn tương đối chuẩn
    if (!parsed.pathname.endsWith('/') && !/\/[^/]+\.[a-z0-9]+$/i.test(parsed.pathname)) {
      parsed.pathname = `${parsed.pathname}/`;
    }
    return parsed.toString();
  } catch {
    return rawBase.endsWith('/') ? rawBase : `${rawBase}/`;
  }
}

function resolveImageUrl(rawSrc) {
  const src = String(rawSrc || '').trim();
  if (!src) return '';

  if (/^(https?:|data:|blob:)/i.test(src)) {
    return src;
  }

  const baseUrl = getBaseUrl();
  if (!baseUrl) return src;

  try {
    return new URL(src, baseUrl).href;
  } catch {
    return `${baseUrl}${src.replace(/^\.?\//, '')}`;
  }
}

function handleImageError(imgIndex) {
  const next = new Set(failedImageIndices.value);
  next.add(imgIndex);
  failedImageIndices.value = next;
}

function canShowThumbnail(img) {
  const resolved = resolveImageUrl(img?.src);
  return Boolean(resolved) && !failedImageIndices.value.has(img?.index);
}
</script>

<template>
  <div class="space-y-5 text-sm">
    <div class="grid grid-cols-2 gap-3 sm:grid-cols-5">
      <div class="rounded-lg border border-slate-200 bg-slate-50 p-3">
        <div class="text-xs text-slate-500">Tổng thẻ &lt;img&gt;</div>
        <div class="text-xl font-bold text-slate-900">{{ result.totalImages }}</div>
      </div>
      <div class="rounded-lg border border-amber-200 bg-amber-50/60 p-3">
        <div class="text-xs text-amber-700">&lt;img&gt; thiếu thuộc tính</div>
        <div class="text-xl font-bold text-amber-900">{{ result.imagesWithIssues.length }}</div>
      </div>
      <div class="rounded-lg border border-slate-200 bg-slate-50 p-3">
        <div class="text-xs text-slate-500">Tổng thẻ &lt;a&gt;</div>
        <div class="text-xl font-bold text-slate-900">{{ result.totalLinks }}</div>
      </div>
      <div class="rounded-lg border border-rose-200 bg-rose-50/60 p-3">
        <div class="text-xs text-rose-700">&lt;a&gt; rỗng / thiếu href / "#"</div>
        <div class="text-xl font-bold text-rose-900">{{ result.emptyOrInvalidLinks.length }}</div>
      </div>
      <div class="rounded-lg border border-rose-200 bg-rose-50/60 p-3">
        <div class="text-xs text-rose-700">&lt;iframe&gt; lỗi</div>
        <div class="text-xl font-bold text-rose-900">{{ result.iframeAudit.issueCount }}</div>
      </div>
    </div>

    <!-- Danh sách img -->
    <div class="space-y-2">
      <h3 class="text-sm font-semibold text-slate-800">Chi tiết thẻ &lt;img&gt; (width, height, alt)</h3>
      <div v-if="result.images.length === 0" class="text-sm text-slate-500">Không có thẻ &lt;img&gt;.</div>
      <div v-else class="overflow-x-auto rounded-lg border border-slate-200">
        <table class="min-w-full divide-y divide-slate-200 text-left text-xs">
          <thead class="bg-slate-50 text-slate-600">
            <tr>
              <th class="px-3 py-2">#</th>
              <th class="px-3 py-2">Thumbnail</th>
              <th class="px-3 py-2">src</th>
              <th class="px-3 py-2">width</th>
              <th class="px-3 py-2">height</th>
              <th class="px-3 py-2">alt</th>
              <th class="px-3 py-2">Trạng thái</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            <tr v-for="img in result.images" :key="img.index">
              <td class="px-3 py-2 text-slate-500">{{ img.index }}</td>
              <td class="px-3 py-2">
                <div
                  class="flex h-[80px] w-[80px] shrink-0 items-center justify-center overflow-hidden rounded border border-slate-200 bg-slate-200"
                >
                  <img
                    v-if="canShowThumbnail(img)"
                    :src="resolveImageUrl(img.src)"
                    :alt="img.alt || `Ảnh #${img.index}`"
                    loading="lazy"
                    class="h-full w-full object-scale-down"
                    @error="handleImageError(img.index)"
                  />
                  <span v-else class="text-[11px] text-slate-500">No image</span>
                </div>
              </td>
              <td class="max-w-xs truncate px-3 py-2 font-mono text-slate-800">
                {{ img.src || '(trống)' }}
              </td>
              <td class="px-3 py-2 font-mono">
                <span :class="img.hasWidth ? 'text-slate-800' : 'font-semibold text-rose-600'">
                  {{ img.hasWidth ? img.width : '(trống)' }}
                </span>
              </td>
              <td class="px-3 py-2 font-mono">
                <span :class="img.hasHeight ? 'text-slate-800' : 'font-semibold text-rose-600'">
                  {{ img.hasHeight ? img.height : '(trống)' }}
                </span>
              </td>
              <td class="max-w-xs truncate px-3 py-2 font-mono">
                <span :class="img.hasAlt ? 'text-slate-800' : 'font-semibold text-rose-600'">
                  {{ img.hasAlt ? `"${img.alt}"` : '(trống)' }}
                </span>
              </td>
              <td class="px-3 py-2">
                <span
                  v-if="img.isOk"
                  class="rounded-full bg-emerald-100 px-2 py-0.5 font-medium text-emerald-800"
                >
                  Đủ thuộc tính
                </span>
                <span
                  v-else
                  class="rounded-full bg-rose-100 px-2 py-0.5 font-medium text-rose-800"
                >
                  Thiếu thuộc tính {{ img.missing.join(', ') }}
                </span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <!-- Tất cả thẻ <a> trong HTML + điều kiện Thẻ <a> rỗng / thiếu href / chỉ có "#" + cảnh báo từ khóa -->
    <div class="rounded-lg border border-slate-200 p-4">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h3 class="font-semibold text-slate-900">
          Danh sách tất cả thẻ &lt;a&gt; trong HTML (Tổng: {{ result.totalLinks }})
        </h3>
        <div class="flex flex-wrap items-center gap-2">
          <span
            class="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800"
          >
            Chú ý từ khóa: {{ result.keywordWarningLinks.length }}
          </span>
          <span
            class="rounded-full px-2.5 py-0.5 text-xs font-semibold"
            :class="
              result.emptyOrInvalidLinks.length > 0
                ? 'bg-rose-100 text-rose-700'
                : 'bg-emerald-100 text-emerald-800'
            "
          >
            Thẻ &lt;a&gt; rỗng / thiếu href / chỉ có "#": {{ result.emptyOrInvalidLinks.length }}
          </span>
        </div>
      </div>

      <p class="mt-1 text-xs text-slate-500">
        Chú ý từ màu vàng phải có đầy đủ thuộc tính<br>
        <code class="text-slate-700 bg-amber-100 px-2.5 py-0.5 text-xs">
          target="_blank" rel="nofollow" onClick="gtag('event','gtag__name',{transport_type:'beacon'});"
        </code>
      </p>

      <div
        v-if="result.allAnchors.length === 0"
        class="mt-3 rounded-lg bg-slate-50 p-3 text-xs text-slate-500"
      >
        Không tìm thấy thẻ &lt;a&gt; nào trong HTML.
      </div>

      <ul v-else class="mt-3 divide-y divide-slate-100 rounded-lg border border-slate-200 text-xs">
        <li
          v-for="lnk in result.allAnchors"
          :key="lnk.index"
          class="space-y-1.5 p-3"
          :class="lnk.isEmptyOrInvalid ? 'bg-rose-50/50' : 'bg-white'"
        >
          <div class="flex flex-wrap items-center gap-2 text-slate-700">
            <span
              class="rounded px-1.5 py-0.5 font-mono font-semibold"
              :class="
                lnk.hasKeywordWarning
                  ? 'bg-amber-400 text-white'
                  : 'bg-slate-100 text-slate-800'
              "
            >
              #{{ lnk.index }}
            </span>

            <span
              v-if="lnk.isEmptyOrInvalid"
              class="rounded bg-rose-100 px-2 py-0.5 font-semibold text-rose-700"
            >
              Thẻ &lt;a&gt; rỗng / thiếu href / chỉ có "#": {{ lnk.reasons.join(' · ') }}
            </span>
            <span>
              href: <code class="rounded bg-slate-50 px-1 py-0.5 text-slate-900">{{ lnk.href }}</code>
            </span>
            <span v-if="lnk.text">
              | Text: <span class="font-medium text-slate-800">"{{ lnk.text }}"</span>
            </span>
            <span v-if="lnk.target">
              | target: <code class="rounded bg-slate-50 px-1 py-0.5">{{ lnk.target }}</code>
            </span>
            <span v-if="lnk.rel">
              | rel: <code class="rounded bg-slate-50 px-1 py-0.5">{{ lnk.rel }}</code>
            </span>
          </div>
          <pre
            class="overflow-x-auto rounded bg-slate-900 p-2 font-mono text-[11px] text-slate-100"
          >{{ lnk.outerHtml }}</pre>
        </li>
      </ul>
    </div>

    <!-- Kiểm tra bắt buộc thẻ <iframe> (loading="lazy" & title) -->
    <div class="rounded-lg border border-slate-200 p-4">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h3 class="font-semibold text-slate-900">
          Kiểm tra bắt buộc thẻ &lt;iframe&gt; (loading="lazy" &amp; title)
        </h3>
        <span
          class="rounded-full px-2.5 py-0.5 text-xs font-semibold"
          :class="
            result.iframeAudit.issueCount > 0
              ? 'bg-rose-100 text-rose-700'
              : 'bg-emerald-100 text-emerald-800'
          "
        >
          {{
            result.iframeAudit.issueCount > 0
              ? `${result.iframeAudit.issueCount} iframe lỗi`
              : 'Đạt yêu cầu'
          }}
        </span>
      </div>

      <p class="mt-1 text-xs text-slate-500">
        Tổng thẻ &lt;iframe&gt;: <strong>{{ result.iframeAudit.total }}</strong>. Bắt buộc có
        <code>loading="lazy"</code> và <code>title</code> (ví dụ <code>title="Googleマップ"</code>).
      </p>

      <div
        v-if="result.iframeAudit.issues.length === 0"
        class="mt-3 rounded-lg bg-emerald-50 p-3 text-xs text-emerald-800"
      >
        Không có cảnh báo lỗi ở thẻ &lt;iframe&gt;.
      </div>

      <ul v-else class="mt-3 space-y-2.5 text-xs">
        <li
          v-for="fr in result.iframeAudit.issues"
          :key="fr.index"
          class="space-y-1.5 rounded-lg border border-rose-200 bg-rose-50/40 p-3"
        >
          <div class="font-semibold text-rose-700">
            &lt;iframe&gt; #{{ fr.index }} — Thiếu: {{ fr.missingAttrs.join(', ') }}
          </div>
          <div class="text-slate-700">
            src: <code class="rounded bg-white px-1 py-0.5" style="word-wrap:break-word">{{ fr.src }}</code> | loading:
            <code class="rounded bg-white px-1 py-0.5">{{ fr.loading }}</code> | title:
            <span
              class="font-mono"
              :class="fr.hasTitle ? 'text-slate-800' : 'font-semibold text-rose-600'"
            >
              {{ fr.hasTitle ? `"${fr.title}"` : '(trống)' }}
            </span>
          </div>
          <pre
            class="overflow-x-auto rounded bg-slate-900 p-2 font-mono text-[11px] text-slate-100"
          >{{ fr.outerHtml }}</pre>
        </li>
      </ul>
    </div>
  </div>
</template>
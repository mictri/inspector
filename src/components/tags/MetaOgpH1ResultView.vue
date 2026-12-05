<script setup>
import { computed } from 'vue';
import { analyzeMetaOgpAndH1 } from '../../analyzers/tag5MetaOgpH1.js';

const props = defineProps({
  item: {
    type: Object,
    required: true,
  },
});

const metaData = computed(() => analyzeMetaOgpAndH1(props.item.rawHtml || ''));

function getStatusLabel(exists, content, isSample) {
  if (!exists) return 'Thiếu thẻ';
  if (isSample) return 'Cảnh báo mẫu/placeholder';
  if (!content) return 'Rỗng';
  return 'OK';
}
</script>

<template>
  <div class="space-y-5 text-sm">
    <!-- Bảng og:* -->
    <div class="space-y-2">
      <h3 class="font-semibold text-slate-900">Thẻ Open Graph (og:*) — Chỉ đọc</h3>
      <div class="overflow-x-auto rounded-lg border border-slate-200">
        <table class="min-w-full divide-y divide-slate-200 text-left text-xs">
          <thead class="bg-slate-50 text-slate-600">
            <tr>
              <th class="px-3 py-2">Property</th>
              <th class="px-3 py-2">Content</th>
              <th class="px-3 py-2">Độ dài</th>
              <th class="px-3 py-2">Trạng thái</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            <tr v-for="og in metaData.ogItems" :key="og.property">
              <td class="px-3 py-2 font-mono font-medium text-slate-800">{{ og.property }}</td>
              <td class="max-w-md break-all px-3 py-2 font-mono text-slate-700">
                {{ og.exists ? (og.content || '(rỗng)') : '—' }}
              </td>
              <td class="px-3 py-2">{{ og.exists ? og.length : 0 }}</td>
              <td class="px-3 py-2">
                <span
                  class="rounded-full px-2 py-0.5 font-medium"
                  :class="
                    !og.exists || !og.content
                      ? 'bg-slate-100 text-slate-600'
                      : og.isSample
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-emerald-100 text-emerald-800'
                  "
                >
                  {{ getStatusLabel(og.exists, og.content, og.isSample) }}
                </span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <!-- Meta Title -->
    <div class="rounded-lg border border-slate-200 p-4">
      <h3 class="font-semibold text-slate-900">Meta Title</h3>
      <p class="mt-1.5 text-xs text-slate-600">
        Trạng thái:
        <strong>
          {{
            getStatusLabel(
              metaData.metaTitle.exists,
              metaData.metaTitle.content,
              metaData.metaTitle.isSample
            )
          }}
        </strong>
        | Độ dài: <strong>{{ metaData.metaTitle.length }}</strong>
      </p>
      <p class="mt-2 break-all rounded bg-slate-50 p-2.5 font-mono text-xs text-slate-800">
        {{
          metaData.metaTitle.exists
            ? (metaData.metaTitle.content || '(rỗng)')
            : '(Không có thẻ <title>)'
        }}
      </p>
    </div>

    <!-- Meta Description -->
    <div class="rounded-lg border border-slate-200 p-4">
      <h3 class="font-semibold text-slate-900">Meta Description</h3>
      <p class="mt-1.5 text-xs text-slate-600">
        Trạng thái:
        <strong>
          {{
            getStatusLabel(
              metaData.metaDescription.exists,
              metaData.metaDescription.content,
              metaData.metaDescription.isSample
            )
          }}
        </strong>
        | Độ dài: <strong>{{ metaData.metaDescription.length }}</strong>
      </p>
      <p class="mt-2 break-all rounded bg-slate-50 p-2.5 font-mono text-xs text-slate-800">
        {{
          metaData.metaDescription.exists
            ? (metaData.metaDescription.content || '(rỗng)')
            : '(Không có thẻ meta[name="description"])'
        }}
      </p>
    </div>

    <!-- Thẻ h1 -->
    <div class="rounded-lg border border-slate-200 p-4">
      <h3 class="font-semibold text-slate-900">
        Thẻ &lt;h1&gt; (Tổng: {{ metaData.h1List.length }})
      </h3>
      <p v-if="metaData.h1List.length === 0" class="mt-1.5 text-xs text-amber-700">
        Không tìm thấy thẻ &lt;h1&gt; nào trong HTML.
      </p>
      <ul v-else class="mt-2 space-y-2 text-xs">
        <li
          v-for="h1 in metaData.h1List"
          :key="h1.index"
          class="rounded border border-slate-100 bg-slate-50 p-2.5"
        >
          <div class="flex items-center justify-between gap-2">
            <span class="font-semibold text-slate-800">H1 #{{ h1.index }} ({{ h1.length }} ký tự)</span>
            <span
              v-if="h1.isSample"
              class="rounded-full bg-amber-100 px-2 py-0.5 font-medium text-amber-800"
            >
              Cảnh báo nội dung mẫu
            </span>
          </div>
          <p class="mt-1 text-sm text-slate-900">{{ h1.text || '(Trống)' }}</p>
        </li>
      </ul>
    </div>

    <!-- Frame thông tin <script type="application/ld+json"> (chỉ hiện khi có trong HTML) -->
    <div
      v-if="metaData.jsonLdScripts && metaData.jsonLdScripts.length > 0"
      class="rounded-lg border border-slate-200 p-4"
    >
      <h3 class="font-semibold text-slate-900">
        &lt;script type="application/ld+json"&gt; (Tổng: {{ metaData.jsonLdScripts.length }})
      </h3>

      <div class="mt-2.5 space-y-2.5 text-xs">
        <div
          v-for="ld in metaData.jsonLdScripts"
          :key="ld.index"
          class="space-y-1.5 rounded border border-slate-100 bg-slate-50 p-2.5"
        >
          <div class="flex flex-wrap items-center gap-2 text-slate-700">
            <span class="rounded bg-white px-1.5 py-0.5 font-mono font-semibold text-slate-800">
              #{{ ld.index }}
            </span>
            <span
              v-if="ld.isWebSite"
              class="rounded-full bg-sky-100 px-2 py-0.5 font-medium text-sky-800"
            >
              @type: WebSite
            </span>
            <span v-if="ld.name">
              name: <code class="font-mono text-slate-900">{{ ld.name }}</code>
            </span>
            <span v-if="ld.url">
              url: <code class="font-mono text-slate-900">{{ ld.url }}</code>
            </span>
          </div>
          <pre
            class="overflow-x-auto rounded bg-slate-900 p-2.5 font-mono text-[11px] leading-relaxed text-slate-100"
          >{{ ld.outerHtml }}</pre>
        </div>
      </div>
    </div>
  </div>
</template>
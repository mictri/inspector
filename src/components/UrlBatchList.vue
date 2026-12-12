<script setup>
import { computed } from 'vue';
import { analyzeGtagUsage } from '../analyzers/gtagValidator.js';
import { pagespeedState, requestPageSpeed } from '../composables/pagespeedClient.js';

const props = defineProps({
  entries: {
    type: Array,
    required: true,
  },
  activeKey: {
    type: String,
    default: '',
  },
});

const emit = defineEmits(['select', 'retry']);

// Phân tích gtag cho từng URL chỉ tính lại khi HTML đổi (cache theo id lần tải)
const gtagCache = new Map();
function gtagSummary(entry) {
  if (entry.status !== 'ready' || !entry.rawHtml) return null;
  if (!gtagCache.has(entry.id)) {
    const r = analyzeGtagUsage(entry.rawHtml);
    gtagCache.set(entry.id, { total: r.total, errorCount: r.errorCount, warningCount: r.warningCount });
  }
  return gtagCache.get(entry.id);
}

const rows = computed(() =>
  props.entries.map((entry) => ({
    entry,
    gtag: gtagSummary(entry),
    psi: entry.url ? pagespeedState.byUrl[entry.url] : null,
  }))
);

const readyCount = computed(() => props.entries.filter((e) => e.status === 'ready').length);
const errorCount = computed(() => props.entries.filter((e) => e.status === 'error').length);
const gtagErrorUrls = computed(() => rows.value.filter((r) => r.gtag?.errorCount).length);

function runAllPageSpeed() {
  props.entries.filter((e) => e.status === 'ready' && e.url).forEach((e) => requestPageSpeed(e.url));
}

function scoreClass(score) {
  if (typeof score !== 'number') return 'text-slate-400';
  if (score >= 90) return 'text-emerald-600';
  if (score >= 50) return 'text-amber-600';
  return 'text-rose-600';
}
</script>

<template>
  <section class="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div>
        <h2 class="text-base font-semibold text-slate-900">2. Danh sách URL ({{ entries.length }})</h2>
        <p class="text-xs text-slate-500">
          Đã tải: <strong>{{ readyCount }}</strong> · Lỗi tải:
          <strong :class="errorCount ? 'text-rose-600' : ''">{{ errorCount }}</strong> · URL có lỗi gtag:
          <strong :class="gtagErrorUrls ? 'text-rose-600' : 'text-emerald-700'">{{ gtagErrorUrls }}</strong>
          — bấm vào một dòng để xem chi tiết các Tag bên dưới.
        </p>
      </div>
      <button
        type="button"
        @click="runAllPageSpeed"
        :disabled="!readyCount"
        class="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
      >
        Đo PageSpeed tất cả (lần lượt)
      </button>
    </div>

    <div class="mt-3 overflow-x-auto">
      <table class="w-full text-left text-xs">
        <thead class="border-b border-slate-200 text-slate-500">
          <tr>
            <th class="py-1.5 pr-2">#</th>
            <th class="py-1.5 pr-2">URL</th>
            <th class="py-1.5 pr-2">Tải HTML</th>
            <th class="py-1.5 pr-2">gtag</th>
            <th class="py-1.5 pr-2">PageSpeed (M / D)</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="(row, i) in rows"
            :key="row.entry.key"
            @click="emit('select', row.entry.key)"
            class="cursor-pointer border-b border-slate-100 hover:bg-slate-50"
            :class="row.entry.key === activeKey ? 'bg-slate-100 font-medium' : ''"
          >
            <td class="py-1.5 pr-2 text-slate-400">{{ i + 1 }}</td>
            <td class="max-w-md truncate py-1.5 pr-2 font-mono text-slate-800" :title="row.entry.url">
              {{ row.entry.url }}
            </td>
            <td class="py-1.5 pr-2">
              <span v-if="row.entry.status === 'loading'" class="text-sky-700">Đang tải...</span>
              <span v-else-if="row.entry.status === 'queued'" class="text-slate-400">Chờ...</span>
              <span v-else-if="row.entry.status === 'ready'" class="text-emerald-700">OK</span>
              <span v-else class="text-rose-600" :title="row.entry.errorMessage">
                Lỗi
                <button
                  type="button"
                  class="ml-1 underline"
                  @click.stop="emit('retry', row.entry.key)"
                >
                  thử lại
                </button>
              </span>
            </td>
            <td class="py-1.5 pr-2">
              <template v-if="row.gtag">
                <span
                  v-if="row.gtag.errorCount"
                  class="rounded bg-rose-600 px-1.5 py-0.5 font-semibold text-white"
                >
                  {{ row.gtag.errorCount }} lỗi
                </span>
                <span v-else class="text-emerald-700">{{ row.gtag.total }} OK</span>
                <span v-if="row.gtag.warningCount" class="ml-1 text-amber-700">
                  · {{ row.gtag.warningCount }} cảnh báo
                </span>
              </template>
              <span v-else class="text-slate-400">—</span>
            </td>
            <td class="py-1.5 pr-2">
              <template v-if="row.psi?.status === 'done'">
                <span :class="scoreClass(row.psi.data.mobile?.score)" class="font-semibold">
                  {{ row.psi.data.mobile?.score ?? '×' }}
                </span>
                /
                <span :class="scoreClass(row.psi.data.desktop?.score)" class="font-semibold">
                  {{ row.psi.data.desktop?.score ?? '×' }}
                </span>
              </template>
              <span v-else-if="row.psi?.status === 'loading'" class="text-sky-700">Đang đo...</span>
              <span v-else-if="row.psi?.status === 'queued'" class="text-slate-400">Xếp hàng...</span>
              <span v-else-if="row.psi?.status === 'error'" class="text-rose-600" :title="row.psi.error">Lỗi</span>
              <span v-else class="text-slate-400">—</span>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>

<script setup>
import { computed, watch } from 'vue';
import { pagespeedState, requestPageSpeed } from '../../composables/pagespeedClient.js';

const props = defineProps({
  item: {
    type: Object,
    required: true,
  },
});

const entry = computed(() => (props.item?.url ? pagespeedState.byUrl[props.item.url] : null));
const loading = computed(() => ['queued', 'loading'].includes(entry.value?.status));
const data = computed(() => entry.value?.data || null);
const error = computed(() => {
  if (!props.item?.url) {
    return 'Cần có URL hợp lệ để gọi Google PageSpeed Insights API (dữ liệu nhập từ HTML thô không có URL để đo).';
  }
  return entry.value?.status === 'error' ? entry.value.error : '';
});

const externalPageSpeedUrl = computed(() => {
  const target = (props.item?.url || '').trim();
  if (!target) {
    return 'https://pagespeed.web.dev/?utm_source=psi&utm_medium=redirect';
  }
  return `https://pagespeed.web.dev/analysis?url=${encodeURIComponent(target)}`;
});

function scoreClass(score) {
  if (typeof score !== 'number') return 'text-slate-400';
  if (score >= 90) return 'text-emerald-600';
  if (score >= 50) return 'text-amber-600';
  return 'text-rose-600';
}

watch(
  () => [props.item?.url, props.item?.status],
  ([url, status]) => {
    if (status === 'ready' && url) requestPageSpeed(url);
  },
  { immediate: true }
);
</script>

<template>
  <div class="space-y-4 text-sm">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div class="text-xs text-slate-500">
        URL: <strong class="text-slate-800">{{ item.url || '(không có URL)' }}</strong>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <a
          :href="externalPageSpeedUrl"
          target="_blank"
          rel="noopener noreferrer"
          class="rounded-lg border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs font-medium text-sky-800 hover:bg-sky-100"
        >
          Mở trên PageSpeed Insights
        </a>
        <button
          type="button"
          :disabled="loading || !item.url"
          @click="requestPageSpeed(item.url, { force: true })"
          class="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          {{ loading ? 'Đang đo...' : 'Chạy lại PageSpeed' }}
        </button>
      </div>
    </div>

    <div
      v-if="pagespeedState.keyConfigured === false"
      class="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900"
    >
      Server chưa cấu hình <code>PAGESPEED_API_KEY</code>, đang dùng hạn mức chung không có key của Google
      nên rất dễ bị báo vượt giới hạn. Thêm biến này trong Vercel → Settings → Environment Variables rồi
      Redeploy.
    </div>

    <div v-if="loading" class="rounded-lg bg-sky-50 p-4 text-sky-800">
      {{
        entry?.status === 'queued'
          ? 'Đang xếp hàng (chạy lần lượt từng URL để tránh chạm giới hạn của Google)...'
          : 'Đang gọi Google PageSpeed Insights API cho Mobile và Desktop...'
      }}
    </div>

    <div v-else-if="error" class="space-y-2 rounded-lg bg-rose-50 p-4 text-rose-700">
      <div class="whitespace-pre-line">{{ error }}</div>
      <div class="text-xs text-rose-800">
        Bạn có thể bấm <strong>Mở trên PageSpeed Insights</strong> ở góc trên để xem trực tiếp trên trang
        chính thức của Google.
      </div>
    </div>

    <div v-else-if="data" class="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <div
        v-for="strategy in ['mobile', 'desktop']"
        :key="strategy"
        class="rounded-xl border border-slate-200 bg-slate-50 p-5 text-center"
      >
        <div class="text-xs font-semibold uppercase tracking-wide text-slate-500">{{ strategy }}</div>
        <template v-if="data[strategy]?.error">
          <div class="mt-2 text-sm font-medium text-rose-600">{{ data[strategy].error }}</div>
        </template>
        <template v-else>
          <div class="mt-2 text-4xl font-extrabold" :class="scoreClass(data[strategy]?.score)">
            {{ data[strategy]?.score ?? 'N/A' }}
          </div>
          <div class="mt-1 text-xs text-slate-500">
            Performance Score (/ 100)<span v-if="data[strategy]?.cached"> · từ cache server</span>
          </div>
        </template>
      </div>
    </div>
  </div>
</template>

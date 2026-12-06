<script setup>
import { ref, watch, computed } from 'vue';

const props = defineProps({
  item: {
    type: Object,
    required: true,
  },
});

const loading = ref(false);
const error = ref('');
const data = ref(null);

// Cache kết quả theo URL trong phạm vi phiên trang.
// Component bị unmount mỗi lần chuyển tab (ResultPanel dùng v-if) nên nếu
// không cache, mỗi lần quay lại tab PageSpeed lại tốn 2 lượt gọi Google
// (mobile + desktop) và rất dễ chạm giới hạn quota theo 100 giây của Google.
// Nút "Chạy lại" truyền force=true để bỏ qua cache.
const resultCache = new Map();
const inFlight = new Map();

async function fetchPageSpeed(targetUrl) {
  if (inFlight.has(targetUrl)) return inFlight.get(targetUrl);
  const promise = (async () => {
    const res = await fetch(`/api/pagespeed?url=${encodeURIComponent(targetUrl)}`);
    const json = await res.json();
    if (!res.ok || !json.ok) {
      throw new Error(json.error || 'Lỗi lấy điểm PageSpeed');
    }
    return json;
  })();
  inFlight.set(targetUrl, promise);
  try {
    return await promise;
  } finally {
    inFlight.delete(targetUrl);
  }
}

const externalPageSpeedUrl = computed(() => {
  const target = (props.item?.url || '').trim();
  if (!target) {
    return 'https://pagespeed.web.dev/?utm_source=psi&utm_medium=redirect';
  }
  return `https://pagespeed.web.dev/analysis?url=${encodeURIComponent(target)}`;
});

async function runPageSpeed(force = false) {
  if (!props.item?.url) {
    data.value = null;
    error.value =
      'Cần có URL hợp lệ để gọi Google PageSpeed Insights API (dữ liệu nhập từ HTML thô không có URL để đo).';
    return;
  }

  const targetUrl = props.item.url;

  if (!force && resultCache.has(targetUrl)) {
    data.value = resultCache.get(targetUrl);
    error.value = '';
    return;
  }

  loading.value = true;
  error.value = '';

  try {
    const json = await fetchPageSpeed(targetUrl);
    data.value = json;
    resultCache.set(targetUrl, json);
  } catch (err) {
    if (force) resultCache.delete(targetUrl);
    error.value = err.message;
  } finally {
    loading.value = false;
  }
}

watch(
  () => [props.item?.id, props.item?.url, props.item?.status],
  ([, url, status]) => {
    if (status === 'ready' && url) {
      runPageSpeed();
    }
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
          @click="runPageSpeed(true)"
          class="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          {{ loading ? 'Đang đo...' : 'Chạy lại PageSpeed' }}
        </button>
      </div>
    </div>

    <div v-if="loading" class="rounded-lg bg-sky-50 p-4 text-sky-800">
      Đang gọi Google PageSpeed Insights API cho Mobile và Desktop...
    </div>

    <div v-else-if="error" class="space-y-2 rounded-lg bg-rose-50 p-4 text-rose-700">
      <div>{{ error }}</div>
      <div class="text-xs text-rose-800">
        Bạn có thể bấm <strong>Mở trên PageSpeed Insights</strong> ở góc trên để xem trực tiếp trên trang
        chính thức của Google.
      </div>
    </div>

    <div v-else-if="data" class="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <div class="rounded-xl border border-slate-200 bg-slate-50 p-5 text-center">
        <div class="text-xs font-semibold uppercase tracking-wide text-slate-500">Mobile</div>
        <div class="mt-2 text-4xl font-extrabold text-slate-900">
          {{ data.mobile?.score ?? 'N/A' }}
        </div>
        <div class="mt-1 text-xs text-slate-500">Performance Score (/ 100)</div>
      </div>

      <div class="rounded-xl border border-slate-200 bg-slate-50 p-5 text-center">
        <div class="text-xs font-semibold uppercase tracking-wide text-slate-500">Desktop</div>
        <div class="mt-2 text-4xl font-extrabold text-slate-900">
          {{ data.desktop?.score ?? 'N/A' }}
        </div>
        <div class="mt-1 text-xs text-slate-500">Performance Score (/ 100)</div>
      </div>
    </div>
  </div>
</template>
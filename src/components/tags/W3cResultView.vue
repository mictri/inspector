<script>
// Cache kết quả W3C theo lần tải (item.id) ở cấp module: chuyển tab hoặc chuyển
// qua lại giữa nhiều URL không gửi lại W3C (dễ bị 429). Nút "Kiểm tra lại" bỏ qua cache.
const w3cCache = new Map();
</script>

<script setup>
import { ref, watch } from 'vue';

const props = defineProps({
  item: {
    type: Object,
    required: true,
  },
});

const loading = ref(false);
const errorMsg = ref('');
const report = ref(null);

async function runW3cCheck(force = false) {
  const cacheKey = `${props.item.id}|${props.item.url}`;
  if (!force && w3cCache.has(cacheKey)) {
    report.value = w3cCache.get(cacheKey);
    errorMsg.value = '';
    return;
  }
  loading.value = true;
  errorMsg.value = '';
  report.value = null;

  try {
    const res = await fetch('/api/w3c', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        url: props.item.url || '',
        rawHtml: props.item.rawHtml || '',
      }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      throw new Error(data.error || 'Kiểm tra W3C thất bại');
    }
    report.value = data;
    w3cCache.set(cacheKey, data);
  } catch (err) {
    errorMsg.value = err.message;
  } finally {
    loading.value = false;
  }
}

watch(
  () => [props.item.id, props.item.rawHtml, props.item.url],
  () => {
    runW3cCheck();
  },
  { immediate: true }
);
</script>

<template>
  <div class="space-y-4">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div class="text-xs text-slate-500">
        Nguồn kiểm tra:
        <strong class="text-slate-700">
          {{ item.rawHtml ? 'Raw HTML trong bộ nhớ tạm' : item.url }}
        </strong>
      </div>
      <button
        type="button"
        @click="runW3cCheck(true)"
        :disabled="loading"
        class="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
      >
        {{ loading ? 'Đang kiểm tra...' : 'Kiểm tra lại W3C' }}
      </button>
    </div>

    <div v-if="loading" class="rounded-lg bg-sky-50 p-4 text-sm text-sky-800">
      Đang gửi dữ liệu tới W3C Nu Html Checker...
    </div>

    <div v-else-if="errorMsg" class="rounded-lg bg-rose-50 p-4 text-sm text-rose-700">
      {{ errorMsg }}
    </div>

    <template v-else-if="report">
      <div class="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div class="rounded-lg border border-rose-200 bg-rose-50/60 p-3">
          <div class="text-xs text-rose-700">Errors</div>
          <div class="text-xl font-bold text-rose-900">{{ report.errorCount }}</div>
        </div>
        <div class="rounded-lg border border-amber-200 bg-amber-50/60 p-3">
          <div class="text-xs text-amber-700">Warnings</div>
          <div class="text-xl font-bold text-amber-900">{{ report.warningCount }}</div>
        </div>
        <div class="rounded-lg border border-slate-200 bg-slate-50 p-3">
          <div class="text-xs text-slate-600">Tổng thông báo</div>
          <div class="text-xl font-bold text-slate-900">{{ report.messages.length }}</div>
        </div>
      </div>

      <div v-if="report.messages.length === 0" class="rounded-lg bg-emerald-50 p-4 text-sm text-emerald-800">
        Không phát hiện lỗi hoặc cảnh báo W3C nào.
      </div>

      <div v-else class="divide-y divide-slate-100 rounded-lg border border-slate-200">
        <div v-for="(msg, i) in report.messages" :key="i" class="space-y-1 p-3 text-xs">
          <div class="flex items-center gap-2">
            <span
              class="rounded px-1.5 py-0.5 font-semibold uppercase"
              :class="
                msg.type === 'error'
                  ? 'bg-rose-100 text-rose-800'
                  : 'bg-amber-100 text-amber-800'
              "
            >
              {{ msg.subType || msg.type }}
            </span>
            <span v-if="msg.lastLine" class="text-slate-400">Dòng {{ msg.lastLine }}</span>
          </div>
          <p class="text-sm text-slate-800">{{ msg.message }}</p>
          <pre
            v-if="msg.extract"
            class="overflow-x-auto rounded bg-slate-900 p-2 font-mono text-[11px] text-slate-100"
          >{{ msg.extract }}</pre>
        </div>
      </div>
    </template>
  </div>
</template>
<script setup>
import { computed, ref } from 'vue';
import { analyzeGtagUsage } from '../../analyzers/gtagValidator.js';

const props = defineProps({
  rawHtml: {
    type: String,
    default: '',
  },
});

const filter = ref('all');
const report = computed(() => analyzeGtagUsage(props.rawHtml));
const visibleItems = computed(() => {
  const items = report.value.items;
  if (filter.value === 'error') return items.filter((i) => i.status === 'error');
  if (filter.value === 'warning') return items.filter((i) => i.warnings.length);
  return items;
});

const STANDARD_SNIPPET = "onClick=\"gtag('event','btn_reserve',{transport_type:'beacon'});\"";

const STATUS_LABEL = {
  ok: 'Đúng cấu trúc',
  exception: 'Ngoại lệ hợp lệ',
  error: 'Sai cấu trúc',
};
</script>

<template>
  <div
    class="rounded-lg border p-4"
    :class="report.errorCount ? 'border-rose-300' : 'border-slate-200'"
  >
    <div class="flex flex-wrap items-center justify-between gap-2">
      <h3 class="font-semibold text-slate-900">Kiểm tra cấu trúc gtag (onClick / onblur / onchange...)</h3>
      <div class="flex flex-wrap gap-1.5 text-xs font-semibold">
        <span class="rounded-full bg-slate-100 px-2.5 py-0.5 text-slate-700">Tổng: {{ report.total }}</span>
        <span class="rounded-full bg-emerald-100 px-2.5 py-0.5 text-emerald-800">Đúng: {{ report.okCount }}</span>
        <span class="rounded-full bg-sky-100 px-2.5 py-0.5 text-sky-800">Ngoại lệ: {{ report.exceptionCount }}</span>
        <span
          class="rounded-full px-2.5 py-0.5"
          :class="report.errorCount ? 'bg-rose-600 text-white' : 'bg-emerald-100 text-emerald-800'"
        >
          Lỗi: {{ report.errorCount }}
        </span>
        <span v-if="report.warningCount" class="rounded-full bg-amber-100 px-2.5 py-0.5 text-amber-800">
          Cảnh báo: {{ report.warningCount }}
        </span>
      </div>
    </div>

    <p class="mt-1 text-xs text-slate-600">
      Chuẩn: <code class="rounded bg-slate-100 px-1 font-mono">{{ STANDARD_SNIPPET }}</code> — tên event linh
      động. Không báo lỗi: <code class="font-mono">gtag('event','copy_url');</code> và gtag trong EFO / mailform
      (input, select, textarea, button trong form).
    </p>

    <div v-if="report.total" class="mt-2 flex gap-1.5 text-xs">
      <button
        v-for="f in [
          { id: 'all', label: 'Tất cả' },
          { id: 'error', label: 'Chỉ lỗi' },
          { id: 'warning', label: 'Chỉ cảnh báo' },
        ]"
        :key="f.id"
        type="button"
        @click="filter = f.id"
        class="rounded border px-2 py-0.5"
        :class="filter === f.id ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 bg-white text-slate-700'"
      >
        {{ f.label }}
      </button>
    </div>

    <div v-if="!report.total" class="mt-3 rounded-lg bg-slate-50 p-3 text-xs text-slate-500">
      Không tìm thấy thuộc tính nào có gọi <code>gtag(...)</code>.
    </div>

    <ul v-else class="mt-3 divide-y divide-slate-100 text-xs">
      <li
        v-for="g in visibleItems"
        :key="g.index"
        class="space-y-1 rounded px-2.5 py-2"
        :class="g.status === 'error' ? 'bg-rose-50' : ''"
      >
        <div class="flex flex-wrap items-center gap-2">
          <span
            class="rounded px-1.5 py-0.5 font-mono text-[11px] font-semibold"
            :class="g.status === 'error' ? 'bg-rose-600 text-white' : 'bg-slate-100 text-slate-800'"
          >
            #{{ g.index }} &lt;{{ g.tag }}&gt; {{ g.attr }}
          </span>
          <span
            class="rounded px-2 py-0.5 text-[11px] font-semibold"
            :class="{
              'bg-emerald-100 text-emerald-800': g.status === 'ok',
              'bg-sky-100 text-sky-800': g.status === 'exception',
              'bg-rose-600 text-white': g.status === 'error',
            }"
          >
            {{ STATUS_LABEL[g.status] }}
          </span>
          <span v-if="g.eventName" class="font-mono text-slate-700">event: {{ g.eventName }}</span>
          <span v-if="g.isMailform" class="rounded bg-violet-100 px-1.5 py-0.5 text-[11px] text-violet-800">mailform</span>
          <span v-if="g.text" class="text-slate-500">"{{ g.text }}"</span>
        </div>

        <div class="break-all font-mono text-[11px]" :class="g.status === 'error' ? 'text-rose-700' : 'text-slate-600'">
          {{ g.raw }}
        </div>

        <ul v-if="g.errors.length" class="list-disc pl-5 font-semibold text-rose-600">
          <li v-for="(e, i) in g.errors" :key="i">{{ e }}</li>
        </ul>
        <ul v-if="g.warnings.length" class="list-disc pl-5 text-amber-700">
          <li v-for="(w, i) in g.warnings" :key="i">{{ w }}</li>
        </ul>
        <div v-if="g.note" class="text-sky-700">{{ g.note }}</div>

        <pre
          v-if="g.status === 'error'"
          class="overflow-x-auto rounded bg-slate-900 p-2 font-mono text-[11px] text-slate-100"
        >{{ g.outerHtml }}</pre>
      </li>
    </ul>
  </div>
</template>

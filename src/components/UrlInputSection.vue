<script setup>
import { ref, watch } from 'vue';

const props = defineProps({
  tempCount: {
    type: Number,
    default: 0,
  },
  isRunning: {
    type: Boolean,
    default: false,
  },
  syncedRawHtml: {
    type: String,
    default: '',
  },
});

const emit = defineEmits(['start-inspect', 'clear-temp']);

const urlInput = ref('');
const rawHtmlInput = ref('');
const showRawInput = ref(true);
const formError = ref('');

// Đồng bộ ô HTML thô khi URL mới tải xong hoặc khi bộ nhớ tạm bị xóa
watch(
  () => props.syncedRawHtml,
  (nextHtml) => {
    rawHtmlInput.value = nextHtml || '';
  }
);

function normalizeUrl(raw = '') {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

function handleStart() {
  formError.value = '';

  const normalizedUrl = normalizeUrl(urlInput.value);
  const manualHtml = rawHtmlInput.value;

  if (!normalizedUrl && !manualHtml.trim()) {
    formError.value = 'Vui lòng nhập URL hoặc dán mã nguồn HTML thô trước khi bấm Bắt đầu.';
    return;
  }

  if (normalizedUrl) {
    try {
      new URL(normalizedUrl);
    } catch {
      formError.value = 'URL không hợp lệ. Vui lòng kiểm tra lại địa chỉ.';
      return;
    }
  }

  // Nếu có nhập URL: luôn tải mới HTML của URL đó (không tái sử dụng HTML cũ của URL trước)
  // Chỉ dùng rawHtml trực tiếp nếu không nhập URL mà dán HTML thô
  emit('start-inspect', {
    url: normalizedUrl,
    rawHtml: normalizedUrl ? '' : manualHtml,
  });
}

function handleClearAllInputs() {
  urlInput.value = '';
  rawHtmlInput.value = '';
  formError.value = '';
  emit('clear-temp');
}
</script>

<template>
  <section class="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div>
        <h2 class="text-base font-semibold text-slate-900">1. Nhập URL &amp; HTML</h2>
        <p class="text-xs text-slate-500">
          Dữ liệu lưu tạm trong RAM phiên (tự xóa khi refresh). Đang lưu tạm:
          <strong class="text-slate-800">{{ tempCount }}</strong> mục.
        </p>
      </div>
      <button
        type="button"
        @click="handleClearAllInputs"
        class="rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100"
      >
        Xóa bộ nhớ tạm
      </button>
    </div>

    <form @submit.prevent="handleStart" class="mt-4 space-y-3" novalidate>
      <div class="flex flex-col gap-2 sm:flex-row">
        <input
          v-model="urlInput"
          type="text"
          placeholder="Nhập URL website (ví dụ: https://example.com)..."
          class="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
        />
        <button
          type="button"
          @click="showRawInput = !showRawInput"
          class="rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100"
        >
          {{ showRawInput ? 'Ẩn ô HTML thô' : 'Hiện ô HTML thô' }}
        </button>
        <button
          type="submit"
          :disabled="isRunning"
          class="rounded-lg bg-slate-900 px-5 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
        >
          {{ isRunning ? 'Đang xử lý...' : 'Bắt đầu' }}
        </button>
      </div>

      <p v-if="formError" class="text-xs font-medium text-rose-600">
        {{ formError }}
      </p>

      <div v-if="showRawInput">
        <label class="mb-1 block text-xs font-medium text-slate-600">
          HTML thô (tự động đồng bộ theo URL khi bấm Bắt đầu)
        </label>
        <textarea
          v-model="rawHtmlInput"
          rows="6"
          placeholder="Mã nguồn HTML thô sẽ hiển thị đồng bộ tại đây khi kiểm tra URL..."
          class="w-full rounded-lg border border-slate-300 p-2.5 font-mono text-xs text-slate-800 focus:border-slate-500 focus:outline-none"
        ></textarea>
      </div>
    </form>
  </section>
</template>
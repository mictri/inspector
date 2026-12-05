<script setup>
import { ref, computed } from 'vue';
import UrlInputSection from './components/UrlInputSection.vue';
import TagTabsBar from './components/TagTabsBar.vue';
import ResultPanel from './components/ResultPanel.vue';
import { useSessionTempStore } from './composables/useSessionTempStore';
import { TAG_REGISTRY } from './extensions/tagRegistry';

const CURRENT_SESSION_KEY = 'current-inspection';

const serverStatus = ref('Chưa kiểm tra');
const currentUrl = ref('');
const currentRawHtml = ref('');
const isRunning = ref(false);
const activeTag = ref(TAG_REGISTRY[0].id);

const { tempEntriesMap, setTempItem, clearAllTempItems } = useSessionTempStore();

const tempCount = computed(() => tempEntriesMap.value.size);
const activeTempData = computed(() => tempEntriesMap.value.get(CURRENT_SESSION_KEY) || null);

async function checkServerHealth() {
  try {
    const res = await fetch('/api/health');
    const data = await res.json();
    serverStatus.value = data.ok ? 'Server Node.js đang chạy' : 'Phản hồi lỗi từ server';
  } catch (err) {
    serverStatus.value = `Không kết nối được server: ${err.message}`;
  }
}

async function handleStartInspect({ url, rawHtml }) {
  // Bước 1: Xóa bộ nhớ tạm cũ & làm trống HTML cũ trước khi nạp nội dung mới
  clearAllTempItems();
  currentRawHtml.value = '';
  currentUrl.value = url;

  const runId = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  isRunning.value = true;

  try {
    if (url) {
      setTempItem(CURRENT_SESSION_KEY, {
        id: runId,
        url,
        rawHtml: '',
        status: 'loading',
      });

      const res = await fetch(`/api/fetch-html?url=${encodeURIComponent(url)}`);
      const data = await res.json();

      if (!res.ok || !data.ok || !data.html) {
        throw new Error(data.error || 'Không tải được HTML từ URL');
      }

      currentRawHtml.value = data.html;
      setTempItem(CURRENT_SESSION_KEY, {
        id: runId,
        url,
        rawHtml: data.html,
        status: 'ready',
      });
      return;
    }

    if (rawHtml && rawHtml.trim()) {
      currentRawHtml.value = rawHtml;
      setTempItem(CURRENT_SESSION_KEY, {
        id: runId,
        url: '',
        rawHtml,
        status: 'ready',
      });
    }
  } catch (err) {
    currentRawHtml.value = '';
    setTempItem(CURRENT_SESSION_KEY, {
      id: runId,
      url,
      rawHtml: '',
      status: 'error',
      errorMessage: err.message,
    });
  } finally {
    isRunning.value = false;
  }
}

function handleClearTemp() {
  clearAllTempItems();
  currentUrl.value = '';
  currentRawHtml.value = '';
}
</script>

<template>
  <div class="min-h-screen bg-slate-50 text-slate-800">
    <header class="border-b border-slate-200 bg-white">
      <div class="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-4">
        <div>
          <h1 class="text-lg font-bold text-slate-900">Site Inspector</h1>
          <p class="text-xs text-slate-500">
            Vue 3 + Tailwind CSS + Node.js — Bộ nhớ tạm phiên tự xóa khi refresh
          </p>
        </div>

        <div class="flex items-center gap-3">
          <span class="text-xs font-medium text-slate-600">{{ serverStatus }}</span>
          <button
            type="button"
            @click="checkServerHealth"
            class="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Kiểm tra Server
          </button>
        </div>
      </div>
    </header>

    <main class="mx-auto max-w-6xl space-y-5 px-4 py-6">
      <UrlInputSection
        :temp-count="tempCount"
        :is-running="isRunning"
        :synced-raw-html="currentRawHtml"
        @start-inspect="handleStartInspect"
        @clear-temp="handleClearTemp"
      />

      <section class="space-y-3">
        <TagTabsBar
          :tags="TAG_REGISTRY"
          :active-tag="activeTag"
          @select-tag="(tagId) => (activeTag = tagId)"
        />

        <ResultPanel :active-tag="activeTag" :active-item="activeTempData" />
      </section>
    </main>
  </div>
</template>
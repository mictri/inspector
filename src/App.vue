<script setup>
import { ref, computed } from 'vue';
import UrlInputSection from './components/UrlInputSection.vue';
import UrlBatchList from './components/UrlBatchList.vue';
import TagTabsBar from './components/TagTabsBar.vue';
import ResultPanel from './components/ResultPanel.vue';
import { useSessionTempStore } from './composables/useSessionTempStore';
import { TAG_REGISTRY } from './extensions/tagRegistry';

// Số URL tải HTML song song khi kiểm tra nhiều link cùng lúc
const FETCH_CONCURRENCY = 3;

const serverStatus = ref('Chưa kiểm tra');
const isRunning = ref(false);
const activeTag = ref(TAG_REGISTRY[0].id);
const entryKeys = ref([]);
const activeKey = ref('');

const { tempEntriesMap, setTempItem, clearAllTempItems } = useSessionTempStore();

const tempCount = computed(() => tempEntriesMap.value.size);
const entries = computed(() =>
  entryKeys.value
    .map((key) => {
      const item = tempEntriesMap.value.get(key);
      return item ? { ...item, key } : null;
    })
    .filter(Boolean)
);
const activeTempData = computed(() => tempEntriesMap.value.get(activeKey.value) || null);
// Mở trang responsive kèm sẵn các URL đang kiểm tra
const responsiveHref = computed(() => {
  const query = entries.value
    .filter((entry) => entry.url)
    .map((entry) => `url=${encodeURIComponent(entry.url)}`)
    .join('&');
  return `/responsive.html${query ? `?${query}` : ''}`;
});
const activeRawHtml = computed(() => activeTempData.value?.rawHtml || '');

async function checkServerHealth() {
  try {
    const res = await fetch('/api/health');
    const data = await res.json();
    serverStatus.value = data.ok
      ? `Server Node.js đang chạy${
          data.pagespeedKeyConfigured === false ? ' · ⚠ chưa có PAGESPEED_API_KEY' : ''
        }`
      : 'Phản hồi lỗi từ server';
  } catch (err) {
    serverStatus.value = `Không kết nối được server: ${err.message}`;
  }
}

function newRunId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

async function loadUrl(key, url) {
  const runId = newRunId();
  setTempItem(key, { id: runId, url, rawHtml: '', status: 'loading' });
  try {
    const res = await fetch(`/api/fetch-html?url=${encodeURIComponent(url)}`);
    let data = null;
    try {
      data = await res.json();
    } catch {
      throw new Error(`Server trả về lỗi HTTP ${res.status}`);
    }
    if (!res.ok || !data.ok || !data.html) {
      throw new Error(data.error || 'Không tải được HTML từ URL');
    }
    // Nếu người dùng đã bấm Bắt đầu lần mới thì bỏ kết quả cũ
    if (!entryKeys.value.includes(key)) return;
    setTempItem(key, { id: runId, url, rawHtml: data.html, status: 'ready' });
  } catch (err) {
    if (!entryKeys.value.includes(key)) return;
    setTempItem(key, { id: runId, url, rawHtml: '', status: 'error', errorMessage: err.message });
  }
}

async function handleStartInspect({ urls = [], rawHtml }) {
  // Xóa bộ nhớ tạm cũ trước khi nạp nội dung mới
  clearAllTempItems();
  const batchId = newRunId();

  if (urls.length) {
    const keys = urls.map((_, i) => `url-${batchId}-${i}`);
    entryKeys.value = keys;
    activeKey.value = keys[0];
    keys.forEach((key, i) => setTempItem(key, { id: key, url: urls[i], status: 'queued' }));

    isRunning.value = true;
    let next = 0;
    const worker = async () => {
      while (next < urls.length) {
        const i = next;
        next += 1;
        await loadUrl(keys[i], urls[i]);
      }
    };
    try {
      await Promise.all(
        Array.from({ length: Math.min(FETCH_CONCURRENCY, urls.length) }, worker)
      );
    } finally {
      isRunning.value = false;
    }
    return;
  }

  if (rawHtml && rawHtml.trim()) {
    const key = `raw-${batchId}`;
    entryKeys.value = [key];
    activeKey.value = key;
    setTempItem(key, { id: batchId, url: '', rawHtml, status: 'ready' });
  }
}

function handleRetry(key) {
  const item = tempEntriesMap.value.get(key);
  if (item?.url) loadUrl(key, item.url);
}

function handleClearTemp() {
  clearAllTempItems();
  entryKeys.value = [];
  activeKey.value = '';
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

        <div class="flex flex-wrap items-center gap-3">
          <a
            :href="responsiveHref"
            target="_blank"
            class="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
          >
            Kiểm tra responsive
          </a>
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
        :synced-raw-html="activeRawHtml"
        @start-inspect="handleStartInspect"
        @clear-temp="handleClearTemp"
      />

      <UrlBatchList
        v-if="entries.length > 1"
        :entries="entries"
        :active-key="activeKey"
        @select="(key) => (activeKey = key)"
        @retry="handleRetry"
      />

      <section class="space-y-3">
        <div
          v-if="entries.length > 1 && activeTempData"
          class="truncate text-xs text-slate-500"
        >
          Đang xem: <strong class="font-mono text-slate-800">{{ activeTempData.url }}</strong>
        </div>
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
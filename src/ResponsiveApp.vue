<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import DeviceFrame from './components/responsive/DeviceFrame.vue';
import { DEVICE_REGISTRY } from './extensions/deviceRegistry.js';
import { buildSnapshot, isMixedContent } from './utils/framePreview.js';
import { collectUrls } from './utils/urlList.js';

const FRAME_GAP = 24;
const FRAME_LABEL_HEIGHT = 28;

const urlInput = ref('');
const formError = ref('');
const urls = ref([]);
const activeUrl = ref('');

const deviceMode = ref(window.innerWidth < 840 ? 'sp' : 'all');
const actualSize = ref(false);
const stage = ref(null);
const toolbar = ref(null);
const stageSize = ref({ width: 0, height: 0 });

const loading = ref(false);
const loadKey = ref(0);
const page = ref(null); // kết quả /api/fetch-html của URL đang xem
const fetchError = ref('');
const sourceMode = ref('direct');

const visibleDevices = computed(() =>
  DEVICE_REGISTRY.filter((d) => deviceMode.value === 'all' || d.id === deviceMode.value)
);

// Các khung dùng chung một tỉ lệ để so sánh được kích thước tương đối.
const scale = computed(() => {
  if (actualSize.value) return 1;
  const devices = visibleDevices.value;
  const { width, height } = stageSize.value;
  const freeWidth = width - FRAME_GAP * (devices.length - 1);
  const totalWidth = devices.reduce((sum, d) => sum + d.width, 0);
  const maxHeight = Math.max(...devices.map((d) => d.height));
  const freeHeight = Math.max(350, height - FRAME_LABEL_HEIGHT);
  return Math.max(0.05, Math.min(freeWidth / totalWidth, freeHeight / maxHeight, 1));
});

// Tool chạy HTTPS không nhúng được link HTTP, kể cả khi link đó tự chuyển sang HTTPS.
const directUrl = computed(() => {
  const finalUrl = page.value?.finalUrl;
  if (!finalUrl || !isMixedContent(activeUrl.value)) return activeUrl.value;
  const target = new URL(finalUrl);
  target.hash ||= new URL(activeUrl.value).hash;
  return target.toString();
});

const blockReason = computed(() => {
  if (page.value?.frameBlockReason) return page.value.frameBlockReason;
  if (activeUrl.value && isMixedContent(directUrl.value)) return 'trang HTTP trong tool HTTPS';
  return '';
});

const source = computed(() =>
  sourceMode.value === 'snapshot' && page.value
    ? {
        mode: 'snapshot',
        srcdoc: buildSnapshot(page.value.html, page.value.finalUrl, new URL(activeUrl.value).hash),
      }
    : { mode: 'direct', src: directUrl.value }
);

async function loadActive() {
  loadKey.value += 1;
  const key = loadKey.value;
  loading.value = true;
  page.value = null;
  fetchError.value = '';

  let data = null;
  let error = '';
  try {
    const res = await fetch(`/api/fetch-html?url=${encodeURIComponent(activeUrl.value)}`);
    data = await res.json().catch(() => null);
    if (!data?.ok) {
      error = data?.error || `Server trả về lỗi HTTP ${res.status}`;
      data = null;
    }
  } catch (err) {
    error = err.message;
  }
  if (key !== loadKey.value) return; // đã chuyển sang URL khác

  page.value = data;
  fetchError.value = error;
  sourceMode.value = data?.html && blockReason.value ? 'snapshot' : 'direct';
  loading.value = false;
}

function selectUrl(url) {
  activeUrl.value = url;
  loadActive();
}

function start() {
  const { urls: nextUrls, error } = collectUrls(urlInput.value);
  formError.value = error || (nextUrls.length ? '' : 'Vui lòng nhập ít nhất 1 URL.');
  if (formError.value) return;

  urls.value = nextUrls;
  const query = nextUrls.map((url) => `url=${encodeURIComponent(url)}`).join('&');
  window.history.replaceState(null, '', `?${query}`);
  selectUrl(nextUrls[0]);
}

// Đo lại khi cửa sổ, vùng xem hoặc thanh công cụ (hiện/ẩn thông báo) đổi kích thước.
function measure() {
  if (!stage.value) return;
  const { top, width } = stage.value.getBoundingClientRect();
  stageSize.value = { width, height: window.innerHeight - (top + window.scrollY) - 24 };
}
const observer = new ResizeObserver(measure);

onMounted(() => {
  observer.observe(stage.value);
  observer.observe(toolbar.value);
  window.addEventListener('resize', measure);
  const fromQuery = new URLSearchParams(window.location.search).getAll('url');
  if (fromQuery.length) {
    urlInput.value = fromQuery.join('\n');
    start();
  }
});
onBeforeUnmount(() => {
  observer.disconnect();
  window.removeEventListener('resize', measure);
});

const modeButtons = [{ id: 'all', label: 'So sánh' }, ...DEVICE_REGISTRY];
const buttonClass =
  'rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50';
</script>

<template>
  <div class="flex min-h-screen flex-col bg-slate-100 text-slate-800">
    <header ref="toolbar" class="space-y-3 border-b border-slate-200 bg-white px-4 py-3">
      <form class="flex flex-wrap items-start gap-3" novalidate @submit.prevent="start">
        <div class="mr-2">
          <h1 class="text-lg font-bold text-slate-900">Kiểm tra responsive</h1>
          <a href="/" class="text-xs text-slate-500 underline hover:text-slate-800">Về Site Inspector</a>
        </div>
        <textarea
          v-model="urlInput"
          rows="2"
          aria-label="Danh sách URL"
          placeholder="Nhập URL, mỗi dòng 1 trang (tối đa 20)"
          class="min-w-60 flex-1 resize-y rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none"
          @keydown.ctrl.enter.prevent="start"
          @keydown.meta.enter.prevent="start"
        ></textarea>
        <button
          type="submit"
          class="rounded-lg bg-slate-900 px-5 py-2 text-sm font-medium text-white hover:bg-slate-800"
        >
          Xem
        </button>
      </form>
      <p v-if="formError" role="alert" class="text-xs font-medium text-rose-600">{{ formError }}</p>

      <div class="flex flex-wrap items-center gap-2">
        <div class="flex overflow-hidden rounded-lg border border-slate-300" role="group" aria-label="Thiết bị">
          <button
            v-for="item in modeButtons"
            :key="item.id"
            type="button"
            :aria-pressed="deviceMode === item.id"
            class="px-3 py-1.5 text-xs font-medium"
            :class="deviceMode === item.id ? 'bg-slate-900 text-white' : 'bg-white text-slate-700 hover:bg-slate-50'"
            @click="deviceMode = item.id"
          >
            {{ item.label }}
          </button>
        </div>
        <button type="button" :class="buttonClass" :aria-pressed="actualSize" @click="actualSize = !actualSize">
          {{ actualSize ? 'Thu vừa màn hình' : 'Xem 100%' }}
        </button>

        <template v-if="activeUrl">
          <select
            v-if="urls.length > 1"
            :value="activeUrl"
            aria-label="Trang đang xem"
            class="max-w-full min-w-0 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs sm:max-w-md"
            @change="selectUrl($event.target.value)"
          >
            <option v-for="(url, i) in urls" :key="url" :value="url">{{ i + 1 }}. {{ url }}</option>
          </select>
          <button type="button" :class="buttonClass" :disabled="loading" @click="loadActive">Tải lại</button>
          <a :href="activeUrl" target="_blank" rel="noopener noreferrer" :class="buttonClass">Mở tab mới</a>
          <button
            v-if="page"
            type="button"
            :class="buttonClass"
            @click="sourceMode = sourceMode === 'direct' ? 'snapshot' : 'direct'"
          >
            {{ sourceMode === 'direct' ? 'Dùng bản sao HTML' : 'Dùng trang trực tiếp' }}
          </button>
        </template>
      </div>

      <p v-if="!loading && sourceMode === 'snapshot'" class="text-xs text-amber-800">
        Đang xem bản sao HTML<template v-if="blockReason"> vì trang không cho nhúng ({{ blockReason }})</template>.
        Một số font, JavaScript hoặc phần cần đăng nhập có thể khác trang thật.
      </p>
      <p v-else-if="!loading && blockReason" class="text-xs text-amber-800">
        Trang không cho nhúng ({{ blockReason }}) nên khung có thể trống. Hãy dùng bản sao HTML.
      </p>
      <p v-else-if="!loading && fetchError" class="text-xs text-amber-800">
        Đang nhúng trực tiếp, chưa kiểm tra được trang có cho nhúng hay không. Nếu khung trống, hãy mở
        tab mới. Phản hồi từ server: {{ fetchError }}
      </p>
    </header>

    <main class="relative flex-1 overflow-x-auto overflow-y-hidden p-4">
      <div ref="stage">
        <p v-if="!activeUrl" class="py-16 text-center text-sm text-slate-500">
          Nhập URL rồi bấm "Xem" để hiển thị trang trên
          {{ DEVICE_REGISTRY.map((d) => `${d.label} (${d.width} × ${d.height})`).join(', ') }}.
        </p>
        <p v-else-if="loading" class="py-16 text-center text-sm text-slate-500">Đang tải trang...</p>
        <div
          v-else
          class="flex items-start"
          :class="actualSize ? 'w-max' : 'justify-center'"
          :style="{ gap: `${FRAME_GAP}px` }"
        >
          <DeviceFrame
            v-for="device in DEVICE_REGISTRY"
            :key="`${loadKey}-${device.id}`"
            :device="device"
            :scale="scale"
            :visible="deviceMode === 'all' || deviceMode === device.id"
            :source="source"
          />
        </div>
      </div>
    </main>
  </div>
</template>

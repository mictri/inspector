<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import DeviceFrame from './components/responsive/DeviceFrame.vue';
import { DEVICE_REGISTRY } from './extensions/deviceRegistry.js';
import {
  NAVIGATE_MESSAGE,
  SUBMIT_MESSAGE,
  buildSnapshot,
  isMixedContent,
  toSiteUrl,
} from './utils/framePreview.js';
import { findPasswordForm } from './utils/passwordForm.js';
import { collectSitePages, isSamePage } from './utils/sitePages.js';
import { normalizeUrl } from './utils/urlList.js';

const FRAME_GAP = 24;
const FRAME_LABEL_HEIGHT = 28;

const VIEW_MODES = [
  { id: 'default', label: 'PC + SP', devices: ['pc', 'sp'] },
  { id: 'pc', label: 'PC', devices: ['pc'] },
  { id: 'sp', label: 'SP', devices: ['sp'] },
  { id: 'ipad', label: 'iPad', devices: ['ipad'] },
];

const urlInput = ref('');
const username = ref('');
const password = ref('');
const formError = ref('');
const activeUrl = ref('');
const sitePages = ref([]);

const viewMode = ref(window.innerWidth < 840 ? 'sp' : 'default');
const actualSize = ref(false);
const stage = ref(null);
const toolbar = ref(null);
const stageSize = ref({ width: 0, height: 0 });

const loading = ref(false);
const loadKey = ref(0);
const page = ref(null); // kết quả /api/fetch-html của URL đang xem
const fetchError = ref('');
const needsLogin = ref(false); // site chặn bằng Basic auth, chưa có gì để hiện
const passwordGate = ref(''); // trang đang hiện là form mật khẩu: 'ask' | 'wrong'
let session = ''; // token phiên do server cấp: cookie + Basic auth, đã mã hóa
const sourceMode = ref('direct');
const loadedHash = ref(''); // #neo lúc tải trang, để đổi mục không phải tải lại bản sao
const scrollTarget = ref(null);

const visibleIds = computed(() => VIEW_MODES.find((m) => m.id === viewMode.value).devices);
const visibleDevices = computed(() => DEVICE_REGISTRY.filter((d) => visibleIds.value.includes(d.id)));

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
  target.hash = new URL(activeUrl.value).hash || target.hash;
  return target.toString();
});

const blockReason = computed(() => {
  if (page.value?.frameBlockReason) return page.value.frameBlockReason;
  if (activeUrl.value && isMixedContent(directUrl.value)) return 'trang HTTP trong tool HTTPS';
  return '';
});
const isLoggedIn = computed(() => Boolean(page.value?.proxyBase));

const source = computed(() =>
  sourceMode.value === 'snapshot' && page.value
    ? {
        mode: 'snapshot',
        srcdoc: buildSnapshot(page.value, loadedHash.value),
      }
    : { mode: 'direct', src: directUrl.value }
);

async function requestPage(body) {
  let data = null;
  try {
    const res = await fetch('/api/fetch-html', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...body, session }),
    });
    data = await res.json().catch(() => null);
    data ||= { ok: false, error: `Server trả về lỗi HTTP ${res.status}` };
  } catch (err) {
    data = { ok: false, error: err.message };
  }
  return data;
}

// Tải trang, tự đăng nhập bằng user/pass đã nhập nếu trang yêu cầu.
async function openPage(url, isCurrent) {
  const hasLogin = Boolean(username.value || password.value);
  const send = async (body) => {
    const data = await requestPage(body);
    if (isCurrent() && data.session) session = data.session;
    return data;
  };

  let data = await send({ url });
  if (data.upstreamStatus === 401 && hasLogin) {
    return send({ url, username: username.value, password: password.value });
  }

  const form = data.ok && password.value ? findPasswordForm(data.html, data.finalUrl) : null;
  if (!form?.isPost || data.proxyBase || !toSiteUrl(form.action, data)) return data;
  data = await send({
    url: form.action,
    form: { fields: form.fill(username.value, password.value), pageUrl: data.finalUrl },
  });
  // Đăng nhập xong có thể bị đưa về trang chủ: mở lại đúng trang đã yêu cầu
  if (data.ok && !findPasswordForm(data.html, data.finalUrl)?.isGate && !isSamePage(data.finalUrl, url)) {
    data = await send({ url });
  }
  return data;
}

async function load(request) {
  loadKey.value += 1;
  const key = loadKey.value;
  const isCurrent = () => key === loadKey.value;
  loading.value = true;
  page.value = null;
  fetchError.value = '';
  needsLogin.value = false;
  passwordGate.value = '';
  loadedHash.value = new URL(activeUrl.value).hash;

  const data = await request(isCurrent);
  if (!isCurrent()) return; // đã chuyển sang trang khác

  if (data.ok) {
    page.value = data;
    if (findPasswordForm(data.html, data.finalUrl)?.isGate) {
      passwordGate.value = data.proxyBase ? 'wrong' : 'ask';
    } else {
      sitePages.value = collectSitePages(data.html, data.finalUrl, sitePages.value);
    }
  } else {
    fetchError.value = data.error;
    needsLogin.value = data.upstreamStatus === 401;
  }
  const useSnapshot = data.ok && data.html && (blockReason.value || isLoggedIn.value || passwordGate.value);
  sourceMode.value = useSnapshot ? 'snapshot' : 'direct';
  loading.value = false;
}

function loadActive() {
  const url = activeUrl.value;
  return load((isCurrent) => openPage(url, isCurrent));
}

// Form được gửi ngay trong khung (bản sao HTML): gửi qua server rồi hiện kết quả ở mọi khung.
function submitForm(action, fields) {
  const pageUrl = page.value.finalUrl;
  return load(async (isCurrent) => {
    const data = await requestPage({ url: action, form: { fields, pageUrl } });
    if (isCurrent() && data.ok) {
      session = data.session;
      activeUrl.value = data.finalUrl;
    }
    return data;
  });
}

function onFrameMessage(event) {
  const { type, url, fields } = event.data || {};
  if (type !== NAVIGATE_MESSAGE && type !== SUBMIT_MESSAGE) return;
  const fromFrame = [...stage.value.querySelectorAll('iframe')].some((f) => f.contentWindow === event.source);
  const target = fromFrame && page.value ? toSiteUrl(url, page.value) : '';
  if (!target) return;
  if (type === NAVIGATE_MESSAGE) goTo(target);
  else if (Array.isArray(fields)) submitForm(target, fields);
}

// Mọi khung dùng chung activeUrl nên chọn một mục là tất cả màn hình chuyển theo.
function goTo(url) {
  const samePage = page.value && !loading.value && isSamePage(url, activeUrl.value);
  activeUrl.value = url;
  if (samePage) scrollTarget.value = { hash: new URL(url).hash };
  else loadActive();
}

function start() {
  const normalized = normalizeUrl(urlInput.value);
  formError.value = '';
  if (!normalized || !URL.canParse(normalized)) {
    formError.value = normalized ? 'URL không hợp lệ. Vui lòng kiểm tra lại địa chỉ.' : 'Vui lòng nhập URL.';
    return;
  }

  // Link dạng https://user:pass@site: chuyển sang 2 ô user/pass, không để lại trong URL
  const target = new URL(normalized);
  if (target.username || target.password) {
    username.value = decodeURIComponent(target.username);
    password.value = decodeURIComponent(target.password);
    target.username = '';
    target.password = '';
  }

  const url = target.toString();
  urlInput.value = url;
  window.history.replaceState(null, '', `?url=${encodeURIComponent(url)}`);
  sitePages.value = [];
  session = '';
  activeUrl.value = url;
  loadActive();
}

// Giá trị <select>: URL trong danh sách ứng với trang + mục đang xem
const selectedPageUrl = computed(() => {
  if (!activeUrl.value) return '';
  const current = page.value ? directTarget(page.value.finalUrl, activeUrl.value) : activeUrl.value;
  const match = sitePages.value.find((p) => isSamePage(p.url, current));
  if (!match) return '';
  const { hash } = new URL(current);
  return match.sections.find((s) => new URL(s.url).hash === hash)?.url ?? match.url;
});
function directTarget(finalUrl, requestedUrl) {
  const target = new URL(finalUrl);
  target.hash = new URL(requestedUrl).hash;
  return target.toString();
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
  window.addEventListener('message', onFrameMessage);
  const fromQuery = new URLSearchParams(window.location.search).get('url');
  if (fromQuery) {
    urlInput.value = fromQuery;
    start();
  }
});
onBeforeUnmount(() => {
  observer.disconnect();
  window.removeEventListener('resize', measure);
  window.removeEventListener('message', onFrameMessage);
});

const inputClass =
  'rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none';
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
        <input
          v-model="urlInput"
          type="text"
          inputmode="url"
          aria-label="URL trang cần kiểm tra"
          placeholder="Nhập URL trang cần kiểm tra"
          class="min-w-60 flex-1"
          :class="inputClass"
        />
        <input
          v-model="username"
          type="text"
          autocomplete="off"
          aria-label="User của trang (nếu có)"
          placeholder="User (nếu có)"
          class="w-36"
          :class="[inputClass, needsLogin || passwordGate ? 'ring-2 ring-amber-400' : '']"
        />
        <input
          v-model="password"
          type="password"
          autocomplete="new-password"
          aria-label="Mật khẩu của trang (nếu có)"
          placeholder="Pass (nếu có)"
          class="w-36"
          :class="[inputClass, needsLogin || passwordGate ? 'ring-2 ring-amber-400' : '']"
        />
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
            v-for="item in VIEW_MODES"
            :key="item.id"
            type="button"
            :aria-pressed="viewMode === item.id"
            class="px-3 py-1.5 text-xs font-medium"
            :class="viewMode === item.id ? 'bg-slate-900 text-white' : 'bg-white text-slate-700 hover:bg-slate-50'"
            @click="viewMode = item.id"
          >
            {{ item.label }}
          </button>
        </div>
        <button type="button" :class="buttonClass" :aria-pressed="actualSize" @click="actualSize = !actualSize">
          {{ actualSize ? 'Thu vừa màn hình' : 'Xem 100%' }}
        </button>

        <template v-if="activeUrl">
          <select
            v-if="sitePages.length"
            :value="selectedPageUrl"
            :disabled="loading"
            aria-label="Trang và mục của dự án"
            class="max-w-full min-w-0 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs sm:max-w-md"
            @change="goTo($event.target.value)"
          >
            <optgroup v-for="item in sitePages" :key="item.key" :label="item.label">
              <option :value="item.url">{{ item.label }}</option>
              <option v-for="section in item.sections" :key="section.url" :value="section.url">
                └ {{ section.label }}
              </option>
            </optgroup>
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

      <p v-if="!loading && needsLogin" role="alert" class="text-xs font-medium text-rose-600">
        {{
          username || password
            ? 'User hoặc pass chưa đúng. Hãy kiểm tra lại rồi bấm "Xem".'
            : 'Trang này có đặt mật khẩu. Hãy nhập user / pass rồi bấm "Xem".'
        }}
      </p>
      <p v-else-if="!loading && passwordGate" role="alert" class="text-xs font-medium text-rose-600">
        {{
          passwordGate === 'wrong'
            ? 'Trang chưa nhận mật khẩu. Hãy kiểm tra lại, nhập ở ô Pass phía trên hoặc ngay trong khung.'
            : 'Trang này có đặt mật khẩu. Hãy nhập ở ô Pass phía trên rồi bấm "Xem", hoặc nhập ngay trong khung.'
        }}
      </p>
      <p v-else-if="!loading && sourceMode === 'snapshot'" class="text-xs text-amber-800">
        Đang xem bản sao HTML<template v-if="isLoggedIn"> đã đăng nhập</template
        ><template v-else-if="blockReason"> vì trang không cho nhúng ({{ blockReason }})</template>.
        Một số font, JavaScript hoặc phần cần cookie có thể khác trang thật.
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
          Nhập URL rồi bấm "Xem". Mặc định hiện
          {{ visibleDevices.map((d) => `${d.label} (${d.width} × ${d.height})`).join(' và ') }}.
        </p>
        <p v-else-if="loading" class="py-16 text-center text-sm text-slate-500">Đang tải trang...</p>
        <div
          v-else-if="!needsLogin"
          class="flex items-start"
          :class="actualSize ? 'w-max' : 'justify-center'"
          :style="{ gap: `${FRAME_GAP}px` }"
        >
          <DeviceFrame
            v-for="device in DEVICE_REGISTRY"
            :key="`${loadKey}-${device.id}`"
            :device="device"
            :scale="scale"
            :visible="visibleIds.includes(device.id)"
            :source="source"
            :scroll-target="scrollTarget"
          />
        </div>
      </div>
    </main>
  </div>
</template>

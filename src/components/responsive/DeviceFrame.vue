<script setup>
import { computed, ref, watch } from 'vue';
import { SCROLL_MESSAGE } from '../../utils/framePreview.js';

const props = defineProps({
  device: { type: Object, required: true },
  scale: { type: Number, required: true },
  visible: { type: Boolean, default: true },
  // { mode: 'direct', src } hoặc { mode: 'snapshot', srcdoc }
  source: { type: Object, required: true },
  // { hash } đổi mỗi lần chọn mục khác trong cùng trang (bản sao HTML)
  scrollTarget: { type: Object, default: null },
});

const frame = ref(null);
watch(
  () => props.scrollTarget,
  (target) => {
    if (target && props.source.mode === 'snapshot') {
      frame.value?.contentWindow?.postMessage({ type: SCROLL_MESSAGE, hash: target.hash }, '*');
    }
  }
);

const screenStyle = computed(() => ({
  width: `${props.device.width * props.scale}px`,
  height: `${props.device.height * props.scale}px`,
}));

// Bản sao HTML không có allow-same-origin: script của trang lạ không chạm được vào tool.
const SANDBOX = {
  direct: 'allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox',
  snapshot: 'allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox',
};
</script>

<template>
  <!-- Ẩn bằng cách đẩy ra ngoài thay vì display:none, để iframe vẫn giữ đúng
       viewport (display:none làm trang bên trong đo được chiều rộng 0). -->
  <section
    :class="visible ? 'shrink-0' : 'invisible absolute top-0 -left-[9999px]'"
    :aria-hidden="!visible"
    :data-device="device.id"
  >
    <h2 class="mb-2 flex items-baseline justify-between gap-2 text-xs whitespace-nowrap">
      <strong class="text-sm text-slate-900">{{ device.label }}</strong>
      <span class="text-slate-500">
        {{ device.width }} × {{ device.height }} · {{ Math.round(scale * 100) }}%
      </span>
    </h2>
    <div class="overflow-hidden bg-white ring-1 ring-slate-300" :style="screenStyle">
      <iframe
        ref="frame"
        :key="source.mode"
        :src="source.mode === 'direct' ? source.src : undefined"
        :srcdoc="source.mode === 'snapshot' ? source.srcdoc : undefined"
        :width="device.width"
        :height="device.height"
        :title="`${device.label} ${device.width} × ${device.height}`"
        :sandbox="SANDBOX[source.mode]"
        :tabindex="visible ? undefined : -1"
        class="block max-w-none origin-top-left border-0"
        :style="{ transform: `scale(${scale})` }"
      ></iframe>
    </div>
  </section>
</template>

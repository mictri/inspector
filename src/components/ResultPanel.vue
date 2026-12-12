<script setup>
import MetaOgpH1ResultView from './tags/MetaOgpH1ResultView.vue';
import MediaLinksResultView from './tags/MediaLinksResultView.vue';
import SeoTrackingResultView from './tags/SeoTrackingResultView.vue';
import W3cResultView from './tags/W3cResultView.vue';
import PageSpeedResultView from './tags/PageSpeedResultView.vue';

defineProps({
  activeTag: {
    type: String,
    required: true,
  },
  activeItem: {
    type: Object,
    default: null,
  },
});
</script>

<template>
  <div class="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
    <div v-if="!activeItem" class="text-sm text-slate-500">
      Hãy nhập URL hoặc dán HTML thô rồi bấm "Bắt đầu" để nạp dữ liệu tạm vào phiên và xem kết quả kiểm tra.
    </div>

    <div v-else-if="activeItem.status === 'queued'" class="text-sm text-slate-500">
      Đang chờ tải HTML cho <strong>{{ activeItem.url }}</strong>...
    </div>

    <div v-else-if="activeItem.status === 'loading'" class="text-sm text-sky-700">
      Đang tải HTML tạm cho <strong>{{ activeItem.url }}</strong>...
    </div>

    <div v-else-if="activeItem.status === 'error'" class="text-sm text-rose-700">
      Lỗi tải dữ liệu tạm: {{ activeItem.errorMessage }}.
    </div>

    <template v-else>
      <MetaOgpH1ResultView v-if="activeTag === 'tag1'" :item="activeItem" />
      <MediaLinksResultView v-else-if="activeTag === 'tag2'" :item="activeItem" />
      <SeoTrackingResultView v-else-if="activeTag === 'tag3'" :item="activeItem" />
      <W3cResultView v-else-if="activeTag === 'tag4'" :item="activeItem" />
      <PageSpeedResultView v-else-if="activeTag === 'tag5'" :item="activeItem" />
    </template>
  </div>
</template>
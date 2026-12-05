<script setup>
defineProps({
  tags: {
    type: Array,
    required: true,
  },
  activeTag: {
    type: String,
    required: true,
  },
});

defineEmits(['select-tag']);
</script>

<template>
  <nav aria-label="Danh sách Tag kiểm tra" class="flex flex-wrap gap-2">
    <button
      v-for="tag in tags"
      :key="tag.id"
      type="button"
      @click="$emit('select-tag', tag.id)"
      class="rounded-lg border px-3.5 py-2 text-left transition"
      :class="
        activeTag === tag.id
          ? 'border-slate-900 bg-slate-900 text-white shadow-sm'
          : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
      "
    >
      <div class="text-xs font-semibold">{{ tag.label }}</div>
      <div
        class="text-[11px]"
        :class="activeTag === tag.id ? 'text-slate-300' : 'text-slate-500'"
      >
        {{ tag.shortDesc }}
      </div>
    </button>
  </nav>
</template>
import { ref, onBeforeUnmount } from 'vue';

// Lưu trong bộ nhớ phiên hiện tại (không dùng localStorage / sessionStorage)
const tempEntriesMap = ref(new Map());
const nowTick = ref(Date.now());

const timer = setInterval(() => {
  nowTick.value = Date.now();
  for (const [key, item] of tempEntriesMap.value.entries()) {
    if (Date.now() > item.expiresAt) {
      tempEntriesMap.value.delete(key);
    }
  }
}, 5000);

export function useSessionTempStore(defaultTtlMs = 10 * 60 * 1000) {
  onBeforeUnmount(() => {
    clearInterval(timer);
  });

 function setTempItem(id, payload, ttlMs = defaultTtlMs) {
  const now = Date.now();
  const nextMap = new Map(tempEntriesMap.value);
  nextMap.set(id, {
    id: payload.id || id,
    url: payload.url || '',
    rawHtml: payload.rawHtml || '',
    fetchedAt: now,
    expiresAt: now + ttlMs,
    status: payload.status || 'ready',
    errorMessage: payload.errorMessage || '',
  });
  tempEntriesMap.value = nextMap;
}

  function getTempItem(id) {
    const item = tempEntriesMap.value.get(id);
    if (!item) return null;
    if (Date.now() > item.expiresAt) {
      removeTempItem(id);
      return null;
    }
    return item;
  }

  function removeTempItem(id) {
    const nextMap = new Map(tempEntriesMap.value);
    nextMap.delete(id);
    tempEntriesMap.value = nextMap;
  }

  function clearAllTempItems() {
    tempEntriesMap.value = new Map();
  }

  return {
    tempEntriesMap,
    nowTick,
    setTempItem,
    getTempItem,
    removeTempItem,
    clearAllTempItems,
  };
}
import { reactive } from 'vue';

// Trạng thái PageSpeed dùng chung cho cả trang (module-level), nên chuyển tab
// hay chuyển qua lại giữa nhiều URL không gọi lại Google.
// Hàng đợi chỉ chạy 1 URL một lúc (mỗi URL = 2 lượt gọi mobile + desktop),
// tránh dồn dập làm chạm giới hạn theo 100 giây của Google.

const MAX_CONCURRENT = 1;

export const pagespeedState = reactive({
  // url -> { status: 'queued' | 'loading' | 'done' | 'error', data, error }
  byUrl: {},
  keyConfigured: null,
});

const queue = [];
let running = 0;

function pump() {
  while (running < MAX_CONCURRENT && queue.length) {
    const job = queue.shift();
    running += 1;
    job()
      .catch(() => {})
      .finally(() => {
        running -= 1;
        pump();
      });
  }
}

export function requestPageSpeed(url, { force = false } = {}) {
  if (!url) return;
  const current = pagespeedState.byUrl[url];
  if (!force && current && current.status !== 'error') return;
  if (current && (current.status === 'queued' || current.status === 'loading')) return;

  pagespeedState.byUrl[url] = { status: 'queued', data: current?.data || null, error: '' };

  queue.push(async () => {
    pagespeedState.byUrl[url] = { ...pagespeedState.byUrl[url], status: 'loading' };
    try {
      const params = new URLSearchParams({ url });
      if (force) {
        params.set('fresh', '1');
        params.set('t', String(Date.now())); // tránh trúng cache CDN khi bấm Chạy lại
      }
      const res = await fetch(`/api/pagespeed?${params.toString()}`);
      let json = null;
      try {
        json = await res.json();
      } catch {
        throw new Error(`Server trả về lỗi HTTP ${res.status}`);
      }
      if (typeof json?.keyConfigured === 'boolean') {
        pagespeedState.keyConfigured = json.keyConfigured;
      }
      if (!res.ok || !json.ok) {
        throw new Error(json.error || 'Lỗi lấy điểm PageSpeed');
      }
      pagespeedState.byUrl[url] = { status: 'done', data: json, error: '' };
    } catch (err) {
      pagespeedState.byUrl[url] = { status: 'error', data: null, error: err.message };
    }
  });
  pump();
}

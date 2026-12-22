// 윙즈 사이트 ↔ WINGS Research 확장 다리 (window.postMessage)
// 사이트→확장: {source:'wings-app', type:'yt-ping' | 'yt-fetch' | 'yt-close', videoId}
// 확장→사이트: {source:'wings-research', type:'yt-hello' | 'yt-progress' | 'yt-result' | 'yt-error', videoId, ...}
(() => {
  const post = (data, transfer) => window.postMessage({ source: "wings-research", ...data }, window.location.origin, transfer || []);
  let port = null;
  let job = null;

  function connect() {
    if (port) return port;
    port = chrome.runtime.connect({ name: "wings-yt-fetch" });
    port.onDisconnect.addListener(() => {
      port = null;
      if (job) post({ type: "yt-error", videoId: job.videoId, error: "확장 프로그램 연결이 끊겼어요" });
      job = null;
    });
    port.onMessage.addListener((m) => {
      if (!job || m.videoId !== job.videoId) return;
      if (m.type === "start") {
        Object.assign(job, { total: m.total, got: 0, width: m.width, height: m.height, video: new Uint8Array(m.videoSize), audio: new Uint8Array(m.audioSize) });
      } else if (m.type === "chunk") {
        const bin = atob(m.b64);
        const out = job[m.part];
        for (let i = 0; i < bin.length; i++) out[m.at + i] = bin.charCodeAt(i);
        job.got += bin.length;
        post({ type: "yt-progress", videoId: job.videoId, progress: job.got / job.total });
      } else if (m.type === "done") {
        const { videoId, video, audio, width, height } = job;
        job = null;
        post({ type: "yt-result", videoId, width, height, video: video.buffer, audio: audio.length ? audio.buffer : null }, audio.length ? [video.buffer, audio.buffer] : [video.buffer]);
      } else if (m.type === "error") {
        job = null;
        post({ type: "yt-error", videoId: m.videoId, error: m.error });
      }
    });
    return port;
  }

  window.addEventListener("message", (event) => {
    if (event.source !== window || event.origin !== window.location.origin) return;
    const data = event.data;
    if (data?.source !== "wings-app") return;
    if (data.type === "yt-ping") {
      // 확장을 새로 고친 뒤 남아 있는 옛 스크립트는 대답하지 않는다
      if (chrome.runtime?.id) post({ type: "yt-hello", version: chrome.runtime.getManifest().version });
    } else if (data.type === "yt-fetch") {
      job = { videoId: data.videoId };
      try {
        connect().postMessage({ type: "fetch", videoId: data.videoId });
      } catch (e) {
        job = null;
        post({ type: "yt-error", videoId: data.videoId, error: String(e?.message || e) });
      }
    } else if (data.type === "yt-close") {
      job = null;
      port?.disconnect();
      port = null;
    }
  });
})();

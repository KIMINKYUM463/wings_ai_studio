/* 윙즈 사이트에서 부탁한 유튜브 영상을 이 PC 의 인터넷으로 받아 돌려준다.
 * 고화질은 영상과 소리가 따로라 둘 다 받고, 합치기는 윙즈 서버가 한다.
 * 연결: content-scripts/wings-site-bridge.js 의 포트 "wings-yt-fetch" */
(() => {
  const SITE = /^https:\/\/(www\.)?wingsaistudio\.com$|^http:\/\/localhost:3000$/;
  const CHUNK = 4 * 1024 * 1024;
  const MAX_BYTES = 400 * 1024 * 1024;
  const MAX_SHORT_SIDE = 1080;
  const CLIENTS = [
    { clientName: "ANDROID", clientVersion: "20.10.38", androidSdkVersion: 30 },
    { clientName: "IOS", clientVersion: "20.10.4", deviceMake: "Apple", deviceModel: "iPhone16,2", osName: "iPhone", osVersion: "18.3.2.22D82" },
    { clientName: "ANDROID_VR", clientVersion: "1.65.10", deviceMake: "Oculus", deviceModel: "Quest 3", androidSdkVersion: 32, osName: "Android", osVersion: "12L" },
  ];

  /** 유튜브 페이지 안에서 실행된다 (바깥 변수를 쓰면 안 됨). 로그인 정보는 보내지 않는다 */
  async function askPlayer(videoId, client) {
    try {
      const html = await (await fetch(`/watch?v=${videoId}`, { credentials: "omit" })).text();
      const visitor = html.match(/"visitorData":"([^"]+)"/)?.[1];
      const res = await fetch("/youtubei/v1/player?prettyPrint=false", {
        method: "POST",
        credentials: "omit",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          context: { client: { hl: "ko", gl: "KR", ...(visitor ? { visitorData: decodeURIComponent(visitor) } : {}), ...client } },
          videoId, contentCheckOk: true, racyCheckOk: true,
        }),
      });
      if (!res.ok) return { error: `player ${res.status}` };
      const j = await res.json();
      if (j.playabilityStatus?.status !== "OK") return { error: j.playabilityStatus?.reason || j.playabilityStatus?.status || "재생 불가" };
      const formats = (j.streamingData?.adaptiveFormats || []).map((f) => ({
        url: f.url, mime: f.mimeType, width: f.width, height: f.height, bitrate: f.bitrate, size: Number(f.contentLength) || 0,
        // 자동 더빙이 붙은 영상은 원래 목소리만 쓴다
        original: f.audioTrack ? !!f.audioTrack.audioIsDefault : true,
      }));
      return { formats };
    } catch (e) {
      return { error: String(e?.message || e) };
    }
  }

  const isMedia = (u) => {
    try {
      const x = new URL(u);
      return x.protocol === "https:" && x.hostname.endsWith(".googlevideo.com") && x.pathname === "/videoplayback";
    } catch { return false; }
  };

  function pick(formats) {
    const usable = formats.filter((f) => isMedia(f.url) && f.size > 0);
    const audio = usable.filter((f) => /^audio\/mp4/.test(f.mime) && f.original).sort((a, b) => b.bitrate - a.bitrate)[0];
    const short = (f) => Math.min(f.width, f.height);
    const video = usable
      .filter((f) => /^video\/mp4.*avc1/.test(f.mime) && short(f) <= MAX_SHORT_SIDE && f.size + (audio?.size || 0) <= MAX_BYTES)
      .sort((a, b) => short(b) - short(a) || b.bitrate - a.bitrate)[0];
    return video ? { video, audio } : null;
  }

  function toBase64(buf) {
    const bytes = new Uint8Array(buf);
    let s = "";
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s);
  }

  async function getRange(f, start, end) {
    let last;
    for (let i = 0; i < 3; i++) {
      try {
        const res = await fetch(`${f.url}&range=${start}-${end}`, { credentials: "omit", signal: AbortSignal.timeout(60_000) });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const buf = await res.arrayBuffer();
        if (buf.byteLength !== end - start + 1) throw new Error("받은 크기가 달라요");
        return buf;
      } catch (e) {
        last = e;
        if (/HTTP 403/.test(String(e))) break;
        await new Promise((r) => setTimeout(r, 1000 * (i + 1)));
      }
    }
    throw last;
  }

  async function openHelperTab() {
    // 소리가 나거나 화면이 바뀌지 않게, 글자만 있는 유튜브 주소를 뒤에서 연다
    const tab = await chrome.tabs.create({ url: "https://www.youtube.com/robots.txt", active: false });
    for (let i = 0; i < 60; i++) {
      if ((await chrome.tabs.get(tab.id)).status === "complete") return tab.id;
      await new Promise((r) => setTimeout(r, 250));
    }
    await chrome.tabs.remove(tab.id).catch(() => {});
    throw new Error("유튜브에 접속하지 못했어요");
  }

  chrome.runtime.onConnect.addListener((port) => {
    if (port.name !== "wings-yt-fetch") return;
    let origin = "";
    try { origin = new URL(port.sender?.url || "").origin; } catch { /* 아래에서 끊는다 */ }
    if (!SITE.test(origin)) return port.disconnect();

    let closed = false;
    let helper = null;
    const send = (m) => { if (!closed) port.postMessage(m); };
    const closeHelper = () => {
      helper?.then((id) => chrome.tabs.remove(id)).catch(() => {});
      helper = null;
    };
    port.onDisconnect.addListener(() => { closed = true; closeHelper(); });

    const run = async (videoId) => {
      helper ??= openHelperTab();
      const tabId = await helper;
      let error = "받을 수 있는 화질이 없어요";
      for (const client of CLIENTS) {
        if (closed) return;
        try {
          const [{ result }] = await chrome.scripting.executeScript({ target: { tabId }, func: askPlayer, args: [videoId, client] });
          if (!result?.formats) { error = result?.error || error; continue; }
          const got = pick(result.formats);
          if (!got) continue;
          const total = got.video.size + (got.audio?.size || 0);
          send({ type: "start", videoId, total, width: got.video.width, height: got.video.height, videoSize: got.video.size, audioSize: got.audio?.size || 0 });
          for (const part of ["video", "audio"]) {
            const f = got[part];
            for (let at = 0; f && at < f.size; at += CHUNK) {
              if (closed) return;
              const buf = await getRange(f, at, Math.min(at + CHUNK, f.size) - 1);
              send({ type: "chunk", videoId, part, at, b64: toBase64(buf) });
            }
          }
          send({ type: "done", videoId });
          return;
        } catch (e) {
          error = String(e?.message || e);
        }
      }
      throw new Error(error);
    };

    port.onMessage.addListener(async (msg) => {
      if (msg?.type !== "fetch" || !/^[\w-]{11}$/.test(msg.videoId || "")) return;
      try {
        await run(msg.videoId);
      } catch (e) {
        closeHelper();
        send({ type: "error", videoId: msg.videoId, error: String(e?.message || e) });
      }
    });
  });
})();

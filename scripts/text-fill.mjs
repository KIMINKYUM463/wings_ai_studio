/**
 * 글자 획만 찾아 주변 색으로 채운다 (GPU·별도 설치 없이 ffmpeg + node 만 사용).
 * 서버 본체가 멈추지 않게 lib/wings-shopping-v2/media/text-fill.ts 가 별도 프로세스로 실행한다.
 *
 * 사용: node scripts/text-fill.mjs job.json
 * job: { ffmpeg, input, output, start, duration, fps, width, height, rects: [{ x, y, w, h, startOffset?, endOffset? }] }  (원본 픽셀, 시각은 잘라 낸 영상 기준)
 * 진행률은 stdout 에 "PROGRESS <0~1>" 로 출력한다.
 */
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { pathToFileURL } from 'node:url';

const SAMPLE_EVERY = 2; // 글자는 2프레임마다 찾는다
const STAY = 5; // 이만큼 연속(샘플)으로 같은 자리에 있어야 글자로 본다 (움직이는 배경 무늬 제외)
const GROW = 4; // 테두리·그림자까지 덮도록 넓히는 폭 (반 해상도 픽셀)
const LUMA_T = 45;
const CHROMA_T = 28;
const RADIUS = 4;

/** 가로·세로 방향 최솟값(min=true)/최댓값 필터. 창 크기 2r+1 */
function slide(src, w, h, r, min) {
  const tmp = new Uint8Array(src.length);
  const out = new Uint8Array(src.length);
  const q = new Int32Array(Math.max(w, h) + 1);
  const line = (a, b, base, step, n) => {
    let head = 0, tail = 0;
    for (let i = 0; i < n + r; i++) {
      if (i < n) {
        const v = a[base + i * step];
        while (tail > head && (min ? a[base + q[tail - 1] * step] >= v : a[base + q[tail - 1] * step] <= v)) tail--;
        q[tail++] = i;
      }
      if (i >= r) {
        while (q[head] < i - 2 * r) head++;
        b[base + (i - r) * step] = a[base + q[head] * step];
      }
    }
  };
  for (let y = 0; y < h; y++) line(src, tmp, y * w, 1, w);
  for (let x = 0; x < w; x++) line(tmp, out, x, w, h);
  return out;
}

/** 주변보다 튀는 가는 획(밝은 획·어두운 획)을 1 로 표시해 out 에 더한다 */
export function markStrokes(plane, w, h, r, threshold, out) {
  const open = slide(slide(plane, w, h, r, true), w, h, r, false);
  const close = slide(slide(plane, w, h, r, false), w, h, r, true);
  for (let i = 0; i < out.length; i++) if (plane[i] - open[i] > threshold || close[i] - plane[i] > threshold) out[i] = 1;
}

/** STAY 개 연속으로 켜진 픽셀만 남긴다. 글자가 중간에 나타나거나 사라져도 그 앞뒤는 정확히 유지된다 */
export function keepSteady(masks, stay = STAY) {
  const n = masks.length;
  const len = masks[0]?.length ?? 0;
  const need = Math.min(stay, n);
  const out = masks.map(() => new Uint8Array(len));
  for (let p = 0; p < len; p++) {
    let run = 0;
    for (let t = 0; t <= n; t++) {
      if (t < n && masks[t][p]) { run++; continue; }
      if (run >= need) for (let k = t - run; k < t; k++) out[k][p] = 1;
      run = 0;
    }
  }
  return out;
}

/** mask 가 1 인 곳을 바깥에서 안쪽 순서로 주변 값의 가중 평균으로 채운다 (Telea 방식 단순화) */
export function fillMasked(img, w, h, mask, stride = w, offset = 0) {
  const dist = new Int32Array(w * h);
  const INF = 1 << 28;
  for (let i = 0; i < dist.length; i++) dist[i] = mask[i] ? INF : 0;
  const relax = (i, j, c) => { if (dist[j] + c < dist[i]) dist[i] = dist[j] + c; };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (!mask[i]) continue;
    if (x) relax(i, i - 1, 3);
    if (y) { relax(i, i - w, 3); if (x) relax(i, i - w - 1, 4); if (x < w - 1) relax(i, i - w + 1, 4); }
  }
  let max = 0;
  for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) {
    const i = y * w + x;
    if (!mask[i]) continue;
    if (x < w - 1) relax(i, i + 1, 3);
    if (y < h - 1) { relax(i, i + w, 3); if (x < w - 1) relax(i, i + w + 1, 4); if (x) relax(i, i + w - 1, 4); }
    if (dist[i] < INF && dist[i] > max) max = dist[i];
  }
  if (!max) return;
  const start = new Int32Array(max + 2);
  for (let i = 0; i < dist.length; i++) if (mask[i] && dist[i] < INF) start[dist[i] + 1]++;
  for (let d = 1; d < start.length; d++) start[d] += start[d - 1];
  const order = new Int32Array(start[max + 1]);
  for (let i = 0; i < dist.length; i++) if (mask[i] && dist[i] < INF) order[start[dist[i]]++] = i;
  const known = new Uint8Array(w * h);
  for (let i = 0; i < known.length; i++) known[i] = mask[i] ? 0 : 1;
  for (const i of order) {
    const x = i % w, y = (i - x) / w;
    // 가장자리에서 안쪽으로 향하는 방향: 이 방향의 픽셀을 더 믿는다
    const gx = dist[x < w - 1 ? i + 1 : i] - dist[x ? i - 1 : i];
    const gy = dist[y < h - 1 ? i + w : i] - dist[y ? i - w : i];
    const gl = Math.hypot(gx, gy) || 1;
    let sum = 0, weight = 0;
    for (let dy = -RADIUS; dy <= RADIUS; dy++) {
      const yy = y + dy;
      if (yy < 0 || yy >= h) continue;
      for (let dx = -RADIUS; dx <= RADIUS; dx++) {
        const xx = x + dx;
        const d2 = dx * dx + dy * dy;
        if (xx < 0 || xx >= w || !d2 || d2 > RADIUS * RADIUS) continue;
        const j = yy * w + xx;
        if (!known[j]) continue;
        const dir = Math.abs(dx * gx + dy * gy) / (gl * Math.sqrt(d2)) + 0.05;
        const k = dir / (d2 * (1 + Math.abs(dist[j] - dist[i]) / 3));
        sum += k * img[offset + yy * stride + xx];
        weight += k;
      }
    }
    if (weight) img[offset + y * stride + x] = Math.round(sum / weight);
    known[i] = 1;
  }

  // 위아래에서 채워 온 색이 가운데서 만나는 경계선을 없앤다: 안쪽일수록 넓게 평균을 낸다
  const iw = w + 1;
  const acc = new Float64Array(iw * (h + 1));
  for (let y = 0; y < h; y++) for (let x = 0, row = 0; x < w; x++) {
    row += img[offset + y * stride + x];
    acc[(y + 1) * iw + x + 1] = acc[y * iw + x + 1] + row;
  }
  for (const i of order) {
    const r = Math.round((dist[i] / 3) * 0.75);
    if (!r) continue;
    const x = i % w, y = (i - x) / w;
    const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1), y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
    img[offset + y * stride + x] = Math.round((acc[y1 * iw + x1] - acc[y0 * iw + x1] - acc[y1 * iw + x0] + acc[y0 * iw + x0]) / ((x1 - x0) * (y1 - y0)));
  }
}

async function* frames(ffmpeg, args, size) {
  const child = spawn(ffmpeg, ['-loglevel', 'error', ...args, '-f', 'rawvideo', '-'], { stdio: ['ignore', 'pipe', 'inherit'], windowsHide: true });
  const closed = once(child, 'close');
  let buf = Buffer.allocUnsafe(size);
  let have = 0;
  for await (const chunk of child.stdout) {
    let at = 0;
    while (at < chunk.length) {
      const n = Math.min(size - have, chunk.length - at);
      chunk.copy(buf, have, at, at + n);
      have += n;
      at += n;
      if (have === size) { yield buf; buf = Buffer.allocUnsafe(size); have = 0; }
    }
  }
  const [code] = await closed;
  if (code !== 0) throw new Error(`영상을 읽지 못했습니다 (ffmpeg ${code})`);
}

async function main(jobFile) {
  const job = JSON.parse(fs.readFileSync(jobFile, 'utf8'));
  const W = Math.floor(job.width / 2) * 2, H = Math.floor(job.height / 2) * 2;
  const hw = W / 2, hh = H / 2;
  const total = Math.max(1, Math.round(job.duration * job.fps));
  const input = ['-ss', String(job.start), '-t', String(job.duration), '-i', job.input, '-map', '0:v:0'];
  const base = `fps=${job.fps},crop=${W}:${H}:0:0`;
  const report = (f) => process.stdout.write(`PROGRESS ${Math.min(1, f).toFixed(3)}\n`);
  // 반 해상도 좌표로 바꾼다
  const rects = job.rects.map((r) => {
    const x = Math.max(0, Math.floor(r.x / 2)), y = Math.max(0, Math.floor(r.y / 2));
    const w = Math.min(hw, Math.ceil((r.x + r.w) / 2)) - x, h = Math.min(hh, Math.ceil((r.y + r.h) / 2)) - y;
    return { x, y, w, h, from: r.startOffset ?? 0, to: r.endOffset ?? Infinity, r: Math.round(Math.min(40, Math.max(6, h * 0.065))), masks: [] };
  }).filter((r) => r.w > 2 && r.h > 2);

  // 1) 작은 화면에서 글자 획을 찾는다
  const px = hw * hh;
  let n = 0;
  for await (const f of frames(job.ffmpeg, [...input, '-vf', `${base},select='not(mod(n\\,${SAMPLE_EVERY}))',scale=${hw}:${hh}:flags=area,format=yuv444p`, '-fps_mode', 'passthrough'], px * 3)) {
    const t = (n * SAMPLE_EVERY) / job.fps;
    for (const r of rects) {
      const m = new Uint8Array(r.w * r.h);
      if (t >= r.from - 0.07 && t <= r.to + 0.07) {
        const roi = new Uint8Array(r.w * r.h);
        for (let c = 0; c < 3; c++) {
          for (let y = 0; y < r.h; y++) roi.set(f.subarray(c * px + (r.y + y) * hw + r.x, c * px + (r.y + y) * hw + r.x + r.w), y * r.w);
          markStrokes(roi, r.w, r.h, r.r, c ? CHROMA_T : LUMA_T, m);
        }
      }
      r.masks.push(m);
    }
    n++;
    report(((n * SAMPLE_EVERY) / total) * 0.3);
  }
  if (!n) throw new Error('영상에서 화면을 읽지 못했습니다');
  for (const r of rects) {
    const steady = keepSteady(r.masks);
    const most = Math.max(...steady.map((m) => m.reduce((a, b) => a + b, 0)));
    // 글자가 있다는데 획을 하나도 못 찾으면(흐린 워터마크 등) 여백을 뺀 자리 전체를 채운다
    const whole = most < r.w * r.h * 0.004;
    const pad = Math.round(hh * 0.03);
    r.masks = steady.map((m, k) => {
      if (!whole) return slide(m, r.w, r.h, GROW, false);
      const t = (k * SAMPLE_EVERY) / job.fps;
      if (t < r.from - 0.07 || t > r.to + 0.07) return m;
      const top = r.h > pad * 2.5 ? pad : 0;
      for (let y = top; y < r.h - top; y++) m.fill(1, y * r.w, (y + 1) * r.w);
      return m;
    });
  }

  // 2) 찾은 자리만 채우고 다시 만든다
  const enc = spawn(job.ffmpeg, ['-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'yuv420p', '-s', `${W}x${H}`, '-r', String(job.fps), '-i', '-',
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '16', '-pix_fmt', 'yuv420p', job.output], { stdio: ['pipe', 'ignore', 'inherit'], windowsHide: true });
  const encoded = once(enc, 'close');
  enc.stdin.on('error', () => undefined); // 실패 이유는 아래 종료 코드로 알린다
  let i = 0;
  for await (const f of frames(job.ffmpeg, [...input, '-vf', `${base},format=yuv420p`], W * H * 1.5)) {
    const k = Math.min(n - 1, Math.floor(i / SAMPLE_EVERY));
    for (const r of rects) {
      // 앞뒤 샘플까지 합쳐 글자가 나타나고 사라지는 순간도 덮는다
      const m = new Uint8Array(r.w * r.h);
      let any = false;
      for (const s of [k - 1, k, k + 1]) {
        const a = r.masks[s];
        if (a) for (let p = 0; p < m.length; p++) if (a[p]) { m[p] = 1; any = true; }
      }
      if (!any) continue;
      const big = new Uint8Array(m.length * 4);
      for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) if (m[y * r.w + x]) {
        const o = y * 2 * r.w * 2 + x * 2;
        big[o] = big[o + 1] = big[o + r.w * 2] = big[o + r.w * 2 + 1] = 1;
      }
      fillMasked(f, r.w * 2, r.h * 2, big, W, r.y * 2 * W + r.x * 2);
      for (const plane of [W * H, W * H + px]) fillMasked(f, r.w, r.h, m, hw, plane + r.y * hw + r.x);
    }
    if (enc.exitCode != null) break;
    if (!enc.stdin.write(f)) await Promise.race([once(enc.stdin, 'drain'), encoded]);
    i++;
    if (i % 5 === 0) report(0.3 + (i / total) * 0.7);
  }
  enc.stdin.end();
  const [code] = await encoded;
  if (code !== 0) throw new Error(`영상을 저장하지 못했습니다 (ffmpeg ${code})`);
  report(1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv[2]).catch((e) => { console.error(e?.message ?? e); process.exit(1); });
}

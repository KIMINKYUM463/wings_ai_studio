"use client";

import { useEffect, useRef, useState } from "react";
import { formatViews, type KoreaGeo, type MapStay } from "@/lib/travel-shorts/stay-map";

/**
 * 숙소 지도 3D — 시도 모양을 입체 블록으로 세우고, 반응(누적 조회수)이 큰 지역일수록 높이 솟는다.
 * 마우스로 돌리고 기울일 수 있고, 지역을 누르면 그 지역이 더 솟아오른다.
 * 숙소마다 시·군 위치에 빛나는 점을 찍는다 (조회수가 클수록 큰 점, 고른 숙소는 주황).
 * three.js 는 지도를 열 때만 불러온다. WebGL 을 못 쓰면 onUnsupported 로 2D 지도로 돌아간다.
 */

type Stat = { count: number; views: number };

export function StayAtlas3D({
  geo,
  stats,
  province,
  onSelect,
  onHover,
  onUnsupported,
  stays,
  focusStay,
  onDot,
}: {
  geo: KoreaGeo;
  stays: MapStay[];
  focusStay: string;
  onDot: (s: MapStay) => void;
  stats: Map<string, Stat>;
  province: string;
  onSelect: (p: string) => void;
  onHover: (p: string) => void;
  onUnsupported: () => void;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const labelsRef = useRef<HTMLDivElement>(null);
  // three.js 쪽에서 매 프레임 읽는 최신 값
  const live = useRef({ stats, province, onSelect, onHover, stays, focusStay, onDot });
  live.current = { stats, province, onSelect, onHover, stays, focusStay, onDot };
  const [tip, setTip] = useState<{ name: string; sub: string; x: number; y: number } | null>(null);
  const [ready, setReady] = useState(false);
  const [labels, setLabels] = useState<string[]>([]);

  useEffect(() => {
    let disposed = false;
    let cleanup = () => {};
    void (async () => {
      const THREE = await import("three");
      const { SVGLoader } = await import("three/examples/jsm/loaders/SVGLoader.js");
      const { OrbitControls } = await import("three/examples/jsm/controls/OrbitControls.js");
      const host = wrap.current;
      if (disposed || !host) return;

      let renderer: import("three").WebGLRenderer;
      try {
        renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      } catch {
        onUnsupported();
        return;
      }
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      host.appendChild(renderer.domElement);
      renderer.domElement.style.display = "block";

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(32, 1, 1, 5000);
      camera.position.set(-110, 880, 760);

      // 조명: 하늘빛 + 왼쪽 위 해 (그림자)
      scene.add(new THREE.HemisphereLight(0xffffff, 0xcfe3e6, 1.6));
      const sun = new THREE.DirectionalLight(0xffffff, 2.2);
      sun.position.set(-300, 700, 300);
      sun.castShadow = true;
      sun.shadow.mapSize.set(2048, 2048);
      Object.assign(sun.shadow.camera, { left: -420, right: 420, top: 420, bottom: -420, near: 10, far: 2000 });
      sun.shadow.radius = 6;
      scene.add(sun);

      // 바닥: 그림자만 받는 판
      const ground = new THREE.Mesh(
        new THREE.PlaneGeometry(3000, 3000),
        new THREE.ShadowMaterial({ opacity: 0.12 }),
      );
      ground.rotation.x = -Math.PI / 2;
      ground.receiveShadow = true;
      scene.add(ground);

      // 시도 블록: SVG 경로 → 깊이 1 로 뽑아낸 뒤 높이는 scale 로 조절 (필터 바뀌어도 다시 안 만듦)
      const loader = new SVGLoader();
      const cx = geo.w / 2;
      const cy = geo.h / 2;
      const map = new THREE.Group();
      map.rotation.x = -Math.PI / 2; // 종이(XY) 를 바닥에 눕힘, 뽑은 방향(Z) 이 위
      map.scale.y = -1; // SVG 는 y 가 아래로 늘어남
      map.position.set(-cx, 0, -cy);
      scene.add(map);

      type Block = { name: string; mesh: import("three").Mesh; mat: import("three").MeshStandardMaterial; h: number; lift: number };
      const blocks: Block[] = [];
      for (const [name, d] of Object.entries(geo.paths)) {
        const parsed = loader.parse(`<svg xmlns="http://www.w3.org/2000/svg"><path d="${d}"/></svg>`);
        const shapes = parsed.paths.flatMap((p) => SVGLoader.createShapes(p));
        const geom = new THREE.ExtrudeGeometry(shapes, {
          depth: 1,
          bevelEnabled: true,
          bevelThickness: 0.08,
          bevelSize: 0.6,
          bevelSegments: 2,
          curveSegments: 4,
        });
        const mat = new THREE.MeshStandardMaterial({ color: 0xe9eef0, roughness: 0.55, metalness: 0.05 });
        const mesh = new THREE.Mesh(geom, mat);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.userData.name = name;
        mesh.scale.z = 0.01;
        map.add(mesh);
        blocks.push({ name, mesh, mat, h: 0.01, lift: 0 });
      }

      // 숙소 점: 시·군 위치 (같은 시·군 숙소는 이름으로 정한 만큼 살짝 흩어 놓음)
      const blockOf = new Map(blocks.map((b) => [b.name, b]));
      const DOT_MAX = 600;
      const dotMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.55, roughness: 0.25 });
      const dots = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 14, 10), dotMat, DOT_MAX);
      dots.castShadow = true;
      dots.count = 0;
      // 점 개수·위치가 매 프레임 바뀌어 처음 잡힌 경계가 맞지 않음 → 화면 밖 판정으로 지워지지 않게
      dots.frustumCulled = false;
      scene.add(dots);
      let placed: MapStay[] = [];
      const jitter = (name: string) => {
        let h = 0;
        for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) | 0;
        const a = ((h >>> 0) % 360) * (Math.PI / 180);
        const r = 2 + (((h >>> 8) & 0xff) / 255) * 7;
        return [Math.cos(a) * r, Math.sin(a) * r] as const;
      };
      const dummy = new THREE.Object3D();
      const white = new THREE.Color(0xffffff);
      const amber = new THREE.Color(0xffa62b);

      const controls = new OrbitControls(camera, renderer.domElement);
      controls.target.set(0, 0, 10);
      controls.enableDamping = true;
      controls.dampingFactor = 0.08;
      controls.enablePan = false;
      controls.minDistance = 560;
      controls.maxDistance = 1500;
      controls.minPolarAngle = 0.15;
      controls.maxPolarAngle = 1.15;
      controls.autoRotate = !reduce;
      controls.autoRotateSpeed = 0.35;
      controls.addEventListener("start", () => (controls.autoRotate = false));

      // 크기 맞추기
      const resize = () => {
        const w = host.clientWidth;
        const h = host.clientHeight;
        renderer.setSize(w, h, false);
        renderer.domElement.style.width = `${w}px`;
        renderer.domElement.style.height = `${h}px`;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
      };
      const ro = new ResizeObserver(resize);
      ro.observe(host);
      resize();

      // 마우스로 지역 고르기 (끌어서 돌린 건 클릭으로 치지 않음)
      const ray = new THREE.Raycaster();
      const ndc = new THREE.Vector2();
      let hovered = "";
      let down: { x: number; y: number } | null = null;
      const hit = (e: PointerEvent) => {
        const r = renderer.domElement.getBoundingClientRect();
        ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
        ray.setFromCamera(ndc, camera);
        const name = ray.intersectObjects(blocks.map((b) => b.mesh))[0]?.object.userData.name as string | undefined;
        return name && live.current.stats.has(name) ? name : "";
      };
      const hitDot = (e: PointerEvent): MapStay | null => {
        const r = renderer.domElement.getBoundingClientRect();
        ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
        ray.setFromCamera(ndc, camera);
        const id = ray.intersectObject(dots)[0]?.instanceId;
        return id !== undefined ? placed[id] ?? null : null;
      };
      const onMove = (e: PointerEvent) => {
        const dot = hitDot(e);
        if (dot) {
          const r = renderer.domElement.getBoundingClientRect();
          setTip({ name: dot.name, sub: `${dot.region} · 조회 ${formatViews(dot.views)}`, x: e.clientX - r.left, y: e.clientY - r.top });
          renderer.domElement.style.cursor = "pointer";
          return;
        }
        setTip(null);
        const name = hit(e);
        if (name !== hovered) {
          hovered = name;
          live.current.onHover(name);
          renderer.domElement.style.cursor = name ? "pointer" : "grab";
        }
      };
      const onDown = (e: PointerEvent) => (down = { x: e.clientX, y: e.clientY });
      const onUp = (e: PointerEvent) => {
        if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 5) {
          const dot = hitDot(e);
          if (dot) {
            live.current.onDot(dot);
            down = null;
            return;
          }
          const name = hit(e);
          if (name) live.current.onSelect(name);
        }
        down = null;
      };
      const onLeave = () => {
        setTip(null);
        hovered = "";
        live.current.onHover("");
      };
      renderer.domElement.addEventListener("pointermove", onMove);
      renderer.domElement.addEventListener("pointerdown", onDown);
      renderer.domElement.addEventListener("pointerup", onUp);
      renderer.domElement.addEventListener("pointerleave", onLeave);

      // 숫자 표시: 시도 중심 꼭대기를 화면 좌표로 옮겨 HTML 로 띄움
      const provNames = Object.keys(geo.prov).filter((p) => geo.paths[p]);
      setLabels(provNames);
      const v = new THREE.Vector3();
      const low = new THREE.Color(0xd5ebee);
      const high = new THREE.Color(0x0a7c86);
      const sel = new THREE.Color(0x065a62);
      const empty = new THREE.Color(0xe9eef0);
      const hov = new THREE.Color(0x14a3ad);

      let raf = 0;
      const tick = () => {
        raf = requestAnimationFrame(tick);
        const { stats: st, province: chosen } = live.current;
        let maxViews = 1;
        st.forEach((s) => (maxViews = Math.max(maxViews, s.views)));
        for (const b of blocks) {
          const s = st.get(b.name);
          const heat = s ? Math.log10(Math.max(10, s.views)) / Math.log10(Math.max(10, maxViews)) : 0;
          const target = s ? 6 + 64 * Math.pow(heat, 2.2) : 3;
          const liftTarget = b.name === chosen ? 22 : 0;
          const k = reduce ? 1 : 0.12;
          b.h += (target - b.h) * k;
          b.lift += (liftTarget - b.lift) * k;
          b.mesh.scale.z = b.h;
          b.mesh.position.z = b.lift;
          const c = b.name === chosen ? sel : !s ? empty : b.name === hovered ? hov : low.clone().lerp(high, heat);
          b.mat.color.lerp(c, reduce ? 1 : 0.2);
          b.mat.emissive.set(b.name === chosen ? 0x02292d : 0x000000);
        }
        // 숙소 점
        const list = live.current.stays.filter((x) => x.g);
        placed = list.slice(0, DOT_MAX);
        let maxStay = 1;
        for (const x of placed) maxStay = Math.max(maxStay, x.views);
        placed.forEach((x, i) => {
          const b = blockOf.get(x.province);
          const [jx, jz] = jitter(x.name);
          const focus = x.name === live.current.focusStay;
          const size = (2.6 + 4.4 * Math.sqrt(x.views / maxStay)) * (focus ? 1.7 : 1);
          dummy.position.set(x.g![0] - cx + jx, (b?.h ?? 3) + (b?.lift ?? 0) + size + 0.5, x.g![1] - cy + jz);
          dummy.scale.setScalar(size);
          dummy.updateMatrix();
          dots.setMatrixAt(i, dummy.matrix);
          dots.setColorAt(i, focus ? amber : white);
        });
        dots.count = placed.length;
        dots.instanceMatrix.needsUpdate = true;
        if (dots.instanceColor) dots.instanceColor.needsUpdate = true;

        controls.update();
        renderer.render(scene, camera);

        // 라벨 위치
        const box = labelsRef.current;
        if (box) {
          const r = renderer.domElement.getBoundingClientRect();
          for (const el of Array.from(box.children) as HTMLElement[]) {
            const name = el.dataset.name!;
            const b = blocks.find((x) => x.name === name);
            const [px, py] = geo.prov[name];
            // 그룹 변환(눕히기·뒤집기·가운데 맞추기)을 거친 꼭대기 좌표
            v.set(px - cx, (b?.h ?? 0) + (b?.lift ?? 0) + 4, py - cy).project(camera);
            const visible = st.has(name) && v.z < 1;
            el.style.opacity = visible ? "1" : "0";
            el.style.transform = `translate(-50%, -100%) translate(${((v.x + 1) / 2) * r.width}px, ${((1 - v.y) / 2) * r.height}px)`;
          }
        }
      };
      tick();
      setReady(true);

      cleanup = () => {
        cancelAnimationFrame(raf);
        ro.disconnect();
        controls.dispose();
        renderer.domElement.removeEventListener("pointermove", onMove);
        renderer.domElement.removeEventListener("pointerdown", onDown);
        renderer.domElement.removeEventListener("pointerup", onUp);
        renderer.domElement.removeEventListener("pointerleave", onLeave);
        for (const b of blocks) {
          b.mesh.geometry.dispose();
          b.mat.dispose();
        }
        ground.geometry.dispose();
        dots.geometry.dispose();
        dotMat.dispose();
        renderer.dispose();
        renderer.domElement.remove();
      };
    })().catch(() => onUnsupported());
    return () => {
      disposed = true;
      cleanup();
    };
    // geo 는 한 번만 받는다. 나머지 값은 live ref 로 매 프레임 읽음
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [geo]);

  return (
    <div className="relative">
      <div ref={wrap} className="h-[440px] w-full overflow-hidden rounded-2xl sm:h-[480px]" />
      <div ref={labelsRef} className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
        {labels.map((name) => {
          const s = stats.get(name);
          const on = province === name;
          return (
            <div
              key={name}
              data-name={name}
              className="absolute left-0 top-0 transition-opacity duration-200"
              style={{ opacity: 0 }}
            >
              <span
                className={`flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-bold shadow-[0_4px_12px_-4px_rgba(14,16,22,0.35)] ${
                  on ? "bg-[#0e1016] text-white" : "bg-white/95 text-[#0e1016]"
                }`}
              >
                {name}
                <span className={on ? "text-[#7fd4da]" : "text-[#0a7c86]"}>{s?.count ?? 0}</span>
              </span>
            </div>
          );
        })}
      </div>
      {tip ? (
        <div
          className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-[calc(100%+12px)] whitespace-nowrap rounded-lg bg-[#0e1016] px-2.5 py-1.5 text-white shadow-lg"
          style={{ left: tip.x, top: tip.y }}
        >
          <p className="text-[12px] font-bold">{tip.name}</p>
          <p className="text-[11px] text-[#9fe7ec]">{tip.sub}</p>
        </div>
      ) : null}
      {!ready ? (
        <div className="absolute inset-0 grid place-items-center text-[13px] text-[#5c6170]">입체 지도를 세우는 중...</div>
      ) : (
        <p className="pointer-events-none absolute bottom-2 right-3 text-[11px] text-[#8a909c]">끌어서 돌리기 · 휠로 확대</p>
      )}
    </div>
  );
}

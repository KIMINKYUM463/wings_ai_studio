"use client";

import { useEffect, useRef, useState } from "react";
import { STAY_CONCEPTS, formatViews, stayConcept, type KoreaGeo, type MapStay, type StayConcept } from "@/lib/travel-shorts/stay-map";

/**
 * 숙소 지도 3D — 시도 모양을 입체 블록으로 세우고, 반응(누적 조회수)이 큰 지역일수록 높이 솟는다.
 * 마우스로 돌리고 기울일 수 있고, 지역을 누르면 그 지역이 더 솟아오른다.
 * 숙소마다 시·군 위치에 컨셉 아이콘(수영장·온천·텐트…)을 세운다. 겹치는 곳은 조회수가 큰 숙소부터 세우고
 * 나머지는 점으로 두었다가, 지역을 누르거나 확대하면 아이콘으로 바뀐다.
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
  size = "h-[440px] sm:h-[480px]",
}: {
  /** 지도 높이 */
  size?: string;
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
      const { buildStayIcons } = await import("./stay-icons-3d");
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

      // 숙소 점: 시·군 위치 (같은 시·군 숙소는 조회수 순으로 해바라기 씨처럼 펼침)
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
      // 컨셉 아이콘: 컨셉마다 한 번에 그림
      const iconMat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.6 });
      const everywhere = new THREE.Sphere(new THREE.Vector3(), 5000);
      dots.boundingSphere = everywhere;
      const icons = Object.entries(buildStayIcons()).map(([concept, geom]) => {
        const mesh = new THREE.InstancedMesh(geom, iconMat, DOT_MAX);
        mesh.castShadow = true;
        mesh.count = 0;
        mesh.frustumCulled = false;
        mesh.boundingSphere = everywhere;
        scene.add(mesh);
        return { concept: concept as StayConcept, mesh, stays: [] as MapStay[] };
      });
      const iconOf = new Map(icons.map((i) => [i.concept, i]));
      type Spot = { stay: MapStay; x: number; z: number; icon: (typeof icons)[number]; grow: number };
      let spots: Spot[] = [];
      let spotsFrom: MapStay[] | null = null;
      const layOut = (list: MapStay[]) => {
        const rows = list.filter((s) => s.g).sort((a, b) => b.views - a.views).slice(0, DOT_MAX);
        const total = new Map<string, number>();
        for (const s of rows) total.set(String(s.g), (total.get(String(s.g)) ?? 0) + 1);
        const used = new Map<string, number>();
        const before = new Map(spots.map((s) => [s.stay.name, s.grow]));
        return rows.map((stay): Spot => {
          const key = String(stay.g);
          const i = used.get(key) ?? 0;
          used.set(key, i + 1);
          const r = Math.min(9, 34 / Math.sqrt(total.get(key)!)) * Math.sqrt(i);
          return {
            stay,
            x: stay.g![0] - cx + Math.cos(i * 2.4) * r,
            z: stay.g![1] - cy + Math.sin(i * 2.4) * r,
            icon: iconOf.get(stayConcept(stay))!,
            grow: before.get(stay.name) ?? 0,
          };
        });
      };
      const dummy = new THREE.Object3D();
      dummy.rotation.order = "YXZ";

      const controls = new OrbitControls(camera, renderer.domElement);
      controls.target.set(0, 0, 10);
      controls.enableDamping = true;
      controls.dampingFactor = 0.08;
      // 휠을 누른 채(또는 오른쪽 버튼으로, 휴대폰은 두 손가락으로) 끌면 지도가 바닥을 따라 움직임
      controls.enablePan = true;
      controls.screenSpacePanning = false;
      controls.mouseButtons.MIDDLE = THREE.MOUSE.PAN;
      const stopAutoScroll = (e: MouseEvent) => e.button === 1 && e.preventDefault();
      renderer.domElement.addEventListener("mousedown", stopAutoScroll);
      controls.minDistance = 260;
      controls.maxDistance = 1500;
      controls.minPolarAngle = 0.15;
      controls.maxPolarAngle = 1.15;
      // 지역을 고르면 그 지역으로 다가감. 손으로 돌리기 시작하면 멈춤
      const HOME = { target: new THREE.Vector3(0, 0, 10), distance: camera.position.distanceTo(controls.target) };
      let flight: typeof HOME | null = null;
      let flownTo = "전체";
      const arm = new THREE.Vector3();
      controls.addEventListener("start", () => {
        flight = null;
      });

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
        const first = ray.intersectObjects([dots, ...icons.map((i) => i.mesh)], false)[0];
        if (first?.instanceId === undefined) return null;
        const from = first.object === dots ? placed : icons.find((i) => i.mesh === first.object)?.stays;
        return from?.[first.instanceId] ?? null;
      };
      const onMove = (e: PointerEvent) => {
        const dot = hitDot(e);
        if (dot) {
          const r = renderer.domElement.getBoundingClientRect();
          setTip({ name: dot.name, sub: `${STAY_CONCEPTS[stayConcept(dot)]} · ${dot.region} · 조회 ${formatViews(dot.views)}`, x: e.clientX - r.left, y: e.clientY - r.top });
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
      const onDown = (e: PointerEvent) => (down = e.button === 0 ? { x: e.clientX, y: e.clientY } : null);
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
          const target = s ? 4 + 14 * Math.pow(heat, 2.2) : 2;
          const liftTarget = b.name === chosen ? 7 : 0;
          const k = reduce ? 1 : 0.12;
          b.h += (target - b.h) * k;
          b.lift += (liftTarget - b.lift) * k;
          b.mesh.scale.z = b.h;
          b.mesh.position.z = b.lift;
          const c = b.name === chosen ? sel : !s ? empty : b.name === hovered ? hov : low.clone().lerp(high, heat);
          b.mat.color.lerp(c, reduce ? 1 : 0.2);
          b.mat.emissive.set(b.name === chosen ? 0x02292d : 0x000000);
        }
        if (chosen !== flownTo) {
          flownTo = chosen;
          // 그 지역 숙소들의 가운데로 (중앙값이라 울릉도 같은 먼 섬에 끌려가지 않음)
          const there = geo.prov[chosen] ? live.current.stays.filter((x) => x.g && x.province === chosen) : [];
          const middle = (i: 0 | 1) => {
            const at = there.map((x) => x.g![i]).sort((a, b) => a - b);
            return at[Math.floor(at.length / 2)]!;
          };
          flight = there.length ? { target: new THREE.Vector3(middle(0) - cx, 12, middle(1) - cy), distance: 430 } : HOME;
        }
        if (flight) {
          const k = reduce ? 1 : 0.07;
          arm.subVectors(camera.position, controls.target);
          const distance = arm.length() + (flight.distance - arm.length()) * k;
          controls.target.lerp(flight.target, k);
          camera.position.copy(controls.target).add(arm.setLength(distance));
          if (Math.abs(distance - flight.distance) < 1 && controls.target.distanceTo(flight.target) < 1) flight = null;
        }

        // 숙소 아이콘·점
        const { stays: list, focusStay: focused } = live.current;
        if (list !== spotsFrom) {
          spots = layOut(list);
          spotsFrom = list;
        }
        // 확대해도 화면에서 비슷한 크기로 보이게 거리에 맞춤
        const unit = camera.position.distanceTo(controls.target) * (geo.prov[chosen] ? 0.0165 : 0.0125);
        const maxStay = Math.max(1, spots[0]?.stay.views ?? 1);
        // 고른 숙소 → 고른 지역 → 조회수 순으로 자리를 잡음. 지역 이름표 자리는 비워 둠
        const rank = (s: Spot) => (s.stay.name === focused ? 0 : s.stay.province === chosen ? 1 : 2);
        const taken = Object.entries(geo.prov)
          .filter(([p]) => st.has(p))
          .map(([, [x, y]]) => ({ x: x - cx, z: y - cy }));
        const standing = new Set<Spot>();
        for (const s of [...spots].sort((p, q) => rank(p) - rank(q))) {
          // 지역을 고르면 그 지역만 아이콘으로 (이웃 지역은 점)
          if (rank(s) === 2 && geo.prov[chosen]) continue;
          if (s.stay.name !== focused && taken.some((t) => Math.hypot(t.x - s.x, t.z - s.z) < unit * 1.9)) continue;
          taken.push(s);
          standing.add(s);
        }
        placed = [];
        for (const icon of icons) icon.stays = [];
        const facing = controls.getAzimuthalAngle();
        for (const s of spots) {
          const b = blockOf.get(s.stay.province);
          const top = (b?.h ?? 3) + (b?.lift ?? 0);
          const focus = s.stay.name === focused;
          const weight = Math.sqrt(s.stay.views / maxStay);
          s.grow += ((standing.has(s) ? 1 : 0) - s.grow) * (reduce ? 1 : 0.15);
          if (s.grow > 0.05) {
            // 위에서 내려다보므로 앞면이 보이게 카메라 쪽으로 젖힘
            dummy.position.set(s.x, top + unit * 0.5, s.z);
            dummy.rotation.set(-0.5, facing, 0);
            dummy.scale.setScalar(unit * (0.9 + 0.35 * weight) * (focus ? 1.6 : 1) * s.grow);
            dummy.updateMatrix();
            s.icon.mesh.setMatrixAt(s.icon.stays.length, dummy.matrix);
            s.icon.stays.push(s.stay);
          } else {
            const size = unit * (0.17 + 0.2 * weight);
            dummy.position.set(s.x, top + size, s.z);
            dummy.rotation.set(0, 0, 0);
            dummy.scale.setScalar(size);
            dummy.updateMatrix();
            dots.setMatrixAt(placed.length, dummy.matrix);
            placed.push(s.stay);
          }
        }
        dots.count = placed.length;
        for (const icon of icons) {
          icon.mesh.count = icon.stays.length;
          icon.mesh.instanceMatrix.needsUpdate = true;
        }
        dots.instanceMatrix.needsUpdate = true;

        controls.update();
        // 지도가 화면 밖으로 사라지지 않게
        const { target } = controls;
        const x = THREE.MathUtils.clamp(target.x, -cx, cx);
        const z = THREE.MathUtils.clamp(target.z, -cy, cy);
        camera.position.x += x - target.x;
        camera.position.z += z - target.z;
        target.set(x, target.y, z);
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
        renderer.domElement.removeEventListener("mousedown", stopAutoScroll);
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
        for (const icon of icons) {
          icon.mesh.geometry.dispose();
          icon.mesh.dispose();
        }
        iconMat.dispose();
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
      <div ref={wrap} className={`w-full overflow-hidden rounded-2xl ${size}`} />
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
        <p className="pointer-events-none absolute bottom-2 right-3 text-[11px] text-[#8a909c]">끌면 돌리기, 휠로 확대, 휠 누르고 끌면 이동</p>
      )}
    </div>
  );
}

/** 숙소 지도에 세우는 컨셉별 입체 아이콘. 밑면 y=0, 폭 약 2, 앞면 +z. 색은 꼭짓점에 넣어 한 재질로 그림 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { StayConcept } from "@/lib/travel-shorts/stay-map";

type Geo = THREE.BufferGeometry;

const box = (w: number, h: number, d: number): Geo => new THREE.BoxGeometry(w, h, d);
const cyl = (top: number, bottom: number, h: number, seg = 16): Geo => new THREE.CylinderGeometry(top, bottom, h, seg);
const ball = (r: number): Geo => new THREE.IcosahedronGeometry(r, 1);
/** 네모 밑면 지붕 */
const roof = (w: number, h: number, d: number): Geo =>
  new THREE.ConeGeometry(Math.SQRT1_2, 1, 4).rotateY(Math.PI / 4).scale(w, h, d);

/** 색을 입히고 (x, y, z) 로 옮김. y 는 조각의 가운데 */
function part(geo: Geo, color: number, x = 0, y = 0, z = 0, turn: [number, number, number] = [0, 0, 0]): Geo {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.deleteAttribute("uv");
  g.rotateX(turn[0]).rotateY(turn[1]).rotateZ(turn[2]).translate(x, y, z);
  const c = new THREE.Color(color);
  const n = g.attributes.position!.count;
  g.setAttribute("color", new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [c.r, c.g, c.b]).flat(), 3));
  return g;
}

const tree = (x: number, z: number, s: number): Geo[] => [
  part(cyl(0.07 * s, 0.09 * s, 0.4 * s, 6), 0x8a5a33, x, 0.2 * s, z),
  part(new THREE.ConeGeometry(0.46 * s, 0.8 * s, 8), 0x1f9d55, x, 0.7 * s, z),
  part(new THREE.ConeGeometry(0.34 * s, 0.7 * s, 8), 0x35c26f, x, 1.15 * s, z),
];

const parasol = (x: number, z: number, color: number): Geo[] => [
  part(cyl(0.035, 0.035, 1.1, 6), 0xffffff, x, 0.6, z),
  part(new THREE.ConeGeometry(0.52, 0.34, 8), color, x, 1.2, z),
];

const PARTS: Record<StayConcept, () => Geo[]> = {
  pool: () => [
    part(box(2, 0.34, 1.4), 0xffffff, 0, 0.17, 0),
    part(box(1.7, 0.06, 1.1), 0x12b5f0, 0, 0.35, 0),
    part(box(0.6, 0.02, 0.06), 0xd6f6ff, -0.3, 0.39, 0.25),
    part(box(0.45, 0.02, 0.06), 0xd6f6ff, 0.2, 0.39, -0.1),
    part(new THREE.TorusGeometry(0.2, 0.08, 8, 14), 0xff5d8f, -0.35, 0.44, -0.12, [Math.PI / 2, 0, 0]),
    ...parasol(0.72, -0.45, 0xff8a1f),
  ],
  hotel: () => [
    part(box(1.05, 1.9, 0.8), 0xfff3dc, -0.1, 0.95, 0),
    part(box(1.2, 0.12, 0.95), 0xe0a030, -0.1, 1.95, 0),
    part(box(0.6, 0.95, 0.75), 0xf2d3a0, 0.7, 0.48, 0.02),
    ...[0.6, 0.95, 1.3, 1.65].flatMap((y) => [-0.42, -0.1, 0.22].map((x) => part(box(0.2, 0.22, 0.04), 0x1f7fc4, x, y, 0.41))),
    part(box(0.34, 0.34, 0.06), 0x8a4b22, -0.1, 0.17, 0.42),
    part(box(0.36, 0.18, 0.04), 0x1f7fc4, 0.72, 0.62, 0.41),
  ],
  villa: () => [
    part(box(1.35, 0.8, 1), 0xfff6e8, 0, 0.4, 0),
    part(roof(1.75, 0.75, 1.4), 0xf0563c, 0, 1.17, 0),
    part(box(0.2, 0.5, 0.2), 0xb5452f, 0.42, 1.3, -0.1),
    part(box(0.3, 0.5, 0.06), 0x8a4b22, 0, 0.25, 0.51),
    part(box(0.26, 0.26, 0.06), 0x39b3e6, -0.42, 0.46, 0.51),
    part(box(0.26, 0.26, 0.06), 0x39b3e6, 0.42, 0.46, 0.51),
  ],
  onsen: () => [
    part(cyl(0.95, 0.8, 0.6, 18), 0xb8733a, 0, 0.3, 0),
    part(cyl(0.98, 0.98, 0.1, 18), 0x7d4a22, 0, 0.5, 0),
    part(cyl(0.83, 0.83, 0.06, 18), 0x35c9c2, 0, 0.6, 0),
    ...[-0.45, 0, 0.45].flatMap((x, i) => [
      part(ball(0.2), 0xffffff, x, 0.85 + (i % 2) * 0.15, 0),
      part(ball(0.16), 0xffffff, x + 0.1, 1.15 + (i % 2) * 0.15, 0),
      part(ball(0.11), 0xffffff, x, 1.4 + (i % 2) * 0.15, 0),
    ]),
  ],
  tent: () => [
    part(roof(1.8, 1.4, 1.5), 0xff9a1f, -0.1, 0.7, 0),
    part(new THREE.ConeGeometry(0.34, 0.8, 3).scale(1, 1, 0.3), 0x5a2d0c, -0.1, 0.4, 0.56, [-0.45, 0, 0]),
    part(cyl(0.03, 0.03, 0.4, 6), 0x7d4a22, -0.1, 1.5, 0),
    part(box(0.3, 0.18, 0.03), 0xe5383b, 0.07, 1.62, 0),
    part(cyl(0.06, 0.06, 0.45, 6), 0x7d4a22, 0.8, 0.07, 0.55, [0, 0, Math.PI / 2]),
    part(new THREE.ConeGeometry(0.17, 0.42, 6), 0xff4d1f, 0.8, 0.32, 0.55),
  ],
  hanok: () => [
    part(box(1.9, 0.2, 1.25), 0xbfc4c9, 0, 0.1, 0),
    part(box(1.5, 0.65, 0.85), 0xfff3dc, 0, 0.5, 0),
    ...[-0.72, -0.24, 0.24, 0.72].map((x) => part(box(0.1, 0.65, 0.1), 0x8a4b22, x, 0.5, 0.43)),
    part(box(1.5, 0.08, 0.06), 0x8a4b22, 0, 0.5, 0.44),
    part(roof(2.3, 0.6, 1.7), 0x39424e, 0, 1.12, 0),
    part(box(1.1, 0.14, 0.16), 0x222831, 0, 1.36, 0),
    ...[-1, 1].map((s) => part(box(0.4, 0.1, 0.16), 0x222831, s * 0.68, 1.42, 0, [0, 0, s * 0.45])),
  ],
  ship: () => [
    part(
      new THREE.ExtrudeGeometry(
        new THREE.Shape([[-1.1, 0.65], [1.25, 0.75], [0.8, 0.1], [-0.8, 0.1]].map(([x, y]) => new THREE.Vector2(x, y))),
        { depth: 0.8, bevelEnabled: false },
      ),
      0x1b4f9c, 0, 0, -0.4,
    ),
    part(box(1.9, 0.08, 0.84), 0xe5383b, -0.02, 0.68, 0),
    part(box(1.3, 0.32, 0.6), 0xffffff, -0.1, 0.88, 0),
    part(box(0.85, 0.28, 0.5), 0xffffff, -0.15, 1.18, 0),
    ...[-0.55, -0.2, 0.15].map((x) => part(box(0.18, 0.14, 0.04), 0x1f7fc4, x, 0.9, 0.31)),
    part(cyl(0.15, 0.15, 0.45, 10), 0xff8a1f, -0.2, 1.52, 0),
  ],
  train: () => [
    part(box(2, 0.85, 0.75), 0x1a9b8e, 0, 0.65, 0),
    part(box(1.9, 0.12, 0.65), 0xf4f6f8, 0, 1.13, 0),
    part(box(2.02, 0.14, 0.77), 0xffc53d, 0, 0.4, 0),
    ...[-0.68, -0.23, 0.22, 0.67].map((x) => part(box(0.32, 0.32, 0.04), 0xd6f3ff, x, 0.78, 0.38)),
    ...[-0.65, -0.2, 0.25, 0.7].map((x) => part(cyl(0.17, 0.17, 0.1, 12), 0x2b313a, x, 0.17, 0.36, [Math.PI / 2, 0, 0])),
  ],
  forest: () => [
    ...tree(-0.62, -0.1, 1.15),
    ...tree(0.68, -0.25, 1),
    part(box(0.7, 0.5, 0.6), 0xc98748, 0.05, 0.25, 0.3),
    part(roof(0.95, 0.45, 0.85), 0x7d4a22, 0.05, 0.72, 0.3),
    part(box(0.18, 0.3, 0.04), 0x4a2a12, 0.05, 0.15, 0.61),
  ],
  sea: () => [
    part(cyl(1.05, 1.05, 0.16, 20), 0x1793e0, 0, 0.08, 0),
    part(cyl(0.72, 0.82, 0.2, 16), 0xffdf91, -0.12, 0.2, -0.05),
    part(cyl(0.06, 0.1, 0.65, 7), 0x9a6234, -0.28, 0.6, -0.1, [0, 0, -0.12]),
    part(cyl(0.05, 0.07, 0.6, 7), 0x9a6234, -0.2, 1.15, -0.1, [0, 0, -0.22]),
    ...[0, 1, 2, 3, 4, 5].map((i) =>
      part(new THREE.ConeGeometry(0.13, 0.8, 4).translate(0, 0.4, 0).rotateZ(-1.95).rotateY((i * Math.PI) / 3), 0x1fae5a, -0.13, 1.45, -0.1),
    ),
    part(new THREE.ConeGeometry(0.4, 0.26, 8), 0xff4d6d, 0.42, 0.85, 0.2),
    part(cyl(0.03, 0.03, 0.6, 6), 0xffffff, 0.42, 0.5, 0.2),
  ],
  trip: () => [
    part(box(1.5, 1.1, 0.55), 0xff6b5e, 0, 0.67, 0),
    ...[-0.45, 0.45].map((x) => part(box(0.14, 1.14, 0.6), 0xffffff, x, 0.67, 0)),
    part(new THREE.TorusGeometry(0.28, 0.06, 6, 12, Math.PI), 0x4a2a12, 0, 1.2, 0),
    ...[-0.5, 0.5].map((x) => part(ball(0.12), 0x2b313a, x, 0.08, 0.1)),
  ],
};

export function buildStayIcons(): Record<StayConcept, Geo> {
  return Object.fromEntries(
    Object.entries(PARTS).map(([concept, parts]) => {
      const pieces = [part(cyl(1.3, 1.3, 0.14, 28), 0xffffff, 0, -0.07, 0), ...parts()];
      const merged = mergeGeometries(pieces)!;
      pieces.forEach((g) => g.dispose());
      return [concept, merged];
    }),
  ) as Record<StayConcept, Geo>;
}

/** 목록에 쓰는 아이콘 그림. 지도와 같은 모양을 한 번만 그려 둠 */
let images: Record<StayConcept, string> | null = null;
export function stayIconImages(): Record<StayConcept, string> {
  if (images) return images;
  const size = 384;
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(size, size, false);
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0xcfe3e6, 2));
  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.position.set(-3, 5, 4);
  scene.add(sun);
  const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 50);
  camera.position.set(2.6, 3.2, 6);
  camera.lookAt(0, 0.75, 0);
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.6 });
  const drawn = Object.entries(buildStayIcons()).map(([concept, geometry]) => {
    const mesh = new THREE.Mesh(geometry, material);
    scene.add(mesh);
    renderer.render(scene, camera);
    scene.remove(mesh);
    geometry.dispose();
    return [concept, renderer.domElement.toDataURL("image/png")];
  });
  material.dispose();
  renderer.dispose();
  renderer.forceContextLoss();
  images = Object.fromEntries(drawn) as Record<StayConcept, string>;
  return images;
}

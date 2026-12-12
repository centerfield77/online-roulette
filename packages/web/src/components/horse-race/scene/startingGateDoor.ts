import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

// The hinge is the origin of each half-door. In the closed position the
// leaf extends towards the centre of its stall (+Z for the left hinge).
// Bake the colours and occlusion into a single mesh for each instanced leaf.
export function gateLeaf(side: number) {
  const pieces: THREE.BufferGeometry[] = [];
  const trim = "#b9bdb8", frame = "#737e80", dark = "#343a3c", seal = "#242929";

  const part = (geometry: THREE.BufferGeometry, color: string, x: number, y: number, z: number) => {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    if (g !== geometry) geometry.dispose();
    g.deleteAttribute("uv");
    g.translate(x, y, z * side);
    const base = new THREE.Color(color);
    const p = g.getAttribute("position");
    const colors = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const shade = 0.67 + 0.33 * THREE.MathUtils.smoothstep(p.getX(i), 0.05, 0.133);
      colors.set([base.r * shade, base.g * shade, base.b * shade], 3 * i);
    }
    g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    pieces.push(g);
  };
  function box(x: number, y: number, z: number, d: number, h: number, w: number, color: string, radius = 0) {
    const g = radius ? new RoundedBoxGeometry(d, h, w, 1, radius) : new THREE.BoxGeometry(d, h, w);
    part(g, color, x, y, z);
  }
  function fastener(y: number, z: number, radius: number, color: string) {
    part(new THREE.CylinderGeometry(radius, radius, 0.023, 8).rotateZ(Math.PI / 2), color, 0.16, y, z);
  }

  // Pressed steel surround, rubber edge and two hinge collars.
  for (const z of [0.085, 0.788]) box(0.089, 1.532, z, 0.105, 2.02, 0.065, trim, 0.018);
  box(0.067, 1.522, 0.826, 0.087, 2.10, 0.041, seal, 0.018);
  for (const y of [0.83, 2.18]) {
    box(0.051, y, 0.054, 0.122, 0.126, 0.152, frame, 0.016);
    part(new THREE.CylinderGeometry(0.053, 0.053, 0.195, 10), trim, 0, y, 0);
    fastener(y, 0.092, 0.022, dark);
  }
  for (const y of [0.563, 1.245, 1.582, 2.396, 2.515]) {
    box(0.09, y, 0.435, 0.114, 0.062, 0.699, trim, 0.014);
  }
  // Recessed kick pad, corrugated liner and a replaceable white crossbar.
  box(0.072, 0.906, 0.436, 0.067, 0.64, 0.65, dark, 0.033);
  for (let i = 0; i < 11; i++) box(0.11, 0.906, 0.153 + i * 0.056, 0.014, 0.57, 0.026, "#535c5e");
  box(0.095, 1.414, 0.435, 0.093, 0.275, 0.666, "#efeee8", 0.016);
  box(0.084, 2.461, 0.435, 0.117, 0.129, 0.64, frame);
  box(0.15, 2.459, 0.436, 0.016, 0.091, 0.356, seal);
  for (const z of [0.164, 0.706]) {
    fastener(2.463, z, 0.039, dark);
    fastener(0.56, z, 0.024, frame);
    for (const y of [1.285, 1.542]) fastener(y, z, 0.018, trim);
  }
  // The horse's face remains visible through the upper grille.
  for (let i = 0; i < 8; i++) box(0.084, 1.992, 0.162 + 0.078 * i, 0.021, 0.78, 0.016, frame);
  for (let i = 0; i < 5; i++) box(0.078, 1.727 + 0.133 * i, 0.435, 0.018, 0.012, 0.645, dark);
  const merged = mergeGeometries(pieces)!;
  pieces.forEach(g => g.dispose());
  return merged;
}

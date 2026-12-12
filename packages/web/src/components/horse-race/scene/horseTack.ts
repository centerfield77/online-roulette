import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { barrel, contour, drapedCloth, type headSurface, piping, sweptForm } from "./horseAnatomy";
import { NOISE3D_GLSL, noise3DUniform } from "./noise3d";
import { STIRRUP_TREAD } from "./jockeyPose";

type MeshFactory = (geometry: THREE.BufferGeometry, material: THREE.Material) => THREE.Mesh;
type Point = [x: number, y: number, z: number];
export const BIT_RING = { x: 0.533, y: -0.081, z: 0.124, radius: 0.027 } as const;
const REIN_ANCHOR: Point = [BIT_RING.x - BIT_RING.radius * Math.SQRT1_2, BIT_RING.y - BIT_RING.radius * Math.SQRT1_2, BIT_RING.z];
// The turnback is part of the removable reins, leaving a bare bit ring
// for the groom's lead when the jockey dismounts.
const STRAP_SEGMENTS = 12;
const turnback = Array.from({ length: 7 }, (_, i) => {
  const angle = Math.min(i, 5) * Math.PI / 5;
  return { x: i === 6 ? -0.028 : 0.009 * Math.sin(angle), z: i === 6 ? 0 : 0.009 * Math.cos(angle),
    nx: Math.sin(angle), nz: Math.cos(angle) };
});
const REIN_SEGMENTS = STRAP_SEGMENTS + turnback.length;
const reinProfile = Array.from({length: 8}, (_, j) => {
  const a = j * Math.PI / 4;
  const y = 0.009 * Math.cos(a), z = 0.0038 * Math.sin(a);
  return {y, z, normal: new THREE.Vector3(0, y / 0.009 ** 2, z / 0.0038 ** 2).normalize()};
});

/** Creases in worked leather follow the material through a stride. */
export function workedLeather(color: string, roughness: number) {
  const leather = new THREE.MeshStandardMaterial({ color, roughness });
  leather.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, noise3DUniform());
    shader.vertexShader = "varying vec3 vHide;\n" + shader.vertexShader.replace("#include <begin_vertex>",
      "#include <begin_vertex>\n vHide = position;");
    shader.fragmentShader = NOISE3D_GLSL + "varying vec3 vHide;\n" + shader.fragmentShader
      .replace("#include <color_fragment>", `
        #include <color_fragment>
        vec2 pores = noise3(vHide * 5.7).rg - 0.5;
        float wax = noise3(vHide * vec3(1.4, 2.1, 1.6)).r;
        float detail = 1.0 - smoothstep(0.001, 0.013, length(fwidth(vHide)));
        diffuseColor.rgb *= 0.61 + 0.78 * wax + 0.53 * pores.g;
      `).replace("#include <roughnessmap_fragment>", `
        #include <roughnessmap_fragment>
        roughnessFactor += 0.21 * (wax - 0.5) + 0.12 * pores.r - 0.036;
      `).replace("#include <normal_fragment_maps>", `
        #include <normal_fragment_maps>
        vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition);
        vec3 tx = cross(dy, normal), ty = cross(normal, dx);
        float det = dot(dx, tx);
        float h = (pores.r + 0.56 * pores.g) * 0.00057 * detail;
        normal = normalize(max(abs(det), 1e-12) * normal - sign(det) * (tx * dFdx(h) + ty * dFdy(h)));
      `);
  };
  return leather;
}

/** An oval in section, with a low rolled seam on the exposed face. */
type Face = ReturnType<typeof headSurface>;
function headband(face: Face, brow: boolean, inset: boolean) {
  const band = new THREE.TorusGeometry(1, 1, inset ? 6 : 8, brow ? 24 : 56);
  const p = band.getAttribute("position"), uv = band.getAttribute("uv");
  for (let i = 0; i < p.count; i++) {
    // The browband ends at the two cheek pieces. Only the cavesson
    // follows a full loop through the hollow under the jaw.
    const a = (uv.getX(i) * 2 - 1) * (brow ? 1.30 : Math.PI), b = uv.getY(i) * 2 * Math.PI;
    const edge = (inset ? 0.010 : 0.004) + (inset ? 0.002 : 0.005) * Math.cos(b);
    const half = (inset ? 0.006 : 0.016) * Math.sin(b);
    const x = (brow ? 0.06 + 0.05 * Math.cos(a) : 0.478 - 0.014 * Math.cos(a)) + half;
    const { y, z } = face.rim(x, a);
    p.setXYZ(i, x, y + edge * Math.cos(a), z + edge * Math.sin(a));
  }
  band.computeVertexNormals();
  return band;
}

export function fitBridle(head: THREE.Group, face: Face, mesh: MeshFactory, leather: THREE.Material, iron: THREE.Material, trim: THREE.Material) {
  for (const brow of [false, true]) {
    head.add(mesh(headband(face, brow, false), leather), mesh(headband(face, brow, true), trim));
  }
  for (const side of [-1, 1]) {
    // The throatlash leaves the brow keeper, lies behind the masseter and
    // clears the moving throat. Its return meets the opposite strap below.
    const throat: Point[] = [[0.075, 0.04], [0.038, 0.002], [0.022, -0.04], [0.021, -0.088], [0.047, -0.145]]
      .map(([x, y]) => [x, y, face.flank(x, y) + 0.005]);
    throat.push([0.093, -0.202, 0.139], [0.162, -0.233, 0.121], [0.198, -0.235, 0.081], [0.212, -0.232, -0.003]);
    head.add(mesh(sweptForm(throat.map(([x, y, z]) => [x, y, z * side, 0.009, 0.003]), 8), leather));
    const buckle = mesh(new THREE.TorusGeometry(0.011, 0.0022, 6, 16), iron);
    buckle.position.set(throat[2][0], throat[2][1], (throat[2][2] + 0.005) * side);
    buckle.rotation.x = -0.11 * side;
    buckle.scale.set(1.12, 1.51, 1);
    head.add(buckle);

    // The cheekpiece passes behind the eye, then follows the cheekbone to the bit.
    const cheek: Point[] = [[-0.037, 0.111], [-0.005, 0.088], [0.035, 0.067], [0.075, 0.04],
      [0.116, 0.016], [0.17, -0.005], [0.22, -0.018], [0.265, -0.024], [0.30, -0.028],
      [0.346, -0.035], [0.404, -0.041], [0.449, -0.047], [0.484, -0.054], [0.516, -0.062]]
      .map(([x, y]) => [x, y, face.flank(x, y) + (x > 0.479 ? 0.015 : 0.007)]);
    head.add(mesh(sweptForm(cheek.map(([x, y, z]) => [x, y, z * side, 0.013, 0.005]), 8), leather));
    // Slim piping follows the outer face, with a folded keeper at the bit.
    const inlay = cheek.slice(3);
    head.add(mesh(sweptForm(inlay.map(([x, y, z]) =>
      [x, y + 0.002, (z + 0.005) * side, 0.0038, 0.0016]), 5), trim));
    // The browband threads through a folded keeper at the temple. Raise
    // the outer skin and stud above both straps at the crossing.
    head.add(mesh(sweptForm(cheek.slice(2, 5).map(([x, y, z], i) =>
      [x, y, (z + (i === 1 ? 0.009 : 0.001)) * side, i === 1 ? 0.021 : 0.014, 0.007]), 10), leather));
    const stud = mesh(new THREE.SphereGeometry(0.009, 14, 8), iron);
    stud.position.set(cheek[3][0], cheek[3][1], (cheek[3][2] + 0.016) * side);
    stud.scale.z = 0.42;
    head.add(stud);
    const tab = mesh(new THREE.TorusGeometry(0.011, 0.0028, 5, 14), iron);
    tab.position.set(cheek[11][0], cheek[11][1], (cheek[11][2] + 0.008) * side);
    tab.scale.set(0.72, 1.34, 1);
    tab.rotation.z = -0.16;
    head.add(tab);
    const keeper = mesh(new THREE.TorusGeometry(0.016, 0.003, 7, 24), iron);
    keeper.position.set(cheek[7][0], cheek[7][1], (cheek[7][2] + 0.009) * side);
    keeper.rotation.z = -0.13;
    keeper.rotation.y = 0.39 * side;
    keeper.scale.set(1.34, 1, 1);
    head.add(keeper);
    const fastener = mesh(new THREE.SphereGeometry(0.006, 10, 6), iron);
    fastener.position.set(cheek[8][0], cheek[8][1], (cheek[8][2] + 0.007) * side);
    head.add(fastener);
    head.add(mesh(piping([0.245, 0.265, 0.285].map(x => {
      const y = -0.024 - 0.13 * (x - 0.265);
      return [x, y, (face.flank(x, y) + 0.017) * side];
    }), 0.0027, 5), iron));
    const ring = mesh(new THREE.TorusGeometry(BIT_RING.radius, 0.0047, 8, 32), iron);
    ring.position.set(BIT_RING.x, BIT_RING.y, BIT_RING.z * side);
    head.add(ring);
    // The bar passes through the corner of the mouth to the forward edge
    // of the ring. Wrap the rein around the lower, rear edge under tension.
    head.add(mesh(piping([[0.544, BIT_RING.y, 0.073 * side], [0.555, BIT_RING.y, 0.109 * side],
      [BIT_RING.x + BIT_RING.radius, BIT_RING.y, BIT_RING.z * side]], 0.0072, 8), iron));
  }
}

/** Cut one saddle pattern against the horse and number cloth. The left and
 * right fittings share it, and each horse owns the copies that get batched. */
function cutSaddle() {
  const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  const surface = [barrel(), drapedCloth(1), drapedCloth(-1).scale(1, 1, -1)]
    .map(geometry => new THREE.Mesh(geometry, material));
  const ray = new THREE.Raycaster();
  const hits: THREE.Intersection[] = [];
  const across = new THREE.Vector3(0, 0, -1);
  function width(x: number, y: number) {
    ray.ray.origin.set(x, y, 1);
    ray.ray.direction.copy(across);
    hits.length = 0;
    ray.intersectObjects(surface, false, hits);
    return hits.length ? hits[0].point.z : 0;
  }
  const seat = contour([
    [-0.404, 1.882, 1.85, 0.035], [-0.370, 1.896, 1.815, 0.144],
    [-0.302, 1.873, 1.794, 0.195], [-0.21, 1.85, 1.774, 0.199],
    [-0.046, 1.839, 1.766, 0.188], [0.106, 1.86, 1.777, 0.175],
    [0.22, 1.900, 1.791, 0.185], [0.29, 1.874, 1.8, 0.11],
  ], 24);
  // Raised welt around the cantle. Sample the seat itself so both sides
  // continue to agree with its rolled rear edge.
  const seatEdge: Point[] = [];
  const leather = seat.getAttribute("position");
  for (let i = 5; i < leather.count; i += 24) {
    seatEdge.push([leather.getX(i), leather.getY(i) + 0.002, leather.getZ(i) + 0.002]);
  }
  const welt = piping(seatEdge, 0.0053, 5);
  // On the inside the flap lies on the number cloth; ahead of the cloth it
  // drapes onto the shoulder. Its head is tucked beneath the saddle skirt.
  const flap = new THREE.PlaneGeometry(1, 1, 14, 10);
  const p = flap.getAttribute("position");
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) + 0.5, t = p.getY(i) + 0.5;
    const base = 1.604 + 0.039 * (2 * u - 1) ** 2 + 0.011 * u;
    const x = THREE.MathUtils.lerp(0.040 + 0.303 * u, -0.052 + 0.320 * u, t);
    const y = THREE.MathUtils.lerp(base, 1.851 + 0.014 * u, t);
    // Ease over the exposed edge of the cloth rather than reproducing its
    // abrupt step in a piece of leather which spans both surfaces.
    const mantle = Math.max(width(x, y), width(x - 0.022, y) - 0.004,
      width(x, y - 0.016) - 0.012);
    const z = Math.max(mantle + 0.005, (0.150 + 0.019 * Math.sin(Math.PI * u)) * t ** 2);
    p.setXYZ(i, x, y, z);
  }
  flap.computeVertexNormals();
  // The bound edge follows the cut of the skirt. Reuse the same sampled
  // edge for both sides so the thin leather reads edge-on in a pan.
  const rim: Point[] = [];
  const sample = (i: number) => rim.push([p.getX(i), p.getY(i), p.getZ(i) + 0.001]);
  for (let i = 1; i < 10; i++) sample(15 * i);
  for (let i = 0; i < 15; i++) sample(150 + i);
  for (let i = 9; i > 0; i--) sample(15 * i + 14);
  const binding = piping(rim, 0.0046, 5);

  const { x, y, z } = STIRRUP_TREAD;
  const pitch = 0.28, yaw = 0.035;
  const orientation = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, pitch, "YXZ"));
  const center = new THREE.Vector3(x, y, z);
  const fitting = (dx: number, dy: number, dz: number): Point =>
    new THREE.Vector3(dx, dy, dz).applyQuaternion(orientation).add(center).toArray() as Point;
  const hanger = fitting(0, 0.099, -0.011);
  const strap = new THREE.PlaneGeometry(1, 1, 2, 10);
  const ends = strap.getAttribute("position");
  for (let i = 0; i < ends.count; i++) {
    const u = ends.getX(i), t = 0.5 - ends.getY(i);
    const xx = THREE.MathUtils.lerp(0.164, hanger[0], t) + u * 0.029;
    const yy = THREE.MathUtils.lerp(1.887, hanger[1], t) + 0.012 * u;
    const zz = THREE.MathUtils.lerp(0.158, Math.abs(hanger[2]), t);
    ends.setXYZ(i, xx, yy, Math.max(zz, width(xx, yy) + 0.010));
  }
  strap.computeVertexNormals();

  const branches = piping([fitting(0, -0.004, -0.059), fitting(0, 0.011, -0.060),
    fitting(0, 0.056, -0.050), fitting(0, 0.094, -0.025), hanger,
    fitting(0, 0.089, 0.018), fitting(0, 0.056, 0.050), fitting(0, 0.011, 0.060),
    fitting(0, -0.004, 0.059)], 0.0058, 8);
  const tread = contour([
    [-0.026, -0.002, -0.008, 0.039], [-0.021, 0, -0.010, 0.058],
    [-0.015, 0, -0.010, 0.062], [0.016, 0, -0.010, 0.062],
    [0.022, 0, -0.008, 0.058], [0.026, -0.002, -0.006, 0.040],
  ], 16).applyQuaternion(orientation).translate(x, y, z);
  surface.forEach(piece => piece.geometry.dispose());
  material.dispose();
  return { seat, welt, flap, binding, strap, branches, tread };
}
let saddlePattern: ReturnType<typeof cutSaddle> | undefined;

function cutForSide(pattern: THREE.BufferGeometry, side: number) {
  const copy = pattern.clone();
  if (side < 0) {
    copy.scale(1, 1, -1);
    // Mirroring reverses winding. Restore the exposed side before batching.
    const index = copy.getIndex()!.array;
    for (let i = 0; i < index.length; i += 3) [index[i], index[i + 1]] = [index[i + 1], index[i]];
  }
  return copy;
}

export function fitSaddle(body: THREE.Group, mesh: MeshFactory, leather: THREE.Material, iron: THREE.Material) {
  const pattern = saddlePattern ??= cutSaddle();
  body.add(mesh(pattern.seat.clone(), leather));
  for (const side of [-1, 1]) {
    body.add(mesh(cutForSide(pattern.welt, side), leather), mesh(cutForSide(pattern.flap, side), leather),
      mesh(cutForSide(pattern.binding, side), leather), mesh(cutForSide(pattern.strap, side), leather),
      mesh(cutForSide(pattern.branches, side), iron), mesh(cutForSide(pattern.tread, side), iron));
  }
}

/** All the rigid pieces sharing a material and a joint can use one draw call.
 * Each input geometry belongs exclusively to its mesh. */
export function batchRigidMeshes(group: THREE.Object3D, preserve: Set<THREE.Object3D>) {
  const batches = new Map<THREE.Material, THREE.Mesh<THREE.BufferGeometry, THREE.Material>[]>();
  for (const child of group.children) {
    if (child instanceof THREE.Group || child instanceof THREE.Bone) batchRigidMeshes(child, preserve);
    if (!(child instanceof THREE.Mesh) || child instanceof THREE.SkinnedMesh ||
      preserve.has(child) || !child.visible || Array.isArray(child.material)) continue;
    const batch = batches.get(child.material) ?? [];
    batch.push(child);
    batches.set(child.material, batch);
  }
  for (const [material, batch] of batches) {
    if (batch.length < 2) continue;
    const geometry = mergeGeometries(batch.map(piece => {
      piece.updateMatrix();
      return piece.geometry.applyMatrix4(piece.matrix);
    }));
    if (!geometry) throw new Error("Incompatible racing tack geometry");
    const merged = new THREE.Mesh(geometry, material);
    merged.castShadow = batch.some(piece => piece.castShadow);
    merged.receiveShadow = true;
    for (const piece of batch) {
      group.remove(piece);
      piece.geometry.dispose();
    }
    group.add(merged);
  }
}

/** Each rein is a flat, rolled leather strap. Only the strap's vertices are
 * updated as the bit and the rider's hands move relative to the withers. */
export class Reins {
  readonly mesh: THREE.Mesh;
  private readonly bit = new THREE.Vector3();
  private readonly positions = new THREE.BufferAttribute(new Float32Array(2 * (REIN_SEGMENTS + 1) * reinProfile.length * 3), 3);

  constructor(material: THREE.Material) {
    const g = new THREE.BufferGeometry();
    this.positions.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute("position", this.positions);
    const normals: number[] = [], indices: number[] = [];
    const n = reinProfile.length;
    for (let side = 0; side < 2; side++) {
      for (let row = 0; row <= REIN_SEGMENTS; row++) {
        const start = (side * (REIN_SEGMENTS + 1) + row) * n;
        for (let j = 0; j < n; j++) {
          const a = start + j, b = start + (j + 1) % n;
          if (row < REIN_SEGMENTS) indices.push(a, b, a + n, b, b + n, a + n);
          const roll = turnback[row - STRAP_SEGMENTS - 1], normal = reinProfile[j].normal;
          if (roll) normals.push(roll.nx * normal.z * (2 * side - 1), normal.y, roll.nz * normal.z);
          else normals.push(...normal.toArray());
        }
      }
    }
    g.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
    g.setIndex(indices);
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.frustumCulled = false;
  }

  pose(neck: THREE.Group, head: THREE.Group, hands: readonly [THREE.Vector3, THREE.Vector3]) {
    neck.updateMatrix(); head.updateMatrix();
    for (let k = 0; k < 2; k++) {
      const side = k * 2 - 1;
      this.bit.set(REIN_ANCHOR[0], REIN_ANCHOR[1], REIN_ANCHOR[2] * side).applyMatrix4(head.matrix).applyMatrix4(neck.matrix);
      const hand = hands[k];
      const slack = THREE.MathUtils.lerp(0.064, 0.023, THREE.MathUtils.smoothstep(hand.distanceTo(this.bit), 1.14, 1.57));
      for (let row = 0; row <= REIN_SEGMENTS; row++) {
        const roll = turnback[row - STRAP_SEGMENTS - 1];
        const t = roll ? 1 : 0.978 * row / STRAP_SEGMENTS, sag = 4 * t * (1 - t);
        const x = THREE.MathUtils.lerp(hand.x, this.bit.x, t);
        const y = THREE.MathUtils.lerp(hand.y, this.bit.y, t) - slack * sag;
        // Both reins fan out at the thick base of the neck, then taper to the muzzle.
        const z = THREE.MathUtils.lerp(hand.z, this.bit.z, t) + 0.124 * sag * (1.5 - 1.45 * t) * side;
        const start = (k * (REIN_SEGMENTS + 1) + row) * reinProfile.length;
        for (let j = 0; j < reinProfile.length; j++) {
          const section = reinProfile[j];
          if (roll) {
            this.positions.setXYZ(start + j, x + roll.x + roll.nx * section.z * side, y + section.y, z + roll.z * side + roll.nz * section.z);
          } else {
            this.positions.setXYZ(start + j, x, y + section.y, z + section.z);
          }
        }
      }
    }
    this.positions.needsUpdate = true;
  }
}

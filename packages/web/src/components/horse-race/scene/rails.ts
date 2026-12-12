import * as THREE from "three";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { nearestCoursePoint } from "../../../utils/trackPath";
import { takeNode } from "./models";
import { createRailDetail } from "./railTextures";
import { BUMP_GLSL, COURSE_UNIFORMS_GLSL, type CourseUniforms } from "./surfaceCommon";

// 柵（ラチ）。Blender で作った 1 区間（長さ 3、支柱 1 本 + 手すり）を、コースに沿ってインスタンス描画で並べる。
// 白い塗装の汚れ・泥はね・擦り傷・凹凸は、柵用の 3D テクスチャ（railTextures.ts）をワールド座標で引く。
//   R: 汚れ・雨だれ  G: 泥はね  B: 擦り傷・小さな欠け  A: 表面の高さ

/** 柵用の 3D テクスチャ 1 周期のワールド単位 */
const DETAIL_SCALE = 3;
export const RAIL_POST_COLOR = new THREE.Color(0.022, 0.161, 0.086);

const RAIL_VERTEX = /* glsl */ `
  #include <begin_vertex>
  #ifdef USE_INSTANCING
    mat4 railModel = modelMatrix * instanceMatrix;
  #else
    mat4 railModel = modelMatrix;
  #endif
  vRailHeight = position.y;
  vRailAlong = position.x;
  vBeam = step(0.001, aTube.y);
  if (aTube.y != 0.0) {
    // Below one pixel a white tube otherwise breaks into a dotted line when
    // the camera pans. Conserve its contrast as the footprint is widened.
    vec4 mv = viewMatrix * railModel * vec4(position, 1.0);
    float depth = projectionMatrix[3][3] == 0.0 ? max(0.0, -mv.z) : 1.0;
    float pixel = 2.0 * depth / (uRailViewport * projectionMatrix[1][1]);
    float r = abs(aTube.y);
    float radius = clamp(0.52 * pixel, r, r + 0.095);
    if (aTube.y > 0.0) {
      transformed.yz += (position.yz - vec2(aTube.x, 0.0)) * (radius / r - 1.0);
    } else {
      // Keep the upright legible through a long-lens pan too.
      transformed.xz += objectNormal.xz * (radius - r);
    }
    vRailCoverage = r / radius;
  } else {
    vRailCoverage = 1.0;
  }
  vRailWorld = (railModel * vec4(transformed, 1.0)).xyz;
  vRailNormal = normalize(mat3(railModel) * objectNormal);
`;

const RAIL_COLOR = /* glsl */ `
  vec3 railCoord = vRailWorld / ${DETAIL_SCALE.toFixed(1)};
  vec4 railDetail = texture(uRailDetail, railCoord);
  // 泥はねは低い所ほど多く、馬場が渋るほど増える
  float railLow = 1.0 - smoothstep(0.08, 0.82, vRailHeight);
  float railMud = smoothstep(0.15, 0.5, railDetail.g) * (0.3 + 0.7 * railLow) * (0.6 + 0.8 * uWetness);
  float railGrime = smoothstep(0.12, 0.6, railDetail.r);
  float railScuff = smoothstep(0.3, 0.6, railDetail.b);
  float underside = 0.5 - 0.5 * normalize(vRailNormal).y;
  // Green uprights, white safety tubes. Let the undersides pick up some
  // green from below and shade the collars where each tube meets its post.
  float toClamp = min(abs(vRailAlong), abs(3.0 - vRailAlong));
  float joint = (1.0 - smoothstep(0.024, 0.12, toClamp)) * vBeam;
  float foot = (1.0 - smoothstep(0.0, 0.25, vRailHeight)) * (1.0 - vBeam);
  float moduleWear = fract(sin(dot(floor(vRailWorld.xz * 0.33), vec2(13.13, 53.7))) * 361.77);
  float wear = 0.83 + railDetail.b * 0.22 + 0.25 * moduleWear;
  // Faded green above the buried sleeve, where damp moss collects.
  float tarnish = smoothstep(0.11, 0.22, vRailHeight) * (1.0 - smoothstep(0.24, 0.44, vRailHeight));
  wear *= 1.0 - 0.36 * tarnish;
  vec3 paint = mix(uPostColor * wear, diffuseColor.rgb, vBeam);
  paint *= mix(vec3(1.0), uBeamTint, vBeam);
  float undersideRail = 1.0 - smoothstep(0.60, 0.74, vRailHeight);
  paint *= mix(vec3(1.0), vec3(0.63, 0.68, 0.61), undersideRail * vBeam);
  // The short return sleeve darkens at the seam. A rolled lip catches
  // daylight on its top edge, fading out before it is subpixel.
  float aa = 0.003 + 0.55 * fwidth(vRailHeight);
  float sleeve = (1.0 - smoothstep(0.126-aa, 0.126+aa, vRailHeight)) * (1.0-vBeam);
  float lip = 1.0 - smoothstep(0.003, 0.006+aa, abs(vRailHeight - 0.128));
  paint = mix(paint, vec3(0.052,0.09,0.078), sleeve * 0.86);
  paint += vec3(0.42) * lip * (1.0-smoothstep(0.01,0.05,aa));
  vec3 railColor = paint * (1.0 - (0.09 + underside * 0.14) * railGrime);
  railColor *= 1.0 - 0.34 * joint - 0.54 * foot;
  railColor *= mix(vec3(1.0), vec3(0.75, 0.81, 0.70), underside * underside);
  railColor = mix(railColor, vec3(0.22, 0.15, 0.09), clamp(railMud, 0.0, 0.9));
  // 擦れて塗装の下の灰色の地が見える
  railColor = mix(railColor, vec3(0.42, 0.42, 0.43), railScuff * 0.8);
  diffuseColor.rgb = railColor * (0.72 + 0.28 * vRailCoverage);
`;

const RAIL_ROUGHNESS = /* glsl */ `
  roughnessFactor = clamp(roughnessFactor + 0.15 * (1.0 - vBeam) + 0.12 * railGrime + 0.36 * railMud - 0.11 * uWetness, 0.20, 1.0);
`;

const RAIL_NORMAL = /* glsl */ `
  {
    // Keep defects at paint scale. Fade the resulting normal, not its
    // height, to avoid differentiating the screen-space footprint twice.
    float railFine = 1.0 - clamp(length(fwidth(railCoord)) * 40.0, 0.0, 1.0);
    vec3 n = normalize(vRailNormal) * faceDirection;
    vec3 railNormal = mix(n, bumpNormal(vRailWorld, n, railDetail.a * 0.004), railFine);
    normal = normalize((viewMatrix * vec4(railNormal, 0.0)).xyz);
  }
`;

const createRailPaintMaterial = (uniforms: CourseUniforms, detail: THREE.Data3DTexture, color: THREE.Color, inner: boolean) => {
  const material = new THREE.MeshStandardMaterial({ color, roughness: 0.4, metalness: 0.05 });
  const height = { value: 720 };
  const viewport = new THREE.Vector4();
  material.onBeforeRender = renderer => { height.value = Math.max(1, renderer.getCurrentViewport(viewport).w); };
  const varyings = /* glsl */ `
    varying vec3 vRailWorld;
    varying vec3 vRailNormal;
    varying float vRailHeight;
    varying float vRailCoverage;
    varying float vRailAlong;
    varying float vBeam;
  `;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms, {
      uBeamTint: { value: new THREE.Color(inner ? "#fffef6" : "#b3c9b6") },
      uPostColor: { value: RAIL_POST_COLOR }, uRailDetail: { value: detail }, uRailViewport: height,
    });
    shader.vertexShader =
      varyings + "attribute vec2 aTube;\nuniform float uRailViewport;\n" +
      shader.vertexShader.replace("#include <begin_vertex>", RAIL_VERTEX);
    shader.fragmentShader =
      varyings + "uniform sampler3D uRailDetail;\nuniform vec3 uPostColor;\nuniform vec3 uBeamTint;\n" +
      COURSE_UNIFORMS_GLSL +
      BUMP_GLSL +
      shader.fragmentShader
        .replace("#include <color_fragment>", "#include <color_fragment>\n" + RAIL_COLOR)
        .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\n" + RAIL_ROUGHNESS)
        .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\n" + RAIL_NORMAL);
  };
  return material;
};

/** The field side of each green upright is braced diagonally. Both types
 * of segment use local -Z for the side facing away from the horses. Leave
 * junctions open where an adjoining course would touch the foot. */
function railStays(inner: boolean) {
  const top = inner ? 0.64 : 0.83;
  const heel = inner ? -0.432 : 0;
  const toe = inner ? -1.23 : -0.84;
  const rise = top + 0.12, run = heel - toe;
  const local = new THREE.Matrix4().makeRotationX(Math.atan2(run, rise))
    .scale(new THREE.Vector3(0.058, Math.hypot(rise, run), 0.063))
    .setPosition(0, top - rise / 2, (heel + toe) / 2);
  const foot = new THREE.Vector3();
  return (matrices: THREE.Matrix4[]) => {
    const stays: THREE.Matrix4[] = [];
    for (const transform of matrices) {
      // The slivers used to close oblique rail ends do not need a second brace.
      if (transform.elements[0] ** 2 + transform.elements[2] ** 2 < 0.20) continue;
      foot.set(0, 0, toe).applyMatrix4(transform);
      if (nearestCoursePoint(foot.x, foot.z).clearance < 0.25) continue;
      stays.push(new THREE.Matrix4().multiplyMatrices(transform, local));
    }
    return stays;
  };
}

export interface RailLayout {
  inner: THREE.Matrix4[];
  outer: THREE.Matrix4[];
}

/**
 * glb の柵を並べる。ノードが欠けていたら例外にして、呼び出し側で手続き生成の柵のままにする。
 * glb の区間は「走路が +Z 側」で作ってあるので、走路が -Z 側にある内ラチは Y 軸まわりに半回転させて置く
 */
export const createModelRails = (gltf: GLTF, uniforms: CourseUniforms, layout: RailLayout) => {
  const group = new THREE.Group();
  const detail = createRailDetail();
  const disposables: Array<{ dispose: () => void }> = [detail];
  const box = new THREE.BoxGeometry();
  const stayPaint = new THREE.MeshStandardMaterial({ color: "#305843", roughness: 0.69, metalness: 0.14 });
  disposables.push(box, stayPaint);
  const sides = [
    { node: "InnerRailSegment", matrices: layout.inner },
    { node: "OuterRailSegment", matrices: layout.outer },
  ];
  for (const side of sides) {
    const segment = takeNode(gltf, side.node);
    if (!segment?.parts.length) throw new Error(`rails.glb: ${side.node} not found`);
    // A camera covering ten metres of home straight must not submit every
    // post on the far side of the oval, or draw their shadows again.
    const sectors = new Map<string, THREE.Matrix4[]>();
    for (const matrix of side.matrices) {
      const x = Math.floor(matrix.elements[12] / 195), z = Math.floor(matrix.elements[14] / 195);
      const key = `${x},${z}`;
      let sector = sectors.get(key);
      if (!sector) sectors.set(key, sector = []);
      sector.push(matrix);
    }
    const stays = railStays(side.node === "InnerRailSegment");
    for (const matrices of sectors.values()) {
      const supports = stays(matrices);
      if (!supports.length) continue;
      const mesh = new THREE.InstancedMesh(box, stayPaint, supports.length);
      supports.forEach((m, i) => mesh.setMatrixAt(i, m));
      mesh.receiveShadow = mesh.castShadow = true;
      mesh.computeBoundingSphere();
      group.add(mesh);
      disposables.push(mesh);
    }
    for (const part of segment.parts) {
      if (part.materialName === "RailWhite") {
        const positions = part.geometry.getAttribute("position");
        const tube = new THREE.Float32BufferAttribute(positions.count * 2, 2);
        const inner = side.node === "InnerRailSegment";
        for (let i = 0; i < positions.count; i++) {
          tube.setXY(i, 0, -0.041);
          const x = positions.getX(i), y = positions.getY(i), z = positions.getZ(i);
          // The plate is embedded in the sloping verge below track zero.
          if (y < 0.006) positions.setY(i, -0.13);
          if (Math.min(Math.abs(x), Math.abs(x - 3)) > 0.001) continue;
          // The bent uprights also have x=0 vertices near the tube. Only
          // vertices on the actual elliptical section belong to the beam.
          const top = inner ? 1.037 : 1.045;
          const r = Math.hypot((y - top) / (inner ? 0.063 : 0.055), z / (inner ? 0.057 : 0.055));
          if (Math.abs(r - 1) < 0.001) tube.setXY(i, top, inner ? 0.06 : 0.055);
          else if (!inner && Math.abs(Math.hypot(y - 0.55, z) - 0.034) < 0.0001) tube.setXY(i, 0.55, 0.034);
        }
        part.geometry.setAttribute("aTube", tube);
      } else if (part.materialName === "RailBase") {
        // The verge slopes down beyond the track. Let the mounting shoe
        // extend into it rather than leaving a visible gap below the plate.
        const position = part.geometry.getAttribute("position");
        for (let i = 0; i < position.count; i++) {
          const y = position.getY(i);
          if (y < 0.012) position.setY(i, y < 0 ? -0.24 : -0.044);
        }
      }
      const material =
        part.materialName === "RailWhite"
          ? createRailPaintMaterial(uniforms, detail.texture, part.color, side.node === "InnerRailSegment")
          : new THREE.MeshStandardMaterial({ color: "#3a3c40", roughness: 0.6, metalness: 0.3 });
      disposables.push(part.geometry, material);
      for (const matrices of sectors.values()) {
        const mesh = new THREE.InstancedMesh(part.geometry, material, matrices.length);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        matrices.forEach((matrix, i) => mesh.setMatrixAt(i, matrix));
        mesh.computeBoundingSphere();
        if (mesh.boundingSphere) mesh.boundingSphere.radius += 0.10;
        group.add(mesh);
        disposables.push(mesh);
      }
    }
  }
  return { group, dispose: () => disposables.forEach((d) => d.dispose()) };
};

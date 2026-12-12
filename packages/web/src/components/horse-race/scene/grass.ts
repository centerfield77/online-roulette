import * as THREE from "three";
import type { CoursePath } from "../../../utils/trackPath";
import type { GroundContact } from "./groundContact";
import { TurfContact } from "./turfContact";
import { createBladeAtlas } from "./courseRelief";
import { HOOF_MARKS_GLSL } from "./hoofMarks";
import { getNoise3D, NOISE3D_GLSL } from "./noise3d";
import { COURSE_UNIFORMS_GLSL, SKY_GLSL, SURFACE_GLSL, WET_REFLECTION_GLSL, WIND_GLSL, type CourseUniforms } from "./surfaceCommon";
import { MOWING_GLSL, TURF_COVER_GLSL } from "./turfCover";

const TURF_COLOR = /* glsl */ `
  vec2 xz = vTurfWorld.xz;
  vec2 track = vRaceCoord.xy;
  TurfCover cover = cutTurf(map, xz);
  vec2 lane = track + (cover.growth - 0.5) * vec2(1.8, 0.32);
  vec2 runs = noise3(vec3(lane * vec2(0.010, 0.20), 0.14 + lane.x * 0.0043)).rg;
  vec3 thatch = noise3(vec3(track * vec2(0.17, 0.45), 0.36 + dot(track, vec2(0.071, 0.18)))).rgb;
  vec3 swath = texture2D(map, lane * vec2(0.071, 0.132) + vec2(0.22, 0.37)).rgb;
  float grain = dot(swath, vec3(0.26, 0.59, 0.15));
  float grit = 2.3 * (thatch.g - 0.5) + 1.7 * (grain - 0.20);

  // Repeated traffic crushes the grass in narrow, broken lanes. Follow the
  // inside racing line, leaving the strip directly beneath the rail intact.
  float traffic = 1.0 - smoothstep(0.86 + 0.06 * (cover.patchiness.g - 0.5), 0.996, abs(vRaceCoord.z));
  float line = smoothstep(-6.0, 10.0, track.y);
  float wear = line * smoothstep(0.25, 0.66, 0.60 * runs.r + 0.40 * runs.g);
  float straw = smoothstep(0.48, 0.78, 0.50 * thatch.r + 0.30 * cover.patchiness.g + 0.20 * runs.r + 0.18 * grit);
  float torn = smoothstep(0.51, 0.84, thatch.r + grit * 0.24 + (0.5 - thatch.b) * 0.44) * wear;
  float closeDetail = 1.0 - smoothstep(0.085, 0.30, length(fwidth(track)));
  vec3 mark = hoofMarks(track + (runs - 0.5) * 0.18, 0.04 + 0.46 * wear, grit * 1.38);
  float divot = min(1.0, mark.x + mark.y * 0.42);

  vec3 base = cover.color * (1.0 + 0.77 * (grain - 0.20));
  base = mix(base, vec3(0.132, 0.093, 0.029), wear * (0.075 + 0.22 * cover.dry));
  base *= 1.0 + (runs.g - 0.5) * (0.11 + 0.21 * line) + 0.19 * (thatch.g - 0.5);
  // Grass surviving in the hoof lane lies along the direction of travel.
  // The exposed root layer catches more amber light than the uncut tips.
  float trampled = smoothstep(0.39, 0.72, 0.45 * runs.r + 0.35 * thatch.r + 0.2 * thatch.g) * wear;
  base *= mix(vec3(1.0), vec3(1.27, 1.045, 0.87), straw * 0.58 + torn * 0.42);
  base *= mix(vec3(1.0), vec3(1.04, 0.85, 0.79), trampled);
  base = mix(base, vec3(0.153, 0.085, 0.029) * (0.75 + thatch.g * 0.46), torn * (0.28 + 0.46 * straw));
  base = mix(base, vec3(0.047, 0.030, 0.012), divot * 0.83 * closeDetail);
  base += vec3(0.087, 0.058, 0.022) * mark.z * closeDetail;
  float moisture = uWetness * (0.65 + 0.35 * (1.0 - runs.r) + 0.18 * trampled);
  diffuseColor.rgb = wetTurf(mix(cover.color, base, traffic), moisture);
`;

export function createTurfMaterial(map: THREE.Texture, uniforms: CourseUniforms, stripePeriod: number) {
  const material = new THREE.MeshStandardMaterial({ map, roughness: 0.84 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms, { uNoise3D: { value: getNoise3D() }, uStripePeriod: { value: stripePeriod } });
    shader.vertexShader = "attribute vec4 raceCoord;\nvarying vec3 vRaceCoord;\nvarying vec3 vTurfWorld;\n" +
      shader.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
        // UV.y spans the actual ribbon width, including the narrower chute.
        vRaceCoord = vec3(raceCoord.xy, uv.y * 2.0 - 1.0);
        vTurfWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
    shader.fragmentShader = "varying vec3 vRaceCoord;\nvarying vec3 vTurfWorld;\n" +
      NOISE3D_GLSL + SURFACE_GLSL + HOOF_MARKS_GLSL + TURF_COVER_GLSL + shader.fragmentShader
        .replace("#include <map_fragment>", TURF_COLOR)
        .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
          float bladeHeight = cover.height + traffic * (-0.018 * torn - divot * 0.019 + mark.z * 0.006);
          vec3 n = normalize(cross(dFdx(vTurfWorld), dFdy(vTurfWorld)));
          vec3 turfNormal = normalize(mix(n, bumpNormal(vTurfWorld, n, bladeHeight), closeDetail));
          normal = normalize(mat3(viewMatrix) * turfNormal);`)
        .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
          roughnessFactor = mix(roughnessFactor, 0.49, moisture);`)
        .replace("#include <opaque_fragment>", `outgoingLight = wetReflection(outgoingLight, vTurfWorld, turfNormal, uWetness * 0.13);
          #include <opaque_fragment>`);
  };
  return material;
}

// ----- 芝の葉 -----
// A short, sampled strip follows the leader through bends, chutes and lap changes.
// Interpolate the same centreline and elevation used by the hoof and the ground mesh.
const TRACK_GLSL = /* glsl */ `
  uniform sampler2D uLeafShadow;
  uniform vec3 uContactTransform;
  uniform vec3 uTrackSamples[33];
  uniform vec2 uTrackTangent[33];
  uniform float uStripStart;
  uniform float uLapLength;
  uniform float uTurfEnd;
  vec3 trackToWorld(vec3 p) {
    float u = clamp((p.x - uStripStart) * 0.25, 0.0, 31.9999);
    int i = int(u);
    vec3 a = uTrackSamples[i];
    vec3 b = uTrackSamples[i + 1];
    // Interpolate both endpoints' tangents. Using the chord for a whole four
    // metres leaves bare wedges in bends and doubles up adjacent tufts.
    vec2 forward = normalize(mix(uTrackTangent[i], uTrackTangent[i + 1], fract(u)));
    return mix(a, b, fract(u)) + vec3(-forward.y * p.z, p.y, forward.x * p.z);
  }
`;
const BLADE_VERTEX = /* glsl */ `
  vec2 root = vec2(aBlade.x, sign(aBlade.y) * mix(uZone.x, uZone.y, abs(aBlade.y)));
  // 周期 uPeriod で並べた芝を、注視点に一番近い周期へ折り返す（芝自体は地面に対して動かない）
  root.x += uPeriod * floor((uCenter - root.x) / uPeriod + 0.5);
  float fromCenter = abs(root.x - uCenter) / (uPeriod * 0.5);
  // 帯の端へ向かって背を低くして、芝が生えている範囲の境目を見せない
  // Ease into the shorter under-rail cut over a metre of grass.
  float margin = 1.0 - smoothstep(0.855 + 0.064 * aBlade.w, 1.0, abs(aBlade.y));
  float coverage = margin * (1.0 - smoothstep(0.35, 1.0, fromCenter)) * (1.0 - step(uTurfEnd, root.x));
  vec3 anchor = trackToWorld(vec3(root.x, 0.0, root.y));
  // Carry changes in grass growth from the surface up through the leaves.
  vec3 patchGrowth = turfPatch(anchor.xz);
  float clump = smoothstep(0.22, 0.75, patchGrowth.g * 0.6 + patchGrowth.b * 0.4);
  float traffic = smoothstep(0.14, 0.74, aBlade.y) * (1.0 - smoothstep(0.84, 0.985, aBlade.y));
  float worn = traffic * (1.0 - clump);
  float occlusion = texture2D(uLeafShadow, anchor.xz * uContactTransform.z + uContactTransform.xy).r;
  float pressed = smoothstep(0.57, 0.94, occlusion);
  float height = (1.0 - 0.73 * pressed) * uBladeHeight * (0.53 + 0.63 * aBlade.z) * coverage * (0.77 + 0.54 * clump - 0.32 * worn);
  float angle = aBlade.w * 6.28318;
  vec2 axis = vec2(cos(angle), sin(angle));
  vec2 across = axis * position.x * uBladeWidth * (13.3 + 6.3 * aBlade.z) * smoothstep(0.0, 0.50, coverage);
  float t = position.y;
  // 濡れた葉は重くてあまりなびかない
  float wind = windStrength(anchor.xz) * (1.0 - 0.5 * uWetness);
  // 先端ほど風下へ倒し、倒れた分だけ背を縮める
  vec2 nap = vec2(-axis.y, axis.x) * (0.31 + 0.44 * fract(aBlade.z * 41.73));
  nap += 1.08 * (patchGrowth.gb - 0.5) + 0.4 * vec2(worn, 0.0);
  vec2 lean = (nap + uWindDir * (0.045 + 0.21 * wind) * uWindStrength) * t * height;
  vec3 transformed = anchor + vec3(across.x + lean.x, t * height * (1.0 - 0.16 * wind) - 0.005 * (1.0 - t), across.y + lean.y);
  vBladeWorld = transformed;
  float tuft = floor(fract(aBlade.w * 17.83) * 8.0);
  vBladeUv = (vec2(mod(tuft, 2.0), floor(tuft * 0.5)) + vec2(position.x + 0.5, t)) * vec2(0.5, 0.25);
  vec3 eye = normalize(cameraPosition - anchor);
  float transmitted = max(0.0, -dot(eye, uSunDir)) * (1.0 - uCloudCover);
  float light = mix(0.38, 1.48 + transmitted * 0.85, t) * (0.81 + 0.39 * fract(aBlade.z * 7.0));
  vBladeShade = (1.0 - 0.94 * occlusion) * mix(0.95, light, coverage) * mix(1.0, 0.74, uWetness) * mowingLight(anchor.xz)
    * (0.78 + dot(patchGrowth.rg, vec2(0.31, 0.13)) - 0.21 * worn);
  vBladeStraw = smoothstep(0.49, 0.78, patchGrowth.g) * 0.32 + 0.68 * worn;
  vBladeFold = dot(axis, eye.xz + uSunDir.xz) * t;
  // ゴール線は芝の上から白く塗ってある
  // 周回コースなので、ゴール線との距離は 1 周の長さで折り返して測る
  float fromFinish = abs(mod(root.x - uFinish.x + uLapLength * 0.5, uLapLength) - uLapLength * 0.5);
  vBladePaint = (1.0 - step(0.25, fromFinish)) * (1.0 - step(uFinish.y, abs(root.y)));
`;

export interface GrassFieldOptions {
  /** 葉の本数 */
  count: number;
  contact: GroundContact;
  /** x 方向の周期。この長さの帯を注視点の近くへ折り返して使う */
  period: number;
  /** 芝の面と葉で共有する刈り込みの縞の周期（m） */
  stripePeriod: number;
  /** ゴール線の x 座標と、ゴール線を引く走路の半幅（線の上の葉は白く塗る） */
  finishX: number;
  trackHalfWidth: number;
  bladeHeight: THREE.IUniform<number>;
  bladeWidth: number;
  color: THREE.ColorRepresentation;
}

/**
 * カメラの近くだけに生やす芝の葉。コース全長に生やすと本数が膨大になるので、
 * 一定の周期で並べた帯を頂点シェーダーで注視点の近くへ折り返す。
 */
export class GrassField {
  readonly mesh: THREE.Mesh;
  private readonly geometry = new THREE.InstancedBufferGeometry();
  private readonly material: THREE.MeshStandardMaterial;
  private readonly atlas = createBladeAtlas();
  private readonly shadow = new TurfContact();
  private readonly field = { x: 0, y: 0, z: 0, dirX: 1, dirZ: 0 };
  private readonly contact: GroundContact;
  private readonly center = { value: 0 };
  /** 葉を生やす |z| の範囲（内側, 外側） */
  private readonly zone = { value: new THREE.Vector2(0, 1) };

  private readonly samples = Array.from({length: 33}, () => new THREE.Vector3());
  private readonly tangents = Array.from({length: 33}, () => new THREE.Vector2());
  private readonly stripStart = {value: Infinity};
  private readonly turfEnd = {value: 1e8};
  private readonly lapLength = {value: 1667.1};
  private path?: CoursePath;

  constructor(uniforms: CourseUniforms, options: GrassFieldOptions) {
    this.contact = options.contact;
    // A randomly oriented tuft covers several centimetres of the sward.
    // Only its tips move with the wind, the roots stay fixed in world space.
    const shape = [-0.5, 0, 0, 0.5, 0, 0, -0.5, 1, 0, 0.5, 1, 0];
    this.geometry.setAttribute("position", new THREE.Float32BufferAttribute(shape, 3));
    this.geometry.setIndex([0, 1, 2, 1, 3, 2]);
    // x は周期内の位置、y は -1..1（符号で内外どちら側か、絶対値で zone 内の位置）
    const blades = new Float32Array(options.count * 4);
    // Re-entering the race or constructing a shorter mobile buffer keeps the
    // same plants in the same positions, independent of the race RNG.
    let seed = 1729;
    const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
    for (let i = 0; i < options.count; i += 1) {
      // Jitter a low-discrepancy sequence to keep gaps short even on mobile.
      // Bias density towards the inner rail where horses usually run.
      const along = (i * 0.754877666 + random() * 0.00084) % 1;
      const across = (i * 0.569840291 + random() * 0.0035) % 1;
      blades[i * 4] = along * options.period;
      blades[i * 4 + 1] = across * (2 + 1.21 * (1 - across)) - 1;
      blades[i * 4 + 2] = random();
      blades[i * 4 + 3] = random();
    }
    this.geometry.setAttribute("aBlade", new THREE.InstancedBufferAttribute(blades, 4));
    this.geometry.instanceCount = options.count;

    this.material = new THREE.MeshStandardMaterial({
      color: options.color,
      roughness: 0.8,
      alphaToCoverage: true,
      side: THREE.DoubleSide,
    });
    this.material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms, {
        uCenter: this.center,
        uBladeAtlas: { value: this.atlas },
        uLeafShadow: { value: this.shadow.texture },
        uContactTransform: { value: this.shadow.transform },
        uNoise3D: { value: getNoise3D() },
        uZone: this.zone,
        uPeriod: { value: options.period },
        uStripePeriod: { value: options.stripePeriod },
        uFinish: { value: new THREE.Vector2(options.finishX, options.trackHalfWidth) },
        uBladeHeight: options.bladeHeight,
        uBladeWidth: { value: options.bladeWidth },
        uTurfEnd: this.turfEnd, uTrackSamples: {value: this.samples}, uTrackTangent: {value: this.tangents}, uStripStart: this.stripStart, uLapLength: this.lapLength,
      });
      // Under MSAA a pixel centre can lie far outside a subpixel triangle.
      // Interpolate at a covered sample to avoid black/white pinpricks.
      const leafVaryings = `
        centroid varying float vBladeShade;
        centroid varying float vBladeFold;
        varying float vBladeStraw;
        centroid varying vec2 vBladeUv;
        centroid varying vec3 vBladeWorld;
        varying float vBladePaint;
      `;
      shader.vertexShader =
        leafVaryings + "attribute vec4 aBlade;\nuniform float uCenter;\nuniform vec2 uZone;\nuniform float uPeriod;\nuniform vec2 uFinish;\nuniform float uBladeHeight;\nuniform float uBladeWidth;\n" +
        // 頂点シェーダーでは風の関数だけ使う（SURFACE_GLSL の凹凸関数はフラグメント専用の dFdx を含む）
        COURSE_UNIFORMS_GLSL +
        NOISE3D_GLSL +
        WIND_GLSL +
        TRACK_GLSL +
        MOWING_GLSL +
        shader.vertexShader
          // 葉は細いので向きどおりに陰影をつけるとちらつく。地面と同じ上向きの法線で照らす
          .replace("#include <beginnormal_vertex>", "vec3 objectNormal = vec3(0.0, 1.0, 0.0);")
          .replace("#include <begin_vertex>", BLADE_VERTEX);
      shader.fragmentShader =
        "uniform sampler2D uBladeAtlas;\n" + leafVaryings + COURSE_UNIFORMS_GLSL + SKY_GLSL + WET_REFLECTION_GLSL +
        shader.fragmentShader
          .replace(
            "#include <color_fragment>",
            `#include <color_fragment>
              vec4 leaf = texture2D(uBladeAtlas, vBladeUv);
              // Filter the last few pixels before a whole tuft would collapse
              // to one texel. Coverage is used by MSAA, with a cutout fallback.
              float visible = 1.0 - smoothstep(0.039, 0.172, length(fwidth(vBladeUv)));
              if (leaf.a * visible < 0.27) discard;
              diffuseColor.a = smoothstep(0.22, 0.86, leaf.a * visible);
              vec3 fiber = leaf.rgb / leaf.a;
              vec3 pigment = mix(vec3(0.68, 1.11, 0.83), vec3(1.57, 1.25, 0.72), max(fiber.g, vBladeStraw));
              float curl = 0.38 * vBladeFold * (fiber.b - 0.5);
              float shade = vBladeShade * (0.46 + 0.94 * fiber.r + curl);
              diffuseColor.rgb = mix(diffuseColor.rgb * pigment, vec3(0.9), vBladePaint) * shade;`
          )
          // 裏面でも法線を反転させない（両面とも地面と同じ明るさにする）
          .replace("#include <normal_fragment_begin>", "#include <normal_fragment_begin>\n  normal = normalize(vNormal);")
          .replace("#include <opaque_fragment>", `if (uWetness > 0.0) {
              outgoingLight = wetReflection(outgoingLight, vBladeWorld, vec3(0.0, 1.0, 0.0), uWetness * 0.13);
            }
            #include <opaque_fragment>`);
    };

    this.mesh = new THREE.Mesh(this.geometry, this.material);
    // 位置は頂点シェーダーで決まるので、境界球による視錐台カリングは使えない
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
  }

  /** 芝を生やす帯の中心（コース上の位置 s） */
  setCenter(x: number, path: CoursePath, turfEnd: number) {
    this.center.value = x;
    const field = path.pointAt(x - 9, 0, this.field);
    this.shadow.update(this.contact, field.x, field.z);
    this.turfEnd.value = Math.min(1e8, turfEnd);
    const start = Math.floor((x - 60) / 4) * 4;
    if (this.path === path && this.stripStart.value === start) return;
    this.path = path;
    this.stripStart.value = start;
    this.lapLength.value = path.circumference;
    this.samples.forEach((sample, i) => {
      const p = path.pointAt(start + i * 4);
      sample.set(p.x, p.y, p.z);
      this.tangents[i].set(p.dirX, p.dirZ);
    });
  }

  /** 芝を生やす |z| の範囲 */
  setZone(inner: number, outer: number) {
    this.zone.value.set(inner, outer);
  }

  dispose() {
    this.shadow.texture.dispose();
    this.atlas.dispose();
    this.geometry.dispose();
    this.material.dispose();
  }
}

import * as THREE from "three";
import type { CoursePath } from "../../../utils/trackPath";
import { HOOF_MARKS_GLSL } from "./hoofMarks";
import { getNoise3D, NOISE3D_GLSL } from "./noise3d";
import { COURSE_UNIFORMS_GLSL, SKY_GLSL, SURFACE_GLSL, WET_REFLECTION_GLSL, WIND_GLSL, type CourseUniforms } from "./surfaceCommon";

// A common mowing direction and texture scale keep intersecting turf strips
// continuous. Wear uses lateral coordinates to follow the rails around turns.
const MOWING_GLSL = /* glsl */ `
  uniform float uStripePeriod;
  float mowingLight(vec2 xz) {
    // A mower leaves a slightly darker overlap at the join between passes.
    float band = sin((xz.x + 0.9 * sin(xz.y * 0.012)) * 6.283185 / uStripePeriod);
    float nap = 1.0 - 2.0 * smoothstep(-0.075, 0.075, band);
    float overlap = 1.0 - smoothstep(0.0, 0.06, abs(band));
    vec2 eye = normalize(cameraPosition.xz - xz + vec2(0.0001, 0.0));
    return 1.0 + nap * (0.082 + 0.061 * eye.x) - overlap * 0.035;
  }
`;

const TURF_COLOR = /* glsl */ `
  vec2 xz = vTurfWorld.xz;
  vec2 track = vRaceCoord.xy;
  vec3 fine = texture2D(map, mat2(0.8, 0.6, -0.6, 0.8) * xz / 1.38).rgb;
  vec3 coarse = texture2D(map, xz.yx * vec2(-0.44, 0.44) + vec2(2.13, 3.48)).rgb;
  vec2 patchiness = noise3(vec3(xz * 0.086, 0.32)).rg;
  vec2 runs = noise3(vec3(track * vec2(0.010, 0.20), 0.14)).rg;
  vec2 thatch = noise3(vec3(track * vec2(0.17, 0.45), 0.36)).rg;
  vec3 turf = mix(fine, coarse, 0.21 + patchiness.r * 0.19);
  float grain = dot(turf, vec3(0.26, 0.59, 0.15));
  float grit = 2.3 * (thatch.g - 0.5) + 1.7 * (grain - 0.17);

  // Repeated traffic crushes the grass in narrow, broken lanes. Follow the
  // inside racing line, leaving the strip directly beneath the rail intact.
  float line = smoothstep(-3.0, 11.0, track.y) * (1.0 - smoothstep(12.25, 13.48, track.y));
  float wear = line * smoothstep(0.25, 0.69, 0.65 * runs.r + 0.35 * runs.g);
  float straw = smoothstep(0.52, 0.81, 0.50 * thatch.r + 0.30 * patchiness.g + 0.20 * runs.r + 0.17 * grit);
  float torn = smoothstep(0.48, 0.9, thatch.r + grit * 0.22) * wear;
  float closeDetail = 1.0 - smoothstep(0.06, 0.24, length(fwidth(track)));
  vec3 mark = hoofMarks(track + (runs - 0.5) * 0.18, 0.026 + 0.27 * wear, grit * 1.38);
  float divot = min(1.0, mark.x + mark.y * 0.42);

  vec3 base = turf * vec3(0.64, 0.97, 0.97);
  base *= 0.68 + 0.27 * patchiness.r + 0.19 * patchiness.g + 0.18 * thatch.r;
  // Uneven growth and worn stretches remain visible beyond the distance
  // at which the individual blades and hoof marks become subpixel.
  vec2 growth = noise3(vec3(xz * 0.022, 0.58)).rg;
  float dry = smoothstep(0.38, 0.79, 0.64 * growth.r + 0.36 * patchiness.g);
  base *= mix(vec3(0.83, 0.93, 0.90), vec3(1.26, 1.11, 0.91), dry);
  base *= (0.82 + 0.34 * growth.g) * mowingLight(xz);
  base = mix(base, vec3(0.148, 0.114, 0.043), wear * (0.06 + 0.26 * dry));
  base *= 1.0 + (runs.g - 0.5) * (0.17 + 0.29 * line) + 0.15 * (thatch.g - 0.5);
  base = mix(base, base * vec3(1.56, 1.03, 0.91), straw * 0.62 + torn * 0.38);
  base = mix(base, vec3(0.16, 0.092, 0.034), torn * (0.19 + 0.50 * straw));
  base = mix(base, vec3(0.069, 0.043, 0.019), divot * 0.77 * closeDetail);
  base += vec3(0.061, 0.036, 0.012) * mark.z * closeDetail;
  diffuseColor.rgb = base * mix(vec3(1.0), vec3(0.59, 0.67, 0.62), uWetness);
`;

export function createTurfMaterial(map: THREE.Texture, uniforms: CourseUniforms, stripePeriod: number) {
  const material = new THREE.MeshStandardMaterial({ map, roughness: 0.84 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms, { uNoise3D: { value: getNoise3D() }, uStripePeriod: { value: stripePeriod } });
    shader.vertexShader = "attribute vec4 raceCoord;\nvarying vec4 vRaceCoord;\nvarying vec3 vTurfWorld;\n" +
      shader.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
        vRaceCoord = raceCoord;
        vTurfWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
    shader.fragmentShader = "varying vec4 vRaceCoord;\nvarying vec3 vTurfWorld;\n" +
      NOISE3D_GLSL + SURFACE_GLSL + HOOF_MARKS_GLSL + MOWING_GLSL + shader.fragmentShader
        .replace("#include <map_fragment>", TURF_COLOR)
        .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
          float bladeHeight = grain * 0.012 + 0.009 * thatch.g - 0.012 * torn - divot * 0.015 + mark.z * 0.004;
          vec3 n = normalize(cross(dFdx(vTurfWorld), dFdy(vTurfWorld)));
          vec3 turfNormal = normalize(mix(n, bumpNormal(vTurfWorld, n, bladeHeight), closeDetail));
          normal = normalize(mat3(viewMatrix) * turfNormal);`)
        .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
          roughnessFactor = mix(roughnessFactor, 0.54, uWetness);`)
        .replace("#include <opaque_fragment>", `outgoingLight = wetReflection(outgoingLight, vTurfWorld, turfNormal, uWetness * 0.13);
          #include <opaque_fragment>`);
  };
  return material;
}

// ----- 芝の葉 -----
// A short, sampled strip follows the leader through bends, chutes and lap changes.
// Interpolate the same centreline and elevation used by the hoof and the ground mesh.
const TRACK_GLSL = /* glsl */ `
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
  float coverage = (1.0 - smoothstep(0.35, 1.0, fromCenter)) * (1.0 - step(uTurfEnd, root.x));
  float height = uBladeHeight * (0.6 + 0.8 * aBlade.z) * coverage;
  float angle = aBlade.w * 6.28318;
  vec2 across = mat2(cos(angle), sin(angle), -sin(angle), cos(angle)) * position.xz
    * uBladeWidth * (0.78 + 0.40 * aBlade.z) * smoothstep(0.0, 0.50, coverage);
  float t = position.y;
  // 濡れた葉は重くてあまりなびかない
  float wind = windStrength(root) * (1.0 - 0.5 * uWetness);
  // 先端ほど風下へ倒し、倒れた分だけ背を縮める
  vec2 nap = vec2(-sin(angle), cos(angle)) * (0.12 + 0.28 * aBlade.z);
  vec2 lean = (nap + uWindDir * (0.15 + 0.55 * wind) * uWindStrength) * t * t * height;
  vec3 transformed = vec3(
    root.x + across.x + lean.x,
    t * height * (1.0 - 0.2 * wind * t),
    root.y + across.y + lean.y
  );
  // 根元は葉の陰で暗く、先端は光を透かして明るく。濡れると全体に暗くなる
  float localShade = mix(0.68, 1.34, t) * (0.87 + 0.26 * fract(aBlade.z * 7.0));
  vBladeShade = mix(0.97, localShade, coverage) * mix(1.0, 0.64, uWetness);
  // 芝の面と同じ刈り込みの縞（帯ごとの明暗と、見る向きで変わるツヤ）をつけて、葉のある所とない所をなじませる
  transformed = trackToWorld(transformed);
  vBladeWorld = transformed;
  vBladeShade *= mowingLight(transformed.xz);
  // ゴール線は芝の上から白く塗ってある
  // 周回コースなので、ゴール線との距離は 1 周の長さで折り返して測る
  float fromFinish = abs(mod(root.x - uFinish.x + uLapLength * 0.5, uLapLength) - uLapLength * 0.5);
  vBladePaint = (1.0 - step(0.25, fromFinish)) * (1.0 - step(uFinish.y, abs(root.y)));
`;

export interface GrassFieldOptions {
  /** 葉の本数 */
  count: number;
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
    // Two leaves share one root. Keep the same five vertices per plant and
    // use two crossing triangles so a whole tuft can't turn edge-on at once.
    const shape = [-0.67, 0, 0, 0.63, 0, 0, -1.72, 1, 0.44, 0.63, 0, 1.26, 1.22, 0.78, 1.52];
    this.geometry.setAttribute("position", new THREE.Float32BufferAttribute(shape, 3));
    this.geometry.setIndex([0, 1, 2, 1, 3, 4]);
    // x は周期内の位置、y は -1..1（符号で内外どちら側か、絶対値で zone 内の位置）
    const blades = new Float32Array(options.count * 4);
    // Re-entering the race or constructing a shorter mobile buffer keeps the
    // same plants in the same positions, independent of the race RNG.
    let seed = 1729;
    const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
    for (let i = 0; i < options.count; i += 1) {
      blades[i * 4] = random() * options.period;
      blades[i * 4 + 1] = random() * 2 - 1;
      blades[i * 4 + 2] = random();
      blades[i * 4 + 3] = random();
    }
    this.geometry.setAttribute("aBlade", new THREE.InstancedBufferAttribute(blades, 4));
    this.geometry.instanceCount = options.count;

    this.material = new THREE.MeshStandardMaterial({
      color: options.color,
      roughness: 0.8,
      side: THREE.DoubleSide,
    });
    this.material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms, {
        uCenter: this.center,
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
      const leafVaryings = "centroid varying float vBladeShade;\ncentroid varying vec3 vBladeWorld;\nvarying float vBladePaint;\n";
      shader.vertexShader =
        leafVaryings + "attribute vec4 aBlade;\nuniform float uCenter;\nuniform vec2 uZone;\nuniform float uPeriod;\nuniform vec2 uFinish;\nuniform float uBladeHeight;\nuniform float uBladeWidth;\n" +
        // 頂点シェーダーでは風の関数だけ使う（SURFACE_GLSL の凹凸関数はフラグメント専用の dFdx を含む）
        COURSE_UNIFORMS_GLSL +
        WIND_GLSL +
        TRACK_GLSL +
        MOWING_GLSL +
        shader.vertexShader
          // 葉は細いので向きどおりに陰影をつけるとちらつく。地面と同じ上向きの法線で照らす
          .replace("#include <beginnormal_vertex>", "vec3 objectNormal = vec3(0.0, 1.0, 0.0);")
          .replace("#include <begin_vertex>", BLADE_VERTEX);
      shader.fragmentShader =
        leafVaryings + COURSE_UNIFORMS_GLSL + SKY_GLSL + WET_REFLECTION_GLSL +
        shader.fragmentShader
          .replace(
            "#include <color_fragment>",
            "#include <color_fragment>\n  diffuseColor.rgb = mix(diffuseColor.rgb * vec3(0.76, 1.11, 0.83) * vBladeShade, vec3(0.9) * vBladeShade, vBladePaint);"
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
    this.geometry.dispose();
    this.material.dispose();
  }
}

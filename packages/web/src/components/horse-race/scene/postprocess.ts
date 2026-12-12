import * as THREE from "three";
import { FINISH_CLIP } from "../../../utils/raceResolution";
import type { HorseModel } from "./horseModel";
import { MAX_HORSES } from "@tainakanchu/roulette-core";
import { NOISE3D_GLSL, noise3DUniform } from "./noise3d";
import { CLOUD_GLSL, type CourseUniforms } from "./surfaceCommon";
import { FullScreenQuad, Pass } from "three/examples/jsm/postprocessing/Pass.js";

// レース映像用のポストプロセス（深度フォグ・レンズフレア）。
// どちらもトーンマッピング前のリニア HDR 色で計算する。

const FULLSCREEN_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

// ----- 深度フォグ -----
const FOG_FRAGMENT = /* glsl */ `
  uniform sampler2D tDiffuse;
  uniform highp sampler2D tDepth;
  uniform mat4 uProjectionInverse;
  uniform mat4 uCameraWorld;
  uniform vec3 uCameraPos;
  uniform vec3 uFogColor;
  uniform vec3 uSunColor;
  uniform vec3 uSunDir;
  uniform float uDensity;
  uniform float uHeightFalloff;
  uniform float uStart;
  uniform float uSkyHaze;
  uniform float uTime;
  uniform vec2 uWindDir;
  uniform float uWindStrength;
  uniform float uCloudCover;
  ${NOISE3D_GLSL}
  ${CLOUD_GLSL}
  varying vec2 vUv;

  // Pair opposite horizon angles. The two slopes cancel on a flat, tilted
  // surface. Reject depth discontinuities instead of outlining silhouettes.
  float horizon(vec2 uv, float z, float span) {
    float d = texture2D(tDepth, uv).r;
    float sampleZ = 1.0 / (uProjectionInverse[2][3] * (2.0 * d - 1.0) + uProjectionInverse[3][3]);
    float dz = z - sampleZ;
    float angle = dz * inversesqrt(span * span + dz * dz);
    return mix(angle, -1.0, smoothstep(0.32, 0.75, abs(dz)));
  }

  float valley(vec2 offset, vec2 pixel, float z, float scale) {
    float span = length(offset) * scale;
    vec2 delta = pixel * offset;
    float a = horizon(vUv + delta, z, span);
    float b = horizon(vUv - delta, z, span);
    return max(a + b - 0.13, 0.0);
  }

  // Work in metres even when the broadcast lens changes focal length.
  // Use whole texels and fixed axes so that a paused frame has no dither.
  float contactLight(float z) {
    vec2 pixel = 1.0 / vec2(textureSize(tDepth, 0));
    float scale = 2.0 * z * uProjectionInverse[1][1] * pixel.y;
    if (scale > 0.13 || z > 240.0) return 1.0;
    // Keep the same physical recesses under the saddle, rider and rails
    // when a high-density screen resolves several times as many pixels.
    float density = clamp(1.0 / (1080.0 * pixel.y), 1.0, 4.0);
    float small = clamp(floor(0.052 / scale + 0.5), 1.0, floor(5.0 * density));
    float large = clamp(floor(0.119 / scale + 0.5), 1.0, floor(11.0 * density));
    float ao = valley(vec2(small, 0.0), pixel, z, scale)
             + valley(vec2(0.0, small), pixel, z, scale)
             + valley(vec2(large, large), pixel, z, scale)
             + valley(vec2(-large, large), pixel, z, scale);
    // A much tighter pair catches seams and the contact between tack and
    // coat without turning the whole flank grey.
    if (small >= 4.0) {
      float edge = floor(small * 0.25 + 0.5);
      float detail = valley(vec2(edge, edge), pixel, z, scale)
                   + valley(vec2(-edge, edge), pixel, z, scale);
      ao += 0.65 * detail * smoothstep(3.0, 6.0, small);
    }
    return 1.0 - min(0.55, ao * 0.16) * (1.0 - smoothstep(0.05, 0.13, scale))
      * (1.0 - smoothstep(175.0, 240.0, z));
  }

  void main() {
    vec4 base = texture2D(tDiffuse, vUv);
    float depth = texture2D(tDepth, vUv).x;
    // 深度からワールド座標を復元する（空は深度を書かないので遠平面上の点になる）
    vec4 view = uProjectionInverse * vec4(vec3(vUv, depth) * 2.0 - 1.0, 1.0);
    vec3 world = (uCameraWorld * vec4(view.xyz / view.w, 1.0)).xyz;
    vec3 ray = world - uCameraPos;
    float dist = length(ray);
    vec3 dir = ray / dist;

    // 太陽の方向を向くほど霞が光を散らして明るく暖かく見える（前方散乱の近似）
    float sunAmount = pow(max(dot(dir, uSunDir), 0.0), 8.0);
    vec3 fogColor = mix(uFogColor, uSunColor, sunAmount * 0.45);

    float fog;
    if (depth >= 1.0) {
      // 空は地平線付近だけ霞ませて、遠くの地面と境目なくつなぐ
      fog = uSkyHaze * (1.0 - smoothstep(0.0, 0.1, dir.y));
    } else {
      base.rgb *= contactLight(1.0 / view.w);
      // Soften only the sunlit part of a passing cloud. The indirect
      // skylight in the shaded stands stays cool, even on a bright day.
      float cover = cloudMass(cloudPlane(world, uSunDir));
      float shade = smoothstep(0.51, 0.73, cover) * (1.0 - smoothstep(0.44, 0.90, uCloudCover));
      float daylight = smoothstep(0.02, 0.18, dot(base.rgb, vec3(0.213, 0.715, 0.072)));
      base.rgb *= 1.0 - shade * (0.31 + 0.69 * daylight) * vec3(0.26, 0.20, 0.13);
      // 手前 uStart までは霞をかけない（馬やゲートをくっきり見せる）
      float skip = min(dist, uStart);
      float len = dist - skip;
      float originY = uCameraPos.y + dir.y * skip;
      // 高さ方向に指数関数で薄くなる霧を視線に沿って積分する（地面近くほど濃い）
      float k = uHeightFalloff * dir.y;
      float path = abs(k) > 1e-5 ? (1.0 - exp(-k * len)) / k : len;
      float opticalDepth = uDensity * exp(-uHeightFalloff * originY) * path;
      fog = 1.0 - exp(-opticalDepth);
    }
    gl_FragColor = vec4(mix(base.rgb, fogColor, fog), base.a);
  }
`;

export interface DepthFogOptions {
  /** 霞の色（空の地平線の色に合わせる） */
  color: THREE.ColorRepresentation;
  /** 太陽方向の霞の色 */
  sunColor: THREE.ColorRepresentation;
  /** 太陽の方向（正規化済み） */
  sunDirection: THREE.Vector3;
  /** 地表付近での濃さ（1 ワールド単位あたり） */
  density: number;
  /** 高さ 1 単位あたりの減衰率。大きいほど霧が地面に張り付く */
  heightFalloff: number;
  /** カメラからこの距離までは霧をかけない */
  start: number;
  /** 地平線付近の空にかける霞の最大量 */
  skyHaze: number;
  weather: CourseUniforms;
}

/**
 * シーンの深度バッファから距離と高さを求めてかける霧。
 * three.js 標準の Fog と違い、高さで濃さが変わり、太陽方向は明るく色づく。
 * シーンの色と深度を独立したレンダーターゲットから読む。
 */
export class DepthFogPass extends Pass {
  private readonly material: THREE.ShaderMaterial;
  private readonly quad: FullScreenQuad;
  private readonly baseDensity: number;

  constructor(
    private readonly camera: THREE.PerspectiveCamera,
    private readonly sceneImage: THREE.WebGLRenderTarget,
    options: DepthFogOptions
  ) {
    super();
    this.baseDensity = options.density;
    this.material = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERTEX,
      fragmentShader: FOG_FRAGMENT,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tDiffuse: { value: null },
        tDepth: { value: null },
        uProjectionInverse: { value: new THREE.Matrix4() },
        uCameraWorld: { value: new THREE.Matrix4() },
        uCameraPos: { value: new THREE.Vector3() },
        uFogColor: { value: new THREE.Color(options.color) },
        uSunColor: { value: new THREE.Color(options.sunColor) },
        uSunDir: { value: options.sunDirection.clone().normalize() },
        uDensity: { value: options.density },
        uHeightFalloff: { value: options.heightFalloff },
        uStart: { value: options.start },
        uSkyHaze: { value: options.skyHaze },
        ...noise3DUniform(),
        uTime: options.weather.uTime,
        uWindDir: options.weather.uWindDir,
        uWindStrength: options.weather.uWindStrength,
        uCloudCover: options.weather.uCloudCover,
      },
    });
    this.quad = new FullScreenQuad(this.material);
  }

  /** 霞の色（空の地平線の色に合わせる）と、太陽方向の霞の色 */
  setColors(color: THREE.ColorRepresentation, sunColor: THREE.ColorRepresentation) {
    this.material.uniforms.uFogColor.value.set(color);
    this.material.uniforms.uSunColor.value.set(sunColor);
  }

  setClearDistance(distance: number) {
    this.material.uniforms.uStart.value = distance;
  }

  /** 霧の濃さを基準値の何倍にするか */
  setDensityScale(scale: number) {
    this.material.uniforms.uDensity.value = this.baseDensity * scale;
  }

  render(
    renderer: THREE.WebGLRenderer,
    writeBuffer: THREE.WebGLRenderTarget,
  ) {
    const u = this.material.uniforms;
    u.tDiffuse.value = this.sceneImage.texture;
    u.tDepth.value = this.sceneImage.depthTexture;
    u.uProjectionInverse.value.copy(this.camera.projectionMatrixInverse);
    u.uCameraWorld.value.copy(this.camera.matrixWorld);
    u.uCameraPos.value.setFromMatrixPosition(this.camera.matrixWorld);
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    if (this.clear) renderer.clear();
    this.quad.render(renderer);
  }

  dispose() {
    this.material.dispose();
    this.quad.dispose();
  }
}

// ----- レンズフレア -----
const FLARE_SAMPLES = 24;

const FLARE_VERTEX = /* glsl */ `
  uniform sampler2D tDepth;
  uniform vec2 uSun;
  uniform float uAspect;
  varying vec2 vUv;
  varying float vVisible;

  void main() {
    vUv = uv;
    // 太陽のまわりの深度を調べ、空（何も描かれず深度 1.0 のまま）が見えている割合を可視度にする。
    // 全画面三角形の 3 頂点ぶんだけ読めばよいので、ピクセルごとに読むより安い
    float visible = 0.0;
    for (int i = 0; i < ${FLARE_SAMPLES}; i++) {
      float fi = float(i);
      float angle = fi * 2.39996 + uPupilAngle; // 黄金角で円盤内に均等に散らす
      float radius = sqrt((fi + 0.5) / ${FLARE_SAMPLES}.0) * 0.022;
      vec2 offset = vec2(cos(angle), sin(angle)) * radius / vec2(uAspect, 1.0);
      // 画面外の太陽は、画面の縁で一番近い場所の空の見え具合で代用する
      vec2 p = clamp(uSun + offset, 0.002, 0.998);
      visible += step(0.999999, texture2D(tDepth, p).x);
    }
    vVisible = visible / ${FLARE_SAMPLES}.0;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FLARE_FRAGMENT = /* glsl */ `
  uniform vec2 uSun;
  uniform float uAspect;
  uniform float uIntensity;
  uniform vec3 uTint;
  varying vec2 vUv;
  varying float vVisible;

  // 6 枚羽根の絞りの形（六角形の距離関数）
  float hexagon(vec2 p) {
    p = abs(p);
    return max(p.x * 0.866025 + p.y * 0.5, p.y);
  }

  // 絞りの形をしたゴースト。縁を少し明るくしてレンズ内の反射らしくする
  float ghostShape(vec2 p, float radius) {
    float d = hexagon(p) / radius;
    return smoothstep(1.0, 0.86, d) * (0.5 + 0.5 * smoothstep(0.4, 1.0, d));
  }

  // 色収差で RGB ごとに大きさをずらしたゴースト
  vec3 ghost(vec2 p, vec2 center, float radius, vec3 color) {
    vec2 q = p - center;
    return color * vec3(
      ghostShape(q, radius),
      ghostShape(q, radius * 1.04),
      ghostShape(q, radius * 1.08)
    );
  }

  void main() {
    vec2 aspect = vec2(uAspect, 1.0);
    vec2 p = (vUv - 0.5) * aspect;
    vec2 sun = (uSun - 0.5) * aspect;
    vec2 toSun = p - sun;
    float d = length(toSun);

    vec3 col = vec3(0.0);
    // 太陽まわりのにじみ
    col += uTint * (exp(-d * 10.0) * 1.1 + exp(-d * 3.0) * 0.06);
    // 光条（絞り羽根による 6 本 + 細い 6 本）
    float angle = atan(toSun.y, toSun.x);
    float rays = pow(abs(cos(angle * 3.0 + 0.4)), 80.0) + 0.5 * pow(abs(cos(angle * 3.0 + 1.45)), 160.0);
    col += uTint * rays * exp(-d * 4.5) * 0.9;
    // アナモルフィックレンズ風の青白い横筋
    col += vec3(0.4, 0.6, 1.0) * exp(-abs(toSun.y) * 160.0) * exp(-abs(toSun.x) * 1.4) * 0.45;

    // ゴーストは太陽 → 画面中心 → 反対側の直線上に並ぶ
    col += ghost(p, sun * 0.62, 0.035, vec3(1.0, 0.72, 0.4)) * 0.18;
    col += ghost(p, sun * 0.28, 0.018, vec3(0.5, 1.0, 0.6)) * 0.24;
    col += ghost(p, sun * -0.22, 0.07, vec3(0.45, 0.65, 1.0)) * 0.07;
    col += ghost(p, sun * -0.55, 0.035, vec3(1.0, 0.45, 0.75)) * 0.14;
    col += ghost(p, sun * -0.9, 0.11, vec3(0.55, 0.85, 1.0)) * 0.05;
    col += ghost(p, sun * -1.35, 0.05, vec3(1.0, 0.85, 0.45)) * 0.1;

    // 画面中心を囲む虹色の輪（太陽のある側だけ見える）
    float r = length(p);
    float side = pow(max(0.0, dot(p / max(r, 1e-4), sun / max(length(sun), 1e-4))), 3.0);
    // pow() は底が負だと未定義なので、二乗は掛け算で書く
    vec3 ring = (vec3(r) - vec3(0.44, 0.46, 0.48)) * 28.0;
    vec3 halo = exp(-ring * ring);
    col += halo * side * 0.08;

    gl_FragColor = vec4(col * uIntensity * vVisible, 1.0);
  }
`;

const smoothstep = (edge0: number, edge1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
};

export interface LensFlareOptions {
  /** 太陽の方向（正規化済み） */
  sunDirection: THREE.Vector3;
  /** フレアの色 */
  tint: THREE.ColorRepresentation;
  /** 全体の強さ */
  intensity: number;
  /** 遮蔽判定に使うシーンの深度 */
  depth: () => THREE.Texture | null;
}

/**
 * 太陽によるレンズフレアを入力に加算で描く。
 * 太陽が建物や馬に隠れると深度で判定して弱まり、画面外でも縁に近ければうっすら残る。
 */
export class LensFlarePass extends Pass {
  private readonly material: THREE.ShaderMaterial;
  private readonly quad: FullScreenQuad;
  private readonly sunDirection: THREE.Vector3;
  private readonly sunNdc = new THREE.Vector3();
  private readonly forward = new THREE.Vector3();
  private readonly intensity: number;
  /** 天気による強さの倍率（曇り空では太陽が隠れてフレアはほとんど出ない） */
  private intensityScale = 1;
  private readonly depth: () => THREE.Texture | null;

  constructor(
    private readonly camera: THREE.PerspectiveCamera,
    options: LensFlareOptions
  ) {
    super();
    // 加算なので入力を読む必要がなく、バッファの入れ替えも不要
    this.needsSwap = false;
    this.sunDirection = options.sunDirection.clone().normalize();
    this.intensity = options.intensity;
    this.depth = options.depth;
    this.material = new THREE.ShaderMaterial({
      vertexShader: FLARE_VERTEX,
      fragmentShader: FLARE_FRAGMENT,
      depthTest: false,
      depthWrite: false,
      transparent: true,
      // 色だけ足し込み、アルファは入力のまま残す
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneFactor,
      uniforms: {
        tDepth: { value: null },
        uSun: { value: new THREE.Vector2() },
        uAspect: { value: 1 },
        uIntensity: { value: 0 },
        uTint: { value: new THREE.Color(options.tint) },
      },
    });
    this.quad = new FullScreenQuad(this.material);
  }

  render(
    renderer: THREE.WebGLRenderer,
    _writeBuffer: THREE.WebGLRenderTarget,
    readBuffer: THREE.WebGLRenderTarget
  ) {
    const strength = this.sunStrength() * this.intensityScale;
    const depth = this.depth();
    if (strength <= 0.001 || !depth) return;
    const u = this.material.uniforms;
    u.tDepth.value = depth;
    u.uSun.value.set(this.sunNdc.x * 0.5 + 0.5, this.sunNdc.y * 0.5 + 0.5);
    u.uAspect.value = this.camera.aspect;
    u.uIntensity.value = this.intensity * strength;
    // 入力に足し込むので、描画前の自動クリアを止める
    const autoClear = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setRenderTarget(readBuffer);
    this.quad.render(renderer);
    renderer.autoClear = autoClear;
  }

  setIntensityScale(scale: number) {
    this.intensityScale = scale;
  }

  /** 太陽が画面のどこにあるかを求め、画面外へ出るほど弱める（0..1） */
  private sunStrength(): number {
    this.camera.getWorldDirection(this.forward);
    const facing = this.forward.dot(this.sunDirection);
    // 真横より後ろでは投影が破綻するので、その前に消しておく
    if (facing <= 0.2) return 0;
    this.sunNdc.copy(this.sunDirection).multiplyScalar(1000).add(this.camera.position).project(this.camera);
    const edge = Math.max(Math.abs(this.sunNdc.x), Math.abs(this.sunNdc.y));
    return (1 - smoothstep(1.0, 1.7, edge)) * smoothstep(0.2, 0.45, facing);
  }

  dispose() {
    this.material.dispose();
    this.quad.dispose();
  }
}

// ----- モーションブラーと被写界深度 -----
const BLUR_FRAGMENT = (samples: number) => /* glsl */ `
  uniform sampler2D tColor;
  uniform highp sampler2D tDepth;
  uniform mat4 uProjectionInverse;
  uniform mat4 uCameraWorld;
  uniform mat4 uPrevViewProjection;
  uniform vec3 uCameraPos;
  uniform vec3 uFieldMin;
  uniform vec3 uFieldMax;
  uniform int uCount;
  uniform vec4 uRunner[${MAX_HORSES}];
  uniform vec4 uDelta[${MAX_HORSES}];
  uniform vec3 uSole[${MAX_HORSES * 4}];
  uniform vec3 uSoleDelta[${MAX_HORSES * 4}];
  uniform float uPupilAngle;
  uniform float uShutter;
  uniform float uMaxMotion;
  uniform float uFocusDistance;
  uniform float uFocusRange;
  uniform float uMaxCoc;
  uniform float uAspect;
  varying vec2 vUv;

  vec3 worldAt(vec2 uv, float depth) {
    vec4 view = uProjectionInverse * vec4(vec3(uv, depth) * 2.0 - 1.0, 1.0);
    return (uCameraWorld * vec4(view.xyz / view.w, 1.0)).xyz;
  }

  // 距離は光軸に沿って測る。画面端でも同じ奥行きの馬にはピントが合う。
  float cocAt(float depth) {
    float invZ = uProjectionInverse[2][3] * (2.0 * depth - 1.0) + uProjectionInverse[3][3];
    float defocus = abs(1.0 - uFocusDistance * invZ);
    float outside = max(0.0, defocus - uFocusRange * invZ);
    return uMaxCoc * smoothstep(0.0, 0.62, outside);
  }

  // 馬ごとの向きに沿って軌跡を戻す。間を透かして見える芝やラチは
  // カメラのパンだけで流れ、コーナーや追い越しでも各馬の速度は独立する。
  vec3 runnerTravel(vec3 world) {
    if (uCount == 0 || any(lessThan(world, uFieldMin)) || any(greaterThan(world, uFieldMax))) return vec3(0.0);
    for (int i = 0; i < ${MAX_HORSES}; ++i) {
      if (i >= uCount) break;
      vec3 p = world - uRunner[i].xyz;
      if (p.y <= 0.025 || p.y >= 2.95) continue;
      vec2 axis = vec2(uRunner[i].w, uDelta[i].w);
      vec2 d = p.xz - axis * clamp(dot(p.xz, axis), -1.65, 1.82);
      float side = dot(d, d);
      if (side < 0.44) {
        float mask = (1.0 - smoothstep(0.25, 0.44, side)) * smoothstep(0.025, 0.092, p.y);
        vec3 travel = uDelta[i].xyz;
        // The planted foot is stationary on the turf, while the recovering
        // one can travel faster than the torso. Attach the shutter path to
        // the nearest actual hoof, fading back to torso motion at the knee.
        if (p.y < 0.93 && side < 0.20) {
          float nearest = 0.16;
          vec3 stride = vec3(0.0);
          for (int foot = 0; foot < 4; ++foot) {
            int index = 4 * i + foot;
            vec3 q = p - uSole[index];
            q.y -= 0.08;
            q.y *= 0.65;
            float distanceSq = dot(q, q);
            if (distanceSq < nearest) {
              nearest = distanceSq;
              stride = uSoleDelta[index];
            }
          }
          travel += stride * (1.0 - smoothstep(0.012, 0.15, nearest))
                           * (1.0 - smoothstep(0.64, 0.93, p.y));
        }
        return travel * mask;
      }
    }
    return vec3(0.0);
  }

  void main() {
    float depth = texture2D(tDepth, vUv).x;
    vec3 world = worldAt(vUv, depth);
    bool sky = depth >= 1.0;

    // 動きのベクトル: 今の位置を 1 フレーム前のカメラで写した位置との差。
    // 空は無限遠なので、方向だけを写す（w = 0）
    vec4 prevClip;
    if (sky) {
      prevClip = uPrevViewProjection * vec4(normalize(world - uCameraPos), 0.0);
    } else {
      prevClip = uPrevViewProjection * vec4(world - runnerTravel(world), 1.0);
    }
    vec2 prevUv = prevClip.xy / prevClip.w * 0.5 + 0.5;
    vec2 velocity = (vUv - prevUv) * uShutter;
    float motion = length(velocity * vec2(uAspect, 1.0));
    velocity *= min(1.0, uMaxMotion / max(motion, 1e-5));
    motion = min(motion, uMaxMotion);

    float coc = cocAt(depth);
    vec3 center = texture2D(tColor, vUv).rgb;
    // ぶれもぼけもほとんどない所は、そのまま出す（大半のピクセルはここで終わるので軽い）
    float pixel = 1.0 / float(textureSize(tColor, 0).y);
    if (motion < 0.82 * pixel && coc < 0.58 * pixel) {
      gl_FragColor = vec4(center, 1.0);
      return;
    }

    // 動きの線に沿った点と、ぼけの円の中の点を一緒に拾って平均する（黄金角で円の中に均等に散らす）
    vec3 sum = center;
    float weightSum = 1.0;
    for (int i = 0; i < ${samples}; i++) {
      float fi = float(i);
      // Decouple pupil radius from shutter time: a growing spiral along a
      // pan smears one side of the highlight and leaves the other sharp.
      float along = (mod(fi * 7.0, ${samples}.0) + 0.5) / ${samples}.0 - 0.5;
      float angle = fi * 2.39996 + uPupilAngle;
      float radius = sqrt((fi + 0.5) / ${samples}.0) * coc;
      vec2 offset = velocity * along + vec2(cos(angle), sin(angle)) * radius / vec2(uAspect, 1.0);
      vec2 sampleUv = clamp(vUv + offset, vec2(0.001), vec2(0.999));
      float sampleDepth = texture2D(tDepth, sampleUv).x;
      // 手前にあるピントの合ったもの（馬など）が、奥のぼけた背景へにじみ出さないようにする
      float weight = 1.0;
      if (sampleDepth < depth) {
        // Also reject sharp foreground edges when the background is panning
        // inside the focus plane. Ignore sub-metre changes along the track.
        float dz = 2.0 * (sampleDepth - depth) * uProjectionInverse[2][3] * uFocusDistance * uFocusDistance;
        float occlusion = smoothstep(0.4, 1.6, dz);
        float sampleCoc = cocAt(sampleDepth);
        float blur = max(max(radius, abs(along) * motion), 0.00001);
        weight = mix(1.0, min(1.0, sampleCoc / blur), occlusion);
      }
      sum += texture2D(tColor, sampleUv).rgb * weight;
      weightSum += weight;
    }
    gl_FragColor = vec4(sum / weightSum, 1.0);
  }
`;

export interface BlurSettings {
  /** 露光時間を 1/60 秒単位で指定する */
  shutter: number;
  /** ピントを合わせる距離（ワールド単位） */
  focusDistance: number;
  /** ピントが合って見える範囲の半分の幅。これだけ外れると一番ぼける */
  focusRange: number;
  /** 一番ぼけたときの半径（画面の高さに対する割合） */
  maxCoc: number;
}

/**
 * カメラの動きによるモーションブラーと、被写界深度のぼけ。
 * 深度からワールド座標を求め、1 フレーム前のカメラで写した位置との差で、ぶれの向きと長さを出す。
 * 馬ごとに前回の描画から進んだ距離を差し引く。
 */
export class CinematicBlurPass extends Pass {
  private readonly material: THREE.ShaderMaterial;
  private readonly quad: FullScreenQuad;
  private readonly prevViewProjection = new THREE.Matrix4();
  private readonly viewProjection = new THREE.Matrix4();
  private hasPrevious = false;
  private readonly positions = Array.from({ length: MAX_HORSES }, () => new THREE.Vector4());
  private readonly previous = this.positions.map(() => new THREE.Vector3());
  private readonly travel = this.positions.map(() => new THREE.Vector4());
  private readonly soles = Array.from({ length: MAX_HORSES * 4 }, () => new THREE.Vector3());
  private readonly previousSoles = this.soles.map(() => new THREE.Vector3());
  private readonly soleTravel = this.soles.map(() => new THREE.Vector3());
  private elapsed = 0;
  private shutter = 0;
  private subframe = false;

  setExposureSample(index: number | null) {
    this.subframe = index !== null;
    this.material.uniforms.uPupilAngle.value = (index ?? 0) * 2 * Math.PI / FINISH_CLIP.samples;
  }

  constructor(
    private readonly camera: THREE.PerspectiveCamera,
    private readonly depth: THREE.Texture,
    samples: number
  ) {
    super();
    this.material = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERTEX,
      fragmentShader: BLUR_FRAGMENT(samples),
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tColor: { value: null },
        tDepth: { value: null },
        uProjectionInverse: { value: new THREE.Matrix4() },
        uCameraWorld: { value: new THREE.Matrix4() },
        uPrevViewProjection: { value: new THREE.Matrix4() },
        uCameraPos: { value: new THREE.Vector3() },
        uFieldMin: { value: new THREE.Vector3(1e9, 1e9, 1e9) },
        uFieldMax: { value: new THREE.Vector3(-1e9, -1e9, -1e9) },
        uCount: { value: 0 },
        uRunner: { value: this.positions },
        uDelta: { value: this.travel },
        uSole: { value: this.soles },
        uSoleDelta: { value: this.soleTravel },
        uPupilAngle: { value: 0 },
        uShutter: { value: 0.5 },
        uMaxMotion: { value: 0.024 },
        uFocusDistance: { value: 20 },
        uFocusRange: { value: 8 },
        uMaxCoc: { value: 0 },
        uAspect: { value: 1 },
      },
    });
    this.quad = new FullScreenQuad(this.material);
  }

  /** ピントとシャッター（毎フレーム、カメラのカットに合わせて変える） */
  setSettings(settings: BlurSettings) {
    const u = this.material.uniforms;
    this.shutter = settings.shutter;
    u.uFocusDistance.value = settings.focusDistance;
    u.uFocusRange.value = Math.max(0.5, settings.focusRange);
    u.uMaxCoc.value = settings.maxCoc;
  }

  setRunners(horses: ReadonlyArray<Pick<HorseModel, "root" | "getHoofPosition">>, dt: number) {
    const u = this.material.uniforms;
    const count = Math.min(horses.length, MAX_HORSES);
    if (u.uCount.value !== count) this.markCut();
    u.uCount.value = count;
    this.elapsed += dt;
    if (count === 0) return;
    const min: THREE.Vector3 = u.uFieldMin.value.setScalar(Infinity);
    const max: THREE.Vector3 = u.uFieldMax.value.setScalar(-Infinity);
    for (let i = 0; i < count; i++) {
      const { position: p, rotation } = horses[i].root;
      this.positions[i].set(p.x, p.y, p.z, Math.cos(rotation.y));
      this.travel[i].w = -Math.sin(rotation.y);
      for (let foot = 0; foot < 4; foot++) {
        horses[i].getHoofPosition(foot, this.soles[4 * i + foot]).applyQuaternion(horses[i].root.quaternion);
      }
      min.min(p);
      max.max(p);
    }
    min.addScalar(-2.4);
    max.addScalar(3);
  }

  /** カメラが切り替わった直後は前のフレームとの差が意味をなさないので、ぶれをつけない */
  markCut() {
    this.hasPrevious = false;
    this.elapsed = 0;
  }

  render(
    renderer: THREE.WebGLRenderer,
    writeBuffer: THREE.WebGLRenderTarget,
    readBuffer: THREE.WebGLRenderTarget
  ) {
    this.viewProjection.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse);
    const u = this.material.uniforms;
    if (!this.hasPrevious) {
      // Camera and subject must both start at rest in the new shot.
      this.prevViewProjection.copy(this.viewProjection);
    }
    // Compare rendered poses, even when several simulation steps occurred
    // between frames. Keep the same exposure time at 30, 60 and 120 Hz.
    for (let i = 0; i < u.uCount.value; i++) {
      const p = this.positions[i], prev = this.previous[i], delta = this.travel[i];
      if (!this.hasPrevious) prev.set(p.x, p.y, p.z);
      delta.set(p.x - prev.x, p.y - prev.y, p.z - prev.z, delta.w);
      prev.set(p.x, p.y, p.z);
    }
    for (let i = 0; i < u.uCount.value * 4; i++) {
      const prev = this.previousSoles[i], sole = this.soles[i];
      if (!this.hasPrevious) prev.copy(sole);
      this.soleTravel[i].subVectors(sole, prev);
      prev.copy(sole);
    }
    // During offline integration each pose covers just its own quarter
    // of the shutter interval. Do not blur the full exposure four times.
    const interval = FINISH_CLIP.exposure / FINISH_CLIP.samples;
    u.uShutter.value = this.subframe
      ? interval / Math.max(interval, this.elapsed)
      : this.shutter / Math.max(0.5, this.elapsed * 60);
    this.elapsed = 0;
    u.tColor.value = readBuffer.texture;
    u.tDepth.value = this.depth;
    u.uProjectionInverse.value.copy(this.camera.projectionMatrixInverse);
    u.uCameraWorld.value.copy(this.camera.matrixWorld);
    u.uPrevViewProjection.value.copy(this.prevViewProjection);
    u.uCameraPos.value.setFromMatrixPosition(this.camera.matrixWorld);
    u.uAspect.value = this.camera.aspect;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.render(renderer);
    this.prevViewProjection.copy(this.viewProjection);
    this.hasPrevious = true;
  }

  dispose() {
    this.material.dispose();
    this.quad.dispose();
  }
}

// ----- 画面の上に重ねる文字（馬名のラベル） -----

/**
 * 指定したレイヤーのものだけを、ポストプロセスの途中の画像の上に重ねて描く。
 * 馬名のラベルはシーン本体と一緒に描くと霧・ぶれ・ぼけ・ブルームがかかって読みにくいので、それらの後から描く
 */
export class LayerOverlayPass extends Pass {
  constructor(
    private readonly scene: THREE.Scene,
    private readonly camera: THREE.Camera,
    private readonly layer: number
  ) {
    super();
    // 入力の上に描き足すだけなので、バッファは入れ替えない
    this.needsSwap = false;
  }

  render(renderer: THREE.WebGLRenderer, _writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget) {
    const mask = this.camera.layers.mask;
    const autoClear = renderer.autoClear;
    // 影はシーン本体を描いたときに更新済み。ここでもう一度影を描かない
    const shadowAuto = renderer.shadowMap.autoUpdate;
    this.camera.layers.set(this.layer);
    renderer.autoClear = false;
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(readBuffer);
    renderer.render(this.scene, this.camera);
    renderer.shadowMap.autoUpdate = shadowAuto;
    renderer.autoClear = autoClear;
    this.camera.layers.mask = mask;
  }
}

// ----- 映画風の画づくり -----

const CINEMA_FRAGMENT = /* glsl */ `
  uniform sampler2D tDiffuse;
  uniform float uAmount;
  uniform bool uBroadcast;
  uniform float uAspect;
  varying vec2 vUv;

  void main() {
    vec2 centered = vUv - 0.5;
    // Keep white rails and silks achromatic. Grade in linear light, retaining
    // detail under the horse and rolling off highlights before the ACES pass.
    vec3 color = texture2D(tDiffuse, vUv).rgb;
    const vec3 weights = vec3(0.2126, 0.7152, 0.0722);
    float luma = dot(color, weights);
    // Recover fine detail lost to the lens and bloom. Work on luminance
    // only, and fade the correction away at high-contrast edges (rails,
    // silhouettes and specular glints) rather than giving them a dark halo.
    vec2 px = 1.0 / vec2(textureSize(tDiffuse, 0));
    vec3 surround = texture2D(tDiffuse, vUv + vec2(px.x, 0.0)).rgb
                  + texture2D(tDiffuse, vUv - vec2(px.x, 0.0)).rgb
                  + texture2D(tDiffuse, vUv + vec2(0.0, px.y)).rgb
                  + texture2D(tDiffuse, vUv - vec2(0.0, px.y)).rgb;
    float local = dot(surround, weights) * 0.25;
    float contrast = (luma - local) / (0.025 + luma + local);
    float textureGain = 1.0 - smoothstep(0.10, 0.34, abs(contrast));
    color *= 1.0 + uAmount * 2.25 * contrast * textureGain;
    luma = dot(color, weights);
    float shadow = 1.0 - smoothstep(0.035, 0.20, luma);
    float highlight = smoothstep(0.52, 2.5, luma);
    color = mix(vec3(luma), color, 1.0 + uAmount * 0.18);
    color *= 1.0 + uAmount * (shadow * 0.24 - 0.10 - highlight * 0.27);
    if (uBroadcast) {
      // Diffuse daylight, with a soft black point in the shaded coat. Keep
      // waxy grass highlights paler and warmer than the roots of the turf.
      float foliage = smoothstep(0.01, 0.115, color.g - max(color.r, color.b));
      color = mix(color, vec3(dot(color, weights)), foliage * (0.085 + 0.1 * highlight));
      color.r += foliage * color.g * 0.065;
      color += vec3(0.0032, 0.0033, 0.004) * shadow;
      color *= mix(vec3(0.99, 1.0, 1.024), vec3(1.045, 1.021, 0.997), smoothstep(0.05, 0.55, luma));
    }
    // 周辺減光（横長の画面に合わせた楕円）
    vec2 v = centered * vec2(uAspect, 1.0) / uAspect;
    color *= mix(1.0, 1.0 - smoothstep(0.25, 0.75, length(v) * 1.1), 0.55 * uAmount);
    gl_FragColor = vec4(max(color, 0.0), 1.0);
  }
`;

/**
 * 色調・周辺減光をトーンマッピングの前にかける。
 * 強さ uAmount は 0 で素通し、1 で最大。レース中だけ強めて、レース前の画面はすっきりさせる
 */
export class CinemaGradePass extends Pass {
  private readonly material: THREE.ShaderMaterial;
  private readonly quad: FullScreenQuad;

  constructor() {
    super();
    this.material = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERTEX,
      fragmentShader: CINEMA_FRAGMENT,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tDiffuse: { value: null },
        uAmount: { value: 0 },
        uBroadcast: { value: false },
        uAspect: { value: 16 / 9 },
      },
    });
    this.quad = new FullScreenQuad(this.material);
  }

  setAmount(amount: number, broadcast = false) {
    this.material.uniforms.uBroadcast.value = broadcast;
    this.material.uniforms.uAmount.value = amount;
  }

  setSize(width: number, height: number) {
    this.material.uniforms.uAspect.value = width / Math.max(1, height);
  }

  render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget) {
    this.material.uniforms.tDiffuse.value = readBuffer.texture;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.render(renderer);
  }

  dispose() {
    this.material.dispose();
    this.quad.dispose();
  }
}

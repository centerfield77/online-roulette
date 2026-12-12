import * as THREE from "three";
import { createSceneryShade } from "./sceneryShade";
import { NOISE3D_GLSL, noise3DUniform } from "./noise3d";
import { COURSE_UNIFORMS_GLSL, NOISE_GLSL, SKY_GLSL, type CourseUniforms } from "./surfaceCommon";

// スタンドまわりのシェーダー（座席の段・観客・背後のガラス張りの建物・屋根）。
// 汚れやムラは共有の 3D テクスチャ（noise3）をワールド座標で引き、
// 座席や窓の並びのような規則的な模様だけを座標から計算する（hash21 は座席・窓ごとの乱数に使う）。

const worldVaryingVertex = (name: string) => /* glsl */ `
  #include <begin_vertex>
  #ifdef USE_INSTANCING
    v${name}World = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
  #else
    v${name}World = (modelMatrix * vec4(transformed, 1.0)).xyz;
  #endif
  v${name}Normal = normalize(mat3(modelMatrix) * objectNormal);
`;

// ----- 座席の段 -----

export interface SeatOptions {
  /** スタンドの x の始まり（座席・ブロックの基準） */
  start: number;
  /** 最前列の段の中心 z */
  front: number;
  bottom: number;
  rowDepth: number;
  rowRise: number;
  /** 座席の間隔（観客の間隔と同じ） */
  seatSpacing: number;
  /** ブロックの長さと、ブロックの間の通路の幅 */
  blockLength: number;
  aisleWidth: number;
}

const SEAT_FRAGMENT = /* glsl */ `
  {
    vec3 p = vStandWorld;
    vec3 n = normalize(vStandNormal);
    float along = p.x - uSeatStart;
    float block = floor(along / uBlockLength);
    float isAisle = step(along - block * uBlockLength, uAisleWidth);
    // 背もたれのくぼみ、折り畳み座面の影と艶。通路を除いて段の奥に陰が落ちる。
    vec3 seatColor = mix(vec3(0.035, 0.106, 0.114), vec3(0.063, 0.17, 0.118), hash21(vec2(block, uSeatBottom)));
    float cell = fract(along / uSeatSpacing);
    float edge = abs(cell - 0.5);
    seatColor *= 0.78 + 0.23 * hash21(vec2(floor(along / uSeatSpacing), floor(p.z))) + 0.29 * smoothstep(0.18, 0.39, edge);
    float seatX = (1.0 - smoothstep(0.39, 0.44, edge)) * (1.0 - isAisle);
    // 段の前端からの位置（整数部が列、小数部が段の中の奥行き 0 = 前端）
    float rowCoord = (uSeatFront + uRowDepth * 0.5 - p.z) / uRowDepth;

    // コンクリートの汚れと、縦に引き伸ばして引いた雨だれ
    float stain = noise3(p * 0.12).r * 0.6 + noise3(p * 0.9).g * 0.4;
    float drip = noise3(vec3(p.x * 0.7, p.y * 0.05, p.z * 0.7)).g;
    vec3 color = diffuseColor.rgb * (0.78 + 0.35 * stain) * (1.0 - 0.15 * smoothstep(0.55, 0.8, drip));
    color *= mix(0.31, 0.88, isAisle);
    if (n.y > 0.5) {
      // 段の上: 座面
      float d = fract(rowCoord);
      float pan = smoothstep(0.3, 0.34, d) * (1.0 - smoothstep(0.92, 0.96, d));
      color = mix(color, seatColor * 0.85, pan * seatX) * (1.0 - 0.5 * smoothstep(0.46, 1.0, d));
    } else if (n.z > 0.5) {
      // 段の立ち上がりは一つ前の列の背もたれ
      float row = floor(rowCoord + 0.5);
      float yl = fract((p.y - uSeatBottom) / uRowRise);
      float crown = yl + 0.18 * smoothstep(0.25, 0.45, edge);
      float back = (1.0 - smoothstep(0.81, 0.86, crown)) * step(0.5, row) * seatX;
      color = mix(color, seatColor * (0.71 + 0.52 * smoothstep(0.64, 0.82, crown)), back);
      color *= 0.52 + 0.48 * smoothstep(0.0, 0.45, yl);
    }
    diffuseColor.rgb = color * (1.0 - 0.48 * smoothstep(1.8, 14.0, uSeatBottom + rowCoord));
  }
`;

/** 座席の段（箱を積んだスタンド）のマテリアル。地の色はコンクリート */
export const createSeatMaterial = (options: SeatOptions) => {
  const material = new THREE.MeshStandardMaterial({ color: "#c9c4bb", roughness: 0.9 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, noise3DUniform(), {
      uSeatStart: { value: options.start },
      uSeatFront: { value: options.front },
      uSeatBottom: { value: options.bottom },
      uRowDepth: { value: options.rowDepth },
      uRowRise: { value: options.rowRise },
      uSeatSpacing: { value: options.seatSpacing },
      uBlockLength: { value: options.blockLength },
      uAisleWidth: { value: options.aisleWidth },
    });
    shader.vertexShader =
      "varying vec3 vStandWorld;\nvarying vec3 vStandNormal;\n" +
      shader.vertexShader.replace("#include <begin_vertex>", worldVaryingVertex("Stand"));
    shader.fragmentShader =
      "varying vec3 vStandWorld;\nvarying vec3 vStandNormal;\nuniform float uSeatStart;\nuniform float uSeatFront;\nuniform float uSeatBottom;\nuniform float uRowDepth;\nuniform float uRowRise;\nuniform float uSeatSpacing;\nuniform float uBlockLength;\nuniform float uAisleWidth;\n" +
      NOISE_GLSL +
      NOISE3D_GLSL +
      shader.fragmentShader.replace("#include <color_fragment>", "#include <color_fragment>\n" + SEAT_FRAGMENT);
  };
  return material;
};

// ----- 観客 -----

// The racing terraces add twelve standing figures to the sixteen shared spectators.
// The gently bowed mesh keeps its volume at oblique angles. Feet stay planted,
// while the upper body can lean and the shoulder can rise at a ticket release.
export function createSpectatorGeometry() {
  const geometry = new THREE.PlaneGeometry(0.79, 1.56, 2, 4);
  geometry.translate(0, -0.22, 0);
  return geometry;
}

/** Keep distinctive gestures further apart than quiet poses, even when there
 * are more people than tiles in three adjacent rows. Only used during setup. */
export function createCrowdVariants(race = false) {
  type Spot = { x: number; y: number; z: number; tile: number; mirror: number };
  const cells = new Map<number, Spot[]>();
  const count = race ? 28 : 16;
  const distance = new Float32Array(count), reverse = new Uint8Array(count);
  const values: number[] = [];
  return {
    add(x: number, y: number, z: number, seed: number, exposure: number) {
      distance.fill(25);
      const key = Math.floor(x / 5) + Math.floor(z / 5) * 2048;
      for (let a = -1; a <= 1; a++) {
        for (let b = -1; b <= 1; b++) {
          const neighbors = cells.get(key + a + b * 2048);
          if (!neighbors) continue;
          for (const n of neighbors) {
            const d = (n.x - x) ** 2 + (n.y - y) ** 2 + (n.z - z) ** 2 * 0.62;
            if (d >= distance[n.tile]) continue;
            distance[n.tile] = d;
            reverse[n.tile] = 1 - n.mirror;
          }
        }
      }
      let tile = 0, best = -1;
      for (let i = 0; i < count; i++) {
        // Both strides are coprime to their respective atlas counts.
        const id = (Math.floor(seed * count) + (race ? 11 : 7) * i) % count;
        const gesture = id === 4 || id === 11 || id === 13 || id === 15;
        const prominent = race && (id === 6 || id === 10 || id === 21 || id === 27);
        const score = distance[id] * (gesture ? 0.34 : prominent ? 0.52 : 1);
        if (score > best) { best = score; tile = id; }
        if (best >= (race ? 13 : 8)) break;
      }
      const mirror = distance[tile] < 25 ? reverse[tile] : Number(seed < 0.5);
      const spot = {x, y, z, tile, mirror};
      const cell = cells.get(key);
      if (cell) cell.push(spot);
      else cells.set(key, [spot]);
      values.push(tile, exposure, mirror);
    },
    attribute: () => new THREE.InstancedBufferAttribute(new Float32Array(values), 3),
  };
}

/** A single batch of soft contact shadows under the standing spectators. */
export function addCrowdShadows(people: THREE.InstancedMesh, first: number) {
  const shadows = createSceneryShade(people.count - first, 0.53);
  shadows.geometry.scale(1.04, 1, 0.75);
  const matrix = new THREE.Matrix4();
  for (let i = first; i < people.count; i++) {
    people.getMatrixAt(i, matrix);
    matrix.elements[13] -= matrix.elements[5] - 0.006;
    shadows.setMatrixAt(i - first, matrix);
  }
  people.add(shadows);
  people.addEventListener("dispose", () => shadows.dispose());
}

export interface CrowdUniforms {
  uTime: { value: number };
  uAmp: { value: number };
  uFinishSeconds: { value: number };
  uField?: { value: THREE.Vector2 };
}

export const createCrowdMaterial = (uniforms: CrowdUniforms, supporters?: THREE.Texture) => {
  const map = new THREE.TextureLoader().load(`${import.meta.env.BASE_URL}textures/race/spectators.webp`);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const material = new THREE.MeshBasicMaterial({ map, alphaTest: 0.32, side: THREE.DoubleSide });
  material.customProgramCacheKey = () => uniforms.uField ? "grandstand" : "paddock-gallery";
  material.addEventListener("dispose", () => map.dispose());
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    if (supporters) shader.uniforms.uSupporters = { value: supporters };
    shader.vertexShader = (uniforms.uField ? "#define TRACK_FIELD\n" : "") + /* glsl */ `
      attribute float aPhase;
      attribute float aEnergy;
      attribute float aThrowAt;
      attribute vec3 aVariant;
      uniform float uTime;
      uniform float uAmp;
      uniform float uFinishSeconds;
      #ifdef TRACK_FIELD
        uniform vec2 uField;
        varying float vSupporter;
      #endif
      varying vec3 vClothingTint;
      varying vec2 vFigure;
      varying float vExposure;
    ` + shader.vertexShader
      .replace("#include <uv_vertex>", /* glsl */ `
        #include <uv_vertex>
        float id = aVariant.x;
        float photoU = mix(uv.x, 1.0 - uv.x, aVariant.z);
        vMapUv = (vec2(mod(id, 4.0), 3.0 - floor(id * 0.25)) + 0.007 + vec2(photoU, uv.y) * 0.986) * 0.25;
        #ifdef TRACK_FIELD
          // Rows differ in height. Only the first three rows of the
          // second sheet contain full figures with visible shoes.
          vSupporter = step(16.0, id);
          float photoWidth = 1.0;
          if (id >= 16.0) {
            vec2 range = id < 20.0 ? vec2(8.0,507.0) : id < 24.0 ? vec2(518.0,1013.0) : vec2(1023.0,1458.0);
            photoWidth = 433.0 / (range.y - range.x);
            vMapUv.x = (mod(id, 4.0) + mix(0.012, 0.988, photoU)) * 0.25;
            vMapUv.y = 1.0 - mix(range.y, range.x, uv.y) / 1774.0;
          } else {
            vMapUv.y = (3.0 - floor(id * 0.25) + 0.0215 + 0.973 * uv.y) * 0.25;
          }
        #endif
        vFigure = uv;
        vExposure = aVariant.y;
        vClothingTint = vec3(1.0);
        #ifdef USE_INSTANCING_COLOR
          vClothingTint = vec3(0.24) + 1.38 * sqrt(instanceColor);
        #endif
      `)
      .replace("#include <project_vertex>", /* glsl */ `
        mat4 world = modelMatrix * instanceMatrix;
        vec3 origin = world[3].xyz;
        vec2 sight = normalize(cameraPosition.xz - origin.xz + vec2(0.0001, 0.0));
        // Retain some of the spectator's facing direction when the camera pans.
        vec2 facing = normalize(world[2].xz);
        float scan = sin(uTime * (0.42 + 0.18 * aEnergy) + aPhase * 1.7);
        vec2 across = vec2(facing.y, -facing.x);
        #ifdef TRACK_FIELD
          // Photographers pan early. Other spectators turn from the board
          // or their form guides as the field reaches their section.
          float lens = float(id == 5.0 || id == 8.0 || id == 12.0 || id == 20.0 || id == 21.0 || id == 25.0);
          vec2 field = uField - origin.xz - vec2(8.0 * (1.0 - lens) + 4.0 * scan, 0.0);
          float arrive = 1.0 - smoothstep(34.0, 146.0 + lens * 40.0, length(field));
          float attention = mix(0.22 + 0.66 * fract(aPhase * 5.3), 1.0, lens);
          float follow = dot(across, normalize(field + vec2(0.0, 0.001))) * arrive * attention;
          facing = normalize(facing + across * follow * (0.43 + aEnergy * 0.47));
          across = vec2(facing.y, -facing.x);
        #endif
        vec2 axis = normalize(sight + facing * 0.52 + across * (0.12 * scan));
        vec2 right = vec2(axis.y, -axis.x);
        float top = smoothstep(0.06, 0.82, uv.y);
        float sway = sin(uTime * (0.61 + 0.32 * aEnergy) + aPhase);
        float release = uFinishSeconds - aThrowAt;
        float cheer = smoothstep(-0.38, -0.04, release) * (1.0 - smoothstep(0.14, 0.84, release));
        float arm = smoothstep(0.5, 0.91, photoU) * smoothstep(0.46, 0.7, uv.y);
        vec3 p = origin;
        float lean = top * (0.12 + 0.09 * sin(aPhase * 3.0) + 0.085 * scan);
        #ifdef TRACK_FIELD
          float head = smoothstep(0.68, 0.98, uv.y);
          float pulse = sin((2.9 + aEnergy * 1.9) * uTime + aPhase * 2.0 + 0.47 * scan) * 0.5 + 0.5;
          float jump = smoothstep(0.53, 0.93, pulse) * smoothstep(0.73, 1.22, aEnergy);
          float reaction = arrive * (0.27 + 6.0 * uAmp) * (0.52 + 0.48 * attention);
          float wave = jump * reaction * smoothstep(-0.72,0.57,sin(uTime * 1.46 + aPhase));
          // The rear rows lean around neighbours. A long lens and an
          // outstretched ticket project farther than the wearer's torso.
          float reach = max(lens, float(id == 11.0 || id == 16.0 || id == 23.0));
          float shoulder = arm * reach * (0.22 + 0.12 * reaction);
          p.xz += axis * (shoulder + (0.13 * head + 0.26 * top) * uv.x * (1.0 - uv.x));
          p.xz += right * (0.064 * wave * arm + 0.048 * head * sway);
          p.y += arm * (0.076 * reaction * reach + 0.036 * pulse * lens);
          lean += top * (0.08 * reaction + 0.05 * lens);
          p.xz += across * (head * (0.047 * follow + 0.013 * scan) + top * 0.065 * follow);
          p.y += (0.048 * reaction + wave * 0.108) * top;
          p.y += 0.09 * wave * arm - head * (1.0 - arrive) * 0.034 * max(scan, 0.0);
          vExposure *= 0.85 + 0.31 * fract(5.0 * aEnergy) + 0.15 * dot(facing, vec2(-0.65, -0.58));
          vClothingTint *= 0.48 + 1.10 * fract(aPhase * 13.7);
          // A white cap and bright down jackets are recognisable across
          // several rows. Vary the crown with its owner's outfit.
          if (id == 10.0 || id == 3.0) vSupporter = -1.0;
          // Some bettors check their paper between passes. Applause
          // comes in independent little bursts as the field goes by.
          float reader = float(id == 0.0 || id == 6.0 || id == 10.0 || id == 17.0);
          float clap = float(id == 7.0 || id == 14.0 || id == 18.0 || id == 27.0);
          float nod = reader * (1.0 - arrive) * (0.51 + 0.49 * scan);
          float beat = sin(uTime * (12.0 + 4.9 * aEnergy) + 4.3 * aPhase + 0.69 * scan);
          float applause = clap * reaction * (0.4 + 0.6 * pulse) * beat;
          p.y += 0.032 * arm * applause - head * 0.036 * nod;
          p.xz += facing * (0.093 * head * nod) + right * (0.034 * applause * arm);
        #endif
        float width = (0.83 + 0.17 * abs(dot(facing, sight))) * length(world[0].xyz);
        #ifdef TRACK_FIELD
          width *= photoWidth;
        #endif
        p.xz += right * position.x * width;
        p.xz += facing * lean + across * top * (sway * (0.043 + 0.13 * uAmp) + 0.027 * scan);
        p.y -= lean * lean * 0.55;
        p.xz += axis * (0.27 * uv.x * (1.0 - uv.x) * top);
        p.y += position.y * length(world[1].xyz) + top * (max(sway, 0.0) * uAmp * aEnergy * 0.23 + cheer * (0.075 + arm * 0.22));
        vec4 mvPosition = viewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mvPosition;
      `);
    shader.fragmentShader = "varying vec3 vClothingTint;\nvarying vec2 vFigure;\nvarying float vExposure;\n" + shader.fragmentShader
      .replace("#include <color_fragment>", /* glsl */ `
        // Retain the photographed face, shoes and cloth folds while varying the coats.
        float fabric = smoothstep(0.15, 0.37, vFigure.y) * (1.0 - smoothstep(0.71, 0.84, vFigure.y));
        float lightness = dot(diffuseColor.rgb, vec3(0.27, 0.63, 0.10));
        vec3 coat = mix(diffuseColor.rgb, vec3(lightness), 0.78) * vClothingTint;
        #ifdef STAND_FABRICS
          float cap = step(vSupporter, -0.5) * smoothstep(0.916, 0.953, vFigure.y);
          float bright = smoothstep(0.39, 0.64, lightness);
          vec3 textile = max(vec3(0.16), vClothingTint);
          vec3 dye = mix(vec3(1.0), textile, 0.71) * (0.46 + 0.54 * textile);
          coat = mix(coat, diffuseColor.rgb * dye, bright);
          diffuseColor.rgb *= mix(vec3(1.0), dye * 0.78, cap);
        #endif
        diffuseColor.rgb = mix(diffuseColor.rgb, coat, fabric);
        float falloff = 0.48 + 0.52 * smoothstep(0.08, 0.88, vFigure.y);
        vec3 skylight = mix(vec3(0.76, 0.88, 1.02), vec3(1.0, 0.99, 0.96), vExposure);
        float edgeLight = smoothstep(0.62, 0.89, vFigure.y) * smoothstep(0.57, 0.93, vFigure.x);
        diffuseColor.rgb *= skylight * vExposure * falloff * (0.92 + 0.34 * edgeLight);
      `);
    if (supporters) {
      // Both sheets are sRGB alpha cutouts. Keep a single material and
      // fetch just the selected portrait for each fragment.
      shader.fragmentShader = "#define STAND_FABRICS\nuniform sampler2D uSupporters;\nvarying float vSupporter;\n" +
        shader.fragmentShader.replace("#include <map_fragment>", `
          diffuseColor *= vSupporter > 0.5 ? texture2D(uSupporters, vMapUv) : texture2D(map, vMapUv);
        `);
    }
  };
  return material;
};

// ----- 背後のガラス張りの建物 -----

const FACADE_FRAGMENT = /* glsl */ `
  vec3 facadeN = normalize(vFacadeNormal);
  // 壁面の横方向の座標（正面は x、側面は z）
  float facadeU = abs(facadeN.z) > 0.5 ? vFacadeWorld.x : vFacadeWorld.z;
  float floorCoord = vFacadeWorld.y / 3.4;
  float floorFrac = fract(floorCoord);
  float bayFrac = fract(facadeU / 2.2);
  // 各階の床の帯（スパンドレル）と縦の方立て
  float edgeY = max(0.018, fwidth(floorCoord) * 0.52);
  float edgeX = max(0.012, fwidth(facadeU / 2.2) * 0.52);
  float slab = 1.0 - smoothstep(0.080 - edgeY, 0.080 + edgeY, abs(floorFrac - 0.08));
  float mullion = 1.0 - smoothstep(0.038 - edgeX, 0.038 + edgeX, min(bayFrac, 1.0 - bayFrac));
  float frame = max(slab, mullion) * (1.0 - step(0.5, facadeN.y));
  float facadeGlass = (1.0 - frame) * (1.0 - step(0.5, facadeN.y));
  vec2 facadeCell = vec2(floor(facadeU / 2.2), floor(floorCoord));
  // 連続する区画ごとに照度を変え、天井灯をガラス越しに見せる。
  float suite = hash21(vec2(floor(facadeCell.x / 3.0), facadeCell.y));
  float fixture = smoothstep(0.71, 0.74, floorFrac) * (1.0 - smoothstep(0.78, 0.81, floorFrac))
    * (1.0 - smoothstep(0.28, 0.32, abs(bayFrac - 0.5)));
  float facadeLit = step(suite, 0.64) * (0.36 + 0.64 * hash21(facadeCell + 7.0))
    * (0.09 * smoothstep(0.28, 0.86, floorFrac) + fixture * 0.96);
  // 床の帯・方立ての汚れ
  float facadeDirt = noise3(vFacadeWorld * 0.08).r * 0.6 + noise3(vFacadeWorld * 0.6).g * 0.4;
  vec3 frameTint = mix(vec3(0.11, 0.14, 0.14), vec3(0.42, 0.43, 0.42), slab);
  diffuseColor.rgb = mix(vec3(0.04, 0.06, 0.08), frameTint * (0.75 + 0.35 * facadeDirt), frame);
  // 屋上
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.3, 0.3, 0.29), step(0.5, facadeN.y));
`;

const FACADE_OUTPUT = /* glsl */ `
  {
    vec3 viewDir = normalize(vFacadeWorld - cameraPosition);
    float fresnel = 0.062 + 0.938 * pow(1.0 - clamp(dot(-viewDir, facadeN), 0.0, 1.0), 5.0);
    // ガラスには空が映り、明かりのついた窓は中が透けて見える。ガラスごとのわずかな歪みで映り込みを揺らす
    vec3 wobble = (noise3(vFacadeWorld * 0.05).rgb - 0.5) * 0.06;
    vec3 ray = reflect(viewDir, normalize(facadeN + wobble));
    // The projecting roof fills the upper reflection in each sloped pane.
    // The silvered lower edge catches the sky above the opposite trees.
    float soffit = smoothstep(0.02, 0.42, ray.y) * smoothstep(16.0, 24.0, vFacadeWorld.y);
    vec3 reflected = skyColor(ray) * fresnel * (1.0 - 0.79 * soffit);
    reflected += vec3(0.011, 0.023, 0.024) * (0.66 + 0.39 * suite + 0.31 * floorFrac);
    // A second, recessed layer of blinds shifts behind each pane at oblique
    // angles. Suppress slats once narrower than a pair of screen pixels.
    float blind = (vFacadeWorld.y + 1.4 * viewDir.y) * 8.0;
    float slat = (1.0 - smoothstep(0.16, 0.55, fwidth(blind))) * cos(6.2831853 * blind);
    float drawn = step(0.67, suite) * smoothstep(0.18 + 0.64 * hash21(facadeCell), 0.96, floorFrac);
    vec3 interior = vec3(1.0, 0.81, 0.58) * facadeLit * (1.0 - drawn);
    interior += drawn * vec3(0.091,0.097,0.086) * (1.0 + 0.29 * slat);
    reflected *= 0.39 + 0.36 * hash21(facadeCell) + 0.30 * (1.0 - floorFrac);
    outgoingLight = mix(outgoingLight, reflected + interior * (1.0 - fresnel), facadeGlass);
  }
`;

/** 背後の建物（箱）。窓のグリッド・空の映り込み・窓明かり */
export const createFacadeMaterial = (uniforms: CourseUniforms) => {
  const material = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.6, metalness: 0.1 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms, noise3DUniform());
    shader.vertexShader =
      "varying vec3 vFacadeWorld;\nvarying vec3 vFacadeNormal;\n" +
      shader.vertexShader.replace("#include <begin_vertex>", worldVaryingVertex("Facade"));
    shader.fragmentShader =
      "varying vec3 vFacadeWorld;\nvarying vec3 vFacadeNormal;\n" +
      COURSE_UNIFORMS_GLSL +
      NOISE_GLSL +
      NOISE3D_GLSL +
      SKY_GLSL +
      shader.fragmentShader
        .replace("#include <color_fragment>", "#include <color_fragment>\n" + FACADE_FRAGMENT)
        .replace("#include <opaque_fragment>", FACADE_OUTPUT + "\n#include <opaque_fragment>");
  };
  return material;
};

// ----- 屋根 -----

const ROOF_FRAGMENT = /* glsl */ `
  float roofUnder = step(normalize(vRoofNormal).y, -0.5);
  {
    vec3 n = normalize(vRoofNormal);
    vec3 p = vRoofWorld;
    vec3 color = diffuseColor.rgb;
    if (n.y < -0.5) {
      // 屋根の裏: 大梁（x 方向に 4 単位ごと）と母屋（z 方向に 1.5 単位ごと）、その間の天井板
      float beam = smoothstep(0.90, 0.96, abs(fract(p.x / 4.0) - 0.5) * 2.0);
      float purlin = smoothstep(0.92, 0.96, abs(fract(p.z / 1.5) - 0.5) * 2.0);
      color *= 0.27 + 0.16 * noise3(p * 0.15).r;
      color = mix(color, vec3(0.075, 0.086, 0.1), max(beam, purlin * 0.7));
    } else if (n.y > 0.5) {
      // 屋根の上: 金属板の継ぎ目と、低い側へ流れる雨だれの汚れ
      float seam = smoothstep(0.94, 0.98, abs(fract(p.x / 0.9) - 0.5) * 2.0);
      float streak = noise3(vec3(p.x * 0.6, p.y, p.z * 0.04)).g;
      color *= (0.85 + 0.15 * streak) * (1.0 - seam * 0.15);
    }
    diffuseColor.rgb = color;
  }
`;

/** 屋根（薄い箱）。裏側の鉄骨と上面の金属板 */
export const createRoofMaterial = () => {
  const material = new THREE.MeshStandardMaterial({ color: "#eeeeee", roughness: 0.5, metalness: 0.2 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, noise3DUniform());
    shader.vertexShader =
      "varying vec3 vRoofWorld;\nvarying vec3 vRoofNormal;\n" +
      shader.vertexShader.replace("#include <begin_vertex>", worldVaryingVertex("Roof"));
    shader.fragmentShader =
      "varying vec3 vRoofWorld;\nvarying vec3 vRoofNormal;\n" +
      NOISE3D_GLSL +
      shader.fragmentShader
        .replace("#include <color_fragment>", "#include <color_fragment>\n" + ROOF_FRAGMENT)
        // 屋根の裏には日が当たらないので、走路や観客席からの照り返しの分だけ明るくする
        .replace(
          "#include <emissivemap_fragment>",
          "#include <emissivemap_fragment>\n  totalEmissiveRadiance += diffuseColor.rgb * 0.18 * roofUnder;"
        );
  };
  return material;
};

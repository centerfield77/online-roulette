import * as THREE from "three";
import type { CrowdUniforms } from "./stands";
import type { PaddockViewer } from "./paddockGallery";
import { createSceneryShade } from "./sceneryShade";
import { NOISE3D_GLSL, noise3DUniform } from "./noise3d";

type Ring = [x: number, y: number, z: number, width: number, depth: number, shade?: number];
const outfits = ["camera", "parka", "cap", "coat", "paper", "hood"] as const;
type Outfit = typeof outfits[number];

// Coordinates in the shared 1024 x 2048 spectator atlas: eye centre, half
// width of the cheeks and the distance from the eyes to the chin, in pixels.
const portraits = [
  [132, 45, 34, 43], [391, 46, 30, 41], [642, 48, 32, 43], [892, 49, 33, 39],
  [138, 554, 29, 41], [384, 555, 30, 44], [657, 565, 33, 43], [904, 561, 29, 40],
] as const;
// Front panels on the same atlas, below any hands, newspapers and cameras.
// x centre, y top, width, height and luminance compensation for each fabric.
const jacketPanels = [
  [390, 182, 121, 102, 26], [643, 222, 127, 84, 14],
  [129, 680, 99, 192, 6.7], [895, 715, 119, 160, 4.5],
  [649, 717, 129, 63, 1.65],
] as const;

// Both the high shot from behind and the long lens from the infield see this row.
function spectatorGeometry(style: Outfit) {
  const positions: number[] = [], colors: number[] = [], parts: number[] = [], indices: number[] = [];
  const surface: number[] = [];
  const tint = new THREE.Color();
  // Per-vertex fabric categories let instances change coats and trousers
  // independently without multiplying the number of draw calls.
  function form(color: string, part: number, sides: number, ...rings: Ring[]) {
    tint.set(color);
    const start = positions.length / 3;
    for (const [x, y, z, width, depth, shade = 1] of rings) {
      for (let i = 0; i < sides; i++) {
        const a = i * 2 * Math.PI / sides;
        const front = Math.sin(a);
        const nose = part === 3 && front > 0.99 ? 0.021 * Math.max(0, 1 - Math.abs(y - 1.563) / 0.049) : 0;
        positions.push(x + Math.cos(a) * width, y, z + front * depth + nose);
        surface.push(Math.cos(a), (1.595 - y) / 0.097, front);
        colors.push(tint.r * shade, tint.g * shade, tint.b * shade);
        parts.push(part);
      }
    }
    for (let ring = 0; ring < rings.length - 1; ring++) {
      for (let i = 0; i < sides; i++) {
        const a = start + ring * sides + i, b = start + ring * sides + (i + 1) % sides;
        indices.push(a, a + sides, b, b, a + sides, b + sides);
      }
    }
    // Hidden cuffs and the ends of overlapping sleeves need no caps.
    if (part === 2) return;
    const last = start + (rings.length - 1) * sides;
    for (let k = 1; k < sides - 1; k++) {
      if (part !== 1 || rings.length > 4) indices.push(start, start + k, start + k + 1);
      indices.push(last, last + k + 1, last + k);
    }
  }
  const long = style === "coat", raised = style === "camera";
  const lean = raised ? 0.095 : style === "paper" ? 0.093 : style === "cap" ? 0.068 : 0.025;
  const feet = long ? 0.079 : 0.118;
  for (const side of [-1, 1]) {
    const x = side * feet, step = side * (raised ? 0.107 : 0.053);
    form("#26232a", 0, 6, [x,0.01,step+0.049,0.058,0.132], [x,0.067,step+0.049,0.061,0.138],
      [x,0.13,step,0.051,0.064]);
    form("#ffffff", 2, 6, [x,0.094,step,0.069,0.088,0.48], [x,0.146,step,0.081,0.095],
      [x,0.48,step*0.45+0.059,0.077,0.092], [side*0.093,0.83,0,0.1,0.12,0.56]);
  }

  const waist = long ? 0.61 : style === "parka" ? 0.757 : 0.82;
  const fit = long ? 0.18 : style === "hood" ? 0.203 : 0.191;
  form("#ffffff", 1, 8, [0,waist,0,0.215,0.145,0.52], [0,waist+0.03,0,0.216,0.158],
    [0,0.94,lean*0.14,0.211,0.147,0.95], [0,1.055,lean*0.35,fit,0.134,0.87],
    [0,1.246,lean*0.79,0.202,0.155], [0,1.364,lean,0.214,0.117],
    [0,1.402,lean,0.159,0.095], [0,1.439,lean,0.081,0.087,0.53]);
  for (const side of [-1, 1]) {
    const phone = style === "cap" || (long && side === 1);
    const relaxed = style === "parka" && side === -1;
    const elbow = side * (raised ? 0.246 : 0.229);
    const wrist = side * (raised ? 0.086 : phone ? 0.056 : style === "paper" ? 0.126 : relaxed ? 0.235 : 0.161);
    const y = raised ? 1.529 : phone ? 1.25 : style === "paper" ? 1.16 : relaxed ? 0.815 : 0.932;
    const z = raised ? 0.34 : phone ? 0.288 : style === "paper" ? 0.307 : relaxed ? 0.054 : 0.137;
    const ey = raised ? 1.248 : 1.097, ez = raised ? 0.248 : phone ? 0.136 : 0.04;
    form("#ffffff", 7, 6, [elbow,ey-0.052,ez,0.051,0.056,0.57], [elbow,ey,ez,0.072,0.082],
      [side*0.204,1.31,lean,0.078,0.101], [side*0.185,1.383,lean,0.045,0.065]);
    const sleeve: Ring[] = [[elbow,ey,ez,0.071,0.082,0.75],
      [(elbow+wrist)/2,(ey+y)/2,(ez+z)/2,0.061,0.071], [wrist,y,z,0.045,0.049,0.64]];
    form("#ffffff", 7, 6, ...(ey > y ? sleeve.reverse() : sleeve));
    if (raised || phone || relaxed || style === "paper") {
      const base = relaxed ? y - 0.119 : y - 0.03;
      form("#bf8865", 0, 5, [wrist,base,z,0.026,0.036], [wrist,base+0.064,z+0.008,0.038,0.045],
        [wrist,base+0.101,z+0.015,0.022,0.032]);
    }
  }
  const scarf = style === "paper" || long;
  form("#b28265", 0, 6, [0,1.403,lean,0.071,0.076,0.45], [0,1.55,lean+0.037,0.06,0.063,0.73]);
  const collar = scarf ? 0.114 : 0.091;
  form(scarf ? "#b79577" : "#353944", 5, 8, [0,1.374,lean,collar,0.106,0.47],
    [-0.011,1.416,lean,collar+0.012,0.119], [0,scarf ? 1.462 : 1.447,lean,0.085,0.087]);
  const head = lean + 0.046;
  // A projecting chin and nose sit in front of the cheek plane. The UVs stop
  // at the temples so the portrait never appears on the back of the head.
  form("#bd8a6a", 3, 12, [0,1.491,head+0.034,0.043,0.052],
    [0,1.524,head+0.012,0.071,0.087], [0,1.563,head+0.006,0.087,0.098],
    [0,1.596,head,0.091,0.101], [0,1.638,head-0.004,0.088,0.101],
    [0,1.664,head-0.019,0.063,0.07]);
  for (const side of [-1, 1]) {
    form("#bd8a6a", 0, 5, [0.087*side,1.541,head-0.01,0.011,0.016],
      [0.092*side,1.578,head,0.013,0.024], [0.087*side,1.599,head,0.009,0.018]);
  }
  form("#ffffff", 4, 10, [0,long ? 1.341 : 1.511,head-0.061,long ? 0.113 : 0.083,0.063,0.62],
    [0,1.581,head-0.046,0.099,0.073], [0,1.635,head-0.023,0.101,0.108],
    [0,1.679,head-0.012,0.093,0.101], [0,1.708,head-0.016,0.052,0.064,1.46]);
  if (style === "cap" || style === "hood") {
    form("#ffffff", 6, 10, [0,1.63,head,0.108,0.125,0.6], [0,1.643,head,0.114,0.129],
      [0,1.691,head,0.106,0.114], [0,1.732,head,0.049,0.064]);
    if (style === "cap") form("#ffffff", 6, 6, [0,1.621,head+0.13,0.102,0.057], [0,1.635,head+0.13,0.102,0.057]);
  }
  if (style === "camera" || style === "hood") {
    form("#292e34", 0, 8, [0,0.889,-0.158,0.143,0.065,0.5], [0,0.937,-0.187,0.161,0.101],
      [0,1.217,-0.157,0.142,0.11], [0,1.3,-0.127,0.102,0.084]);
    form("#51555b", 0, 6, [0,0.956,-0.254,0.126,0.054], [0,1.097,-0.248,0.115,0.058]);
  } else if (scarf) {
    form("#4a3328", 0, 5, [-0.191,0.782,-0.089,0.088,0.118], [-0.208,0.988,-0.092,0.079,0.1]);
    form("#4a3328", 0, 5, [-0.233,0.941,-0.096,0.029,0.029], [-0.089,1.137,-0.152,0.029,0.025],
      [0.134,1.39,-0.061,0.024,0.023]);
  }
  if (raised) {
    form("#212630", 0, 6, [0,1.477,0.332,0.105,0.067], [0,1.585,0.332,0.105,0.067]);
    form("#373f47", 0, 8, [0,1.49,0.412,0.057,0.106], [0,1.576,0.412,0.057,0.106]);
  } else if (style === "cap" || long) {
    const x = long ? 0.07 : 0;
    form("#384048", 0, 6, [x,1.235,0.319,0.048,0.012], [x,1.359,0.331,0.048,0.012]);
  } else if (style === "paper") {
    form("#e2dfd2", 8, 4, [0,1.086,0.316,0.191,0.022], [0,1.255,0.404,0.194,0.022]);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute("fabric", new THREE.Float32BufferAttribute(parts, 1));
  geometry.setAttribute("surface", new THREE.Float32BufferAttribute(surface, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export const coats = ["#41536d", "#766c60", "#2e3440", "#769ebd", "#e1d4bf", "#b6a094", "#b8b8b8", "#6c7866",
  "#36373e", "#9f4b56", "#c28556", "#ecebe4", "#3a485a", "#535152", "#282e38", "#d9cab3", "#e1d8d0"];
const pants = ["#202732", "#484349", "#988472", "#282526", "#2a4053"];

export function addTerraceSpectators(
  parent: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>,
  people: PaddockViewer[],
  uniforms: CrowdUniforms,
  random: () => number,
) {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88 });
  const atlas = parent.material.map;
  const varyings = `
    varying vec4 vCloth;
    varying vec4 vPortrait;
    varying vec3 vGarment;
    varying vec3 vPanel;
  `;
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, noise3DUniform(), {uTime: uniforms.uTime, uSpectators: {value: atlas}});
    shader.vertexShader = varyings + `
      attribute float fabric;
      attribute vec3 trousers;
      attribute vec3 surface;
      attribute vec4 portrait;
      attribute vec4 panel;
      attribute float panelGain;
      attribute vec4 motion;
      uniform float uTime;
    ` + shader.vertexShader
      .replace("#include <color_vertex>", `
        vec3 tint = vec3(1.0);
        if (fabric == 1.0 || fabric == 7.0) tint = instanceColor;
        if (fabric == 2.0) tint = trousers;
        if (fabric == 4.0) {
          float grey = (portrait.x == 132.0 || portrait.x == 657.0) ? 0.85 : 0.0;
          tint = mix(vec3(0.023,0.014,0.012), vec3(0.28,0.25,0.21), grey + motion.z * 0.13);
        }
        if (fabric == 5.0) tint = mix(vec3(0.46), instanceColor + vec3(0.60), motion.z);
        if (fabric == 6.0) tint = mix(trousers, instanceColor * 0.65 + vec3(0.045), motion.w);
        vColor.xyz = color * tint * motion.y;
        vCloth = vec4(position + vec3(motion.x, 0.0, motion.x * 0.72), motion.z);
        vGarment = vec3(position.x, position.z, fabric);
        vec2 jacketUV = vec2(position.x / 0.43, clamp((1.4 - position.y) / 0.59, 0.0, 1.0));
        vPanel.xy = (panel.xy + panel.zw * jacketUV) / vec2(1024.0, 2048.0);
        vPanel.y = 1.0 - vPanel.y;
        vPanel.z = panelGain;
        vec2 pixel = portrait.xy + portrait.zw * vec2(surface.x, clamp(surface.y, -0.86, 1.0));
        vPortrait.xy = vec2(pixel.x / 1024.0, 1.0 - pixel.y / 2048.0);
        vPortrait.z = fabric == 3.0 ? smoothstep(-0.08, 0.42, surface.z) : 0.0;
        vPortrait.w = motion.y;
      `)
      .replace("#include <begin_vertex>", `
        #include <begin_vertex>
        if (fabric == 4.0) {
          bool longHair = portrait.x == 391.0 || portrait.x == 138.0 || portrait.x == 904.0;
          float ends = 1.0 - smoothstep(1.51, 1.645, position.y);
          transformed.x *= 0.95 + 0.11 * motion.z + (longHair ? 0.16 * ends : 0.0);
          transformed.y -= (longHair ? 0.098 * motion.w : -0.019) * ends;
          transformed.y += (1.0 - ends) * (motion.z - 0.5) * 0.022 + position.x * 0.072;
        }
        // Weight shifts at the hips, then the head looks up or follows a horse.
        float phase = motion.x;
        float scan = sin(uTime * (0.49 + 0.066 * phase) + phase);
        float lean = sin(uTime * 0.92 + 2.1 * phase);
        float upper = smoothstep(0.46, 1.42, position.y);
        float nod = smoothstep(1.37, 1.54, position.y);
        float pitch = (0.04 + 0.17 * motion.w + 0.048 * lean) * nod;
        transformed.yz = mat2(cos(pitch), sin(pitch), -sin(pitch), cos(pitch))
          * (transformed.yz - vec2(1.49,0.116)) + vec2(1.49,0.116);
        float turn = nod * (scan * 0.32 + (motion.z - 0.5) * 0.46);
        float c = cos(turn), s = sin(turn);
        transformed.xz = mat2(c, s, -s, c) * (transformed.xz - vec2(0.0,0.145)) + vec2(0.0,0.145);
        transformed.x += upper * (0.032 * lean + 0.026 * scan + (motion.w - 0.5) * 0.09);
        transformed.z += upper * (0.027 * scan + (motion.z - 0.24) * 0.17);
        transformed.y -= upper * motion.z * motion.z * 0.046;
      `);
    shader.fragmentShader = NOISE3D_GLSL + varyings + "uniform sampler2D uSpectators;\n" +
      shader.fragmentShader.replace("#include <color_fragment>", `
        #include <color_fragment>
        vec2 folds = noise3(vCloth.xyz * vec3(1.7, 4.9, 1.3)).rg;
        float seam = abs(fract(vCloth.y * (6.4 + vCloth.w * 4.0) + folds.x * 0.46) - 0.5);
        float quilting = 1.0 - smoothstep(0.38, 0.53, vCloth.w) * 0.35 * (1.0 - smoothstep(0.0, 0.14, seam));
        float zip = (1.0 - smoothstep(0.006, 0.017, abs(vGarment.x))) * smoothstep(0.04, 0.12, vGarment.y);
        float jacket = float(abs(vGarment.z - 1.0) < 0.5);
        float sleeve = float(abs(vGarment.z - 7.0) < 0.5);
        diffuseColor.rgb *= mix(0.90 + folds.y * 0.18, quilting * (0.65 + 0.79 * folds.x), jacket + sleeve);
        if (jacket > 0.0) {
          vec4 panel = texture2D(uSpectators, vPanel.xy);
          float cloth = clamp(vPanel.z * dot(panel.rgb, vec3(0.25, 0.64, 0.11)), 0.14, 1.89);
          float front = smoothstep(0.03, 0.14, vGarment.y);
          diffuseColor.rgb *= mix(1.0, cloth, panel.a * 0.55 * front) * (1.0 - 0.44 * zip);
        }
        if (abs(vGarment.z - 4.0) < 0.5) {
          diffuseColor.rgb *= 0.61 + 0.78 * noise3(vCloth.xyz * vec3(5.6, 0.86, 4.2)).g;
        }
        if (abs(vGarment.z - 8.0) < 0.5) {
          float column = smoothstep(0.04, 0.11, abs(fract(vGarment.x * 12.0) - 0.5));
          float print = smoothstep(0.35, 0.58, fract(vCloth.y * 47.0));
          diffuseColor.rgb *= 1.0 - 0.33 * print * column;
        }
        if (vPortrait.z > 0.0) {
          vec4 face = texture2D(uSpectators, vPortrait.xy);
          diffuseColor.rgb = mix(diffuseColor.rgb, face.rgb * vPortrait.w * 1.26, vPortrait.z * face.a);
        }
      `);
  };
  const shape = new THREE.Object3D(), tint = new THREE.Color();
  const groups = outfits.map((): PaddockViewer[] => []);
  let previous = -1;
  for (const viewer of people) {
    let style = Math.floor(random() * outfits.length);
    if (style === previous) style = (style + 1 + Math.floor(random() * (outfits.length - 1))) % outfits.length;
    previous = style;
    groups[style].push(viewer);
  }
  const shade = createSceneryShade(people.length, 0.49);
  const projection = new THREE.Matrix4(), frustum = new THREE.Frustum();
  let index = 0;
  groups.forEach((viewers, group) => {
    if (!viewers.length) return;
    const geometry = spectatorGeometry(outfits[group]);
    geometry.computeBoundingBox();
    const batch = new THREE.InstancedMesh(geometry, material, viewers.length);
    const terrace = new THREE.Box3(), balcony = new THREE.Box3(), bounds = new THREE.Box3();
    const motion = new THREE.InstancedBufferAttribute(new Float32Array(viewers.length * 4), 4);
    const portrait = new THREE.InstancedBufferAttribute(new Float32Array(viewers.length * 4), 4);
    const panel = new THREE.InstancedBufferAttribute(new Float32Array(viewers.length * 4), 4);
    const panelGain = new THREE.InstancedBufferAttribute(new Float32Array(viewers.length), 1);
    const trousers = new THREE.InstancedBufferAttribute(new Float32Array(viewers.length * 3), 3);
    geometry.setAttribute("motion", motion);
    geometry.setAttribute("portrait", portrait);
    geometry.setAttribute("panel", panel);
    geometry.setAttribute("panelGain", panelGain);
    geometry.setAttribute("trousers", trousers);
    viewers.forEach(([x, y, z, angle, exposure = 1], i) => {
      const height = 0.9 + 0.2 * random(), width = height * (0.84 + 0.27 * random());
      shape.position.set(x, y + 0.006, z);
      shape.rotation.y = angle - Math.PI / 2 + (random() - 0.5) * 0.77;
      shape.scale.set(width, height, width);
      shape.updateMatrix();
      batch.setMatrixAt(i, shape.matrix);
      bounds.copy(geometry.boundingBox!).applyMatrix4(shape.matrix);
      (z < -35 ? balcony : terrace).union(bounds);
      batch.setColorAt(i, tint.set(coats[Math.floor(random() * coats.length)]));
      tint.set(pants[Math.floor(random() * pants.length)]);
      trousers.setXYZ(i, tint.r, tint.g, tint.b);
      const face = portraits[outfits[group] === "coat" ? [1, 4, 7][Math.floor(random() * 3)] : Math.floor(random() * portraits.length)];
      portrait.setXYZW(i, face[0], face[1], face[2], face[3]);
      const cloth = jacketPanels[Math.floor(random() * jacketPanels.length)];
      panel.setXYZW(i, cloth[0], cloth[1], cloth[2], cloth[3]);
      panelGain.setX(i, cloth[4]);
      motion.setXYZW(i, random() * 6.28, exposure * (0.82 + 0.25 * random()), random(), random());
      shade.setMatrixAt(index++, shape.matrix);
    });
    batch.receiveShadow = true;
    // A sphere around the long front row intersects almost every telephoto
    // shot, even with all the people behind or below the lens. Test its actual
    // boxes separately: the follow camera sits between the two banks.
    terrace.expandByScalar(0.22);
    balcony.expandByScalar(0.22);
    batch.onBeforeRender = (_renderer, _scene, camera) => {
      projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(batch.matrixWorld);
      frustum.setFromProjectionMatrix(projection);
      const visible = (!terrace.isEmpty() && frustum.intersectsBox(terrace))
        || (!balcony.isEmpty() && frustum.intersectsBox(balcony));
      batch.count = visible ? viewers.length : 0;
    };
    batch.onAfterRender = () => { batch.count = viewers.length; };
    parent.add(batch);
    parent.addEventListener("dispose", () => batch.dispose());
  });
  parent.add(shade);
  parent.addEventListener("dispose", () => {
    shade.dispose();
    material.dispose();
  });
}

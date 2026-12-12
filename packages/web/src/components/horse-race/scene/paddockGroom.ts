import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { ModelNode } from "./models";
import { contour, piping, sweptForm } from "./horseAnatomy";
import { GroomGait } from "./paddockGait";
import { NOISE3D_GLSL, noise3DUniform } from "./noise3d";

type Point = [number, number, number];
const { clamp, smoothstep } = THREE.MathUtils;

export function createGroomMaterial(faces: THREE.Texture, shirt: number) {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78 });
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, noise3DUniform());
    shader.uniforms.uGroomFace = { value: faces };
    shader.uniforms.uGroomShirt = { value: new THREE.Color(shirt) };
    shader.vertexShader = `
      attribute vec3 faceSample;
      attribute vec2 surfaceFinish;
      varying vec3 vFaceSample;
      varying vec2 vFinish;
      varying vec3 vClothPos;
    ` + shader.vertexShader.replace("#include <begin_vertex>", `
      #include <begin_vertex>
      vFaceSample = faceSample; vFinish = surfaceFinish; vClothPos = position;
    `);
    shader.fragmentShader = NOISE3D_GLSL + `
      uniform sampler2D uGroomFace;
      uniform vec3 uGroomShirt;
      varying vec3 vFaceSample;
      varying vec2 vFinish;
      varying vec3 vClothPos;
    ` + shader.fragmentShader.replace("#include <color_fragment>", `
      #include <color_fragment>
      vec3 p = vClothPos;
      float detail = 1.0 - smoothstep(0.001, 0.0035, length(fwidth(p)));
      float relief = 0.0;
      if (vFinish.y < -1.5) {
        // Tapered locks break up the outline. Fine fibres catch the light
        // along the head, without moving through the hair on head turns.
        float lock = noise3(p * vec3(12.0, 0.65, 12.0)).g - 0.5;
        diffuseColor.rgb *= 1.0 + 0.83 * lock;
        relief = 0.00058 * detail * lock;
      } else if (vFinish.y < -0.5) {
        // Keep pore and whisker detail in rest space, fading it on long lenses.
        vec3 portrait = texture2D(uGroomFace, vFaceSample.xy).rgb;
        diffuseColor.rgb = mix(diffuseColor.rgb, portrait, vFaceSample.z);
        vec2 skin = noise3(p * 8.5).rg - 0.5;
        relief = 0.00012 * detail * skin.g;
        diffuseColor.rgb *= 1.0 + 0.12 * skin.r + 0.065 * detail * skin.g;
      } else if (vFinish.y > 0.0) {
        if (vFinish.y > 0.9) diffuseColor.rgb *= uGroomShirt;
        float twill = noise3(p * vec3(7.0, 15.0, 7.0)).g - 0.5;
        float stress = 1.0 - smoothstep(0.0, 0.20, min(abs(p.y - 1.00), abs(p.y - 0.48)));
        vec3 cut = vec3(p.x, 4.5 * p.y + 1.7 * p.z + 0.12 * sin(9.0 * p.x + 18.0 * p.z), p.z);
        float folds = noise3(cut * 1.84).r;
        float crease = (0.5 - folds) * (0.26 + 0.74 * stress) * vFinish.y;
        diffuseColor.rgb *= 1.0 - 0.31 * crease + 0.16 * detail * twill;
        relief = 0.00011 * detail * twill - 0.0034 * crease;
      }
    `).replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\n roughnessFactor = vFinish.x;")
      .replace("#include <normal_fragment_maps>", `
        #include <normal_fragment_maps>
        vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition);
        vec3 tx = cross(dy, normal), ty = cross(normal, dx);
        float det = dot(dx, tx);
        normal = normalize(max(abs(det), 1e-12) * normal - sign(det) * (dFdx(relief) * tx + dFdy(relief) * ty));
      `);
  };
  return material;
}

type Finish = [color: string, roughness: number, fabric?: number];
type Weight = (x: number, y: number, z: number, t: number) => number;
const leather: Finish = ["#362c29", 0.46];
const black: Finish = ["#181d24", 0.51];
const iron: Finish = ["#aaaca7", 0.28];

/** Author garments once in the same neutral pose as the rig. All entrants
 * of a given build reuse the resulting buffers, including the skin weights. */
class Tailor {
  readonly pieces: THREE.BufferGeometry[] = [];
  readonly rig = new GroomGait();
  readonly skin: Finish;
  readonly shirt: Finish;
  readonly trim: Finish;
  readonly trousers: Finish;
  constructor(readonly female: boolean) {
    this.skin = [female ? "#cf987b" : "#b47b60", 0.71, -1];
    this.shirt = [female ? "#91abc2" : "#e0ddcf", 0.79, 1];
    this.trim = [female ? "#c8d6e2" : "#eee9dc", 0.68, 0.55];
    this.trousers = [female ? "#273548" : "#333844", 0.78, 0.72];
  }

  add(g: THREE.BufferGeometry, bone: THREE.Bone, finish: Finish, end?: THREE.Bone, weight?: Weight) {
    const p = g.getAttribute("position"), uv = g.getAttribute("uv");
    const color = new THREE.Color(finish[0]);
    const values = new Float32Array(p.count * 3);
    const faces = new Float32Array(p.count * 3);
    const surface = new Float32Array(p.count * 2);
    const ids = new Uint16Array(p.count * 4), weights = new Float32Array(p.count * 4);
    const a = this.rig.bones.indexOf(bone), b = end ? this.rig.bones.indexOf(end) : a;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const mix = weight?.(x, y, z, uv ? 1 - uv.getY(i) : 0) ?? 0;
      ids[i * 4] = a; ids[i * 4 + 1] = b;
      weights[i * 4] = 1 - mix; weights[i * 4 + 1] = mix;
      surface[i * 2] = finish[1]; surface[i * 2 + 1] = finish[2] ?? 0;
      let shade = 1;
      if (finish === this.skin) {
        if (y > 1.458) {
          const plate = this.female ? 1 : 0;
          const h = (y - 1.72 * 0.13) / 0.87;
          faces[i * 3] = (plate + clamp(0.523 + z * (this.female ? 6.18 : 5.85), 0.11, 0.89)) / 2;
          faces[i * 3 + 1] = clamp((this.female ? 0.516 : 0.528) + (h - 1.574) * 3.10, 0.025, 0.96);
          faces[i * 3 + 2] = smoothstep(y, 1.460, 1.492) * smoothstep(x, 0.023, 0.057)
            * (1 - smoothstep(Math.abs(z), 0.047, 0.073));
        }
        shade = 1 - 0.4 * Math.exp(-(((y - 1.447) / 0.055) ** 2));
      } else if (finish[2]) {
        const armpit = smoothstep(Math.abs(z), 0.118, 0.182) * Math.exp(-(((y - 1.236) / 0.070) ** 2));
        shade = 1 - 0.26 * armpit - 0.14 * Math.exp(-(((y - 0.96) / 0.024) ** 2));
      }
      values[i * 3] = color.r * shade;
      values[i * 3 + 1] = color.g * shade;
      values[i * 3 + 2] = color.b * shade;
    }
    for (const attr of Object.keys(g.attributes)) if (attr !== "position" && attr !== "normal") g.deleteAttribute(attr);
    g.setAttribute("color", new THREE.BufferAttribute(values, 3));
    g.setAttribute("faceSample", new THREE.BufferAttribute(faces, 3));
    g.setAttribute("surfaceFinish", new THREE.BufferAttribute(surface, 2));
    g.setAttribute("skinIndex", new THREE.BufferAttribute(ids, 4));
    g.setAttribute("skinWeight", new THREE.BufferAttribute(weights, 4));
    this.pieces.push(g);
  }
}

function head(tailor: Tailor, node: ModelNode) {
  const { female, rig, skin } = tailor;
  const add = (g: THREE.BufferGeometry, finish: Finish) => tailor.add(g, rig.head, finish);
  // Keep the original facial grid, helmet and ponytail. The shoulder and
  // chin belong to different bones, so cut the neck below the jawline.
  for (const { geometry: g, materialName } of node.parts) {
    if (!["Skin", "HairM", "Helmet"].includes(materialName)) {
      g.dispose();
      continue;
    }
    g.scale(1 / 1.5, (female ? 1.72 / 1.60 : 1) / 1.5, 1 / 1.5);
    if (materialName === "Skin") {
      const p = g.getAttribute("position"), index = g.index!;
      const triangles: number[] = [];
      for (let i = 0; i < index.count; i += 3) {
        const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2);
        if (Math.min(p.getY(a), p.getY(b), p.getY(c)) >= 1.458) triangles.push(a, b, c);
      }
      g.setIndex(triangles);
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        const h = (y - 1.72 * 0.13) / 0.87;
        const nose = Math.exp(-(((h - 1.525) / 0.031) ** 2 + (z / 0.020) ** 2));
        p.setX(i, x - 0.016 * nose * smoothstep(x, 0.066, 0.093));
      }
      g.computeVertexNormals();
    }
    add(g, materialName === "Skin" ? skin : materialName === "HairM" ? ["#211918", 0.64, -2] : ["#202631", 0.39]);
  }
  const hair: Finish = [female ? "#2f201c" : "#211d1c", 0.66, -2];
  const width = female ? 0.94 : 1;
  // Sculpted hair cap around the nape, with layered locks behind both ears.
  add(contour([[1.475, 0.056, 0.032, 0.018], [1.492, 0.066, 0.016, 0.050],
    [1.538, 0.079, 0.009, 0.070], [1.595, 0.092, -0.006, 0.087],
    [1.626, 0.088, -0.016, 0.085]], 24).rotateZ(Math.PI / 2).scale(1, 1, width), hair);
  for (const side of [-1, 1]) {
    const point = (x: number, y: number, z: number): Point => [x, y, side * width * z];
    for (let i = 0; i < 6; i++) {
      const a = i * 0.012;
      add(sweptForm([[0.007 - a, 1.628, side * width * (0.084 - a * 0.35), 0.013, 0.006],
        [-a, 1.575, side * width * (0.085 - a * 0.43), 0.013, 0.006],
        [-0.019 - a * 0.70, 1.544 - 0.009 * i, side * width * (0.078 - 0.70 * a), 0.002, 0.001]], 6), hair);
    }
    add(piping([point(0.020, 1.615, 0.090), point(0.029, 1.562, 0.088),
      point(0.023, 1.504, 0.080), point(0.037, 1.473, 0.054), point(0.052, 1.458, 0.030), point(0.057, 1.453, 0)], 0.005, 6), black);
    add(piping([point(0.017, 1.559, 0.093), point(0.011, 1.587, 0.093),
      point(-0.008, 1.583, 0.092), point(-0.011, 1.563, 0.092), point(0.002, 1.541, 0.090)], 0.0032), skin);
    add(piping([point(0.011, 1.565, 0.096), point(0.003, 1.573, 0.096), point(0.002, 1.554, 0.095)],
      0.0038), [female ? "#a36b58" : "#8c5744", 0.73]);
    add(piping([point(0.023, 1.608, 0.092), point(-0.018, 1.614, 0.100),
      point(-0.073, 1.615, 0.081), point(-0.114, 1.616, 0.028)], 0.0055), black);
    const panel: Point[] = [];
    for (let i = 0; i <= 12; i++) {
      const a = Math.PI * i / 12;
      panel.push(point((-0.011 + 0.091 * Math.cos(a)) * (female ? 0.96 : 1), 1.619 + 0.086 * Math.sin(a), 0.052));
    }
    add(piping(panel, 0.0015, 4), black);
  }
}

function torso(tailor: Tailor) {
  const { rig, female, shirt, trim, trousers, skin } = tailor;
  const add = (g: THREE.BufferGeometry, finish: Finish) => tailor.add(g, rig.chest, finish);
  const width = female ? 0.92 : 1;
  const loft = (sections: [number, number, number, number][], sides = 26) =>
    contour(sections, sides).rotateZ(Math.PI / 2).scale(1, 1, width);
  tailor.add(loft([[0.814, 0.058, -0.055, 0.131], [0.86, 0.098, -0.086, 0.173],
    [0.917, 0.106, -0.102, 0.175], [0.973, 0.106, -0.105, 0.169]]), rig.pelvis, trousers);
  tailor.add(loft([[0.92, 0.109, -0.109, 0.177], [0.928, 0.112, -0.112, 0.180],
    [0.953, 0.112, -0.112, 0.180], [0.961, 0.107, -0.107, 0.176]]), rig.pelvis, leather);
  tailor.add(piping([[0.113, 0.928, -0.024], [0.113, 0.952, -0.024], [0.113, 0.952, 0.024],
    [0.113, 0.928, 0.024], [0.113, 0.928, -0.024]], 0.0033, 6), rig.pelvis, iron);
  const body = loft([[0.941, 0.098, -0.10, 0.162], [0.964, 0.115, -0.119, 0.177],
    [0.982, 0.123, -0.128, 0.181], [1.018, 0.12, -0.124, 0.173], [1.048, 0.116, -0.115, 0.169],
    [1.117, 0.111, -0.117, female ? 0.155 : 0.171], [1.194, 0.114, -0.123, 0.179],
    [1.24, 0.116, female ? -0.14 : -0.127, 0.185], [1.283, 0.113, -0.116, 0.199],
    [1.335, 0.099, -0.097, 0.207], [1.36, 0.085, -0.079, 0.196],
    [1.386, 0.071, -0.062, 0.122], [1.411, 0.065, -0.059, 0.067]], 36);
  const p = body.getAttribute("position");
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const waist = Math.exp(-(((y - 1.010) / 0.079) ** 2));
    const fold = Math.sin(108 * y + 8 * x + 19 * z + Math.cos(27 * z)) * (0.0015 + 0.005 * waist);
    p.setXYZ(i, x * (1 + 7 * fold), y, z * (1 + 4 * fold));
  }
  body.computeVertexNormals();
  tailor.add(body, rig.pelvis, shirt, rig.chest, (_, y) => smoothstep(y, 0.953, 1.19));
  // Neck, folded collar, placket and an actual sewn breast pocket.
  tailor.add(loft([[1.358, 0.073, -0.066, 0.073], [1.416, 0.060, -0.057, 0.062],
    [1.46, 0.057, -0.055, 0.058], [1.509, 0.047, -0.047, 0.055]], 18), rig.chest, skin, rig.head,
    (_, y) => smoothstep(y, 1.402, 1.493));
  add(loft([[1.382, 0.073, -0.067, 0.083], [1.406, 0.071, -0.065, 0.074],
    [1.423, 0.065, -0.063, 0.068]], 22), trim);
  for (const s of [-1, 1]) {
    const lapel = new THREE.BufferGeometry();
    lapel.setAttribute("position", new THREE.Float32BufferAttribute([
      0.067, 1.413, 0.014 * s, 0.037, 1.428, 0.057 * s, 0.073, 1.377, 0.089 * s,
      0.095, 1.332, 0.079 * s, 0.091, 1.358, 0.021 * s], 3));
    const indices = [0, 1, 2, 0, 2, 4, 4, 2, 3];
    lapel.setIndex(s > 0 ? indices : indices.reverse());
    lapel.computeVertexNormals();
    add(lapel, trim);
  }
  add(contour([[1.274, -0.114, -0.122, 0.011], [1.307, -0.103, -0.113, 0.012],
    [1.356, -0.076, -0.088, 0.012], [1.392, -0.060, -0.068, 0.013]],
    10).rotateZ(Math.PI / 2), shirt);
  for (const [x, y] of [[0.119, 1.282], [0.107, 1.32], [0.085, 1.36]]) {
    add(new THREE.SphereGeometry(0.0041, 8, 6).translate(x, y, 0), iron);
  }
  const pocket = new THREE.PlaneGeometry(1, 1, 7, 5);
  const q = pocket.getAttribute("position");
  for (let i = 0; i < q.count; i++) {
    const u = q.getX(i), v = q.getY(i);
    const y = 1.23 + v * 0.091, z = (-0.072 - u * 0.078) * width;
    const x = (female ? 0.145 : 0.133) - (female ? 8 : 3) * (1.235 - y) ** 2;
    q.setXYZ(i, x * Math.sqrt(1 - (z / (0.19 * width)) ** 2), y, z);
  }
  pocket.computeVertexNormals();
  add(pocket, shirt);
  const seam: Point[] = [];
  for (let i = 0; i < 8; i++) seam.push([q.getX(i), q.getY(i), q.getZ(i)]);
  add(piping(seam, 0.0014, 4), trim);
}

function limbs(tailor: Tailor, side: number) {
  const { rig, trousers, shirt, trim, skin } = tailor;
  const { thigh, shin, shoe, sleeve, forearm, glove } = side < 0 ? rig.left : rig.right;
  const path = (a: THREE.Bone, b: THREE.Bone, t: number, d: number, w: number): [number, number, number, number, number] => {
    const p = a.position.clone().lerp(b.position, t);
    return [p.x, p.y, p.z, d, w];
  };
  const leg = sweptForm([
    path(thigh, shin, -0.03, 0.081, 0.073), path(thigh, shin, 0.14, 0.099, 0.087),
    path(thigh, shin, 0.34, 0.095, 0.079), path(thigh, shin, 0.71, 0.079, 0.067),
    path(thigh, shin, 0.91, 0.070, 0.063), path(thigh, shin, 0.99, 0.077, 0.065),
    path(shin, shoe, 0.063, 0.068, 0.061), path(shin, shoe, 0.13, 0.072, 0.061),
    path(shin, shoe, 0.32, 0.065, 0.058), path(shin, shoe, 0.59, 0.059, 0.053),
    path(shin, shoe, 0.76, 0.057, 0.052), path(shin, shoe, 0.81, 0.061, 0.056),
    path(shin, shoe, 0.88, 0.056, 0.052), path(shin, shoe, 0.964, 0.059, 0.051),
  ], 20);
  tailor.add(leg, thigh, trousers, shin, (_, __, ___, t) => smoothstep(t * 13, 4, 6.2));
  const local = (g: THREE.BufferGeometry, bone: THREE.Bone, finish: Finish) =>
    tailor.add(g.applyQuaternion(bone.quaternion).translate(...bone.position.toArray()), bone, finish);
  local(contour([[-0.065, -0.03, -0.077, 0.032], [-0.051, -0.029, -0.078, 0.045],
    [0.063, -0.05, -0.078, 0.052], [0.137, -0.047, -0.078, 0.057],
    [0.172, -0.043, -0.072, 0.04], [0.187, -0.043, -0.067, 0.014]], 14), shoe, black);
  local(contour([[-0.065, 0.013, -0.044, 0.022], [-0.051, 0.04, -0.057, 0.047],
    [0.018, 0.052, -0.057, 0.051], [0.068, 0.005, -0.062, 0.054],
    [0.127, -0.015, -0.060, 0.055], [0.164, -0.019, -0.056, 0.042],
    [0.186, -0.037, -0.053, 0.015]], 16), shoe, ["#282524", 0.41]);
  for (let i = 0; i < 4; i++) {
    const x = 0.048 + 0.013 * i, y = 0.026 - 0.008 * i;
    local(piping([[x, y - 0.014, -0.034], [x + 0.005, y, 0], [x, y - 0.014, 0.034]], 0.002), shoe, black);
  }

  const sleeveForm = sweptForm([[0.001, 1.367, side * 0.129, 0.009, 0.018],
    [0.002, 1.359, side * 0.152, 0.035, 0.035], [0.002, 1.347, side * 0.166, 0.056, 0.052],
    path(sleeve, forearm, 0.06, 0.067, 0.066), path(sleeve, forearm, 0.14, 0.071, 0.068),
    path(sleeve, forearm, 0.31, 0.065, 0.063), path(sleeve, forearm, 0.51, 0.058, 0.059)], 20);
  tailor.add(sleeveForm, rig.chest, shirt, sleeve, (_, __, ___, t) => smoothstep(t, 0.13, 0.68));
  tailor.add(sweptForm([path(sleeve, forearm, 0.44, 0.063, 0.062), path(sleeve, forearm, 0.489, 0.061, 0.061),
    path(sleeve, forearm, 0.522, 0.059, 0.060)], 16), sleeve, trim);
  if (side < 0) tailor.add(sweptForm([path(sleeve, forearm, 0.234, 0.070, 0.068),
    path(sleeve, forearm, 0.34, 0.068, 0.066)], 20), sleeve, ["#198556", 0.69, 0.42]);
  tailor.add(sweptForm([
    path(sleeve, forearm, 0.34, 0.052, 0.046), path(sleeve, forearm, 0.56, 0.048, 0.046),
    path(sleeve, forearm, 0.78, 0.043, 0.037), path(sleeve, forearm, 0.87, 0.039, 0.036),
    path(sleeve, forearm, 0.955, 0.039, 0.035), path(forearm, glove, 0.15, 0.038, 0.036),
    path(forearm, glove, 0.34, 0.038, 0.035), path(forearm, glove, 0.60, 0.032, 0.032),
    path(forearm, glove, 0.83, 0.026, 0.028), path(forearm, glove, 1, 0.024, 0.025),
  ], 18), sleeve, skin, forearm, (_, __, ___, t) => smoothstep(t * 9, 3, 5));
  tailor.add(sweptForm([path(forearm, glove, 0.82, 0.029, 0.030),
    path(forearm, glove, 0.87, 0.03, 0.03), path(forearm, glove, 1.04, 0.027, 0.028)], 14), forearm, leather);
  local(contour([[-0.016, 0.020, -0.020, 0.025], [0.022, 0.031, -0.028, 0.030],
    [0.048, 0.031, -0.033, 0.033], [0.063, 0.021, -0.026, 0.029]], 14), glove, leather);
  for (let i = 0; i < 4; i++) {
    const y = 0.023 - 0.016 * i;
    local(piping([[0.047, y, side * 0.024], [0.077, y, side * 0.024],
      [0.090, y, side * 0.004], [0.086, y, -side * 0.015], [0.071, y, -side * 0.020]], 0.0085, 7), glove, leather);
  }
  local(piping([[0.024, 0.016, -side * 0.018], [0.045, 0.026, -side * 0.025],
    [0.066, 0.018, -side * 0.025], [0.074, 0.007, -side * 0.022]], 0.012, 8), glove, leather);
}

export function createGroomGeometry(node: ModelNode, female: boolean) {
  const tailor = new Tailor(female);
  head(tailor, node);
  torso(tailor);
  limbs(tailor, -1);
  limbs(tailor, 1);
  const geometry = mergeGeometries(tailor.pieces)!;
  tailor.pieces.forEach(g => g.dispose());
  return geometry;
}

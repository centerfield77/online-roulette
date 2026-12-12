import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { ModelNode } from "./models";
import { contour, piping, sweptForm } from "./horseAnatomy";

export function createGroomMaterial(faces: THREE.Texture) {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78 });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uGroomFace = { value: faces };
    shader.vertexShader = `
      attribute vec3 faceSample;
      attribute vec3 surfaceFinish;
      varying vec3 vFaceSample;
      varying vec2 vFinish;
      varying vec3 vClothPos;
    ` + shader.vertexShader.replace("#include <begin_vertex>", `
      #include <begin_vertex>
      vFaceSample = faceSample; vFinish = surfaceFinish.xy;
      vClothPos = vec3(position.x / 1.5, surfaceFinish.z, position.z / 1.5);
    `);
    shader.fragmentShader = `
      uniform sampler2D uGroomFace;
      varying vec3 vFaceSample;
      varying vec2 vFinish;
      varying vec3 vClothPos;
    ` + shader.fragmentShader.replace("#include <color_fragment>", `
      #include <color_fragment>
      if (vFaceSample.z > 0.0) diffuseColor.rgb = mix(diffuseColor.rgb, texture2D(uGroomFace, vFaceSample.xy).rgb, vFaceSample.z);
      float twill = sin(vClothPos.y * 1800.0 + vClothPos.z * 850.0);
      float weave = 1.0 - smoothstep(0.0002, 0.003, max(fwidth(vClothPos.y), fwidth(vClothPos.z)));
      vec3 cloth = vClothPos;
      float waist = exp(-pow(abs(cloth.y - 1.05) / 0.12, 2.0));
      float chest = exp(-pow(abs(cloth.y - 1.29) / 0.11, 2.0)) * smoothstep(0.03, 0.14, abs(cloth.z));
      float bias = sin(cloth.z * 21.0 + cloth.x * 25.0);
      float drape = sin(cloth.y * 124.0 + cloth.z * 32.0 + 4.0 * bias);
      float crease = pow(max(0.0, 0.5 - 0.5 * drape), 4.0) * (0.14 * waist + 0.13 * chest);
      float fiber = sin(cloth.z * 320.0 + cloth.y * 64.0) * sin(cloth.y * 298.0);
      diffuseColor.rgb *= 1.0 + vFinish.y * (weave * (0.075 * twill + 0.035 * fiber) - crease);
      if (vFinish.y > 0.9 && cloth.x > 0.05) {
        // Left breast pocket and topstitch on the outside of the cotton polo.
        vec2 pocket = abs((cloth.zy - vec2(-0.062, 1.226)) / vec2(0.034, 0.041));
        float edge = max(pocket.x, pocket.y);
        float stitch = 1.0 - smoothstep(0.01, 0.07, abs(edge - 1.0));
        diffuseColor.rgb *= 1.0 - 0.14 * stitch - 0.05 * (1.0 - smoothstep(0.89, 1.0, edge));
        float seam = 1.0 - smoothstep(0.001, 0.003, abs(abs(cloth.z) - 0.009));
        diffuseColor.rgb *= 1.0 - 0.22 * seam * smoothstep(1.269, 1.280, cloth.y);
      }
    `).replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\n roughnessFactor = vFinish.x;");
  };
  return material;
}

/** Details in the same metre-based coordinates as the Blender source. They
 * share the torso pivot and get batched with the imported geometry below. */
function uniformDetails(female: boolean) {
  const height = female ? 1.60 / 1.72 : 1;
  const sx = female ? 1.32 : 1.5, sy = height * 1.5, sz = female ? 1.23 : 1.5;
  const leather = new THREE.Color("#382f2b");
  const parts = [
    { materialName: "Belt", color: leather, geometry: contour([
      [0.918, 0.102, -0.102, 0.172], [0.926, 0.109, -0.109, 0.179],
      [0.950, 0.110, -0.110, 0.18], [0.958, 0.108, -0.108, 0.177],
    ], 24).rotateZ(Math.PI / 2).scale(sx, sy, sz) },
    { materialName: "Buckle", color: new THREE.Color("#b1aba0"),
      geometry: piping([[0.112, 0.922, -0.021], [0.112, 0.950, -0.021], [0.112, 0.950, 0.021],
        [0.112, 0.922, 0.021], [0.112, 0.922, -0.021]], 0.003, 6).scale(sx, sy, sz) },
    { materialName: "Glove", color: leather, geometry: sweptForm([
      [0.274, 1.134, 0.288, 0.029, 0.028], [0.28, 1.136, 0.288, 0.031, 0.030],
      [0.300, 1.144, 0.289, 0.028, 0.026], [0.309, 1.146, 0.289, 0.026, 0.023],
    ], 12).scale(sx, sy, sz) },
    { materialName: "Glove", color: leather,
      geometry: piping([[0.309, 1.156, 0.276], [0.331, 1.169, 0.266],
        [0.354, 1.162, 0.270], [0.365, 1.154, 0.287]], 0.012, 8).scale(sx, sy, sz) },
  ];
  for (const side of [-1, 1]) {
    // Rolled collar folds from the neck down onto the front of the shirt.
    const lapel = new THREE.BufferGeometry();
    lapel.setAttribute("position", new THREE.Float32BufferAttribute([
      0.067, 1.413, 0.014 * side, 0.037, 1.428, 0.057 * side,
      0.064, 1.377, 0.089 * side, 0.091, 1.332, 0.079 * side, 0.088, 1.358, 0.021 * side,
    ], 3));
    const indices = [0, 1, 2, 0, 2, 4, 4, 2, 3];
    lapel.setIndex(side > 0 ? indices : indices.reverse());
    lapel.scale(female ? 1.35 : 1.5, height * 1.5, female ? 1.30 : 1.5);
    lapel.computeVertexNormals();
    parts.push({ geometry: lapel, materialName: "Collar", color: new THREE.Color(female ? "#91a6b7" : "#e5dfcd") });
    const chin = piping([[0.018, 1.619, 0.088 * side], [0.027, 1.558, 0.088 * side],
      [0.024, 1.504, 0.080 * side], [0.037, 1.473, 0.054 * side], [0.052, 1.456, 0.030 * side],
      [0.057, 1.453, 0]], 0.005, 6);
    chin.scale(female ? 1.44 : 1.5, height * 1.5, female ? 1.41 : 1.5);
    if (female) chin.translate(0, 0.003, 0);
    parts.push({ geometry: chin, materialName: "Chinstrap", color: new THREE.Color("#282521") });
  }
  return parts;
}

/** Bake materials, anatomical occlusion, fabric folds and facial projection into a single
 * mesh for each animated pivot. Head, fingers and uniform now share a single draw. */
export function createGroomMesh(node: ModelNode, name: string, material: THREE.Material) {
  const female = name.startsWith("GroomB");
  const scaleY = 1.5 * (female ? 1.60 / 1.72 : 1);
  const pieces: THREE.BufferGeometry[] = [];
  const parts = name.endsWith("_Body") ? [...node.parts, ...uniformDetails(female)] : node.parts;
  const hair = new THREE.Color("#221c1b"), glove = new THREE.Color("#433833");
  for (const { geometry, materialName, color: originalColor } of parts) {
    // The portrait contains the actual eyelids, iris, eyebrows and lips.
    if (["EyeWhite", "Iris", "Pupil", "Brow", "Lips"].includes(materialName)) {
      geometry.dispose();
      continue;
    }
    const position = geometry.getAttribute("position");
    const face = new Float32Array(position.count * 3);
    const rgb = new Float32Array(position.count * 3);
    const finish = new Float32Array(position.count * 3);
    const skin = materialName === "Skin", polo = materialName === "GroomShirt", slacks = materialName === "GroomPants";
    const base = skin ? new THREE.Color(female ? "#ce9980" : "#ae775c") : polo ? new THREE.Color(female ? "#8298aa" : "#d9d6c9") : originalColor;
    const color = new THREE.Color();
    const roughness = materialName === "Helmet" ? 0.32 : materialName === "GroomShoes" ? 0.46 : skin ? 0.79 : 0.86;
    for (let i = 0; i < position.count; i++) {
      const py = (position.getY(i) + node.origin.y) / scaleY;
      const px = (position.getX(i) + node.origin.x) / 1.5;
      const pz = (position.getZ(i) + node.origin.z) / 1.5;
      let shade = 1;
      color.copy(base);
      if (skin) {
        const authoredY = (py - 1.72 * 0.13) / 0.87;
        if (py > 1.44) {
          // Register eyes, nose and mouth to the portrait. The compressed jaw
          // and the ear remain shaded skin, clear of the photo background.
          face[i * 3] = (Number(female) + THREE.MathUtils.clamp(0.522 + pz * (female ? 6.2 : 5.85), 0.11, 0.89)) / 2;
          face[i * 3 + 1] = THREE.MathUtils.clamp((female ? 0.516 : 0.528) + (authoredY - 1.574) * 3.10, 0.025, 0.96);
          face[i * 3 + 2] = THREE.MathUtils.smoothstep(py, 1.462, 1.50) * THREE.MathUtils.smoothstep(px, 0.020, 0.060)
            * (1 - THREE.MathUtils.smoothstep(Math.abs(pz), 0.050, 0.073));
          const nose = Math.exp(-(((authoredY - 1.525) / 0.031) ** 2 + (pz / 0.020) ** 2));
          position.setX(i, position.getX(i) - 0.024 * nose * THREE.MathUtils.smoothstep(px, 0.066, 0.093));
          const nape = THREE.MathUtils.smoothstep(py, 1.48, 1.55) * THREE.MathUtils.smoothstep(-px, 0.005, 0.035);
          color.lerp(hair, nape);
        } else {
          // Tight gloves gather at the wrists. Flatten the authored round palms
          // and let the existing fingers project around the lead and below the cuff.
          const x = px / (female ? 0.88 : 1);
          const lead = x > 0.27, free = py < 0.94;
          if (lead || free) {
            const cuff = lead ? x - 0.27 : 0.94 - py;
            color.lerp(glove, THREE.MathUtils.smoothstep(cuff, 0.003, 0.010));
            const side = (lead ? 0.290 : -0.253) * (female ? 0.82 : 1);
            const taper = THREE.MathUtils.smoothstep(cuff, 0.025, 0.058);
            position.setZ(i, position.getZ(i) - (pz - side) * 0.34 * taper);
            if (lead) position.setY(i, position.getY(i) - (py - 1.150) * scaleY * 0.26 * taper);
            else {
              position.setX(i, position.getX(i) - 0.008 * THREE.MathUtils.smoothstep(x, 0.051, 0.071));
              position.setY(i, position.getY(i) - 0.024 * THREE.MathUtils.smoothstep(-py, -0.865, -0.818));
            }
          }
        }
        shade -= 0.29 * Math.exp(-(((py - 1.44) / 0.045) ** 2));
      } else if (polo || slacks) {
        const angle = Math.atan2(pz, px);
        const crease = Math.sin(py * 108 + angle * 2 + Math.sin(pz * 20));
        const location = polo ? 1.04 : 0.47;
        const influence = Math.exp(-(((py - location) / 0.13) ** 2));
        const fold = influence * (0.008 * crease + 0.0024 * Math.sin(py * 171 - pz * 9));
        const len = Math.max(0.04, Math.hypot(px, pz));
        position.setX(i, position.getX(i) + fold * px / len);
        position.setZ(i, position.getZ(i) + fold * pz / len);
        if (slacks && name.includes("_Leg")) {
          // The upper trouser cuffs must stay inside the hip as each leg swings.
          const tuck = 1 - 0.22 * THREE.MathUtils.smoothstep(py, 0.80, 0.94);
          position.setX(i, position.getX(i) * tuck);
          position.setZ(i, position.getZ(i) * tuck);
        }
        const neck = Math.exp(-(((py - 1.394) / 0.026) ** 2)) * (1 - THREE.MathUtils.smoothstep(Math.abs(pz), 0.06, 0.14));
        shade = 0.91 + 0.13 * crease * influence - 0.30 * neck;
      }
      rgb.set([color.r * shade, color.g * shade, color.b * shade], i * 3);
      finish.set([roughness, polo ? 1 : slacks ? 0.54 : 0, py], i * 3);
    }
    if (skin || polo || slacks) geometry.computeVertexNormals();
    for (const attr of Object.keys(geometry.attributes)) if (!["position", "normal"].includes(attr)) geometry.deleteAttribute(attr);
    geometry.setAttribute("color", new THREE.BufferAttribute(rgb, 3));
    geometry.setAttribute("faceSample", new THREE.BufferAttribute(face, 3));
    geometry.setAttribute("surfaceFinish", new THREE.BufferAttribute(finish, 3));
    pieces.push(geometry);
  }
  const merged = mergeGeometries(pieces)!;
  for (const piece of pieces) piece.dispose();
  if (name.endsWith("LegL") || name.endsWith("LegR")) {
    const position = merged.getAttribute("position"), bendShape = position.clone();
    const knee = -node.origin.y * 0.49;
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i), dy = position.getY(i) - knee;
      const bend = -0.76 * (1 - THREE.MathUtils.smoothstep(dy, -0.12, 0.12));
      bendShape.setXY(i, x * Math.cos(bend) - dy * Math.sin(bend), knee + x * Math.sin(bend) + dy * Math.cos(bend));
    }
    merged.morphAttributes.position = [bendShape];
  }
  const mesh = new THREE.Mesh(merged, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

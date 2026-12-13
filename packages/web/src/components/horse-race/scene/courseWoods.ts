import * as THREE from "three";
import { racePlantings } from "./infieldLayout";
import { canopyExposure } from "./sceneryShade";
import { COURSE_UNIFORMS_GLSL, WIND_GLSL, type CourseUniforms } from "./surfaceCommon";

// Each branch has a fixed position on the tree. Only the leafy sprays turn
// towards the lens, so the structure has parallax in a travelling shot.
function foliageMaterial(atlas: THREE.Texture, uniforms: CourseUniforms) {
  const material = new THREE.MeshBasicMaterial({ map: atlas, alphaTest: 0.32, side: THREE.DoubleSide });
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = COURSE_UNIFORMS_GLSL + WIND_GLSL + `
      attribute vec4 spray;
      attribute vec2 canopySun;
      varying vec3 vTint;
      varying vec2 vTip;
    ` + shader.vertexShader
      .replace("#include <uv_vertex>", `
        #include <uv_vertex>
        float lateral = step(4.0, spray.x);
        float tile = spray.x - 4.0 * lateral;
        float seed = spray.y;
        float swing = fract(seed * 41.8);
        float u = mix(uv.x, 1.0 - uv.x, step(0.5, swing));
        // Keep the whole crown on the main stem. Draw lateral sprays from
        // either shoulder of the crown so they do not grow duplicate trunks.
        float low = tile == 3.0 ? 0.17 : 0.213;
        float high = tile == 3.0 ? 0.992 : 0.875;
        vec2 sampleUV = vec2(mix(0.006, 0.994, u), mix(low, high, uv.y));
        if (lateral > 0.0) {
          float edge = tile == 3.0 ? 0.08 : 0.006;
          float limb = mix(edge, 0.53 + 0.16 * swing, u);
          sampleUV = vec2(seed < 0.5 ? limb : 1.0 - limb, mix(0.33 + 0.11 * swing, high, uv.y));
        }
        vMapUv = (vec2(mod(tile, 2.0), 1.0 - floor(tile * 0.5)) + sampleUV) * 0.5;
      `)
      .replace("#include <project_vertex>", `
        mat4 world = modelMatrix * instanceMatrix;
        vec3 p = world[3].xyz;
        vec2 dir = normalize(cameraPosition.xz - p.xz + vec2(0.001, 0.0));
        vec2 right = vec2(dir.y, -dir.x);
        vec2 size = vec2(length(world[0].xyz), length(world[1].xyz));
        vec2 c = uv * 2.0 - 1.0;
        vTip = c * lateral;
        float mound = max(0.0, 1.0 - dot(c, c) * 0.74);
        float curl = sin(uv.x * 8.0 + seed * 17.0) * 0.075;
        float taper = (tile == 3.0 ? 0.21 : 0.08) * uv.y * uv.y;
        p.xz += right * size.x * (0.5 * c.x * (1.0 - taper) + (swing - 0.5) * uv.y * 0.17)
              + dir * (size.x * 0.18 * mound);
        p.y += size.y * (uv.y * (0.97 + curl) + c.x * (seed - 0.5) * (0.21 * uv.y + 0.16 * lateral));
        // A gust travels through adjoining trees. The finer branches have
        // a shorter natural period and move more than a central crown.
        float wave = 0.60 * windStrength(p.xz) + 0.16 * sin(uTime * 1.8 + seed * 33.0);
        p.xz += uWindDir * uWindStrength * (size.y * 0.035 + 0.08) * wave * uv.y;
        vec2 n = right * c.x + dir * mound;
        vec3 normalWS = normalize(vec3(n.x, c.y + 0.2, n.y));
        float light = max(0.0, dot(normalWS, uSunDir));
        // Lower branches sit in the shade of the outer crown. The soft
        // falloff keeps separate sprays from reading as flat cutouts.
        float sky = 0.34 + 0.55 * smoothstep(0.05, 0.92, uv.y);
        float transmission = max(0.0, -dot(dir, uSunDir.xz)) * (1.0 - mound);
        vec3 tint = mix(vec3(0.43, 0.76, 1.01), vec3(1.16, 1.08, 0.78), spray.z);
        // Interpolate the sun exposure baked at the branch and at its
        // highest leaves. The shaded interior still receives skylight.
        vec2 base = world[3].xz;
        float gap = 0.5 + 0.29 * sin(dot(base, vec2(0.29, 0.47)))
                        + 0.21 * sin(dot(base, vec2(-0.83, 0.31)) + 1.7 * c.y);
        float open = mix(canopySun.x, canopySun.y, smoothstep(0.12, 0.91, uv.y));
        float sunlit = (0.67 * light + 0.32 * transmission) * (1.0 - uCloudCover) * open;
        vec3 indirect = vec3(0.85, 0.95, 1.07) * sky * (0.57 + 0.46 * open);
        vec3 direct = vec3(1.22, 1.08, 0.83) * sunlit * (0.39 + 1.25 * gap);
        vTint = tint * spray.w * (indirect + direct);
        vTint *= mix(vec3(1.0), vec3(0.76, 0.80, 0.86), uWetness);
        vec4 mvPosition = viewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mvPosition;
      `);
    shader.fragmentShader = "varying vec3 vTint;\nvarying vec2 vTip;\n" + shader.fragmentShader.replace("#include <color_fragment>", `
      #include <color_fragment>
      // At the cut edges of a spray only the sunlit leaf tips remain.
      float edge = dot(vTip, vTip);
      diffuseColor.a *= 1.0 - smoothstep(0.44, 1.0, edge - min(0.21, diffuseColor.g));
      diffuseColor.rgb *= vTint;`);
  };
  return material;
}

/** The middle distance is visible above the hedge through most of the back
 * straight. Keep the timber and all layers of foliage to two draw calls. */
export function createCourseWoods(
  atlas: THREE.Texture, uniforms: CourseUniforms, detailed: boolean, groundAt: (x: number, z: number) => number,
) {
  const group = new THREE.Group();
  const foliage = foliageMaterial(atlas, uniforms);
  const bark = new THREE.MeshStandardMaterial({ roughness: 0.96 });
  const limb = new THREE.CylinderGeometry(0.55, 1, 1, 6, 1, true);
  const crown = new THREE.PlaneGeometry(1, 1, detailed ? 4 : 2, 3).translate(0, 0.5, 0);
  const trees = racePlantings();
  const exposure = canopyExposure(trees, uniforms.uSunDir.value, groundAt);
  const tall = trees.filter(tree => !tree.shrub).length;
  const forks = detailed ? 3 : 2;
  const stems = new THREE.InstancedMesh(limb, bark, tall * (2 + forks));
  const sprays = new THREE.InstancedMesh(crown, foliage, trees.length + tall * forks);
  const variety = new THREE.InstancedBufferAttribute(new Float32Array(sprays.count * 4), 4);
  crown.setAttribute("spray", variety);
  const canopySun = new THREE.InstancedBufferAttribute(new Float32Array(sprays.count * 2), 2);
  crown.setAttribute("canopySun", canopySun);
  const pose = new THREE.Object3D(), matrix = new THREE.Matrix4(), direction = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const wood = new THREE.Color("#695443");
  let index = 0, leaf = 0;
  let seed = 18272;
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  function branch(a: THREE.Vector3, b: THREE.Vector3, width: number, shade: number) {
    direction.subVectors(b, a);
    pose.position.lerpVectors(a, b, 0.5);
    pose.scale.set(width, direction.length() * 1.08, width);
    pose.quaternion.setFromUnitVectors(up, direction.normalize());
    pose.updateMatrix();
    stems.setMatrixAt(index, pose.matrix);
    stems.setColorAt(index++, wood.clone().multiplyScalar(shade));
  }
  function spray(tree: typeof trees[number], x: number, y: number, z: number, w: number, h: number, tile: number, hue: number, light: number) {
    sprays.setMatrixAt(leaf, matrix.makeScale(w, h, w).setPosition(x, y, z));
    canopySun.setXY(leaf, exposure(tree, x, y + 0.15 * h, z), exposure(tree, x, y + 0.90 * h, z));
    variety.setXYZW(leaf++, tile, random(), hue, light);
  }
  const root = new THREE.Vector3(), fork = new THREE.Vector3(), tip = new THREE.Vector3();
  for (const tree of trees) {
    const {x, z, height: h, shrub, roadside} = tree;
    const y = groundAt(x,z);
    const hue = random(), roll = random();
    if (shrub) {
      // Low, spreading clumps cover the exposed ground between larger trees.
      spray(tree, x, y - h * 0.24, z, h * (1.24 + random() * 0.63), h * (0.94 + 0.27 * roll),
        roll < 0.8 ? 1 : 3, hue, 0.44 + 0.36 * random());
      continue;
    }
    const tile = roadside ? (roll < 0.045 ? 0 : roll < 0.19 ? 3 : 1) :
      roll < 0.07 ? 0 : roll < 0.13 ? 2 : roll < 0.71 ? 1 : 3;
    const w = h * (tile === 3 ? 0.43 + random() * 0.41 : 0.69 + random() * 0.43);
    const base = (tile === 3 ? 0.1 : roadside ? 0.29 : 0.21) + random() * 0.13;
    const radius = h * (0.016 + random() * 0.018);
    const slope = (random() - 0.5) * h * 0.12;
    root.set(x, y - 0.24, z);
    fork.set(x + slope, y + h * base, z + slope * 0.47);
    tip.lerpVectors(root, fork, 0.24);
    // The lower bole is in the shadow of its own crown. Neighbouring
    // trees shade the exposed side of the fork and its branches as well.
    const barkLight = 0.50 + 0.50 * exposure(tree, fork.x, fork.y, fork.z);
    branch(root, tip, radius * 1.55, 0.34 * barkLight);
    root.copy(tip);
    branch(root, fork, radius, 0.53 * barkLight);
    spray(tree, fork.x, fork.y - radius, fork.z, w * 0.93, h * (1 - base), tile, hue, roadside ? 0.77 : 0.94);
    // Stagger the live branch tips around the trunk. Size differences and
    // independent wind phase make the silhouette distinct even for one species.
    const phase = random() * Math.PI * 2;
    for (let i = 0; i < forks; i++) {
      const a = phase + i * 2.27;
      const r = w * (0.17 + 0.15 * random()) * (tile === 3 ? 1 - 0.18 * i : 1);
      const width = w * (0.40 + 0.18 * random());
      const rise = (1 - base) * h * (0.18 + 0.17 * i + 0.09 * Math.sin(a));
      tip.set(fork.x + r * Math.cos(a), fork.y + rise, fork.z + r * Math.sin(a));
      branch(fork, tip, radius * (0.35 + random() * 0.27), 0.56 * barkLight);
      spray(tree, tip.x, tip.y - h * 0.11, tip.z, width, h * (0.24 + 0.14 * random()),
        tile + 4, 0.7 * hue + random() * 0.3, 0.64 + 0.14 * i);
    }
  }
  stems.count = index;
  sprays.count = leaf;
  stems.computeBoundingSphere();
  sprays.computeBoundingSphere();
  group.add(stems, sprays);
  return { group, dispose() {
    for (const resource of [stems, sprays, crown, limb, bark, foliage]) resource.dispose();
  } };
}

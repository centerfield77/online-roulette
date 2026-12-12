import * as THREE from "three";
import { NOISE3D_GLSL, noise3DUniform } from "./noise3d";
import { coats, jacketPanels, spectatorGeometry } from "./paddockSpectators";
import { createSceneryShade } from "./sceneryShade";
import { gestures, sampleRaceViewer, type Gesture, type RaceViewer } from "./spectatorMotion";
import type { CrowdUniforms } from "./stands";

// Eye centres and cheek radii on the 4 × 4 frontal portrait sheet.
// Read skin only inside the jaw and temple. Hair, ears, hats and hands
// belong to the articulated geometry and move independently.
const faces = [
  [160, 140, 115], [475, 142, 111], [785, 142, 111], [1102, 138, 118],
  [165, 453, 115], [474, 446, 115], [787, 452, 111], [1102, 436, 110],
  [163, 764, 113], [475, 766, 110], [787, 756, 108], [1103, 761, 110],
  [162, 1069, 114], [472, 1077, 111], [787, 1080, 111], [1103, 1075, 112],
] as const;
const quiet = [0, 1, 2, 3, 4, 5, 6, 8, 9, 12, 13, 15];
const cheering = [7, 8, 10, 11, 13, 14];
const longCoat = [1, 4, 6, 8, 14];
const varying = /* glsl */ `
  varying vec4 vFace;
  varying vec4 vPortrait;
  varying vec4 vOutfit;
  varying vec4 vCloth;
  varying vec3 vMood;
  varying vec3 vLight;
`;

function makeViewerMaterial(atlas: THREE.Texture, portraits: THREE.Texture) {
  const material = new THREE.MeshBasicMaterial({ vertexColors: true });
  material.onBeforeCompile = shader => {
    shader.uniforms.uPeople = { value: atlas };
    shader.uniforms.uPortraits = { value: portraits };
    Object.assign(shader.uniforms, noise3DUniform());
    shader.vertexShader = varying + /* glsl */ `
      attribute vec4 portrait;
      attribute vec4 surface;
      attribute vec3 lift;
      attribute vec4 outfit;
      attribute vec4 style;
      attribute vec4 pose;
      attribute vec4 mood;
    ` + shader.vertexShader
      .replace("#include <color_vertex>", /* glsl */ `
        float part = surface.w;
        bool hair = part == 4.0;
        bool face = part == 3.0;
        bool jacket = part == 1.0 || part == 7.0;
        float id = portrait.w;
        bool grey = id == 0.0 || id == 5.0 || id == 12.0;
        bool longHair = id == 1.0 || id == 4.0 || id == 6.0 || id == 8.0 || id == 11.0 || id == 14.0;
        vec3 tint = vec3(1.0);
        if (jacket) tint = instanceColor;
        if (hair) tint = mix(vec3(0.024,0.015,0.013), vec3(0.34,0.31,0.28), grey ? 0.83 : 0.12 * style.x);
        if (part == 2.0) tint = mix(vec3(0.028,0.034,0.046), vec3(0.32,0.27,0.20), pow(style.x, 3.0));
        if (part == 6.0) tint = mix(vec3(0.033), instanceColor * 0.58, style.x);
        if (part == 5.0) tint = mix(vec3(0.32), vec3(0.98,0.88,0.72), style.x);
        vColor.xyz = color * tint;
        vFace = vec4(surface.x, surface.y, surface.z, part);
        vPortrait = portrait;
        vMood = mood.xyz;
        vCloth = vec4(position, style.z);
        vOutfit = outfit;
      `)
      .replace("#include <begin_vertex>", /* glsl */ `
        #include <begin_vertex>
        // Keep hands, paper, lens and cuff on the same motion path. Do not
        // turn them about the neck even when a fist is above the forehead.
        transformed += lift * pose.z;
        if (hair) {
          float ends = 1.0 - smoothstep(1.51, 1.622, position.y);
          transformed.y -= (longHair ? 0.095 + 0.055 * style.x : -0.024) * ends;
          transformed.y += (1.0 - ends) * (style.x - 0.5) * 0.027 + position.x * (0.20 * style.y - 0.1);
          float lock = sin(surface.x * 24.0 + surface.z * 11.0 + style.y * 19.0);
          float parting = smoothstep(0.54,0.98,surface.z) * (1.0-smoothstep(1.62,1.7,position.y));
          transformed.y += lock * (0.006 + 0.016 * ends);
          transformed.y += parting * (0.032 + 0.031 * style.x - 0.043 * abs(surface.x - style.y + 0.5));
          transformed.x *= (longHair ? 1.06 + ends * 0.14 : 0.96) + 0.08 * style.y + 0.046 * lock;
          transformed.x += (style.y - 0.5) * smoothstep(1.64, 1.708, position.y) * 0.041;
          transformed.z += ends * (longHair ? 0.023 : -0.022) + 0.007 * lock;
          transformed.z -= parting * 0.013;
        }
        if (face) {
          // The jaw opens about the ears. Keep the cheekbone at eye level.
          float jaw = (1.0 - smoothstep(1.49, 1.558, position.y)) * mood.y;
          transformed.y -= 0.016 * jaw;
          transformed.z -= 0.005 * jaw;
          transformed.x *= 0.96 + 0.11 * style.x;
        }
        float upper = part == 7.0 || part == 9.0 ? 1.0 : smoothstep(0.39, 1.12, position.y);
        bool head = face || hair || part == 6.0 || (part == 0.0 && position.y > 1.51);
        if (head) {
          // Coat width varies more than skull width. Limit the inherited
          // stretch, keeping the ears, hairline and cap on the same head.
          float build = length(instanceMatrix[0].xyz) / length(instanceMatrix[1].xyz);
          transformed.x *= 0.928 / mix(1.0, build, 0.76);
          transformed.y = 1.476 + (transformed.y - 1.49) * 1.055;
        }
        float turn = pose.x * (head ? 1.0 : upper * style.w);
        float tilt = head ? pose.y : 0.0;
        mat2 nod = mat2(cos(tilt), sin(tilt), -sin(tilt), cos(tilt));
        mat2 pan = mat2(cos(turn), -sin(turn), sin(turn), cos(turn));
        vec2 neck = vec2(1.49, 0.099);
        transformed.yz = nod * (transformed.yz - neck) + neck;
        transformed.xz = pan * (transformed.xz - vec2(0.0, 0.055)) + vec2(0.0, 0.055);
        transformed.z += upper * pose.w;
        transformed.x += upper * (0.039 * pose.x + 0.097 * (style.y - 0.5));
        transformed.y += upper * (mood.w - 0.48 * pose.w * pose.w);
        vec3 n = normal;
        n.yz = nod * n.yz;
        n.xz = pan * n.xz;
        n = normalize(mat3(instanceMatrix) * n);
        float sun = max(dot(n, normalize(vec3(-0.64,0.49,-0.58))), 0.0);
        float ambient = 0.54 + 0.31 * n.y;
        float rim = 0.15 * smoothstep(1.35,1.68,position.y);
        vLight = (vec3(0.89,0.94,1.03) * ambient + vec3(1.22,1.08,0.92) * (sun + rim))
          * (0.54 + 0.55 * smoothstep(0.09,1.24,position.y));
      `);
    shader.fragmentShader = NOISE3D_GLSL + varying + /* glsl */ `
      uniform sampler2D uPeople;
      uniform sampler2D uPortraits;
      vec4 samplePortrait(vec2 uv) {
        float row = floor((vPortrait.w + 0.5) * 0.25);
        float chin = (row + 1.0) * 313.5 - 7.0;
        vec2 px = vPortrait.xy + uv * vec2(vPortrait.z, (chin - vPortrait.y) / 1.04);
        return texture2D(uPortraits, vec2(px.x/1254.0, 1.0-px.y/1254.0));
      }
    ` + shader.fragmentShader
      .replace("#include <color_fragment>", /* glsl */ `
        #include <color_fragment>
        float part = floor(vFace.w + 0.5);
        if (part == 3.0) {
          // Eye, cheek and lip coordinates are local to each portrait. Move
          // the lip corners first, then part the lips and reveal the teeth.
          vec2 p = vFace.xy;
          p.x *= 1.06 - 0.36 * smoothstep(0.41, 1.0, p.y);
          float id = floor(vPortrait.w + 0.5);
          bool smiling = id == 7.0 || id == 10.0 || id == 11.0 || id == 14.0;
          float lip = smiling ? 0.663 : 0.648;
          float mouth = 1.0 - smoothstep(0.25, 0.47, abs(p.x));
          float corner = vMood.z * abs(p.x) * 0.14;
          float opening = mouth * vMood.y;
          float line = p.y - lip + corner - 0.041 * opening;
          p.y += (corner - 0.067 * opening * smoothstep(-0.02, 0.12, line))
            * (1.0 - smoothstep(0.11, 0.32, abs(line))) * mouth;
          if (smiling) {
            float jaw = 1.0 - smoothstep(0.13, 0.38, abs(line));
            p.y += (0.39 - 0.48 * vMood.y) * (p.y - lip) * jaw * mouth;
          }
          float eyelid = 1.0 - smoothstep(0.055, 0.125, abs(p.y));
          float eye = 1.0 - smoothstep(0.12, 0.27, abs(abs(p.x) - 0.422));
          p.y += 0.098 * vMood.x * eye * eyelid;
          // Taper the sides towards the temple and sample the cheek
          // around the jaw. This avoids a hard skin-colour seam as a fan
          // turns from the home straight to the post.
          float cheek = 1.0 - smoothstep(0.21, 0.69, vFace.z);
          vec2 uv = vec2(p.x * (1.0 - 0.29 * cheek), clamp(p.y,-0.72,0.87));
          uv.y = mix(uv.y, 0.27, 0.88 * cheek);
          vec4 photo = samplePortrait(uv);
          photo.rgb *= 1.0 - 0.29 * eye * vMood.x * (1.0 - smoothstep(0.008,0.026,abs(vFace.y)));
          photo.rgb *= 1.0 - 0.25 * cheek - 0.23 * smoothstep(0.78,1.04,p.y);
          float gap = opening * 0.057;
          float inside = (1.0 - smoothstep(gap, gap+0.019, abs(line))) * smoothstep(0.08, 0.51, opening);
          vec3 lips = mix(vec3(0.057,0.015,0.013), vec3(0.63,0.52,0.41), smoothstep(0.005,0.029,-line));
          photo.rgb = mix(photo.rgb, lips, inside * (smiling ? 0.0 : 0.42));
          float mask = smoothstep(-0.19,0.31,vFace.z) * (1.0 - smoothstep(0.81,1.17,p.y));
          diffuseColor.rgb = mix(diffuseColor.rgb, photo.rgb * 1.04, photo.a * mask);
        } else if (part == 4.0) {
          vec3 strand = vCloth.xyz * vec3(22.0, 1.6, 14.0);
          vec2 curl = noise3(vCloth.xyz * 7.1).rg;
          strand.x += curl.x * 1.05;
          float shine = 0.61 + 0.89 * noise3(strand).r;
          diffuseColor.rgb *= shine * (0.35 + curl.y * 1.68);
          diffuseColor.rgb *= 0.6 + 0.6 * smoothstep(1.5, 1.7, vCloth.y);
          vec2 hair = vec2(vFace.x * 0.89, -0.60 - clamp((vCloth.y-1.618) * 2.1,0.0,0.114));
          vec4 strands = samplePortrait(hair);
          float dark = 1.0 - smoothstep(0.065,0.21,strands.r - strands.b);
          diffuseColor.rgb = mix(diffuseColor.rgb, strands.rgb * shine, dark * strands.a * 0.45);
        } else if (part == 5.0 || part == 6.0) {
          vec2 knit = noise3(vCloth.xyz * vec3(3.1,16.2,3.9)).rg;
          diffuseColor.rgb *= 0.43 + 0.76 * knit.r + 0.31 * knit.g;
          diffuseColor.rgb *= 1.0 - 0.32 * smoothstep(1.42,1.49,vCloth.y) * (1.0 - smoothstep(1.5,1.58,vCloth.y));
        } else if (part == 1.0 || part == 7.0) {
          vec2 folds = noise3(vCloth.xyz * vec3(2.7,6.9,1.87) + vCloth.w).rg;
          vec2 cloth = vec2(clamp(vCloth.x / 0.44, -0.47, 0.47), clamp((1.4-vCloth.y)/0.61, 0.0, 1.0));
          if (part == 7.0) cloth.x = abs(fract(vCloth.x * 5.7 + vCloth.z * 3.0) * 2.0 - 1.0) - 0.5;
          cloth += (folds - 0.5) * 0.065;
          vec2 pixel = vOutfit.xy + cloth * vOutfit.zw;
          vec3 patchColor = texture2D(uPeople, vec2(pixel.x/1024.0,1.0-pixel.y/2048.0)).rgb;
          float weave = dot(patchColor,vec3(0.27,0.64,0.09)) * vCloth.w;
          float zip = (1.0 - smoothstep(0.005,0.013,abs(vCloth.x))) * smoothstep(0.056,0.13,vCloth.z);
          float seam = abs(fract(vCloth.y * 8.7 + 0.38 * folds.x + abs(vCloth.x)*0.52) - 0.5);
          float quilting = mix(0.49, 1.04, smoothstep(0.015,0.17,seam));
          float lining = smoothstep(1.22, 1.38, vCloth.y) * (1.0 - smoothstep(0.04,0.17,abs(vCloth.x)));
          // Wrinkles are carried by the local cloth coordinates even
          // when a sleeve moves from chest height to a raised hand.
          float raised = smoothstep(0.29, 0.77, folds.x);
          float teeth = 0.5 + 0.5 * sin(282.0 * vCloth.y);
          diffuseColor.rgb *= mix(0.53,1.34,clamp(weave * 0.77,0.0,1.0)) * (1.0 - 0.63 * zip);
          diffuseColor.rgb += vec3(0.038,0.044,0.051) * zip * (0.68 + 0.43 * teeth) * raised;
          diffuseColor.rgb *= (0.62 + 0.78 * folds.y) * mix(1.0, quilting, smoothstep(1.2,7.0,vCloth.w));
          diffuseColor.rgb *= 1.0 - 0.74 * lining;
        } else if (part == 9.0) {
          diffuseColor.rgb *= 0.87 + 0.26 * noise3(vCloth.xyz * 15.0).r;
          diffuseColor.rb *= vec2(0.92,1.09);
        } else if (part == 2.0) {
          float wrinkles = noise3(vCloth.xyz * vec3(2.0,8.0,2.0)).g;
          diffuseColor.rgb *= 0.64 + 0.74 * wrinkles;
        } else if (part == 8.0) {
          vec2 page = vec2(129.0 + 191.0 * vCloth.x, 177.0 - 280.0 * (vCloth.y-1.23));
          vec3 print = texture2D(uPeople, vec2(page.x/1024.0,1.0-page.y/2048.0)).rgb;
          diffuseColor.rgb *= 0.43 + 0.86 * print;
        } else if (part == 10.0) {
          float camera = length((vCloth.xy - vec2(-0.019,1.299)) * vec2(1.15, 1.0));
          diffuseColor.rgb *= mix(0.08,1.0,smoothstep(0.006,0.009,camera));
          diffuseColor.rgb += vec3(0.014,0.018,0.023) * smoothstep(1.19,1.34,vCloth.y);
        } else if (part == 11.0) {
          float ring = 0.5 + 0.5 * cos(vCloth.z * 164.0);
          diffuseColor.rgb *= mix(0.43,1.0,ring);
          diffuseColor.rgb += vec3(0.035,0.051,0.075) * smoothstep(0.46,0.52,vCloth.z);
        }
        diffuseColor.rgb *= vLight;
      `);
  };
  return material;
}

export function createRaceViewers(
  viewers: RaceViewer[], atlas: THREE.Texture, uniforms: CrowdUniforms & { uField: { value: THREE.Vector2 } },
  apronY: number,
) {
  const group = new THREE.Group();
  const resources: { dispose(): void }[] = [];
  const portraits = new THREE.TextureLoader().load(`${import.meta.env.BASE_URL}textures/race/stand-portraits.webp`);
  portraits.colorSpace = THREE.SRGBColorSpace;
  portraits.anisotropy = 4;
  resources.push(portraits);
  const material = makeViewerMaterial(atlas, portraits);
  const shadow = createSceneryShade(viewers.length, 0.57);
  const shape = new THREE.Object3D(), tint = new THREE.Color();
  const updates: (() => void)[] = [];
  let seed = 1806, count = 0;
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  // Pick neighbours before grouping by gesture, so batching cannot put
  // identical faces or the same bright coat side by side at the rail.
  const looks = new Map<RaceViewer, { face: number; coat: number }>();
  const lastFaces: number[] = [], lastCoats: number[] = [];
  for (const viewer of viewers) {
    const candidates = viewer.gesture === "coat" ? longCoat
      : viewer.gesture === "cheer" || viewer.gesture === "clap" ? cheering : quiet;
    const unused = candidates.filter(id => !lastFaces.includes(id));
    const face = unused[Math.floor(random() * unused.length)];
    let coat = Math.floor(random() * coats.length);
    while (lastCoats.includes(coat)) coat = (coat + 1) % coats.length;
    looks.set(viewer, { face, coat });
    lastFaces.unshift(face);
    lastCoats.unshift(coat);
    lastFaces.length = Math.min(lastFaces.length, 4);
    lastCoats.length = Math.min(lastCoats.length, 3);
  }
  // Tight spatial batches let Three skip most of the front row when the
  // camera pans to one section. More distant rows use the crowd atlas alone.
  function sector(people: RaceViewer[], style: Gesture) {
    if (!people.length) return;
    const geometry = spectatorGeometry(style, true);
    const mesh = new THREE.InstancedMesh(geometry, material, people.length);
    mesh.name = "Trackside spectators: " + style;
    const attribute = (name: string) => {
      const attr = new THREE.InstancedBufferAttribute(new Float32Array(people.length * 4), 4);
      geometry.setAttribute(name, attr);
      return attr;
    };
    const portrait = attribute("portrait"), fabric = attribute("outfit"), variant = attribute("style");
    const pose = attribute("pose").setUsage(THREE.DynamicDrawUsage);
    const mood = attribute("mood").setUsage(THREE.DynamicDrawUsage);
    people.forEach((viewer, i) => {
      const height = 0.91 + 0.16 * random(), width = height * (0.89 + 0.27 * random());
      shape.position.set(viewer.x, apronY - 0.01 * height, viewer.z);
      shape.rotation.y = viewer.yaw;
      shape.scale.set(width, height, width);
      shape.updateMatrix();
      mesh.setMatrixAt(i, shape.matrix);
      shape.matrix.elements[13] = apronY + 0.004;
      shadow.setMatrixAt(count++, shape.matrix);
      const look = looks.get(viewer)!;
      mesh.setColorAt(i, tint.set(coats[look.coat]));
      const face = faces[look.face];
      portrait.setXYZW(i, face[0], face[1], face[2], look.face);
      const cloth = jacketPanels[Math.floor(random() * jacketPanels.length)];
      fabric.setXYZW(i, cloth[0], cloth[1], cloth[2], cloth[3]);
      const pan = style === "camera" ? 0.96 : style === "cap" || style === "coat" ? 0.82 : 0.48;
      variant.setXYZW(i, random(), random(), cloth[4], pan);
    });
    const field = uniforms.uField.value;
    updates.push(() => {
      for (let i = 0; i < people.length; i++) {
        sampleRaceViewer(people[i], uniforms.uTime.value, field.x, field.y, uniforms.uAmp.value * 8.9,
          uniforms.uFinishSeconds.value, pose.array as Float32Array, mood.array as Float32Array, i*4);
      }
      pose.needsUpdate = mood.needsUpdate = true;
    });
    mesh.computeBoundingSphere();
    mesh.boundingSphere!.radius += 0.65;
    group.add(mesh);
    resources.push(geometry, mesh);
  }
  for (const style of gestures) {
    const sections = new Map<number, RaceViewer[]>();
    for (const viewer of viewers) {
      if (viewer.gesture !== style) continue;
      const slot = Math.floor(viewer.x / 54);
      const section = sections.get(slot);
      if (section) section.push(viewer);
      else sections.set(slot, [viewer]);
    }
    for (const people of sections.values()) sector(people, style);
  }
  group.add(shadow);
  resources.push(material, shadow);
  return { group, update() { for (const update of updates) update(); },
    dispose() { for (const resource of resources) resource.dispose(); } };
}

import * as THREE from "three";
import { NOISE3D_GLSL, noise3DUniform } from "./noise3d";
import { coats, jacketPanels, spectatorGeometry } from "./paddockSpectators";
import { createSceneryShade } from "./sceneryShade";
import { cullStaticBatch } from "./staticBatch";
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
const outerwear = [...coats, "#d1aa65", "#829990", "#638cb7", "#955c44", "#9b7886",
  "#b4c5cf", "#cb7560", "#748774", "#d9d2bc", "#9f9f96", "#afc6c3"];
// In a wide shot a spectator can cover only one MSAA sample. Evaluating
// the cheek, fabric or lighting at the pixel centre then extrapolates far
// outside the triangle, turning a tiny face into a negative HDR highlight.
const varying = /* glsl */ `
  centroid varying vec3 vColor;
  centroid varying vec4 vFace;
  varying vec4 vPortrait;
  varying vec4 vOutfit;
  centroid varying vec4 vCloth;
  varying vec3 vMood;
  centroid varying vec3 vLight;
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
      .replace("#include <color_pars_vertex>", "")
      .replace("#include <color_vertex>", /* glsl */ `
        float part = surface.w;
        bool lock = part == 13.0;
        bool hair = part == 4.0 || lock;
        bool face = part == 3.0;
        bool footwear = part == 0.0 && position.y < 0.14;
        bool jacket = part == 1.0 || part == 7.0;
        // The integer selects the accessory, the fractional part stores
        // how far the shoulders turn with the head.
        bool cap = floor(style.w) == 1.0;
        bool fist = floor(style.w) == 2.0;
        float id = portrait.w;
        bool grey = id == 0.0 || id == 5.0 || id == 12.0;
        bool longHair = id == 1.0 || id == 4.0 || id == 6.0 || id == 8.0 || id == 11.0 || id == 14.0;
        vec3 tint = vec3(1.0);
        if (jacket) tint = instanceColor;
        if (hair) tint = mix(vec3(0.024,0.015,0.013), vec3(0.34,0.31,0.28), grey ? 0.83 : 0.12 * style.x);
        if (part == 2.0) {
          vec3 denim = mix(vec3(0.018,0.023,0.036), vec3(0.092,0.147,0.19), style.y);
          tint = mix(denim, vec3(0.40,0.33,0.24), pow(style.x, 3.0));
        }
        if (part == 6.0) tint = mix(vec3(0.033), instanceColor * 0.58, style.x);
        if (part == 14.0) tint = mix(vec3(0.16), instanceColor, 0.65);
        if (part == 5.0) tint = mix(vec3(0.32), vec3(0.98,0.88,0.72), style.x);
        vColor.xyz = color * tint;
        if (footwear) {
          float sneaker = step(0.67, fract(style.y * 5.4));
          vec3 leather = mix(vec3(0.032,0.029,0.03), vec3(0.16,0.085,0.055), style.x);
          vColor.xyz = mix(leather, vec3(0.54,0.54,0.51), sneaker * (0.41 + 0.54*style.x));
        }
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
        if (part == 11.0) {
          // Only the front group extends. The ring held by the supporting
          // hand stays put, even on the longer telephoto lenses.
          float zoom = smoothstep(0.416,0.55,position.z);
          transformed.z += zoom * (style.y * 0.146 - 0.063);
          transformed.xy += zoom * (style.x - 0.5) * 0.33 * (position.xy - vec2(0.0,1.177));
          float ivory = step(0.62,style.x);
          float enamel = step(0.339,position.z) * (1.0-step(0.487,position.z));
          vColor.rgb = mix(vColor.rgb, vec3(0.59,0.56,0.5), ivory * enamel);
        }
        if (part == 2.0 || footwear) {
          // Stagger the feet without moving the hems off the shoes. The
          // softer knee follows the forward lean, the other supports it.
          float side = sign(position.x);
          float ankle = 1.0 - smoothstep(0.15,0.81,position.y);
          transformed.x += ankle * side * (style.x * 0.087 - 0.02);
          transformed.z += ankle * side * (style.y * 0.27 - 0.162);
          float knee = 1.0 - smoothstep(0.01,0.28,abs(position.y-0.48));
          transformed.z += knee * (0.072 + 0.24*pose.w) * max(0.0, side*(0.96-1.9*style.y));
          if (footwear) {
            transformed.x += side * 0.02 * surface.z;
            transformed.y -= smoothstep(0.04,0.065,position.y) * 0.016 * max(0.0,surface.z);
          }
        }
        // Bettors interrupt a clap to toss their tickets. Bend the right
        // sleeve at the elbow and carry the palm and fingers together.
        if (mood.w > 0.0 && position.x > 0.0 && (part == 7.0 || part == 9.0)) {
          float elbow = smoothstep(0.054, 0.16, position.z);
          float palm = smoothstep(0.17, 0.32, position.z);
          transformed += mood.w * mix(vec3(0.05,0.441,0.046) * elbow, vec3(0.16,0.557,-0.139), palm);
        }
        // Rotate about the shoulder so lowered fists don't all rest at face height.
        if (fist && position.x > 0.0 && (part == 7.0 || part == 9.0)) {
          vec2 shoulder = vec2(1.336,0.025);
          float pitch = (0.17 + 0.89 * style.y) * (1.0 - pose.z);
          mat2 swing = mat2(cos(pitch),sin(pitch),-sin(pitch),cos(pitch));
          transformed.yz = shoulder + swing * (transformed.yz - shoulder);
        }
        if (hair) {
          float ends = 1.0 - smoothstep(1.47, 1.63, position.y);
          float lengthBias = sin(style.y * 14.0 + position.z * 51.0 + 19.0 * position.x);
          float drop = longHair ? 0.077 + 0.054 * style.x + 0.024 * lengthBias : -0.031;
          if (id == 8.0 || id == 1.0 || id == 11.0) drop *= 0.38;
          if (id == 14.0 || id == 4.0) drop *= 1.18;
          transformed.y -= (lock && !longHair ? -0.062 : drop) * ends;
          transformed.y += (1.0 - ends) * (style.x - 0.5) * 0.027 + position.x * (0.20 * style.y - 0.1);
          float lockWave = sin(surface.x * 24.0 + surface.z * 11.0 + style.y * 19.0);
          float parting = smoothstep(0.54,0.98,surface.z) * (1.0-smoothstep(1.62,1.7,position.y));
          if (lock) {
            parting = 0.0;
            transformed.z += ends * (longHair ? 0.017 + 0.032 * lengthBias : 0.014);
            transformed.x += ends * 0.011 * sin(58.0 * position.y + style.x * 15.0);
            transformed.x += 0.005 * lengthBias;
            lockWave *= 0.18;
          }
          transformed.y += lockWave * (0.004 + 0.009 * ends);
          transformed.y += parting * (0.026 + 0.021 * style.x - 0.031 * abs(surface.x - style.y + 0.5));
          transformed.x *= (longHair ? 1.025 + ends * 0.084 : 0.96) + 0.066 * style.y + 0.026 * lockWave;
          transformed.x += (style.y - 0.5) * smoothstep(1.64, 1.708, position.y) * 0.041;
          transformed.z += ends * (longHair ? 0.023 : -0.022) + 0.005 * lockWave;
          transformed.z -= parting * 0.013;
          // Keep the hair inside the crown of a baseball cap.
          if (cap) {
            float crown = smoothstep(1.603,1.662,position.y);
            transformed.x *= 1.0 - 0.17 * crown;
            transformed.z = mix(transformed.z, 0.114, 0.17 * crown);
            transformed.y -= 0.023 * crown;
          }
        }
        if (face) {
          // The jaw opens about the ears. Keep the cheekbone at eye level.
          float jaw = (1.0 - smoothstep(1.49, 1.558, position.y)) * mood.y;
          float hinge = smoothstep(-0.83,0.84,surface.z);
          transformed.y -= 0.019 * jaw * hinge;
          transformed.z -= 0.006 * jaw;
          float cheek = smoothstep(0.29,0.7,abs(surface.x)) * hinge * (1.0 - smoothstep(0.01,0.05,abs(position.y-1.563)));
          transformed.y += 0.005 * cheek * mood.z;
          transformed.z += 0.003 * cheek * mood.z;
          transformed.x *= 0.96 + 0.11 * style.x;
        }
        float upper = part == 7.0 || part == 9.0 ? 1.0 : smoothstep(0.39, 1.12, position.y);
        bool head = face || hair || part == 6.0 || (part == 0.0 && position.y > 1.51);
        if (head) {
          // Coat width varies more than skull width. Limit the inherited
          // stretch, keeping the ears, hairline and cap on the same head.
          float build = length(instanceMatrix[0].xyz) / length(instanceMatrix[1].xyz);
          transformed.x *= 0.928 / mix(1.0, build, 0.76);
          transformed.y = 1.457 + (transformed.y - 1.49) * 1.052;
        }
        float follow = head ? 1.0 : 0.0;
        if (part == 12.0) follow = smoothstep(1.409, 1.528, position.y);
        if (hair) follow *= smoothstep(1.31, 1.53, transformed.y);
        float turn = pose.x * mix(upper * fract(style.w), 1.0, follow);
        float tilt = pose.y * follow;
        mat2 nod = mat2(cos(tilt), sin(tilt), -sin(tilt), cos(tilt));
        mat2 pan = mat2(cos(turn), -sin(turn), sin(turn), cos(turn));
        vec2 neck = vec2(1.49, 0.099);
        transformed.yz = nod * (transformed.yz - neck) + neck;
        transformed.xz = pan * (transformed.xz - vec2(0.0, 0.055)) + vec2(0.0, 0.055);
        transformed.z += upper * pose.w;
        transformed.x += upper * (0.039 * pose.x + 0.097 * (style.y - 0.5));
        float weight = smoothstep(0.13,0.82,position.y) * (0.54 + 0.46 * (1.0 - upper));
        transformed.x += weight * (style.x - 0.5) * (0.13 + 0.40*pose.w);
        float rise = mood.z * (0.028 + 0.39 * pose.w) + 0.037 * mood.w;
        transformed.y += upper * (rise - 0.48 * pose.w * pose.w);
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
      .replace("#include <color_pars_fragment>", "")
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
          float corner = vMood.z * abs(p.x) * (0.17 + 0.08 * p.x);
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
          float blink = vMood.x * eye * eyelid;
          // Raised cheeks narrow the lower lid. Between calls the brow
          // settles independently from the blink.
          p.y += eye * (0.032 * vMood.z * smoothstep(-0.03,0.08,p.y) * eyelid
            + 0.043 * vMood.y * (1.0 - smoothstep(0.02,0.15,abs(p.y + 0.20))));
          // Taper the sides towards the temple and sample the cheek
          // around the jaw. This avoids a hard skin-colour seam as a fan
          // turns from the home straight to the post.
          float cheek = 1.0 - smoothstep(0.21, 0.69, vFace.z);
          vec2 uv = vec2(p.x * (1.0 - 0.29 * cheek), clamp(p.y,-0.72,0.87));
          uv.y = mix(uv.y, 0.27, 0.88 * cheek);
          vec4 photo = samplePortrait(uv);
          // Replace only the iris with matching skin while the eyelid
          // closes. Moving the entire UV would duplicate the lash line.
          float crease = abs(vFace.y - 0.012 + 0.39 * pow(abs(abs(p.x)-0.422), 2.0));
          vec3 skin = samplePortrait(vec2(uv.x * 0.92, 0.215 + uv.y * 0.19)).rgb;
          float lash = 1.0 - smoothstep(0.003, 0.016, crease);
          photo.rgb = mix(photo.rgb, skin * (0.92 - 0.48 * lash), blink);
          photo.rgb *= 1.0 - 0.25 * cheek - 0.23 * smoothstep(0.78,1.04,p.y);
          float gap = opening * 0.057;
          float inside = (1.0 - smoothstep(gap, gap+0.019, abs(line))) * smoothstep(0.08, 0.51, opening);
          vec3 lips = mix(vec3(0.057,0.015,0.013), vec3(0.63,0.52,0.41), smoothstep(0.005,0.029,-line));
          photo.rgb = mix(photo.rgb, lips, inside * (smiling ? 0.0 : 0.42));
          float mask = smoothstep(-0.19,0.31,vFace.z) * (1.0 - smoothstep(0.81,1.17,p.y));
          diffuseColor.rgb = mix(diffuseColor.rgb, photo.rgb * 1.04, photo.a * mask);
        } else if (part == 4.0 || part == 13.0) {
          vec3 strand = vCloth.xyz * vec3(22.0, 1.6, 14.0);
          vec2 curl = noise3(vCloth.xyz * 7.1).rg;
          strand.x += curl.x * 1.05;
          float shine = 0.59 + 0.82 * noise3(strand).r;
          shine *= 0.89 + 0.23 * smoothstep(1.58,1.69,vCloth.y);
          diffuseColor.rgb *= shine * (0.35 + curl.y * 1.68);
          diffuseColor.rgb *= 0.6 + 0.6 * smoothstep(1.5, 1.7, vCloth.y);
          vec2 hair = vec2(vFace.x * 0.89, -0.60 - clamp((vCloth.y-1.618) * 2.1,0.0,0.114));
          vec4 strands = samplePortrait(hair);
          float dark = 1.0 - smoothstep(0.065,0.21,strands.r - strands.b);
          diffuseColor.rgb = mix(diffuseColor.rgb, strands.rgb * shine, dark * strands.a * 0.45);
        } else if (part == 5.0 || part == 6.0 || part == 14.0) {
          vec2 knit = noise3(vCloth.xyz * vec3(3.1,16.2,3.9)).rg;
          if (part == 5.0) {
            float wale = vCloth.x * 85.0 + 1.5 * sin(vCloth.y * 22.0) + 5.0 * knit.r;
            float rib = 1.0 - smoothstep(0.0,0.20,abs(fract(wale)-0.5));
            diffuseColor.rgb *= 1.0 - 0.24 * rib * (1.0 - smoothstep(0.28,0.82,fwidth(wale)));
          }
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
          diffuseColor.rgb *= mix(0.53,1.16,clamp(weave * 0.77,0.0,1.0)) * (1.0 - 0.34 * zip);
          diffuseColor.rgb += vec3(0.038,0.044,0.051) * zip * (0.68 + 0.43 * teeth) * raised;
          diffuseColor.rgb *= (0.62 + 0.78 * folds.y) * mix(1.0, quilting, smoothstep(6.0,20.0,vCloth.w));
          diffuseColor.rgb *= 1.0 - 0.74 * lining;
          float underArm = smoothstep(0.11,0.21,abs(vCloth.x)) * (1.0 - smoothstep(0.44,0.75,abs(vCloth.y-1.09)));
          diffuseColor.rgb *= 1.0 - (part == 1.0 ? 0.42 : 0.12) * underArm;
        } else if (part == 12.0) {
          float throat = 1.0 - smoothstep(0.008, 0.054, abs(vCloth.x));
          float underJaw = smoothstep(1.417,1.467,vCloth.y);
          diffuseColor.rgb *= (0.59 + 0.28 * throat - 0.19 * underJaw);
        } else if (part == 9.0) {
          float knuckle = 0.59 + 0.43 * smoothstep(-0.74,0.96,vFace.z);
          diffuseColor.rgb *= (0.93 + 0.14 * noise3(vCloth.xyz * 15.0).r) * knuckle;
          diffuseColor.rb *= vec2(1.03,1.04);
        } else if (part == 2.0) {
          float wrinkles = noise3(vCloth.xyz * vec3(2.0,8.0,2.0)).g;
          float hem = 1.0 - smoothstep(0.14,0.32,vCloth.y);
          float crease = 0.5 + 0.5 * sin(79.0 * vCloth.y + 6.1*wrinkles + 1.7*vFace.x);
          diffuseColor.rgb *= (0.75 + 0.66 * wrinkles) * (1.0 - hem * 0.35 * crease);
          diffuseColor.rgb *= 1.0 - 0.39 * smoothstep(0.62,0.82,vCloth.y);
        } else if (part == 0.0 && vCloth.y < 0.14) {
          float welt = 1.0 - smoothstep(0.023,0.036,vCloth.y);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.135,0.132,0.123), welt);
          diffuseColor.rgb *= 1.0 - 0.47 * smoothstep(0.068,0.112,vCloth.y);
        } else if (part == 8.0) {
          vec2 page = vec2(129.0 + 191.0 * vCloth.x, 177.0 - 280.0 * (vCloth.y-1.23));
          vec3 print = texture2D(uPeople, vec2(page.x/1024.0,1.0-page.y/2048.0)).rgb;
          diffuseColor.rgb *= 0.43 + 0.86 * print;
        } else if (part == 10.0) {
          float camera = length((vCloth.xy - vec2(-0.019,1.299)) * vec2(1.15, 1.0));
          diffuseColor.rgb *= mix(0.08,1.0,smoothstep(0.006,0.009,camera));
          diffuseColor.rgb += vec3(0.014,0.018,0.023) * smoothstep(1.19,1.34,vCloth.y);
        } else if (part == 11.0) {
          vec2 lens = vFace.xz;
          float radius = length(lens);
          float grip = smoothstep(0.348,0.355,vCloth.z) * (1.0-smoothstep(0.414,0.42,vCloth.z));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.024), grip);
          diffuseColor.rgb += vec3(0.27,0.23,0.19) * (1.0-smoothstep(0.002,0.006,abs(vCloth.z-0.459)));
          if (vCloth.z > 0.51 && radius < 0.96) {
            float sky = smoothstep(-0.04,0.45,-lens.y);
            vec3 glass = mix(vec3(0.008,0.012,0.017),vec3(0.064,0.105,0.13),sky);
            vec2 glint = vec2(0.08+0.024*vPortrait.w,0.33);
            glass += vec3(0.15,0.22,0.25) * (1.0-smoothstep(0.03,0.25,length(lens+glint)));
            diffuseColor.rgb = glass * (1.0-smoothstep(0.63,0.96,radius));
          }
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
  const shadow = createSceneryShade(viewers.length * 3, 0.78);
  const shade = new THREE.Object3D();
  const shape = new THREE.Object3D(), tint = new THREE.Color();
  const updates: (() => void)[] = [];
  let seed = 1806, count = 0;
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  // Pick neighbours before grouping by gesture, so batching cannot put
  // identical faces or the same bright coat side by side at the rail.
  const looks = new Map<RaceViewer, { face: number; coat: number }>();
  const neighbours: RaceViewer[] = [];
  for (const viewer of [...viewers].sort((a, b) => a.x - b.x)) {
    while (neighbours.length && viewer.x - neighbours[0].x > 2.5) neighbours.shift();
    const closest = neighbours.filter(v => Math.abs(v.z - viewer.z) < 2.9)
      .sort((a, b) => Math.hypot(a.x - viewer.x, a.z - viewer.z) - Math.hypot(b.x - viewer.x, b.z - viewer.z))
      .slice(0, 4).map(v => looks.get(v)!);
    const vocal = viewer.gesture === "cheer" || viewer.gesture === "clap";
    const candidates = viewer.gesture === "coat" ? longCoat
      : vocal && viewer.energy > 0.54 ? cheering : quiet;
    const unused = candidates.filter(id => !closest.some(v => v.face === id));
    const face = unused[Math.floor(random() * unused.length)];
    let coat = Math.floor(random() * outerwear.length);
    while (closest.some(v => v.coat === coat)) coat = (coat + 1) % outerwear.length;
    looks.set(viewer, { face, coat });
    neighbours.push(viewer);
  }
  // Tight spatial batches let Three skip most of the front row when the
  // camera pans to one section. Simpler meshes behind the rail keep the
  // same animated head and gestures at a lower cost.
  function sector(people: RaceViewer[], style: Gesture) {
    if (!people.length) return;
    const geometry = spectatorGeometry(style, people[0].terraceY === undefined, "race");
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
      const height = 0.91 + 0.16 * random(), width = height * (0.83 + 0.24 * random());
      const floor = viewer.terraceY ?? apronY;
      shape.position.set(viewer.x, floor - 0.01 * height, viewer.z);
      shape.rotation.y = viewer.yaw;
      shape.scale.set(width, height, width);
      shape.updateMatrix();
      mesh.setMatrixAt(i, shape.matrix);
      const look = looks.get(viewer)!;
      mesh.setColorAt(i, tint.set(outerwear[look.coat]));
      const face = faces[look.face];
      portrait.setXYZW(i, face[0], face[1], face[2], look.face);
      const cloth = jacketPanels[Math.floor(random() * jacketPanels.length)];
      fabric.setXYZW(i, cloth[0], cloth[1], cloth[2], cloth[3]);
      const pan = style === "camera" ? 0.96 : style === "cap" || style === "coat" ? 0.82 : 0.35;
      const accessory = style === "cap" ? 1 : style === "cheer" ? 2 : 0;
      const build = random(), stride = random();
      variant.setXYZW(i, build, stride, cloth[4], accessory + pan);
      // Sole contacts and one soft shadow in the sun direction share
      // one batch. Upper steps clip the extent of the cast shadow.
      const reach = floor === apronY ? height : 0.33;
      shade.position.set(viewer.x + 0.53*reach, floor + 0.004, viewer.z + 0.49*reach);
      shade.scale.set(1.06*width, 1, 2.42*reach);
      shade.rotation.y = 0.824;
      shade.updateMatrix();
      shadow.setMatrixAt(count++, shade.matrix);
      for (const side of [-1,1]) {
        const foot = (style === "coat" ? 0.079 : 0.118) + build * 0.087 - 0.02;
        const step = (style === "camera" ? 0.107 : 0.053) + stride * 0.27 - 0.162;
        shade.position.set(side * foot, 0, side * step + 0.049).applyMatrix4(shape.matrix);
        shade.position.y = floor + 0.005;
        shade.rotation.y = viewer.yaw;
        shade.scale.set(0.35*width, 1, 0.53*width);
        shade.updateMatrix();
        shadow.setMatrixAt(count++, shade.matrix);
      }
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
    cullStaticBatch(mesh, 0.8);
    group.add(mesh);
    resources.push(geometry, mesh);
  }
  for (const style of gestures) {
    const sections = new Map<number, RaceViewer[]>();
    for (const viewer of viewers) {
      if (viewer.gesture !== style) continue;
      const slot = viewer.terraceY === undefined ? Math.floor(viewer.x / 54) : -1 - Math.floor(viewer.x / 24);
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

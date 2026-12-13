import * as THREE from "three";
import type { CoatShade } from "./coatShade";
import { drapedCloth } from "./horseAnatomy";
import { STIRRUP_TREAD } from "./jockeyPose";

const { smoothstep, lerp } = THREE.MathUtils;

/** Keep the printed coordinates on the fitted pattern. Add closely spaced
 * rows just across the folded binding, where a uniform grid misses the roll. */
export function boundPanel(side: number) {
  const cut = drapedCloth(side);
  const { widthSegments: nx, heightSegments: ny } = cut.parameters;
  // Binary fractions keep the mirrored interpolation bit-identical
  // across the uncut bridge at the spine.
  const columns = [0, 0.125, 0.375, 0.6875, ...Array.from({ length: nx - 1 }, (_, i) => i + 1),
    nx - 0.6875, nx - 0.375, nx - 0.125, nx];
  const rows = [...Array.from({ length: ny }, (_, i) => i), ny - 0.71, ny - 0.38, ny - 0.15, ny];
  const g = new THREE.PlaneGeometry(1, 1, columns.length - 1, rows.length - 1);
  const { position, uv } = g.attributes;
  let i = 0;
  for (const row of rows) for (const col of columns) {
    const ix = Math.min(nx - 1, Math.floor(col)), iy = Math.min(ny - 1, Math.floor(row));
    const a = ix + iy * (nx + 1), b = a + nx + 1;
    const sample = (attr: typeof position, k: number) => {
      const read = (j: number) => lerp(attr.getComponent(j, k), attr.getComponent(j + 1, k), col - ix);
      return lerp(read(a), read(b), row - iy);
    };
    const x = sample(cut.attributes.position, 0), y = sample(cut.attributes.position, 1);
    const z = sample(cut.attributes.position, 2);
    const u = sample(cut.attributes.uv, 0), v = sample(cut.attributes.uv, 1);
    const free = 1 - smoothstep(v, 0.72, 0.96);
    const edge = Math.min(0.712 * Math.min(u, 1 - u), 0.54 * v);
    const roll = smoothstep(edge, 0, 0.004) * (1 - smoothstep(edge, 0.008, 0.019));
    // The girth holds the forward edge taut. Two folds spread from
    // the skirt towards the rear corners, opening as the cloth hangs.
    const back = smoothstep(-x, -0.08, 0.55);
    const slack = free * back;
    const split = 0.061 + 0.16 * back;
    const line = v - (0.44 - 0.06 * back + 0.029 * Math.sin(15 * x + side));
    const crest = Math.exp(-(((line - split) / 0.084) ** 2))
      + 0.74 * Math.exp(-(((line + split) / 0.079) ** 2));
    const curl = slack * (1 - smoothstep(v, 0, 0.18));
    const wave = Math.sin(30 * x + 1.2 * side);
    const lift = slack * crest * 0.016 + curl * (0.007 + 0.006 * wave) + 0.0043 * free * roll;
    position.setXYZ(i, x + slack * 0.006 * Math.sin(11 * v + side),
      y + 0.009 * curl * wave + slack * (0.006 * crest - 0.006), z + side * lift);
    uv.setXY(i++, u, v);
  }
  g.computeVertexNormals();
  cut.dispose();
  return g;
}

// Only computed when cutting the shared pattern. The two mirrored panels
// see the same leather seat and the same right-hand flap in this space.
export function saddleContact(cloth: THREE.BufferGeometry, seat: THREE.BufferGeometry, flap: THREE.BufferGeometry) {
  const p = cloth.attributes.position, shade = new Float32Array(p.count);
  const v = new THREE.Vector3(), probe = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    if (v.y < 1.49) continue;
    v.z = Math.abs(v.z);
    let d2 = 0.13 ** 2;
    for (const points of [seat.attributes.position, flap.attributes.position]) {
      for (let j = 0; j < points.count; j++) {
        d2 = Math.min(d2, v.distanceToSquared(probe.fromBufferAttribute(points, j)));
      }
    }
    const d = Math.sqrt(d2);
    shade[i] = 0.43 * (1 - smoothstep(d, 0.015, 0.126)) + 0.57 * (1 - smoothstep(d, 0.011, 0.056));
  }
  cloth.setAttribute("contact", new THREE.BufferAttribute(shade, 1));
}

type Shader = Parameters<THREE.MeshStandardMaterial["onBeforeCompile"]>[0];

// Approximate the fraction of sky hidden by a nearby segment of the
// rider. Positions, normals and joints are all in the horse's body frame.
const SEAT_COVER = /* glsl */ `
  float seatBlocker(vec3 p, vec3 n, vec3 a, vec3 b, float radius) {
    vec3 axis = b - a;
    float t = clamp(dot(p - a, axis) / max(0.0001, dot(axis, axis)), 0.0, 1.0);
    vec3 ray = a + t * axis - p;
    float invDist = inversesqrt(max(dot(ray, ray), radius * radius));
    float facing = clamp((dot(n, ray) + 0.46 * radius) * invDist, 0.0, 1.0);
    return facing * radius * radius * invDist * invDist;
  }

  float seatCover(vec3 p, vec3 n) {
    vec3 pelvis = 0.5 * (uRider[0] + uRider[6]);
    vec3 chest = 0.5 * (uRider[3] + uRider[9]);
    float cover = 0.72 * seatBlocker(p, n, pelvis, chest, 0.21);
    for (int side = 0; side < 2; ++side) {
      int i = 6 * side;
      float thigh = seatBlocker(p, n, uRider[i], uRider[i+1], 0.106);
      float boot = seatBlocker(p, n, uRider[i+1], uRider[i+2], 0.087);
      cover += 0.78 * max(thigh, boot);
    }
    return min(0.84, cover);
  }
`;

/** The stirrup is fixed but the heel rocks. Recover the foot axis from
 * the ankle joint, keeping the ambient shadow in the same body frame. */
export function shadeSaddle(shader: Shader, shade: CoatShade, cloth: boolean) {
  const varying = "centroid varying float vTackShade;\n";
  Object.assign(shader.uniforms, { uMounted: shade.uMounted, uRider: shade.uRider });
  shader.vertexShader = varying + `
    uniform bool uMounted;
    uniform vec3 uRider[12];
    ${cloth ? "attribute float contact;" : SEAT_COVER}
    float bootCover(vec3 p) {
      vec3 ankle = p.z < 0.0 ? uRider[2] : uRider[8];
      vec2 stirrup = vec2(${STIRRUP_TREAD.x}, ${STIRRUP_TREAD.y});
      vec2 axis = normalize(mat2(-0.128, -0.072, 0.072, -0.128) * (ankle.xy - stirrup));
      vec2 foot = (p.xy - stirrup) * mat2(axis, vec2(-axis.y, axis.x));
      vec2 d = foot - vec2(clamp(foot.x, -0.151, 0.043), 0.037);
      float gap = max(0.0, abs(ankle.z) - abs(p.z) - 0.053);
      return 1.0 - smoothstep(0.025, 0.128, sqrt(dot(d,d) + gap*gap));
    }
  ` + shader.vertexShader.replace("#include <project_vertex>", `
    vTackShade = ${cloth ? "0.81 * contact" : "0.0"};
    if (uMounted && ${cloth ? "position.x > -0.12" : "uv.x > 7.9 && uv.x < 8.9"}) {
      vTackShade = max(vTackShade, 0.73 * bootCover(transformed));
    }
    ${cloth ? "" : "if (uMounted && uv.x > 8.9) vTackShade = seatCover(transformed, normal);"}
    #include <project_vertex>
  `);
  shader.fragmentShader = varying + shader.fragmentShader.replace("#include <aomap_fragment>", `
    #include <aomap_fragment>
    reflectedLight.indirectDiffuse *= 1.0 - vTackShade;
    reflectedLight.indirectSpecular *= 1.0 - 0.86 * vTackShade;
  `);
  if (cloth) shader.fragmentShader = shader.fragmentShader.replace("#include <opaque_fragment>", `
    // A broad highlight on the nap follows the moving normal of the
    // skirt. The printed number and name scarcely pick up this light.
    vec3 sky = inverseTransformDirection(normal, viewMatrix);
    float turn = smoothstep(-0.02, 0.42, sky.y);
    float glancing = pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 2.2);
    float sheen = (0.056 * turn + 0.095 * glancing + 0.034 * binding) * (1.0 - vTackShade);
    outgoingLight += (0.63 + 0.29 * twill.r + 0.52 * crest) * sheen
      * (1.0 - ink) * sqrt(max(diffuseColor.rgb, vec3(0.0)));
    #include <opaque_fragment>
  `);
}

export const NUMBER_CLOTH = /* glsl */ `
  float ink = smoothstep(0.22, 0.66, dot(diffuseColor.rgb, vec3(0.25, 0.62, 0.13)));
  float pixel = max(0.0007, 0.57 * length(fwidth(cp)));
  float resolved = 1.0 - smoothstep(0.004, 0.020, pixel);
  // A raised return and two lines of recessed stitching, in registration
  // with the 5 and 8 unit insets on the original 256 by 192 print.
  vec2 border = vec2(0.712, 0.54) * vec2(min(vPanel.x, 1.0 - vPanel.x), vPanel.y);
  float edge = min(border.x, border.y);
  float binding = (1.0 - smoothstep(0.018, 0.027 + pixel, edge))
    * resolved * (1.0 - smoothstep(0.91, 1.0, vPanel.y));
  float groove = min(abs(edge - 0.014), abs(edge - 0.022));
  float channel = 1.0 - smoothstep(0.0008, 0.0025 + pixel, groove);
  float run = (border.x + border.y) * 102.0;
  float thread = mix(0.47, smoothstep(-0.67, 0.14, cos(6.2831853 * run)),
    1.0 - smoothstep(0.19, 0.60, fwidth(run)));
  float braid = binding * (1.0 - smoothstep(0.0, 0.0018 + 0.4 * pixel, groove));
  float welt = 1.0 - smoothstep(0.002, 0.006 + pixel, abs(edge - 0.006));
  ridge += binding * (0.73 * channel - 0.46 * welt) - 0.41 * braid * thread;
  diffuseColor.rgb *= 1.0 + binding * (0.32 * welt - 0.39 * channel);
  diffuseColor.rgb += braid * thread * vec3(0.055, 0.048, 0.039);
  // Pull from the girth into the loose rear corners. Vary the spacing
  // along the diagonal, and wash out the fine creases on a long lens.
  float pull = smoothstep(-0.09, 0.42, -cp.x) * (1.0 - smoothstep(0.74, 0.95, vPanel.y));
  float fan = atan(vPanel.y * 0.48 - 0.30, max(0.03, 0.12 - cp.x));
  float dart = 21.0 * fan + 0.85 * sin(10.0 * cp.x + 5.3 * fan) + 1.6 * uGroom.z - 3.8 * cp.x;
  float cloth = pull * (1.0 - smoothstep(0.7, 2.35, fwidth(dart))) * (1.0 - 0.72 * ink);
  float pleat = cloth * pow(0.5 + 0.5 * sin(dart), 5.0);
  float crest = cloth * pow(0.5 + 0.5 * sin(dart - 1.64), 3.0);
  ridge += 1.56 * pleat - 0.90 * crest;
  diffuseColor.rgb *= (1.0 - 0.23 * vTackShade) * (1.0 - 0.39 * pleat + 0.22 * crest);
  finish = 0.09 * ink - 0.11 * welt * binding - 0.15 * crest;
`;

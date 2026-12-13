import * as THREE from "three";
import { centroidColors } from "./centroidColors";
import { NOISE3D_GLSL, noise3DUniform } from "./noise3d";
import { EYE, EYE_CURVE, EYE_FRAME, EYE_SLOPE, maneTexture, MOUTH_GLSL } from "./horseAnatomy";
import type { CoatUniforms } from "./horseCoat";

/** All runners share the mane and portrait maps. The coat renders while the photographs load. */
let users = 0;
let plates: { coat: THREE.Texture; neck: THREE.Texture; horse: THREE.Texture; rider: THREE.Texture; hair: THREE.Texture } | undefined;
export function acquirePortraits() {
  if (!plates) {
    const loader = new THREE.TextureLoader();
    const get = (name: string) => {
      const map = loader.load(`${import.meta.env.BASE_URL}textures/race/${name}.webp`);
      map.colorSpace = THREE.SRGBColorSpace;
      map.anisotropy = 8;
      return map;
    };
    plates = { coat: get("thoroughbred-coat"), neck: get("thoroughbred-neck"),
      horse: get("thoroughbred-head"), rider: get("paddock-grooms"), hair: maneTexture() };
  }
  users++;
  return { ...plates, dispose() {
    if (--users === 0) {
      plates?.coat.dispose();
      plates?.neck.dispose();
      plates?.horse.dispose();
      plates?.rider.dispose();
      plates?.hair.dispose();
      plates = undefined;
    }
  } };
}

// Local X stations on the sculpt with the corresponding photographic outline,
// and an interior anatomical landmark (eye, cheekbone, nostril or lip).
const PROFILE = [
  [-0.09, 0.002, 0.42, 0.93, 0.012, 0.66], [-0.012, 0.085, 0.269, 0.95, 0.03, 0.54],
  [0.083, 0.214, 0.183, 0.988, 0.046, 0.47], [EYE.x, 0.350, 0.213, 0.981, EYE.y, 0.411],
  [0.309, 0.477, 0.292, 0.964, 0.034, 0.49], [0.425, 0.653, 0.354, 0.950, 0.007, 0.54],
  [0.53, 0.774, 0.376, 0.916, 0.0, 0.533], [0.624, 0.924, 0.426, 0.913, 0.006, 0.566],
  [0.68, 0.958, 0.456, 0.889, -0.015, 0.623], [0.722, 0.995, 0.593, 0.797, -0.045, 0.731],
];

/** Project the same face plate onto both sides. UVs follow the model's actual
 * cross-sections so that the eye, nostril cavity and lips sit on their relief. */
export function fitHeadPortrait(geometry: THREE.BufferGeometry, sides: number) {
  const uv = geometry.getAttribute("uv"), position = geometry.getAttribute("position");
  let index = 1;
  for (let first = 0; first < position.count; first += sides) {
    const x = position.getX(first), top = position.getY(first), bottom = position.getY(first + sides / 2);
    while (index < PROFILE.length - 1 && x > PROFILE[index][0]) index++;
    const a = PROFILE[index - 1], b = PROFILE[index];
    const t = THREE.MathUtils.clamp((x - a[0]) / (b[0] - a[0]), 0, 1);
    const field = (i: number) => THREE.MathUtils.lerp(a[i], b[i], t);
    const u = field(1), brow = field(2), jaw = field(3), relief = field(4), mid = field(5);
    for (let j = 0; j < sides; j++) {
      const y = position.getY(first + j);
      const v = y >= relief ? THREE.MathUtils.lerp(mid, brow, (y - relief) / Math.max(0.001, top - relief))
        : THREE.MathUtils.lerp(jaw, mid, (y - bottom) / Math.max(0.001, relief - bottom));
      uv.setXY(first + j, u, 1 - v);
    }
  }
  return geometry;
}

type RiderSpray = Pick<CoatUniforms, "uGroom" | "uSand" | "uSpray">;

// The rider and silks share the accumulated dose behind other horses.
// Keep flecks fixed to each surface through the stride and a replay seek.
const RIDER_SPRAY = /* glsl */ `
  uniform vec3 uGroom;
  uniform vec2 uSand;
  uniform float uSpray;
  vec4 dirtFlecks(vec3 p) {
    vec4 grit = noise3(p * vec3(10.7, 9.3, 11.7) + uGroom);
    vec4 fines = noise3(p * 20.4 + uGroom.zxy);
    float detail = 1.0 - smoothstep(0.002, 0.007, length(fwidth(p)));
    float speck = 1.0 - smoothstep(0.025, 0.135, grit.b - 0.13 * grit.a + 0.19 * (fines.g - 0.5));
    float dust = 1.0 - smoothstep(0.06, 0.23, fines.b - 0.12 * fines.a);
    float cover = 0.025 + (0.57 + 0.35 * uSand.y) * detail * (speck + 0.53 * dust);
    vec3 soil = mix(vec3(0.34, 0.232, 0.136), vec3(0.095, 0.058, 0.036), uSand.y);
    return vec4(soil * (0.48 + grit.g), min(1.0, cover * uSpray));
  }
`;

export function createRiderFace(map: THREE.Texture, portrait: number, { uGroom, uSand, uSpray }: RiderSpray) {
  const mat = Object.assign(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.71 }), {
    expression: { value: new THREE.Vector4(0, 0, 0, 0) }, features: { value: new THREE.Vector3() },
  });
  mat.onBeforeCompile = shader => {
    centroidColors(shader);
    Object.assign(shader.uniforms, noise3DUniform(), { uGroom, uSand, uSpray });
    shader.uniforms.uPortrait = { value: map };
    shader.uniforms.uHalf = { value: portrait };
    shader.uniforms.uExpression = mat.expression;
    shader.uniforms.uFeatures = mat.features;
    const face = "uniform vec4 uExpression; uniform vec3 uFeatures; centroid varying vec3 vSkull; centroid varying float vContact;\n";
    shader.vertexShader = face + "attribute float contact;\n" + shader.vertexShader.replace("#include <begin_vertex>", `
      #include <begin_vertex>
      // Sample pigment in the resting skull frame. Three moves the jaw
      // and cheek, including their normals, via the expression targets.
      vSkull = position;
      vContact = contact;
    `);
    shader.fragmentShader = NOISE3D_GLSL + RIDER_SPRAY + face + "uniform sampler2D uPortrait; uniform float uHalf;\n" + shader.fragmentShader.replace(
      "#include <color_fragment>", `
        #include <color_fragment>
        // Match the eye and lip rows to the portrait. Fade the frontal
        // projection out over the zygoma, before the ear and jaw turn away.
        // Register each half of the 768px plate independently to the
        // fitted nose. Align both alae even for broad and narrow faces.
        float mouthY = -0.052 - (1.3 + 1.6 * uFeatures.z) * vSkull.z * vSkull.z + uFeatures.y * (0.0017 + 0.042 * vSkull.z);
        float nostrilY = -0.024 - 0.002 * uFeatures.z;
        float nostrilX = 0.014 + 0.002 * uFeatures.x;
        float row = mix(490.0, 500.0, uHalf)
          + (nostrilY - vSkull.y) * (vSkull.y < nostrilY
            ? mix(85.0, 80.0, uHalf) / (nostrilY - mouthY) : 128.0 / (0.027 - nostrilY));
        float noseFit = 1.0 - smoothstep(0.003, 0.024, abs(vSkull.y - nostrilY));
        float mid = mix(201.0, 199.0, uHalf);
        float along = mid + vSkull.z * mix(2130.0, mix(26.0, 23.5, uHalf) / nostrilX, noseFit);
        vec2 photoUv = vec2(uHalf * 0.5 + clamp(along / 768.0, 0.038, 0.462), clamp(1.0 - row / 768.0, 0.015, 0.975));
        vec4 facial = texture2D(uPortrait, photoUv);
        float cheeks = smoothstep(0.016, 0.074, vSkull.x) * (1.0 - smoothstep(0.047, 0.078, abs(vSkull.z)));
        float mouthZone = (1.0 - smoothstep(0.031, 0.049, abs(vSkull.z)))
          * (1.0 - smoothstep(0.007, 0.019, abs(vSkull.y - mouthY)));
        diffuseColor.rgb = mix(diffuseColor.rgb, facial.rgb * diffuse, cheeks * (0.86 - 0.56 * mouthZone)
          * step(0.01, dot(facial.rgb, vec3(1.0))));
        diffuseColor.rgb *= vec3(1.13, 1.1, 1.08);
        // Under the visor and the padded lower gasket, the eyes and
        // temples receive much less skylight than the projecting nose.
        vec2 lens = (vec2(abs(vSkull.z), vSkull.y) - vec2(0.051, 0.029)) / vec2(0.049, 0.041);
        float socket = 1.0 - smoothstep(0.78, 1.35, length(lens));
        float brow = smoothstep(-0.018, 0.040, vSkull.y);
        float stubble = smoothstep(0.036, 0.097, -vSkull.y) * smoothstep(-0.004, 0.051, vSkull.x);
        float skinDetail = 1.0 - smoothstep(0.0012, 0.004, length(fwidth(vSkull)));
        vec3 skin = noise3(vSkull * 11.6 + uFeatures).rgb - 0.5;
        float pores = skin.g * skinDetail;
        float variation = noise3(vSkull * 1.37 + uFeatures.zyx).r - 0.5;
        diffuseColor.rgb *= (1.0 - 0.38 * socket - 0.25 * brow) * (1.0 + (0.16 + 0.37 * stubble) * pores);
        // Colour differences survive a medium shot where individual pores
        // no longer resolve. Keep the grain fixed to the face through a pan.
        float detail = 1.0 - smoothstep(0.003, 0.009, length(fwidth(vSkull)));
        float grain = (noise3(vSkull * 4.8 + uFeatures.xzy).b - 0.5) * detail;
        diffuseColor.rgb *= vec3(1.0) + vec3(0.12, 0.24, 0.30) * variation
          + vec3(0.18 + stubble * 0.29) * grain;
        // A narrowed lid and a forward gaze behind the tinted goggles.
        vec2 orbit = vec2(abs(vSkull.z) - 0.036, vSkull.y - 0.027 - 0.002 * uFeatures.x);
        orbit.y -= 0.10 * orbit.x;
        float visibleEye = smoothstep(0.030, 0.060, vSkull.x);
        float arch = 1.0 - pow(min(abs(orbit.x) / 0.018, 1.0), 2.0);
        float slit = (0.0057 + 0.0006 * uFeatures.y) * (1.0 - 0.42 * uExpression.y) * arch;
        float lid = mix(slit, -slit, uExpression.z);
        float eyelid = visibleEye * (1.0 - smoothstep(0.013, 0.022, abs(orbit.x)));
        vec2 pupil = orbit + vec2(0.002 - sign(vSkull.z) * uExpression.w * 0.003, 0.0);
        float iris = 1.0 - smoothstep(0.005, 0.007, length(pupil));
        vec3 gaze = mix(vec3(0.30, 0.25, 0.21), vec3(0.020, 0.010, 0.006), iris);
        vec2 catchlight = (pupil - vec2(sign(vSkull.z) * 0.002, 0.001)) / 0.0012;
        gaze += 0.35 * exp(-dot(catchlight, catchlight));
        float eyelight = smoothstep(0.0, 0.0017, min(orbit.y + slit, lid - orbit.y));
        diffuseColor.rgb = mix(diffuseColor.rgb, gaze, eyelid * eyelight);
        diffuseColor.rgb *= 1.0 - 0.76 * eyelid * (1.0 - smoothstep(0.001, 0.004, abs(orbit.y - lid)));
        diffuseColor.rgb *= mix(vec3(1.0), vec3(0.68, 0.78, 0.86), stubble * (0.77 + uFeatures.x * 0.40));
        diffuseColor.rgb *= 0.69 + 0.31 * smoothstep(-0.098, -0.043, vSkull.x);
        // Lower lip under tension and the shadow of the nose. Limit the
        // aperture to the front of the mouth, never to the side of the jaw.
        float width = 0.028 + uFeatures.x * 0.003 + uFeatures.z * 0.002 + 0.003 * uExpression.y;
        float line = vSkull.y - mouthY + 0.00075 * uExpression.x;
        vec2 lip = vec2(vSkull.z, line);
        float corner = smoothstep(0.058, 0.080, vSkull.x);
        // The jaw morph already stretches this band on the exhale.
        float opening = 0.0008 + 0.0026 * uExpression.x;
        float lips = length(lip / vec2(width, opening));
        float aperture = (1.0 - smoothstep(0.55, 1.21, lips)) * corner;
        float upper = (1.0 - smoothstep(0.001, 0.005, abs(lip.y - opening - 0.002 - 0.0015 * cos(350.0 * lip.x))))
          * (1.0 - smoothstep(0.016, 0.033, abs(lip.x))) * corner;
        diffuseColor.rgb *= mix(vec3(1.0), vec3(0.88, 0.66, 0.70), upper);
        float lower = (1.0 - smoothstep(0.001, 0.005, abs(lip.y + opening + 0.003)))
          * (1.0 - smoothstep(0.016, 0.030, abs(lip.x))) * corner;
        float teeth = smoothstep(0.33, 0.79, uExpression.x) * smoothstep(-0.04, 0.59, line / opening)
          * (1.0 - smoothstep(0.008, 0.022, abs(lip.x)));
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.022, 0.005, 0.004), vec3(0.30, 0.225, 0.17), teeth), aperture);
        float tuck = corner * (1.0 - smoothstep(0.010, 0.025, abs(lip.x)))
          * (1.0 - smoothstep(0.001, 0.006, abs(lip.y + opening + 0.009)));
        vec2 dimple = vec2(abs(lip.x) - width, lip.y + 0.002) / vec2(0.006,0.005);
        diffuseColor.rgb *= 1.0 + 0.28 * lower - 0.28 * tuck - (0.21 + 0.29 * uExpression.y) * corner * exp(-dot(dimple,dimple));
        vec2 nare = (vec2(abs(vSkull.z), vSkull.y) - vec2(nostrilX, nostrilY)) / vec2(0.006, 0.0035);
        diffuseColor.rgb *= 1.0 - 0.72 * corner * exp(-dot(nare, nare));
        // Leave a narrow bright ridge on either side of the philtrum.
        // The lower cheek, jaw and ears pick up less sky beneath the rim.
        float aaSkin = min(0.005, length(fwidth(vSkull)));
        float philtrum = corner * (1.0 - smoothstep(0.005, 0.015, abs(vSkull.y + 0.036)));
        float midline = 1.0 - smoothstep(0.001, 0.006 + aaSkin, abs(vSkull.z));
        float ridge = 1.0 - smoothstep(0.0005, 0.004 + aaSkin, abs(abs(vSkull.z) - 0.007));
        float jawline = smoothstep(0.046, 0.112, -vSkull.y) * (1.0 - smoothstep(0.024, 0.097, vSkull.x));
        float temple = smoothstep(0.039, 0.081, abs(vSkull.z)) * smoothstep(-0.047, 0.018, vSkull.y);
        diffuseColor.rgb *= (1.0 + philtrum * (0.17 * ridge - 0.26 * midline))
          * (1.0 - 0.48 * jawline - 0.24 * temple);
        float blush = smoothstep(0.024, 0.067, abs(vSkull.z)) * (1.0 - smoothstep(0.01, 0.054, abs(vSkull.y + 0.014)));
        float flush = blush * (0.55 + 0.72 * uExpression.y);
        diffuseColor.rgb *= mix(vec3(1.0), vec3(1.15, 0.93, 0.87), flush);
        vec2 hollow = (vSkull.xy - vec2(0.046, -0.042)) / vec2(0.029, 0.016);
        hollow.y -= 0.57 * hollow.x;
        vec2 malar = (vSkull.xy - vec2(0.048, -0.021)) / vec2(0.033, 0.013);
        float cheek = smoothstep(0.028, 0.061, abs(vSkull.z));
        diffuseColor.rgb *= 1.0 + cheek * (0.23 * exp(-dot(malar, malar))
          - (0.14 + 0.19 * uExpression.y) * exp(-dot(hollow, hollow)));
        // The nasolabial fold deepens under strain, leaving a thin
        // highlight on the cheek side and a soft shadow on the lip side.
        float crease = abs(vSkull.z) + 0.32 * (vSkull.y + 0.019) - 0.025;
        float fold = corner * (1.0 - smoothstep(0.009, 0.031, abs(vSkull.y + 0.040)))
          * (0.10 + 0.19 * uExpression.y - 0.055 * uFeatures.x);
        diffuseColor.rgb *= 1.0 - fold * (1.0 - smoothstep(0.0, 0.005, abs(crease)));
        diffuseColor.rgb *= 1.0 + 0.45 * fold * (1.0 - smoothstep(0.0, 0.006, abs(crease - 0.006)));
        // Moisture catches on the nose and cheekbones, leaving the
        // stubble matte. Keep the shine out from under the straps.
        vec2 bridge = (vec2(vSkull.z, vSkull.y) - vec2(0.0,-0.015)) / vec2(0.018, 0.021);
        float sweat = max(corner * exp(-dot(bridge,bridge)), flush * visibleEye)
          * (0.54 + 0.39 * uExpression.y + 0.35 * variation) * (1.0 - vContact);
        // Break up the moist upper edge of the cheek. Short whiskers
        // remain darker than the surrounding skin even in diffuse light.
        float shine = sweat * (0.24 + 0.49 * smoothstep(0.04, 0.32, grain + 0.51 * pores));
        float beard = stubble * (1.0 - mouthZone) * (0.65 + 0.35 * uFeatures.x);
        float whiskers = beard * (1.0 - smoothstep(-0.39, -0.11, skin.b)) * skinDetail;
        diffuseColor.rgb *= 1.0 - 0.58 * whiskers;
        diffuseColor.rgb *= vec3(1.0) - vec3(0.59, 0.65, 0.68) * vContact;
        // Short temple hairs lie flush with the cheek rather than
        // clipping through it as the individual skull widths change.
        float templeX = vSkull.x - 0.17 * vSkull.y;
        float cut = vSkull.y + 0.011 - 0.007 * uFeatures.z + 0.006 * grain;
        float taper = 1.0 - smoothstep(0.0, 0.010, abs(templeX) - 0.23 * cut + 0.007 * pores);
        float hair = taper * smoothstep(-0.009, 0.008, cut) * smoothstep(0.070, 0.082, abs(vSkull.z));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.027, 0.016, 0.011) * (1.03 + grain + pores), hair);
        if (uSpray > 0.0) {
          vec4 dirt = dirtFlecks(vSkull);
          float exposed = smoothstep(0.012, 0.075, vSkull.x) * (1.0 - socket) * (1.0 - mouthZone)
            * (1.0 - smoothstep(-0.014, 0.013, vSkull.y)) * (1.0 - vContact);
          diffuseColor.rgb = mix(diffuseColor.rgb, dirt.rgb, exposed * dirt.a);
        }
      `).replace("#include <roughnessmap_fragment>", `
        #include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor - 0.23 * sweat - 0.44 * shine - 0.23 * lower - 0.12 * pores + 0.12 * stubble, 0.31, 0.9);
      `).replace("#include <normal_fragment_maps>", `
        #include <normal_fragment_maps>
        vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition);
        vec3 tx = cross(dy, normal), ty = cross(normal, dx);
        float det = dot(dx, tx);
        float relief = (0.000085 * skin.r + 0.00019 * skin.b) * skinDetail + 0.00022 * grain
          + 0.00053 * philtrum * (ridge - midline)
          - 0.0032 * fold * (1.0 - smoothstep(0.001, 0.005 + aaSkin, abs(crease)));
        normal = normalize(max(abs(det), 1e-12) * normal - sign(det) * (tx * dFdx(relief) + ty * dFdy(relief)));
      `).replace("#include <opaque_fragment>", `
        // The diffuse sky is also visible on a damp cheek in the
        // shadow of the peak. Keep the highlight tied to its normal.
        vec3 reflection = inverseTransformDirection(reflect(-normalize(vViewPosition), normal), viewMatrix);
        float skylight = smoothstep(-0.12, 0.38, reflection.y);
        outgoingLight += vec3(0.074, 0.091, 0.112) * skylight * (shine + 0.14 * lower) * (1.0 - aperture);
        #include <opaque_fragment>
      `);
  };
  return mat;
}

/** Curved, wet surfaces pick up the sky and a narrow glint even without an
 * environment cubemap. Use the reflected view ray so the lights move in a pan. */
export function polishedGlass(color: string, surface: "eye" | { goggle: RiderSpray }, lid = { value: 0 }, flare = { value: 0 }) {
  const material = new THREE.MeshPhysicalMaterial({
    color, roughness: 0.16, specularIntensity: 0.76, clearcoat: 1, clearcoatRoughness: 0.08,
  });
  material.customProgramCacheKey = () => surface === "eye" ? "horse-eye" : "rider-goggle";
  material.onBeforeCompile = shader => {
    shader.uniforms.uEye = { value: surface === "eye" };
    shader.uniforms.uLid = lid;
    shader.uniforms.uFlare = flare;
    Object.assign(shader.uniforms, noise3DUniform());
    // Both eyes are batched into the head frame. The pupil follows the
    // eye socket, while reflected light travels across the cornea.
    const orbit = "uniform bool uEye; uniform float uLid; centroid varying vec2 vOrbit; centroid varying float vFringe;\n";
    shader.vertexShader = MOUTH_GLSL + "uniform float uFlare;\n" + orbit + shader.vertexShader.replace("#include <begin_vertex>", `
      #include <begin_vertex>
      vOrbit = ${EYE_FRAME} * (position.xy - vec2(${EYE.x}, ${EYE.y}));
      vFringe = 0.0;
      if (uEye && uv.x < -0.5) {
        vFringe = 1.0 + uv.y;
        float drop = -uv.x - 1.0;
        // Follow the curved cornea on the way down and brush the long
        // ends of the lashes forward. Whiskers have zero lid travel.
        transformed.xy += vec2(${Math.sin(EYE.angle)}, -${Math.cos(EYE.angle)}) *
          drop * uLid * (1.0 + uv.y * 0.24);
        // Evaluate z(open - travel) - z(open) on the same surface
        // as the visible lid. The lash tips turn down during closure.
        float travel = drop * uLid;
        float height = vOrbit.y - uv.y * 0.004;
        transformed.z += sign(position.z) * travel * (${EYE_CURVE} * (2.0 * height - travel) - ${EYE_SLOPE});
        transformed += jawMotion(position, uFlare);
      } else if (uEye) {
        vec2 p = vOrbit / vec2(0.036, 0.020);
        float span = max(0.0, 1.0 - p.x * p.x);
        float upper = mix(0.83 - 0.19 * p.x, -0.63, uLid) * span;
        float lower = mix(-0.83 - 0.16 * p.x, -0.63, uLid) * span;
        float lip = smoothstep(-0.12, 0.10, max(p.y - upper, lower - p.y));
        transformed.z += sign(position.z) * lip * 0.0017 * (1.0 - smoothstep(0.87, 1.21, length(p)));
      }`);
    shader.fragmentShader = orbit + shader.fragmentShader.replace("#include <opaque_fragment>", `
      vec3 ray = inverseTransformDirection(reflect(-normalize(vViewPosition), normal), viewMatrix);
      float sky = smoothstep(-0.03, 0.14, ray.y) * (1.0 - 0.8 * smoothstep(0.2, 1.0, ray.y));
      float rail = 1.0 - smoothstep(0.013, 0.062, abs(ray.y + 0.097));
      float horizon = smoothstep(-0.17, 0.02, ray.y) * (1.0 - smoothstep(0.05, 0.33, ray.y));
      float edge = pow(clamp(1.0 - abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0), 2.4);
      if (uEye) {
        vec2 iris = vOrbit - vec2(0.003, 0.0);
        float rim = 1.0 - smoothstep(0.68, 1.0, length(iris / vec2(0.032, 0.019)));
        vec2 pupilFrame = vec2(0.90 * iris.x + 0.436 * iris.y, -0.436 * iris.x + 0.90 * iris.y);
        vec2 oval = pupilFrame / vec2(0.024, 0.0088);
        vec4 pigment = noise3(vec3(pupilFrame * vec2(3.7, 9.6), 0.28));
        float fringe = smoothstep(0.0, 0.76, oval.y) * (1.0 - smoothstep(0.19, 0.78, abs(oval.x)));
        float radius = length(oval) - 0.44 * fringe * pigment.b;
        float penumbra = 0.053 + min(0.43, fwidth(radius));
        float pupil = 1.0 - smoothstep(0.86 - penumbra, 0.86 + penumbra, radius);
        // The horizontal pupil stays under a warm iris; the upper lid
        // shades the upper half even when the eye is fully open.
        float angle = atan(iris.y, iris.x + 0.00001);
        float spokes = sin(57.0 * angle + 3.0 * cos(21.0 * angle)) * (1.0 - smoothstep(0.017, 0.19, fwidth(angle)));
        float amber = (1.0 - smoothstep(-0.011, 0.013, iris.y)) * (0.41 + 0.14 * spokes + pigment.g);
        outgoingLight = 0.083 * outgoingLight + vec3(0.024, 0.011, 0.0047) * rim * (1.0 - pupil) * (0.28 + amber);
        outgoingLight += vec3(0.003, 0.002, 0.0018) * (1.0 + pigment.r);
        // The skyline and the breaks between trees interrupt the reflected
        // rail. The superior eyelid cuts the light reaching the cornea.
        float bank = 0.048 * sin(32.0 * ray.z) + 0.067 * sin(19.0 * ray.x) + 0.022 * sin(97.0 * ray.z);
        float canopy = smoothstep(-0.061, 0.118, ray.y - 0.137 - bank);
        float shadedSky = canopy * (1.0 - smoothstep(0.15, 0.94, ray.y));
        float clouds = noise3(ray * 0.29).r;
        outgoingLight += vec3(0.072, 0.102, 0.14) * shadedSky * (0.19 + 0.97 * clouds + 0.62 * edge);
        vec3 view = inverseTransformDirection(normalize(vViewPosition), viewMatrix);
        vec3 opening = normalize(vec3(view.x + 0.16, 0.59, view.z - 0.12));
        float windowLight = max(0.0, dot(ray, opening));
        float broad = pow(windowLight, 41.0);
        float pin = pow(windowLight, 282.0);
        outgoingLight += vec3(0.56, 0.66, 0.74) * (0.24 * broad + 0.67 * pin) * (0.41 + clouds);
        // Reflections run across the iris. Keep the interruptions in
        // the rail at the same azimuth as the horse turns.
        float bays = 0.31 + 0.69 * smoothstep(0.18, 0.56, abs(sin(25.0 * ray.z + 14.0 * ray.x)));
        float resolve = 1.0 - smoothstep(0.05, 0.37, fwidth(ray.y));
        outgoingLight += vec3(0.018, 0.019, 0.020) * rail * bays * resolve * smoothstep(0.27, 0.63, clouds);
        outgoingLight += vec3(0.008, 0.007, 0.004) * smoothstep(0.17, 0.48, -ray.y) * (0.38 + edge);
      } else {
        // Light entering straight through the lens reveals more of the
        // rider. At grazing angles the reflected field dominates.
        float fresnel = 0.42 + 0.58 * edge;
        diffuseColor.a = mix(0.29 + 0.76 * diffuseColor.a, 0.97, edge);
        outgoingLight *= vec3(0.66, 0.71, 0.72);
        outgoingLight += vec3(0.050, 0.065, 0.079) * sky + vec3(0.032, 0.032, 0.028) * rail;
        float turf = smoothstep(-0.74, -0.24, ray.y) * (1.0 - smoothstep(-0.18, -0.086, ray.y));
        float canopy = 1.0 - smoothstep(0.012, 0.066, abs(ray.y - 0.18 - 0.022 * sin(6.0 * ray.z)));
        // Broad breaks in the reflected sky separate the two curved
        // lenses even when the race camera can no longer resolve the eyes.
        float cloud = noise3(ray * 0.17).r;
        float window = smoothstep(0.065, 0.30, ray.y + 0.21 * cloud)
          * (1.0 - smoothstep(0.30, 0.69, ray.y));
        outgoingLight += vec3(0.16, 0.24, 0.32) * window * (0.13 + cloud + 0.35 * edge);
        // A dark smoked lens, with near-vertical supports breaking up
        // the glints from the stand and the second, lower rail.
        float bay = 31.0 * ray.z + 16.0 * ray.x;
        float bays = mix(0.67 + 0.33 * smoothstep(0.12, 0.54, abs(sin(bay))), 0.92, smoothstep(0.6, 2.4, fwidth(bay)));
        float rail2 = 1.0 - smoothstep(0.011, 0.047, abs(ray.y + 0.19));
        outgoingLight += vec3(0.025, 0.038, 0.051) * horizon * bays + vec3(0.063, 0.047, 0.027) * edge;
        outgoingLight += vec3(0.016, 0.021, 0.010) * turf + vec3(0.12, 0.15, 0.17) * canopy * bays + vec3(0.019) * rail2;
        // A clear glint from the skylight and broken highlights off the
        // inner rail travel across each half as the head turns.
        float glint = pow(max(0.0, dot(ray, normalize(vec3(0.35, 0.72, -0.61)))), 76.0);
        float line = 1.0 - smoothstep(0.006, 0.015 + fwidth(ray.y), abs(ray.y + 0.098));
        float width = min(1.0, 0.036 / max(0.001, fwidth(ray.y)));
        outgoingLight += fresnel * (vec3(0.51, 0.61, 0.71) * glint + vec3(0.29,0.25,0.19) * line * width * bays);
      }
      #if NUM_DIR_LIGHTS > 0
        vec3 sun = inverseTransformDirection(directionalLights[0].direction, viewMatrix);
        outgoingLight += vec3(0.97, 0.99, 1.0) * pow(max(0.0, dot(ray, sun)), 84.0);
      #endif
      if (uEye) {
        // Both lids travel over the convex cornea. Clip its moving
        // highlights too, leaving a moist line at the aperture.
        vec2 p = vOrbit / vec2(0.036, 0.020);
        float halfSpan = max(0.0, 1.0 - p.x * p.x);
        float upper = mix((0.83 - 0.19 * p.x) * halfSpan, -0.63 * halfSpan, uLid);
        float lower = mix((-0.83 - 0.16 * p.x) * halfSpan, -0.63 * halfSpan, uLid);
        outgoingLight *= 0.23 + 0.77 * smoothstep(0.01, 0.62, upper - p.y);
        float gap = min(upper - p.y, p.y - lower) - 1.5 * max(abs(p.x) - 1.0, 0.0);
        float aa = clamp(fwidth(gap), 0.025, 0.38);
        float edgeLight = 1.0 - smoothstep(0.015, 0.10 + aa, abs(gap + 0.09));
        float arch = max(0.0, 1.0 - 0.76 * dot(p, p));
        float furrow = 1.0 - smoothstep(0.012, 0.098 + aa, abs(p.y - upper));
        // The lower waterline catches the sky in a broken bright arc.
        // Keep the tear duct warm and taper the reflection at both ends.
        float tears = 1.0 - smoothstep(0.006, 0.039 + aa, abs(p.y - lower - 0.032));
        float corner = smoothstep(0.74, 0.94, p.x) * (1.0 - smoothstep(0.92, 1.12, p.x));
        vec4 grain = noise3(vec3(vOrbit * vec2(16.0, 31.0), 0.47));
        float glisten = smoothstep(0.55, 0.79, grain.r + 0.16 * grain.g);
        float moist = tears * (1.0 - uLid) * smoothstep(0.0, 0.40, halfSpan);
        outgoingLight += vec3(0.075, 0.084, 0.095) * moist * (0.09 + glisten) * min(1.0, 0.075 / aa);
        outgoingLight += vec3(0.037, 0.014, 0.009) * corner * (0.52 + grain.r);
        float folds = 0.5 + 0.5 * sin(20.0 * (p.y - 0.51 * upper) + 3.1 * grain.r);
        float wrinkle = folds * (1.0 - smoothstep(0.05, 0.20, aa)) * smoothstep(upper, upper + 0.33, p.y);
        vec3 lid = vec3(0.018, 0.014, 0.013) * (0.66 + 0.12 * p.y + 0.58 * arch);
        lid *= 0.51 + 0.73 * grain.g + 0.36 * wrinkle;
        lid += vec3(0.014, 0.015, 0.017) * edgeLight * (0.38 - 0.24 * p.y + 0.39 * grain.r);
        lid += vec3(0.018, 0.020, 0.023) * uLid * arch * (0.27 + 0.73 * grain.r) * sky;
        lid *= 1.0 - 0.74 * furrow;
        outgoingLight = mix(lid, outgoingLight, smoothstep(-aa, aa, gap) * (1.0 - smoothstep(0.88, 1.0, uLid)));
        if (vFringe > 0.5) outgoingLight = vec3(0.018, 0.012, 0.010) * vFringe + 0.019 * reflectedLight.directDiffuse;
      }
      #include <opaque_fragment>
    `);
    if (surface !== "eye") {
      const { uGroom, uSand, uSpray } = surface.goggle;
      Object.assign(shader.uniforms, { uGroom, uSand, uSpray });
      const lens = "centroid varying vec3 vLens;\n";
      shader.vertexShader = lens + shader.vertexShader.replace("#include <begin_vertex>",
        "#include <begin_vertex>\n vLens = position;");
      shader.fragmentShader = RIDER_SPRAY + lens + shader.fragmentShader.replace("#include <opaque_fragment>", `
        // The visor masks the sky directly below its edge. A slim
        // crescent of light survives near the inside of each lens.
        float bridge = abs(vLens.z) - 0.043;
        float shade = smoothstep(0.558, 0.577, vLens.y + 3.7 * bridge * bridge);
        float glimmer = smoothstep(0.529, 0.565, vLens.y) * (1.0 - shade);
        outgoingLight *= 1.0 - 0.47 * shade;
        outgoingLight += vec3(0.021, 0.041, 0.056) * glimmer * (0.44 + 0.56 * horizon);
        // Opaque deposits sit over the smoked lens and interrupt glints.
        // The upper edge is shielded by the peak of the helmet.
        if (uSpray > 0.0) {
          vec4 dirt = dirtFlecks(vLens);
          float cover = min(1.0, dirt.a * 1.48) * (1.0 - 0.87 * smoothstep(0.553, 0.582, vLens.y));
          outgoingLight = mix(outgoingLight, dirt.rgb * mix(0.54, 0.23, uSand.y), cover);
          diffuseColor.a = mix(diffuseColor.a, 1.0, cover);
        }
        #include <opaque_fragment>
      `);
    }
    shader.fragmentShader = NOISE3D_GLSL + shader.fragmentShader;
  };
  return material;
}

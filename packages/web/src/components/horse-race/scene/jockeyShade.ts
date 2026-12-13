import { MathUtils, Vector2, type Material, type Mesh } from "three";
import type { JockeyArticulation } from "./jockeyPose";

// Keep the shade attached to the joints even when a replay seeks directly
// from the stalls to the last furlong. No pose history or world-space copies.
export function jockeyShade(rig: JockeyArticulation, jacket: Mesh) {
  return {
    uChest: { value: rig.chest.matrix },
    uShell: { value: jacket.matrix },
    uSkull: { value: rig.head.matrix },
    uLimbs: { value: rig.sides.flatMap(({ hip, knee, shoulder, elbow, grip }) =>
      [hip.position, knee.position, shoulder.position, elbow.position, grip.position]) },
  };
}

// The upper and lower leg have fixed lengths. As the hip drops onto
// the irons, the shortened hip-to-ankle span measures how much cloth
// folds at each knee. Sample the same pose as the joint shadow on a seek.
function kneeCompression(rig: JockeyArticulation) {
  const pressure = new Vector2();
  return {
    get value() {
      for (let i = 0; i < 2; i++) {
        const { hip, ankle } = rig.sides[i];
        const span = hip.position.distanceToSquared(ankle.position);
        // Slack first accumulates quickly, then packs against the boot.
        const taut = MathUtils.smoothstep(span, 0.247, 0.386);
        pressure.setComponent(i, 1 - taut * taut);
      }
      return pressure;
    },
  };
}

const garmentShade = /* glsl */ `
  uniform mat4 uChest, uShell, uSkull;
  uniform vec3 uLimbs[10];
  centroid varying float vGarmentSky;

  // Project the nearest part of the bone onto the visible hemisphere.
  // Include a soft penumbra as a sleeve or the chin passes tangent to it.
  float cover(vec3 p, vec3 n, vec3 a, vec3 b, float r) {
    vec3 axis = b - a;
    float t = clamp(dot(p - a, axis) / max(dot(axis, axis), 0.0001), 0.0, 1.0);
    vec3 d = a + t * axis - p;
    float inv = inversesqrt(max(dot(d, d), r * r));
    return clamp((dot(d,n) + 0.54 * r) * inv, 0.0, 1.0) * (r * r * inv * inv);
  }

  float garmentSky(vec3 p, vec3 n) {
    // Sleeves and legs are already skinned in the horse's body frame.
    // The rigid torso still has a scale and a local chest rotation.
    #ifndef USE_SKINNING
      p = (uChest * uShell * vec4(p,1.0)).xyz;
      n = mat3(uChest) * (n / vec3(uShell[0].x, uShell[1].y, uShell[2].z));
    #endif
    n = normalize(n);
    vec3 chest = 0.5 * (uLimbs[2] + uLimbs[7]);
    vec3 skull = (uSkull * vec4(0.086, 0.115, 0.0, 1.0)).xyz;
    float shadow = 0.76 * cover(p, n, chest, skull, 0.119);
    #ifdef USE_SKINNING
      vec3 waist = mix(uChest[3].xyz, chest, 0.27);
      shadow += 0.85 * cover(p, n, waist, chest, 0.164);
    #endif
    for (int i = 0; i < 10; i += 5) {
      #ifndef JOCKEY_TROUSERS
        shadow += 0.77 * cover(p, n, uLimbs[i], uLimbs[i+1], 0.113);
      #endif
      #if defined(USE_SKINNING) && !defined(JOCKEY_TROUSERS)
        // Never project a sleeve on itself at the flexed elbow.
        if (position.z * uLimbs[i+2].z > 0.0) continue;
      #endif
      float arm = cover(p, n, uLimbs[i+2], uLimbs[i+3], 0.087);
      float hand = cover(p, n, uLimbs[i+3], uLimbs[i+4], 0.073);
      shadow += 0.90 * max(arm, hand);
    }
    // The saddle and withers intercept light underneath the crouched rider.
    shadow += 0.76 * cover(p, n, vec3(-0.28,1.60,0.0), vec3(0.58,1.64,0.0), 0.30);
    // Soft shoulders on the response preserve reflected light where the
    // torso, saddle and elbow all cover the same patch of the inner thigh.
    return 0.23 + 0.77 * exp(-1.62 * shadow);
  }
`;

export function shadeClothes(rig: JockeyArticulation, jacket: Mesh, silk: Material, breeches: Material) {
  const volumes = jockeyShade(rig, jacket);
  const knees = kneeCompression(rig);
  for (const cloth of [silk, breeches]) {
    const weave = cloth.onBeforeCompile;
    cloth.onBeforeCompile = (shader, renderer) => {
      weave.call(cloth, shader, renderer);
      Object.assign(shader.uniforms, volumes);
      if (cloth === breeches) shader.uniforms.uStrain = knees;
      const cut = cloth === breeches ? "#define JOCKEY_TROUSERS\n" : "";
      shader.vertexShader = cut + garmentShade + shader.vertexShader.replace("#include <project_vertex>", `
        #include <project_vertex>
        vGarmentSky = garmentSky(transformed, objectNormal);
      `);
      // Only ambient light is lost. The moving sun shadow already falls
      // across the shirt; reflected fill from the horse is slightly warm.
      shader.fragmentShader = "centroid varying float vGarmentSky;\n" +
        shader.fragmentShader.replace("#include <aomap_fragment>", `
          #include <aomap_fragment>
          reflectedLight.indirectDiffuse *= mix(vec3(0.071,0.046,0.035), vec3(1.0), vGarmentSky);
          reflectedLight.indirectSpecular *= vGarmentSky;
          #ifdef USE_SHEEN
            sheenSpecularIndirect *= vGarmentSky;
          #endif
        `);
    };
  }
  return knees;
}

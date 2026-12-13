import * as THREE from "three";
import { centroidColors } from "./centroidColors";
import type { CoatUniforms } from "./horseCoat";
import { NOISE3D_GLSL, noise3DUniform } from "./noise3d";

/** A single palm, fingers and fastening share this material and the grip
 * joint. Sample the leather before wrist rotation, like the jacket. */
export function gloveLeather({ uSand, uSpray }: Pick<CoatUniforms, "uSand" | "uSpray">) {
  const leather = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.64 });
  leather.onBeforeCompile = shader => {
    centroidColors(shader);
    Object.assign(shader.uniforms, noise3DUniform(), { uSand, uSpray });
    const panel = "centroid varying vec3 vPalm; centroid varying vec2 vPiece;\n";
    shader.vertexShader = panel + shader.vertexShader.replace("#include <begin_vertex>", `
      #include <begin_vertex>
      vPalm = position;
      vPiece = uv;
    `);
    shader.fragmentShader = panel + NOISE3D_GLSL + "uniform vec2 uSand; uniform float uSpray;\n" +
      shader.fragmentShader.replace("#include <color_fragment>", `
        #include <color_fragment>
        float size = length(fwidth(vPalm));
        float fine = 1.0 - smoothstep(0.00075, 0.0031, size);
        float near = 1.0 - smoothstep(0.003, 0.014, size);
        vec2 grain = noise3(vPalm * 14.3).rg - 0.5;
        float leather = vPiece.x;
        float seam = 0.0, stitch = 0.0, fold = 0.0, binding = 0.0;
        // Side panels wrap under the rein. The piping belongs to the
        // finger itself and follows it from the knuckle to the pad.
        if (leather > -1.5) {
          float thumb = step(1.5, vPiece.y);
          float along = vPiece.y - 2.0 * thumb;
          float joint = min(abs(along - 0.366), abs(along - 0.640));
          float crease = 1.0 - smoothstep(0.0, 0.085, joint);
          float seamLine = leather - 0.60 + 0.04 * sin(15.0 * along);
          seam = 1.0 - smoothstep(0.0, 0.12, abs(seamLine));
          float turn = smoothstep(0.58, 0.87, leather);
          binding = (1.0 - smoothstep(0.0, 0.14, abs(seamLine - 0.18))) * near;
          stitch = binding * (0.5 + 0.5 * cos(226.19 * along)) * fine;
          float vents = length(vec2((1.0 - leather) * 7.7, fract(23.0 * along) - 0.5));
          float perforation = (1.0 - smoothstep(0.03, 0.17, vents)) * (1.0 - crease) * fine;
          float ribs = 0.5 + 0.5 * sin(159.0 * along + 6.4 * leather + 4.4 * grain.r);
          fold = crease * turn * ribs * ribs * near;
          diffuseColor.rgb *= (0.74 + 0.26 * turn) * (1.0 - 0.44 * seam * near - 0.49 * perforation
            - 0.23 * fold + 0.24 * stitch);
        } else if (leather > -2.5) {
          // The leather compresses along the little finger as it curls.
          float across = smoothstep(0.018, 0.036, abs(vPalm.z));
          float pinch = 0.5 + 0.5 * cos(573.0 * vPalm.x - 283.0 * vPalm.y + 5.2 * grain.r);
          fold = across * pinch * pinch * near;
          diffuseColor.rgb *= 1.0 - 0.19 * fold;
        } else if (leather > -3.5) {
          float edge = vPiece.y;
          seam = 1.0 - smoothstep(0.0, 0.058, abs(edge - 0.19));
          stitch = seam * fine * (0.5 + 0.5 * sin(1730.0 * (vPalm.z + vPalm.x)));
          float web = sin(2610.0 * vPalm.z) * sin(2660.0 * vPalm.x);
          diffuseColor.rgb *= 1.0 - 0.49 * seam * near + 0.56 * stitch + 0.15 * web * fine;
        } else {
          float edge = min(abs(vPalm.x + 0.058), abs(vPalm.x + 0.073));
          seam = 1.0 - smoothstep(0.0, 0.0015, edge);
          stitch = seam * fine * (0.5 + 0.5 * cos(56.0 * atan(vPalm.y - 0.013, vPalm.z)));
          diffuseColor.rgb *= 0.91 - 0.48 * seam * near + 0.55 * stitch;
        }
        float shade = 0.29 * (1.0 - smoothstep(-0.072, -0.042, vPalm.x));
        diffuseColor.rgb *= 1.0 - shade + 0.21 * grain.r + 0.39 * grain.g * near;
        float soil = 0.0;
        if (uSand.x > 0.0) {
          // Finer grit on the leader, larger flecks on the exposed
          // knuckles when another horse has thrown mud into the hands.
          vec4 mud = noise3(vPalm * vec3(9.2, 12.4, 10.1) + 0.39);
          float front = smoothstep(-0.071, 0.014, vPalm.x);
          float drop = 1.0 - smoothstep(0.042, 0.27 + 0.13 * grain.g, mud.b);
          float load = (0.12 * uSand.x + 1.22 * uSpray) * (0.56 + 0.44 * front);
          soil = min(0.94, load * (0.14 + 0.18 * grain.r + 1.32 * drop * near));
          vec3 tint = mix(vec3(0.31,0.21,0.12), vec3(0.071,0.039,0.021), uSand.y);
          diffuseColor.rgb = mix(diffuseColor.rgb, tint * (0.56 + mud.g), soil);
        }
      `).replace("#include <roughnessmap_fragment>", `
        #include <roughnessmap_fragment>
        roughnessFactor += 0.13 * grain.r + 0.14 * seam - 0.11 * binding - 0.19 * soil * uSand.y;
      `).replace("#include <normal_fragment_maps>", `
        #include <normal_fragment_maps>
        float height = (0.00018 * grain.g + 0.00029 * binding - 0.00022 * seam
          + 0.00028 * stitch - 0.00037 * fold + 0.00042 * soil) * near;
        vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition);
        vec3 tx = cross(dy, normal), ty = cross(normal, dx);
        vec3 slope = (tx * dFdx(height) + ty * dFdy(height)) / max(1e-12, dot(tx, dx));
        normal = normalize(normal - slope * inversesqrt(1.0 + 8.0 * dot(slope, slope)));
      `);
  };
  return leather;
}

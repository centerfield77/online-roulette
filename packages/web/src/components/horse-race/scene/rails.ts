import * as THREE from "three";
import { centroidColors } from "./centroidColors";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { createRailStay, railStayTransforms } from "./railStays";
import { takeNode } from "./models";
import { createRailDetail } from "./railTextures";
import { cullStaticBatch } from "./staticBatch";
import { BUMP_GLSL, COURSE_UNIFORMS_GLSL, type CourseUniforms } from "./surfaceCommon";

// 柵（ラチ）。Blender で作った 1 区間（長さ 3、支柱 1 本 + 手すり）を、コースに沿ってインスタンス描画で並べる。
// 白い塗装の汚れ・泥はね・擦り傷・凹凸は、柵用の 3D テクスチャ（railTextures.ts）をワールド座標で引く。
//   R: 汚れ・雨だれ  G: 泥はね  B: 擦り傷・小さな欠け  A: 表面の高さ

/** 柵用の 3D テクスチャ 1 周期のワールド単位 */
const DETAIL_SCALE = 3;
export const RAIL_POST_COLOR = new THREE.Color(0.039, 0.138, 0.078);

// The opaque scene renders into RGBA16F. Reserve one extra unit in A
// for rail coverage, including fractional coverage at resolved MSAA edges.
// CinematicBlurPass consumes it before the lens pass writes eye depth.
const RAIL_OUTPUT = "#include <opaque_fragment>\ngl_FragColor.a = 2.0;";

function railHardware(options: THREE.MeshStandardMaterialParameters) {
  const material = new THREE.MeshStandardMaterial(options);
  material.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace("#include <opaque_fragment>", RAIL_OUTPUT);
  };
  return material;
}

function createStayMaterials(uniforms: CourseUniforms, atlas: THREE.Texture) {
  const paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.64, metalness: 0.06, alphaToCoverage: true });
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  // Cut out the same leaves in the shadow map to keep each clump from casting a solid rectangle.
  for (const material of [paint, depth]) material.onBeforeCompile = shader => {
    if (material === paint) centroidColors(shader);
    shader.uniforms.uBladeAtlas = { value: atlas };
    shader.uniforms.uWetness = uniforms.uWetness;
    shader.vertexShader = "attribute float verge; centroid varying vec3 vVerge; uniform float uWetness;\n" +
      shader.vertexShader.replace("#include <begin_vertex>", `
        #include <begin_vertex>
        vVerge = vec3(0.0);
        float age = fract(sin(dot(instanceMatrix[3].xz, vec2(13.13, 53.7))) * 361.77);
        if (verge > 0.5) {
          // Different tufts on both sides of the brace and on successive posts.
          float tuft = floor(8.0 * fract(age + 0.61803 * verge));
          vec2 cell = vec2(mod(tuft, 2.0), floor(tuft * 0.5));
          vVerge = vec3((cell + uv) * vec2(0.5, 0.25), 1.0);
          float growth = 0.54 + 0.34 * age + 0.38 * fract(age * 5.34 + verge * 0.271);
          transformed.y *= growth / max(0.25, instanceMatrix[1].y);
        }
        #ifdef USE_COLOR
        if (verge > 0.5) {
          vColor.rgb *= (0.73 + 0.24 * age) * (1.0 - 0.32 * uWetness);
        } else {
          float dryPaint = 1.0 - smoothstep(0.04, 0.22, position.y);
          vColor.rgb = mix(vColor.rgb, vec3(0.094, 0.102, 0.049), dryPaint * (0.31 + 0.42 * age));
          vColor.rgb *= (0.78 + 0.5 * age) * (1.0 - 0.15 * uWetness);
        }
        #endif
      `);
    shader.fragmentShader = "centroid varying vec3 vVerge; uniform sampler2D uBladeAtlas;\n" + shader.fragmentShader
      .replace("#include <map_fragment>", `
        #include <map_fragment>
        if (vVerge.z > 0.5) {
          vec4 leaf = texture2D(uBladeAtlas, vVerge.xy);
          if (leaf.a < 0.24) discard;
          diffuseColor.a = smoothstep(0.20, 0.78, leaf.a);
          vec2 fibre = leaf.rg / leaf.a;
          diffuseColor.rgb *= (0.51 + 0.85 * fibre.r) * mix(vec3(1.0), vec3(1.43, 1.04, 0.75), fibre.g);
        }`)
      .replace("#include <opaque_fragment>", `
        // The shaded side of the green brace picks up light off the verge.
        outgoingLight += vec3(0.012, 0.023, 0.009) * (1.0 - vVerge.z);
        #include <opaque_fragment>
        if (vVerge.z < 0.5) gl_FragColor.a = 2.0;`);
  };
  return { paint, depth };
}

const RAIL_VERTEX = /* glsl */ `
  #include <begin_vertex>
  #ifdef USE_INSTANCING
    mat4 railModel = modelMatrix * instanceMatrix;
  #else
    mat4 railModel = modelMatrix;
  #endif
  vRailHeight = position.y;
  vRailAlong = position.x;
  vBeam = step(0.001, aTube.y);
  if (aTube.y != 0.0) {
    // Below one pixel a white tube otherwise breaks into a dotted line when
    // the camera pans. Conserve its contrast as the footprint is widened.
    vec4 mv = viewMatrix * railModel * vec4(position, 1.0);
    float depth = projectionMatrix[3][3] == 0.0 ? max(0.0, -mv.z) : 1.0;
    float pixel = 2.0 * depth / (uRailViewport * projectionMatrix[1][1]);
    float r = abs(aTube.y);
    float radius = clamp(0.52 * pixel, r, r + 0.095);
    if (aTube.y > 0.0) {
      transformed.yz += (position.yz - vec2(aTube.x, 0.0)) * (radius / r - 1.0);
    } else {
      // Keep the upright legible through a long-lens pan too.
      transformed.xz += objectNormal.xz * (radius - r);
    }
    vRailCoverage = r / radius;
  } else {
    vRailCoverage = 1.0;
  }
  vRailWorld = (railModel * vec4(transformed, 1.0)).xyz;
  // A module can be shortened or sheared on a grade. Its curved tube
  // still reflects the sky perpendicular to the actual tube surface.
  vRailNormal = normalize(transpose(inverse(mat3(railModel))) * objectNormal);
  vRailAge = fract(sin(dot(railModel[3].xz, vec2(13.13, 53.7))) * 361.77);
`;

const RAIL_COLOR = /* glsl */ `
  vec3 railCoord = vRailWorld / ${DETAIL_SCALE.toFixed(1)};
  vec4 railDetail = texture(uRailDetail, railCoord);
  // 泥はねは低い所ほど多く、馬場が渋るほど増える
  float railLow = 1.0 - smoothstep(0.08, 0.82, vRailHeight);
  float railMud = smoothstep(0.15, 0.5, railDetail.g) * (0.3 + 0.7 * railLow) * (0.6 + 0.8 * uWetness);
  float railGrime = smoothstep(0.12, 0.6, railDetail.r);
  float railScuff = smoothstep(0.3, 0.6, railDetail.b);
  vec3 tubeNormal = normalize(vRailNormal);
  float underside = 0.5 - 0.5 * tubeNormal.y;
  // Green uprights, white safety tubes. Let the undersides pick up some
  // green from below and shade the collars where each tube meets its post.
  float toClamp = min(abs(vRailAlong), abs(3.0 - vRailAlong));
  float joint = (1.0 - smoothstep(0.055, 0.158, toClamp)) * vBeam;
  // The gasket and a flange on either side of the coupler need to
  // disappear before a distant pan can turn them into flashing dots.
  float seamWidth = 0.002 + 0.5 * fwidth(vRailAlong);
  float jointDetail = vBeam * (1.0 - smoothstep(0.009, 0.044, seamWidth));
  float gasket = (1.0 - smoothstep(0.003, 0.009 + seamWidth, abs(toClamp - 0.055))) * jointDetail;
  float flange = (1.0 - smoothstep(0.002, 0.008 + seamWidth, abs(toClamp - 0.073))) * jointDetail;
  float foot = (1.0 - smoothstep(0.0, 0.25, vRailHeight)) * (1.0 - vBeam);
  float wear = 0.83 + railDetail.b * 0.22 + 0.45 * vRailAge;
  // Faded green above the buried sleeve, where damp moss collects.
  float tarnish = smoothstep(0.11, 0.22, vRailHeight) * (1.0 - smoothstep(0.24, 0.44, vRailHeight));
  wear *= 1.0 - 0.36 * tarnish;
  vec3 paint = mix(uPostColor * wear, diffuseColor.rgb, vBeam);
  // The upper face bleaches in sunlight, while the skirt picks up dust
  // over the length of each replaceable sleeve.
  float weathering = vRailAge * (0.44 + 0.56 * underside);
  paint *= mix(vec3(1.0), uBeamTint * mix(vec3(1.0), vec3(0.85, 0.82, 0.72), weathering), vBeam);
  float undersideRail = 1.0 - smoothstep(0.60, 0.74, vRailHeight);
  paint *= mix(vec3(1.0), vec3(0.63, 0.68, 0.61), undersideRail * vBeam);
  // The short return sleeve darkens at the seam. A rolled lip catches
  // daylight on its top edge, fading out before it is subpixel.
  float aa = 0.003 + 0.55 * fwidth(vRailHeight);
  float cuff = 0.108 + 0.037 * vRailAge;
  float sleeve = (1.0 - smoothstep(cuff-aa, cuff+aa, vRailHeight)) * (1.0-vBeam);
  float lip = 1.0 - smoothstep(0.003, 0.006+aa, abs(vRailHeight - cuff));
  paint = mix(paint, vec3(0.076,0.098,0.049), sleeve * 0.81);
  paint += vec3(0.21) * lip * (1.0-smoothstep(0.01,0.05,aa));
  vec3 railColor = paint * (1.0 - (0.09 + underside * 0.14) * railGrime);
  railColor *= 1.0 - 0.43 * joint - 0.46 * gasket + 0.22 * flange - 0.29 * foot;
  railColor *= mix(vec3(1.0), vec3(0.36, 0.47, 0.35), underside * underside);
  railColor = mix(railColor, vec3(0.22, 0.15, 0.09), clamp(railMud, 0.0, 0.9));
  // 擦れて塗装の下の灰色の地が見える
  railColor = mix(railColor, vec3(0.42, 0.42, 0.43), railScuff * 0.8);
  diffuseColor.rgb = railColor * (0.72 + 0.28 * vRailCoverage);
`;

const RAIL_ROUGHNESS = /* glsl */ `
  roughnessFactor = clamp(roughnessFactor + 0.15 * (1.0 - vBeam) + 0.12 * railGrime + 0.36 * railMud + 0.09 * vRailAge - 0.11 * uWetness, 0.23, 1.0);
`;

const RAIL_REFLECTION = /* glsl */ `
  // A soft sky reflection rolls over the crown of the painted pipe.
  // Broaden it as the tube recedes and let grime break up the sheen.
  vec3 viewRay = normalize(vRailWorld - cameraPosition);
  vec3 skyRay = reflect(viewRay, tubeNormal);
  float skyWidth = 0.18 + 0.36 * fwidth(skyRay.y);
  float skyBand = 1.0 - smoothstep(0.0, skyWidth, abs(skyRay.y - 0.39));
  float gloss = (1.0 - roughnessFactor) * (1.0 - 0.65 * railGrime) * (1.0 - 0.65 * joint);
  outgoingLight += mix(uSkyHorizon, vec3(1.0), 0.58) * skyBand * gloss
    * (0.061 + 0.14 * vBeam) * (0.18 / skyWidth) * vRailCoverage;
  outgoingLight += vec3(0.013, 0.023, 0.009) * (1.0 - vBeam) * (0.70 + railLow * 0.53);
`;

const RAIL_NORMAL = /* glsl */ `
  {
    // Keep defects at paint scale. Fade the resulting normal, not its
    // height, to avoid differentiating the screen-space footprint twice.
    float railFine = 1.0 - clamp(length(fwidth(railCoord)) * 40.0, 0.0, 1.0);
    vec3 n = normalize(vRailNormal) * faceDirection;
    vec3 railNormal = mix(n, bumpNormal(vRailWorld, n, railDetail.a * 0.004), railFine);
    normal = normalize((viewMatrix * vec4(railNormal, 0.0)).xyz);
  }
`;

const createRailPaintMaterial = (uniforms: CourseUniforms, detail: THREE.Data3DTexture, color: THREE.Color, inner: boolean) => {
  const material = new THREE.MeshStandardMaterial({ color, roughness: 0.32, metalness: 0.045 });
  const height = { value: 720 };
  const viewport = new THREE.Vector4();
  material.onBeforeRender = renderer => { height.value = Math.max(1, renderer.getCurrentViewport(viewport).w); };
  const varyings = /* glsl */ `
    varying vec3 vRailWorld;
    varying vec3 vRailNormal;
    varying float vRailHeight;
    varying float vRailCoverage;
    varying float vRailAlong;
    varying float vBeam;
    varying float vRailAge;
  `;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms, {
      uBeamTint: { value: new THREE.Color(inner ? "#fffef6" : "#b3c9b6") },
      uPostColor: { value: RAIL_POST_COLOR }, uRailDetail: { value: detail }, uRailViewport: height,
    });
    shader.vertexShader =
      varyings + "attribute vec2 aTube;\nuniform float uRailViewport;\n" +
      shader.vertexShader.replace("#include <begin_vertex>", RAIL_VERTEX);
    shader.fragmentShader =
      varyings + "uniform sampler3D uRailDetail;\nuniform vec3 uPostColor;\nuniform vec3 uBeamTint;\n" +
      COURSE_UNIFORMS_GLSL +
      BUMP_GLSL +
      shader.fragmentShader
        .replace("#include <color_fragment>", "#include <color_fragment>\n" + RAIL_COLOR)
        .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\n" + RAIL_ROUGHNESS)
        .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\n" + RAIL_NORMAL)
        .replace("#include <opaque_fragment>", RAIL_REFLECTION + "\n" + RAIL_OUTPUT);
  };
  return material;
};

export interface RailLayout {
  inner: THREE.Matrix4[];
  outer: THREE.Matrix4[];
}

/**
 * glb の柵を並べる。ノードが欠けていたら例外にして、呼び出し側で手続き生成の柵のままにする。
 * glb の区間は「走路が +Z 側」で作ってあるので、走路が -Z 側にある内ラチは Y 軸まわりに半回転させて置く
 */
export const createModelRails = (gltf: GLTF, uniforms: CourseUniforms, layout: RailLayout,
  groundLevel: (x: number, z: number) => number, bladeAtlas: THREE.Texture) => {
  const group = new THREE.Group();
  const detail = createRailDetail();
  const disposables: Array<{ dispose: () => void }> = [detail];
  const stay = createStayMaterials(uniforms, bladeAtlas);
  disposables.push(stay.paint, stay.depth);
  const sides = [
    { node: "InnerRailSegment", matrices: layout.inner },
    { node: "OuterRailSegment", matrices: layout.outer },
  ];
  for (const side of sides) {
    const segment = takeNode(gltf, side.node);
    if (!segment?.parts.length) throw new Error(`rails.glb: ${side.node} not found`);
    // A camera covering ten metres of home straight must not submit every
    // post on the far side of the oval, or draw their shadows again.
    const sectors = new Map<string, THREE.Matrix4[]>();
    for (const matrix of side.matrices) {
      const x = Math.floor(matrix.elements[12] / 195), z = Math.floor(matrix.elements[14] / 195);
      const key = `${x},${z}`;
      let sector = sectors.get(key);
      if (!sector) sectors.set(key, sector = []);
      sector.push(matrix);
    }
    const inner = side.node === "InnerRailSegment";
    const stayGeometry = createRailStay(inner);
    disposables.push(stayGeometry);
    for (const matrices of sectors.values()) {
      const supports = railStayTransforms(inner, matrices, groundLevel);
      if (!supports.length) continue;
      const mesh = new THREE.InstancedMesh(stayGeometry, stay.paint, supports.length);
      mesh.customDepthMaterial = stay.depth;
      supports.forEach((m, i) => mesh.setMatrixAt(i, m));
      mesh.receiveShadow = mesh.castShadow = true;
      mesh.computeBoundingSphere();
      cullStaticBatch(mesh, 0.14);
      group.add(mesh);
      disposables.push(mesh);
    }
    for (const part of segment.parts) {
      if (part.materialName === "RailWhite") {
        const positions = part.geometry.getAttribute("position");
        const tube = new THREE.Float32BufferAttribute(positions.count * 2, 2);
        for (let i = 0; i < positions.count; i++) {
          tube.setXY(i, 0, -0.041);
          const x = positions.getX(i), y = positions.getY(i), z = positions.getZ(i);
          // The plate is embedded in the sloping verge below track zero.
          if (y < 0.006) positions.setY(i, -0.36);
          if (Math.min(Math.abs(x), Math.abs(x - 3)) > 0.001) continue;
          // The bent uprights also have x=0 vertices near the tube. Only
          // vertices on the actual elliptical section belong to the beam.
          const top = inner ? 1.037 : 1.045;
          const r = Math.hypot((y - top) / (inner ? 0.063 : 0.055), z / (inner ? 0.057 : 0.055));
          if (Math.abs(r - 1) < 0.001) tube.setXY(i, top, inner ? 0.06 : 0.055);
          else if (!inner && Math.abs(Math.hypot(y - 0.55, z) - 0.034) < 0.0001) tube.setXY(i, 0.55, 0.034);
        }
        part.geometry.setAttribute("aTube", tube);
      } else if (part.materialName === "RailBase") {
        // The upper saddle is just wider than the painted pipe. Its
        // dark edge sits in the gasket shaded at 55 mm above.
        const position = part.geometry.getAttribute("position");
        for (let i = 0; i < position.count; i++) {
          const y = position.getY(i);
          if (y < 0.012) position.setY(i, y < 0 ? -0.37 : -0.068);
          else position.setX(i, Math.sign(position.getX(i)) * 0.050);
        }
      }
      const material =
        part.materialName === "RailWhite"
          ? createRailPaintMaterial(uniforms, detail.texture, part.color, inner)
          : railHardware({ color: "#59665f", roughness: 0.46, metalness: 0.31 });
      disposables.push(part.geometry, material);
      // The embedded feet extend below the bounds in the original GLB.
      part.geometry.computeBoundingBox();
      for (const matrices of sectors.values()) {
        const mesh = new THREE.InstancedMesh(part.geometry, material, matrices.length);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        matrices.forEach((matrix, i) => mesh.setMatrixAt(i, matrix));
        mesh.computeBoundingSphere();
        if (mesh.boundingSphere) mesh.boundingSphere.radius += 0.10;
        cullStaticBatch(mesh, 0.14);
        group.add(mesh);
        disposables.push(mesh);
      }
    }
  }
  return { group, dispose: () => disposables.forEach((d) => d.dispose()) };
};

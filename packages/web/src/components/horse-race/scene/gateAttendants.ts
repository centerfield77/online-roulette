import * as THREE from "three";
import { attendantPhase } from "./gateStaffLayout";
import { GateContact } from "./gateContact";

// Cross sections on each 256 x 512 tile, measured from the upper left.
// The final coordinate is the half-depth in metres. Separate leg volumes
// let the light reach the grass between the boots under an oblique sun.
type Section = [row: number, left: number, right: number, depth: number];
type Uniform = { body: Section[]; legs: [Section[], Section[]] };
const uniforms: Uniform[] = [
  { // Watching the horse in the near stall
    body: [
      [11,116,141,0.04], [23,102,153,0.11], [37,99,164,0.138], [46,99,155,0.117],
      [61,106,155,0.099], [77,111,152,0.088], [83,107,146,0.095], [98,90,165,0.165],
      [118,71,171,0.215], [150,64,184,0.226], [191,59,186,0.221], [235,68,194,0.215],
      [265,80,196,0.213], [285,85,191,0.20], [293,89,175,0.178],
    ],
    legs: [
      [[255,83,131,0.103], [338,88,129,0.092], [406,76,114,0.085], [459,75,104,0.069],
       [475,75,108,0.063], [492,73,121,0.062], [498,80,120,0.055]],
      [[255,124,177,0.11], [344,129,174,0.09], [385,132,166,0.087], [409,129,169,0.083], [456,131,164,0.066],
       [472,131,173,0.063], [486,131,194,0.06], [495,134,194,0.053]],
    ],
  },
  { // Radio, elbow out
    body: [
      [11,87,111,0.042], [25,71,127,0.105], [37,58,131,0.14], [46,69,130,0.118],
      [61,65,124,0.106], [78,69,129,0.089], [88,82,151,0.135], [112,67,186,0.205],
      [142,58,212,0.232], [170,58,201,0.229], [190,58,179,0.231], [206,54,161,0.219],
      [232,45,153,0.213], [258,48,153,0.212], [280,43,152,0.203], [291,60,151,0.179],
    ],
    legs: [
      [[250,59,111,0.11], [337,61,111,0.095], [420,72,115,0.087], [463,79,120,0.062],
       [476,76,119,0.058], [487,54,115,0.055], [494,56,111,0.054]],
      [[250,104,152,0.107], [353,103,153,0.093], [423,114,161,0.08], [465,121,160,0.065],
       [485,92,160,0.06], [497,94,155,0.057]],
    ],
  },
  { // Back to camera
    body: [
      [11,116,144,0.042], [26,102,155,0.111], [38,99,164,0.14], [48,99,157,0.121],
      [68,109,157,0.101], [83,105,153,0.115], [99,78,173,0.176], [123,61,184,0.223],
      [150,58,192,0.229], [180,53,195,0.229], [207,60,197,0.22], [245,68,201,0.21],
      [273,75,199,0.205], [291,81,195,0.195], [300,83,183,0.17],
    ],
    legs: [
      [[250,73,130,0.116], [346,79,124,0.102], [410,71,112,0.082], [456,75,105,0.066],
       [481,77,114,0.058], [498,78,103,0.053]],
      [[250,125,180,0.113], [358,124,175,0.091], [413,123,171,0.083], [458,123,163,0.064],
       [481,128,184,0.062], [492,127,194,0.057], [498,127,181,0.054]],
    ],
  },
  { // Looking up at the starter
    body: [
      [11,110,134,0.044], [21,96,146,0.096], [38,89,156,0.14], [51,91,155,0.121],
      [66,98,160,0.103], [79,98,159,0.099], [96,85,161,0.149], [125,67,164,0.203],
      [163,66,181,0.228], [217,71,190,0.213], [241,77,189,0.211], [257,85,185,0.207],
      [284,84,192,0.19], [302,86,179,0.15],
    ],
    legs: [
      [[262,84,125,0.106], [349,89,127,0.095], [422,77,122,0.081], [463,83,122,0.062],
       [487,85,147,0.064], [498,91,146,0.052]],
      [[265,114,185,0.113], [358,120,178,0.097], [425,126,166,0.084], [458,130,160,0.066],
       [477,132,187,0.062], [490,133,192,0.053]],
    ],
  },
];

const sides = 12;
const hip = 0.89, collar = 1.47;
interface Rig {
  waist: THREE.Bone;
  neck: THREE.Bone;
  sign: number;
  deck: boolean;
  phase: number;
}

/** One draw call for all attendants at the gate. The sun and the camera
 * see the same skeleton, clothing and orientation as the field runs by. */
export class GateAttendants extends THREE.SkinnedMesh<THREE.BufferGeometry, THREE.MeshLambertMaterial> {
  private readonly rigs: Rig[] = [];
  private readonly feet: GateContact;

  constructor(atlas: THREE.Texture, stations: THREE.Matrix4[]) {
    super(new THREE.BufferGeometry(), new THREE.MeshLambertMaterial({
      map: atlas, alphaTest: 0.32, vertexColors: true, color: 0xd2d3d5,
      shadowSide: THREE.DoubleSide,
    }));
    this.name = "Nakayama gate attendants";
    // White rails bounce light back onto the shaded faces and uniforms.
    // Use the shaded albedo, including the boot and helmet occlusion.
    this.material.onBeforeCompile = shader => {
      shader.fragmentShader = shader.fragmentShader.replace("#include <aomap_fragment>", `
        #include <aomap_fragment>
        reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(0.37, 0.38, 0.40);
      `);
    };
    this.feet = new GateContact(stations.length * 3);
    this.add(this.feet);
    const pos: number[] = [], uv: number[] = [], faces: number[] = [], colors: number[] = [];
    const boneIds: number[] = [], weights: number[] = [];
    const root = new THREE.Bone();
    const bones = [root];
    const point = new THREE.Vector3();
    for (const [i, station] of stations.entries()) {
      const origin = new THREE.Vector3().setFromMatrixPosition(station);
      const deck = origin.y > 0.1;
      const sign = origin.z >= 0 ? 1 : -1;
      const rear = origin.x < -2.6 && !deck;
      const tile = deck ? 3 : rear ? [0,2,1,3][i % 4] : sign > 0 ? 0 : origin.x > 0 ? 1 : 2;
      const mirror = (tile === 1 ? -1 : 1) * sign;
      const phase = attendantPhase(i);
      const scale = 1 + 0.037 * Math.sin(phase);
      const width = 0.00346 * (1 + 0.055 * Math.cos(phase));
      const height = 0.0035 * scale;
      const side = new THREE.Vector3().setFromMatrixColumn(station, 0);
      const out = new THREE.Vector3().setFromMatrixColumn(station, 2);
      const yaw = Math.atan2(out.x, out.z);
      this.feet.place(origin.x, origin.z, 1.25, 0.87, 0.27, 0, yaw, origin.y);
      const waist = new THREE.Bone(), neck = new THREE.Bone();
      waist.position.copy(origin);
      waist.position.y += hip * scale;
      waist.rotation.set(0, yaw, 0, "YXZ");
      neck.position.y = (collar - hip) * scale;
      root.add(waist);
      waist.add(neck);
      this.rigs.push({ waist, neck, sign, deck, phase });
      const first = bones.length;
      bones.push(waist, neck);
      const shape = uniforms[tile];
      for (const [part, rows] of [shape.body, ...shape.legs].entries()) {
        const start = pos.length / 3;
        const base = part === 0 ? 502 : rows[rows.length - 1][0];
        const depthOffset = part === 0 ? 0 : (part === 1 ? 0.088 : -0.088) * mirror;
        if (part !== 0) {
          const [, left, right] = rows[rows.length - 1];
          point.copy(origin).addScaledVector(side, ((left + right) / 2 - 128) * width * mirror)
            .addScaledVector(out, depthOffset);
          this.feet.place(point.x, point.z, 0.49, 0.32, 0.8, 0.13, yaw, origin.y);
        }
        for (const [row, left, right, depth] of rows) {
          const y = (base - row) * height;
          const rise = THREE.MathUtils.smoothstep(y / scale, 0.68, 1.04);
          const turn = THREE.MathUtils.smoothstep(y / scale, 1.39, 1.54);
          const tone = row < 82 ? 1 : 0.91 + 0.12 * Math.cos(phase);
          // The helmet brim, trouser cuffs and overhanging jacket shade
          // their neighbours even when the sun is behind a cloud.
          const shade = part === 0
            ? 1 - 0.26 * Math.max(0, 1 - Math.abs(row - 48) / 21)
            : (0.49 + 0.51 * THREE.MathUtils.smoothstep(y, 0, 0.15))
              * (1 - 0.33 * THREE.MathUtils.smoothstep(y, 0.53, 0.81));
          // Project the reference obliquely onto the actual elliptical
          // section. Reserve enough cheek for the turn towards the field.
          const angle = Math.PI / 2 - yaw + sign * turn * 0.15;
          const radius = (right - left) / 2;
          const projected = Math.atan2(depth * Math.sin(angle), radius * width * Math.cos(angle));
          for (let j = 0; j < sides; j++) {
            const a = j * 2 * Math.PI / sides;
            const u = (left + right) * 0.5 + (right - left) * 0.5 * Math.sin(a) * mirror;
            point.copy(origin).addScaledVector(side, (u - 128) * width * mirror)
              .addScaledVector(out, depth * Math.cos(a) + depthOffset);
            pos.push(point.x, origin.y + y, point.z);
            const inward = part === 0 ? 0 : Math.max(0, -Math.sign(depthOffset) * Math.cos(a));
            const light = tone * shade * (1 - 0.29 * inward) * (rear ? 0.82 : 1);
            colors.push(light, light, light);
            // Keep the silhouette in the geometry. Sampling across the
            // transparent atlas edge cuts slits in a sleeve as it turns.
            const margin = row < 82 ? 2 : part === 0 ? 6 : 5;
            const texel = (left + right) / 2 + (radius - margin) * Math.sin(a - projected) * mirror;
            uv.push((texel + (tile % 2) * 256) / 512, 1 - (Math.min(494, row) + Math.floor(tile/2) * 512) / 1024);
            boneIds.push(0, first, first + 1, 0);
            weights.push(1 - rise, rise - turn, turn, 0);
          }
        }
        for (let ring = 0; ring < rows.length - 1; ring++) {
          for (let j = 0; j < sides; j++) {
            const a = start + ring * sides + j, b = start + ring * sides + (j + 1) % sides;
            faces.push(a, a + sides, b, b, a + sides, b + sides);
          }
        }
      }
    }
    this.geometry.setIndex(faces)
      .setAttribute("position", new THREE.Float32BufferAttribute(pos, 3))
      .setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2))
      .setAttribute("color", new THREE.Float32BufferAttribute(colors, 3))
      .setAttribute("skinIndex", new THREE.Uint16BufferAttribute(boneIds, 4))
      .setAttribute("skinWeight", new THREE.Float32BufferAttribute(weights, 4));
    this.geometry.computeVertexNormals();
    this.add(root);
    this.bind(new THREE.Skeleton(bones));
    this.castShadow = this.receiveShadow = true;
    this.computeBoundingSphere();
    this.boundingSphere!.radius += 0.16;
  }

  watchStart(time: number, elapsed: number) {
    for (const { waist, neck, sign, deck, phase } of this.rigs) {
      const watch = Math.sin(1.64 * time + phase);
      const delay = 0.10 + 0.044 * Math.sin(phase);
      const follow = THREE.MathUtils.smootherstep(elapsed - delay, 0, 0.73);
      const recoil = Math.sin(Math.PI * THREE.MathUtils.smootherstep(elapsed - delay, 0, 0.41));
      // Both soles stay planted. The spine pulls away from the passing
      // shoulder then the head turns independently to follow the runners.
      waist.rotation.z = sign * ((deck ? -0.015 : -0.054) + 0.018 * watch + 0.064 * recoil + 0.039 * follow);
      waist.rotation.x = 0.02 * Math.sin(phase) + 0.018 * follow;
      neck.rotation.y = -sign * (0.094 * Math.sin(0.91 * time + phase) + 0.37 * follow);
      neck.rotation.z = sign * ((deck ? 0.033 : -0.072) + 0.046 * watch - 0.113 * recoil + (deck ? -0.22 : 0.075) * follow);
    }
  }

  dispose() {
    this.feet.dispose();
    this.skeleton.dispose();
    this.geometry.dispose();
    this.material.dispose();
  }
}

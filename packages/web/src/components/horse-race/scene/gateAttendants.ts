import * as THREE from "three";
import { attendantPhase } from "./gateStaffLayout";
import { GateContact } from "./gateContact";
import { gateUniform } from "./gateUniform";
import { GateWalk } from "./gateWalk";

// Cross sections on each 256 x 512 tile, measured from the upper left.
// The final coordinate is the half-depth in metres. Separate leg volumes
// let the light reach the grass between the boots under an oblique sun.
type Section = [row: number, left: number, right: number, depth: number];
type Uniform = { body: Section[]; legs: [Section[], Section[]]; cuffs: { depth: number; rows: Section[] }[] };
const uniforms: Uniform[] = [
  { // Watching the horse in the near stall
    body: [
      [11,116,141,0.04], [23,102,153,0.11], [37,99,164,0.138], [46,99,155,0.117],
      [61,106,155,0.099], [77,111,152,0.088], [83,107,146,0.095], [98,90,165,0.165],
      [118,71,171,0.215], [150,64,184,0.226], [191,59,186,0.221], [235,68,194,0.215],
      [246,84,186,0.181], [252,96,175,0.14],
    ],
    legs: [
      [[243,89,138,0.103], [338,88,129,0.092], [406,76,114,0.085], [459,75,104,0.069],
       [475,75,108,0.063], [492,73,121,0.062], [498,80,120,0.055]],
      [[241,124,177,0.11], [344,129,174,0.09], [385,132,166,0.087], [409,129,169,0.083], [456,131,164,0.066],
       [472,131,173,0.063], [486,131,194,0.06], [495,134,194,0.053]],
    ],
    cuffs: [
      {depth:0.145,rows:[[187,83,100,0.016],[220,68,99,0.052],[249,72,98,0.047],[261,78,99,0.038],
        [282,81,109,0.038],[293,87,104,0.025],[295,93,102,0.014]]},
      {depth:-0.02,rows:[[190,159,180,0.027],[221,165,194,0.055],[247,173,197,0.041],[263,179,198,0.037],
        [279,180,194,0.032],[284,185,190,0.014]]},
    ],
  },
  { // Radio, elbow out
    body: [
      [11,87,111,0.042], [25,71,127,0.105], [37,58,131,0.14], [46,69,130,0.118],
      [61,65,124,0.106], [78,69,129,0.089], [88,82,151,0.135], [112,67,186,0.205],
      [142,58,212,0.232], [170,58,201,0.229], [190,58,179,0.231], [206,54,161,0.219],
      [232,49,153,0.213], [241,56,153,0.19], [248,63,143,0.141],
    ],
    legs: [
      [[235,59,111,0.11], [337,61,111,0.095], [420,72,115,0.087], [463,79,120,0.062],
       [476,76,119,0.058], [487,54,115,0.055], [494,56,111,0.054]],
      [[235,104,152,0.107], [353,103,153,0.093], [423,114,161,0.08], [465,121,160,0.065],
       [485,92,160,0.06], [497,94,155,0.057]],
    ],
    cuffs: [{depth:-0.025,rows:[[193,68,86,0.028],[219,51,75,0.054],[244,42,65,0.041],[257,41,60,0.036],
      [274,41,59,0.033],[282,47,57,0.021]]}],
  },
  { // Back to camera
    body: [
      [11,116,144,0.042], [26,102,155,0.111], [38,99,164,0.14], [48,99,157,0.121],
      [68,109,157,0.101], [83,105,153,0.115], [99,78,173,0.176], [123,61,184,0.223],
      [150,58,192,0.229], [180,53,195,0.229], [207,60,197,0.22], [245,68,201,0.21],
      [251,85,179,0.155],
    ],
    legs: [
      [[243,81,130,0.116], [346,79,124,0.102], [410,71,112,0.082], [456,75,105,0.066],
       [481,77,114,0.058], [498,78,103,0.053]],
      [[243,125,180,0.113], [358,124,175,0.091], [413,123,171,0.083], [458,123,163,0.064],
       [481,128,184,0.062], [492,127,194,0.057], [498,127,181,0.054]],
    ],
    cuffs: [
      {depth:-0.04,rows:[[192,77,91,0.031],[222,63,89,0.053],[254,70,88,0.035],[270,73,87,0.028],[281,77,83,0.012]]},
      {depth:0.06,rows:[[192,162,178,0.027],[221,169,199,0.054],[250,176,199,0.042],[270,181,202,0.039],[286,184,195,0.017]]},
    ],
  },
  { // Looking up at the starter
    body: [
      [11,110,134,0.044], [21,96,146,0.096], [38,89,156,0.14], [51,91,155,0.121],
      [66,98,160,0.103], [79,98,159,0.099], [96,85,161,0.149], [125,67,164,0.203],
      [163,66,181,0.228], [217,71,190,0.213], [241,77,189,0.211], [257,85,185,0.207],
      [269,91,177,0.161],
    ],
    legs: [
      [[252,84,130,0.106], [349,89,127,0.095], [422,77,122,0.081], [463,83,122,0.062],
       [487,85,147,0.064], [498,91,146,0.052]],
      [[252,114,185,0.113], [358,120,178,0.097], [425,126,166,0.084], [458,130,160,0.066],
       [477,132,187,0.062], [490,133,192,0.053]],
    ],
    cuffs: [{depth:0.187,rows:[[179,100,119,0.017],[212,88,128,0.064],[246,99,132,0.054],[260,108,135,0.044],
      [276,109,138,0.039],[290,114,135,0.032],[294,123,131,0.012]]}],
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
  walk?: GateWalk;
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
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <map_fragment>",gateUniform)
        .replace("#include <aomap_fragment>", `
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
      const tile = deck ? 3 : rear ? [0,3,1,0][i % 4] : sign > 0 ? 0 : origin.x > 0 ? 1 : 2;
      const mirror = (tile === 1 ? -1 : 1) * (rear ? -sign : sign);
      const phase = attendantPhase(i);
      const scale = 1 + 0.037 * Math.sin(phase);
      const width = 0.00346 * (1 + 0.055 * Math.cos(phase));
      const height = 0.0035 * scale;
      const side = new THREE.Vector3().setFromMatrixColumn(station, 0);
      const out = new THREE.Vector3().setFromMatrixColumn(station, 2);
      const yaw = Math.atan2(out.x, out.z);
      const walk = rear ? new GateWalk(this.feet,this.feet.count,sign,phase) : undefined;
      this.feet.place(origin.x, origin.z, 1.25, 0.87, 0.27, 0, yaw, origin.y);
      const waist = new THREE.Bone(), neck = new THREE.Bone();
      waist.position.copy(origin);
      waist.position.y += hip * scale;
      waist.rotation.set(0, yaw, 0, "YXZ");
      neck.position.y = (collar - hip) * scale;
      (walk?.body ?? root).add(waist);
      waist.add(neck);
      this.rigs.push({ waist, neck, sign, deck, phase, walk });
      const first = bones.length;
      bones.push(waist, neck);
      if (walk) {
        root.add(...walk.bones);
        bones.push(...walk.bones);
      }
      const shape = uniforms[tile];
      // Finish the coat at the belt. Give the hanging gloves their own
      // volume so the coat doesn't bridge two moving thighs.
      for (const [part, rows] of [shape.body, ...shape.legs, ...shape.cuffs.map(c => c.rows)].entries()) {
        const start = pos.length / 3;
        const leg = part === 1 || part === 2;
        const base = leg ? rows[rows.length - 1][0] : 502;
        const depthOffset = leg ? (part === 1 ? 0.088 : -0.088) * mirror : shape.cuffs[part-3]?.depth ?? 0;
        if (leg) {
          const [, left, right] = rows[rows.length - 1];
          point.copy(origin).addScaledVector(side, ((left + right) / 2 - 128) * width * mirror)
            .addScaledVector(out, depthOffset);
          this.feet.place(point.x, point.z, 0.49, 0.32, 0.8, 0.13, yaw, origin.y);
        }
        for (const [row, left, right, depth] of rows) {
          const y = (base - row) * height;
          const centreDepth = part > 2 ? depthOffset * (0.64 + 0.36*THREE.MathUtils.smoothstep(row,186,248)) : depthOffset;
          const rise = THREE.MathUtils.smoothstep(y / scale, 0.68, 1.04);
          const turn = THREE.MathUtils.smoothstep(y / scale, 1.39, 1.54);
          const tone = row < 82 ? 1 : 0.91 + 0.12 * Math.cos(phase);
          // The helmet brim, trouser cuffs and overhanging jacket shade
          // their neighbours even when the sun is behind a cloud.
          const shade = !leg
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
              .addScaledVector(out, depth * Math.cos(a) + centreDepth);
            pos.push(point.x, origin.y + y, point.z);
            const inward = !leg ? 0 : Math.max(0, -Math.sign(depthOffset) * Math.cos(a));
            const light = tone * shade * (1 - 0.29 * inward) * (rear ? 0.82 : 1);
            colors.push(light, light, light);
            // Keep the silhouette in the geometry. Sampling across the
            // transparent atlas edge cuts slits in a sleeve as it turns.
            const margin = row < 82 ? 2 : part === 0 ? 6 : leg ? 5 : Math.min(4,radius*0.6);
            const texel = (left + right) / 2 + (radius - margin) * Math.sin(a - projected) * mirror;
            const v = leg ? THREE.MathUtils.clamp(row,299,494) : row;
            uv.push((texel + (tile % 2) * 256) / 512, 1 - (v + Math.floor(tile/2) * 512) / 1024);
            if (walk && leg) {
              const shin = THREE.MathUtils.smoothstep(y/scale,0.15,0.47);
              const thigh = THREE.MathUtils.smoothstep(y/scale,0.48,0.79);
              const knee = first + 3 + (part-1)*2;
              boneIds.push(knee+1,knee,first+2,0);
              weights.push(1-shin,shin-thigh,thigh,0);
            } else if (walk && part > 2) {
              const hand = THREE.MathUtils.smoothstep(row,202,269);
              boneIds.push(first+7+(part-3),first,0,0);
              weights.push(hand,1-hand,0,0);
            } else {
              boneIds.push(walk ? first+2 : 0, first, first + 1, 0);
              weights.push(1 - rise, rise - turn, turn, 0);
            }
          }
        }
        for (let ring = 0; ring < rows.length - 1; ring++) {
          for (let j = 0; j < sides; j++) {
            const a = start + ring * sides + j, b = start + ring * sides + (j + 1) % sides;
            faces.push(a, a + sides, b, b, a + sides, b + sides);
          }
        }
        if (part === 0) {
          // Close the shell above its first section. Elevated long
          // lenses can otherwise see through a flat cut at the crown.
          const [row,left,right] = rows[0];
          const u = (left+right)/2;
          point.copy(origin).addScaledVector(side,(u-128)*width*mirror);
          const apex = pos.length/3;
          pos.push(point.x,origin.y + (base-row)*height + 0.012,point.z);
          uv.push((u+(tile%2)*256)/512,1-(row+Math.floor(tile/2)*512)/1024);
          boneIds.push(first+1,0,0,0);
          weights.push(1,0,0,0);
          const light = rear ? 0.82 : 1;
          colors.push(light,light,light);
          for (let j=0;j<sides;j++) faces.push(apex,start+j,start+(j+1)%sides);
        }
      }
      walk?.bind();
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
    this.boundingSphere!.radius += 1.34;
    this.feet.computeBoundingSphere();
    this.feet.boundingSphere!.radius += 1.15;
  }

  watchStart(time: number, elapsed: number) {
    for (const { waist, neck, sign, deck, phase, walk } of this.rigs) {
      walk?.update(elapsed);
      const watch = Math.sin(1.64 * time + phase);
      const delay = 0.10 + 0.044 * Math.sin(phase);
      const follow = THREE.MathUtils.smootherstep(elapsed - delay, 0, 0.73);
      const recoil = Math.sin(Math.PI * THREE.MathUtils.smootherstep(elapsed - delay, 0, 0.41));
      // Hold position until the field has cleared. The spine pulls
      // away first and then the head turns to follow the runners.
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

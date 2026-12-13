import * as THREE from "three";

// Skin coordinates measured in metres relative to the foot of the attendant.
// Each ring follows the local body axes, independent of the broadcast camera.
type Profile = [y: number, x: number, z: number, rx: number, rz: number, shade?: number];
type Vertex = (x: number, y: number, z: number, tint: THREE.Color, bone: number, mix: number, u: number, v: number, surface: number, row: number) => void;
type Sculpt = (v: THREE.Vector3, normalX: number, normalZ: number, index: number) => void;

export function dressAttendant(
  vertex: Vertex, indices: number[], offset: number, first: number, hands: number,
  index: number, phase: number, deck: boolean, radio: boolean,
) {
  const color = (s: string) => new THREE.Color(s);
  const point = new THREE.Vector3(), sample = new THREE.Color();
  // Material IDs for gateUniform: solid, shirt, face, vest, trousers, helmet.
  function shell(rows: Profile[], dye: THREE.Color, bone: number, sides = 12, surface = 0, sculpt?: Sculpt) {
    const start = offset;
    for (const [i,[y,x,z,rx,rz,gain = 1]] of rows.entries()) {
      for (let j=0; j<sides; ++j) {
        const a = 2 * Math.PI * j / sides, u = Math.sin(a), v = Math.cos(a);
        point.set(x + rx*u,y,z + rz*v);
        let tone = gain;
        sculpt?.(point,u,v,i);
        if (surface === 3) tone *= 0.57 + 0.43*Math.abs(v);
        if (surface === 0 && y < 1.40) {
          const inward = Math.max(0,-u * Math.sign(x));
          tone *= 1 - 0.41*inward - 0.17*(1-Math.max(v,0));
        }
        const weight = bone === first ? 1 : bone === first + 1 ? THREE.MathUtils.smoothstep(y,1.414,1.494)
          : 1 - THREE.MathUtils.smoothstep(y,1.01,1.39);
        vertex(point.x,point.y,point.z,sample.copy(dye).multiplyScalar(tone),bone,weight,u,v,surface,y);
        offset++;
        if (i > 0) {
          const l = start + (i-1)*sides + j, r = start + (i-1)*sides + (j+1)%sides;
          indices.push(l,l+sides,r, r,l+sides,r+sides);
        }
      }
    }
    for (let j=1; j<sides-1; j++) {
      const end = offset - sides;
      indices.push(start,start+j,start+j+1, end,end+j+1,end+j);
    }
  }
  const skull = first + 1;
  const skin = color("#b98164"), hair = color("#302923"), strap = color("#343134");
  const white = color("#edece6"), hardHat = deck || index % 4 === 2 ? white : color("#f0b849");
  shell([[1.557,0,0,0.072,0.07,0.6],[1.49,0,0,0.059,0.055,0.64],
    [1.433,0,-0.01,0.068,0.067],[1.394,0,-0.01,0.087,0.078,0.63]],skin,skull);
  // A short, recessed brow and a projected nose lead into the mouth
  // and the underside of the jaw. Lift the jaw up beneath the ear.
  shell([[1.662,0,0.016,0.077,0.082,0.45],[1.615,0,0.018,0.078,0.087,0.62],
    [1.597,0,0.019,0.078,0.082,0.71],[1.584,0,0.02,0.078,0.086,0.91],
    [1.56,0,0.019,0.077,0.086],[1.55,0,0.019,0.076,0.084],
    [1.531,0,0.02,0.072,0.084],[1.514,0,0.025,0.065,0.076],
    [1.492,0,0.047,0.041,0.052,0.85],[1.486,0,0.042,0.03,0.035,0.54]],white,skull,20,2,
    (p,u,v)=> {
      const face = Math.max(0,v);
      const nose = Math.max(0,1-Math.abs(p.y-1.56)/0.049);
      p.z += 0.024*face*nose*Math.max(0,1-2.7*Math.abs(u));
      p.y += 0.017*(1-face)*(1-THREE.MathUtils.smoothstep(p.y,1.50,1.55));
    });
  shell([[1.638,0,-0.016,0.082,0.07],[1.573,0,-0.027,0.079,0.068],
    [1.523,0,-0.036,0.067,0.053],[1.499,0,-0.039,0.05,0.035]],hair,skull);
  for (const side of [-1,1]) {
    const ear = 0.076 * side;
    shell([[1.605,ear,0.008,0.007,0.008],[1.595,ear,0.007,0.013,0.016,0.88],
      [1.586,ear,0.011,0.01,0.015,0.5],[1.57,ear,0.014,0.011,0.014,0.76],
      [1.561,ear,0.017,0.013,0.011],[1.554,ear,0.015,0.008,0.009]],skin,skull,8);
    shell([[1.633,0.082*side,0.044,0.006,0.009],[1.56,0.077*side,0.041,0.004,0.007],
      [1.513,0.061*side,0.048,0.005,0.009],[1.486,0.036*side,0.058,0.007,0.009],
      [1.481,0.002*side,0.055,0.009,0.012]],strap,skull,6);
  }
  shell([[1.745,0,0,0.019,0.022],[1.735,0,0,0.055,0.069],[1.719,0,0,0.075,0.089],[1.696,0,0,0.088,0.105],
    [1.672,0,0,0.095,0.112],[1.633,0,0,0.098,0.117,0.72],[1.63,0,0,0.102,0.12],
    [1.624,0,0,0.102,0.12,0.86],[1.62,0,0,0.094,0.111,0.56]],hardHat,skull,24,5,
    (p,_u,v,i)=> {
      const lip = Math.max(0,v)**3 * THREE.MathUtils.smoothstep(i,5,6);
      p.z += lip * 0.044;
      p.y += 0.01*v - 0.006*lip;
    });
  const green = color("#4e9068").multiplyScalar(0.92+0.09*Math.cos(phase));
  const binding = color("#203d31"), vest = color("#3d7555"), glove = color("#ebe6db");
  const shirt = first;
  shell([[1.448,0,-0.006,0.075,0.079],[1.417,0,-0.003,0.164,0.101],
    [1.379,0,-0.003,0.206,0.116],[1.318,0,-0.004,0.172,0.113],[1.23,0,0,0.122,0.118],
    [0.958,0,0,0.133,0.123],[0.884,0,0,0.159,0.132,0.74]],green,shirt,16,1);
  shell([[1.48,0,-0.012,0.076,0.081,0.78],[1.474,0,-0.013,0.087,0.086],[1.429,0,-0.008,0.116,0.116]],
    green,shirt,20,1,(p,u,v)=>{
      const tab = Math.max(0,v)**3;
      p.y -= tab*(0.041+0.035*Math.sin(Math.abs(u)*6));
      p.z += tab*0.039;
    });
  // Oval quilted protector. The binding rises at the small of the back.
  const edging: Profile[] = [[1.439,0,-0.007,0.122,0.108],[1.399,0,-0.002,0.176,0.138]];
  for(let i=0;i<=9;i++){
    const t = i/9;
    const y = 1.359 - 0.447*t, depth = 0.146 + 0.007*Math.sin(phase+t);
    const rx = 0.184+0.015*Math.cos(5*t) + 0.005*Math.sin(phase);
    edging.push([y,0,0.001,rx,depth,0.77]);
    if(i<9) edging.push([y-0.019,0,0.001,rx+0.005,depth+0.007,1.05]);
  }
  const contour = (p: THREE.Vector3,u: number,v: number)=>{
    p.y += (0.051*Math.max(-v,0)**4-0.017*v*v) * (1 - THREE.MathUtils.smoothstep(p.y,0.91,1.32))
      + 0.009*Math.sin(u*3+phase)+0.004*Math.sin(5*u+23*p.y+phase);
    p.z += 0.007*Math.sin(5.3*u + 7.5*p.y + phase)*v;
  };
  shell(edging,vest,shirt,16,3,contour);
  shell([[0.929,0,0,0.198,0.162],[0.912,0,0,0.201,0.162],[0.902,0,0,0.182,0.152]],binding,shirt,16,0,contour);
  for(const [id,side] of [-1,1].entries()) {
    const bend = radio && side === 1;
    const wrist = bend ? first : hands+id;
    const reach = bend ? 0.106 : 0.07 + 0.049 * Math.cos(phase + side*1.7);
    const shoulder = 0.19 * side;
    const elbow = (bend ? 0.348 : 0.231+0.019*Math.sin(phase+side))*side;
    const elbowZ = bend ? -0.044 : -0.04;
    const fore = (bend ? 0.203 : 0.226+0.016*Math.cos(phase+side))*side;
    const foreY = bend ? 0.996 : 0.864+0.015*Math.sin(phase*2+side);
    const sx = THREE.MathUtils.lerp(shoulder,elbow,0.76);
    shell([[1.395,shoulder,-0.01,0.032,0.044],[1.367,shoulder,-0.006,0.068,0.072],
      [1.318,(shoulder+sx)*0.5,-0.014,0.07,0.078],[1.258,sx*0.98,-0.014,0.066,0.079],
      [1.224,sx,-0.017,0.071,0.081,0.9],[1.201,sx,-0.018,0.064,0.072],
      [1.195,sx,-0.018,0.059,0.065,0.55]],green,wrist,10,1);
    const protectedArm = index % 4 === 3 || deck;
    // Tilt the cuff across the forearm when the hand rests on the hip.
    const rake = (p: THREE.Vector3,u: number) => {
      if (bend) p.y -= 0.024*u*(1-THREE.MathUtils.smoothstep(p.y,foreY+0.022,1.11));
    };
    shell([[1.228,sx,-0.016,0.053,0.06,0.48],[1.196,sx,-0.016,0.052,0.059,0.68],
      [1.131,elbow-0.004*side,elbowZ,0.047,0.056],[1.105,elbow,elbowZ+0.007,0.052,0.055,0.89],
      [1.083,elbow-(bend ? 0.015 : 0)*side,elbowZ+0.024,0.054,0.057],
      [THREE.MathUtils.lerp(1.09,foreY,0.51),(elbow+fore)*0.5,(elbowZ+reach)*0.5,bend ? 0.058 : 0.044,0.048],
      [foreY,fore,reach,bend ? 0.036 : 0.029,0.028,0.72]],protectedArm ? white : skin,wrist,10,0,rake);
    const tip = bend ? 0.128 : Math.abs(fore)-0.01;
    shell([[foreY+0.029,fore+(bend ? 0.043 : 0),reach-(bend ? 0.013 : 0.008),bend ? 0.048 : 0.037,0.044],[foreY+0.012,fore+(bend ? 0.021 : 0),reach-0.005,bend ? 0.044 : 0.032,0.04],
      [foreY-0.009,fore,reach,bend ? 0.036 : 0.03,0.036,0.77],[foreY-0.042,(fore+side*tip)*0.5,reach+0.013,0.032,0.046],
      [foreY-0.109,side*tip,reach+0.021,0.026,0.041],[foreY-0.13,side*(tip-0.014),reach+0.018,0.018,0.029,0.8]],
      glove,wrist,9,0,rake);
    shell([[foreY-0.022,fore-side*0.011,reach+0.033,0.014,0.018],[foreY-0.056,fore-side*0.025,reach+0.064,0.014,0.015],
      [foreY-0.077,fore-side*0.036,reach+0.064,0.01,0.012,0.77]],glove,wrist,6);
  }
  if (radio) {
    shell([[1.333,0.082,0.143,0.009,0.009],[1.259,0.082,0.144,0.009,0.009]],strap,shirt,6);
    shell([[1.263,0.089,0.147,0.041,0.028],[1.247,0.089,0.147,0.043,0.028,0.78],
      [1.167,0.089,0.149,0.04,0.028],[1.16,0.089,0.149,0.034,0.023,0.7]],strap,shirt,8);
    shell([[1.246,0.086,0.172,0.028,0.009],[1.228,0.086,0.172,0.029,0.008]],color("#676960"),shirt,6);
    for (const y of [1.205,1.194,1.183]) {
      shell([[y,0.087,0.173,0.028,0.007],[y-0.004,0.087,0.173,0.026,0.006]],color("#4b4845"),shirt,6);
    }
  }
}

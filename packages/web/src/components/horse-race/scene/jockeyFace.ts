import * as THREE from "three";
import { contour } from "./horseAnatomy";

/** Front relief and pigment on a single face keep the mouth, nostrils and eye
 * sockets attached to the skull even when viewed from the other rail. */
export function faceShape(features: THREE.Vector3) {
  const g = contour([
    [-0.108, -0.044, -0.053, 0.005], [-0.106, -0.022, -0.061, 0.019],
    [-0.101, 0.022, -0.077, 0.034], [-0.092, 0.051, -0.085, 0.051],
    [-0.080, 0.069, -0.086, 0.064], [-0.068, 0.083, -0.086, 0.073], [-0.060, 0.090, -0.089, 0.076],
    [-0.053, 0.095, -0.091, 0.078], [-0.046, 0.098, -0.092, 0.080], [-0.033, 0.101, -0.093, 0.083],
    [-0.025, 0.102, -0.093, 0.085], [-0.017, 0.103, -0.092, 0.087],
    [-0.009, 0.104, -0.091, 0.089], [0.001, 0.103, -0.089, 0.090], [0.017, 0.102, -0.088, 0.091],
    [0.032, 0.106, -0.087, 0.09], [0.05, 0.106, -0.09, 0.086], [0.073, 0.089, -0.088, 0.082], [0.10, 0.071, -0.068, 0.066],
  // Concentrate the same number of meridians over the nose and lips.
  // The front of the skull is at pi before rotating into the rider frame.
  ], 72, undefined, (_x, _top, _bottom, a) => a + 0.54 * Math.sin(a)).rotateZ(Math.PI / 2);
  const pos = g.getAttribute("position"), colors: number[] = [];
  const breath = pos.clone(), effort = pos.clone();
  const color = new THREE.Color(), flesh = new THREE.Color("#c68f7e"), lips = new THREE.Color("#875149"), stubble = new THREE.Color("#997c73");
  const { x: boneWidth, y: mouthSet, z: projection } = features;
  const feature = (y: number, z: number, cy: number, cz: number, sy: number, sz: number) => Math.exp(-(((y - cy) / sy) ** 2 + ((z - cz) / sz) ** 2));
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = Math.abs(pos.getZ(i));
    const front = THREE.MathUtils.smoothstep(x, 0.02, 0.083);
    const noseTip = feature(y, z, -0.015 - 0.003 * projection, 0, 0.014, 0.014 + boneWidth * 0.002);
    const bridge = feature(y, z, 0.009, 0, 0.031, 0.013 + 0.003 * boneWidth);
    const wing = feature(y, z, -0.018, 0.017 + 0.002 * boneWidth, 0.009, 0.007);
    const socket = feature(y, z, 0.026, 0.045, 0.014, 0.021), cheek = feature(y, z, -0.01, 0.056, 0.026, 0.023);
    const lipHeight = -0.052 - (1.3 + projection * 1.6) * z * z + mouthSet * 0.042 * pos.getZ(i);
    const upperLip = feature(y, z, lipHeight + 0.004, 0.008, 0.004, 0.021);
    const lowerLip = feature(y, z, lipHeight - 0.005, 0, 0.005, 0.026);
    const mouth = feature(y, z, lipHeight, 0, 0.0029, 0.031);
    const nostril = feature(y, z, -0.024 - 0.002 * projection, 0.014 + 0.002 * boneWidth, 0.0034, 0.006);
    const smileLine = feature(y, z - 0.32 * (-y - 0.019), -0.04, 0.025, 0.024, 0.006);
    const jaw = feature(y, z, -0.084, 0.012, 0.013, 0.034);
    const underLip = feature(y, z, lipHeight - 0.013, 0, 0.005, 0.022);
    const corner = feature(y, z, lipHeight - 0.002, 0.028 + boneWidth * 0.003, 0.006, 0.009);
    const philtrum = feature(y, z, -0.035, 0, 0.010, 0.005);
    const hollow = feature(y, z, -0.040, 0.061, 0.024, 0.024);
    // The rounded tip and the wings are separated by an oblique groove.
    // Leave the nasal spine below the tip visible in profile.
    const columella = feature(y, z, -0.025 - 0.002 * projection, 0, 0.005, 0.0055);
    const nose = (0.016 + 0.002 * projection) * noseTip + (0.014 + 0.002 * projection) * bridge
      + 0.0105 * wing + 0.0033 * columella - 0.004 * nostril - 0.0012 * philtrum;
    const maxilla = feature(y, z, -0.043, 0, 0.020, 0.025);
    const midFace = 0.0055 * maxilla - 0.009 * socket + (0.011 + 0.004 * boneWidth) * cheek - 0.003 * smileLine
      - (0.006 + 0.003 * mouthSet) * hollow;
    const chin = (0.0068 + projection * 0.005) * jaw + (0.0045 - 0.0015 * mouthSet) * upperLip
      + (0.0045 + 0.002 * mouthSet) * lowerLip - 0.003 * mouth - 0.0028 * underLip - 0.002 * corner;
    pos.setX(i, x + front * (nose + midFace + chin));
    const lower = THREE.MathUtils.smoothstep(-y, 0.012, 0.076);
    const jawline = THREE.MathUtils.smoothstep(-y, 0.051, 0.100);
    // The underside rises back towards the earlobe. Vary the angle of
    // the mandible independently of the pointed or broad chin in front.
    const rise = 1 - THREE.MathUtils.smoothstep(x, -0.058, 0.052);
    pos.setZ(i, pos.getZ(i) * (1 + 0.092 * boneWidth * lower - (0.050 + 0.032 * mouthSet) * hollow
      - (0.085 - 0.067 * boneWidth) * front * jawline));
    pos.setY(i, y + front * (0.0025 * mouthSet * lower - 0.008 * projection * jawline)
      + rise * jawline * (0.010 - 0.003 * mouthSet));
    // Separate the lower lip at the fitted mouth line, rolling the chin
    // slightly back. Let the movement die out at the hinge under the ear.
    const hinge = THREE.MathUtils.smoothstep(x, -0.024, 0.078);
    const side = Math.sign(pos.getZ(i));
    const part = hinge * THREE.MathUtils.smoothstep(lipHeight - y, -0.003, 0.006)
      * (1 - 0.42 * THREE.MathUtils.smoothstep(z, 0.013, 0.052));
    // Flare the alae as air comes in. The lower lip rolls forward a
    // little on the descending jaw, narrowing the mouth at the corners.
    const flare = front * wing * (1 + 0.24 * side * projection);
    breath.setXYZ(i, pos.getX(i) - part * (0.0054 - 0.0024 * lowerLip) + 0.0008 * flare,
      pos.getY(i) - 0.0112 * part + 0.0011 * flare + 0.0008 * front * upperLip,
      pos.getZ(i) + side * (0.0017 * flare - 0.0018 * corner * front));
    // Breathing and clenching can coincide. Lift the cheek towards the
    // lower rim, draw the corners back and tighten the jaw below the ear.
    const lift = feature(y, z, -0.033, 0.046, 0.021, 0.024) * front * (1 + 0.23 * side * mouthSet);
    const pull = corner * front * (1 - 0.25 * side * mouthSet);
    const clench = feature(y, x, -0.047, 0.016, 0.021, 0.028);
    effort.setXYZ(i, pos.getX(i) - 0.0048 * pull - 0.0015 * lift + 0.0018 * lowerLip * front,
      pos.getY(i) + 0.0057 * lift - (0.0042 + 0.0023 * side * mouthSet) * pull,
      pos.getZ(i) + side * (0.002 * lift + 0.0038 * pull + 0.0042 * clench - 0.0014 * hollow * front));
    color.copy(flesh).lerp(stubble, front * THREE.MathUtils.smoothstep(-y, 0.042, 0.105) * 0.48);
    color.lerp(lips, front * Math.min(1, upperLip * 0.75 + lowerLip * 0.68 + mouth));
    color.multiplyScalar(1 - front * (0.15 * socket + nostril * 0.67 + mouth * 0.50 + smileLine * 0.12)); colors.push(color.r, color.g, color.b);
  }
  // Baking normals for both poses makes the highlights follow the moving
  // lip and cheek, including when seen from the shaded side of the track.
  g.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  const poses = [breath, effort];
  g.morphAttributes.position = poses;
  g.morphAttributes.normal = poses.map(p => {
    g.setAttribute("position", p);
    g.computeVertexNormals();
    return g.getAttribute("normal").clone();
  });
  g.setAttribute("position", pos);
  g.computeVertexNormals();
  return g;
}

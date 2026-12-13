import * as THREE from "three";
import { contour, sweptForm } from "./horseAnatomy";

const DIGIT_SIDES = 16;

/** Carry the knitted edge under the glove binding. The forearm and grip
 * turn independently. The last rings follow the grip while the folds
 * above the cuff still follow the elbow, even on a long reach. */
export function fitGloveCuff(sleeve: THREE.BufferGeometry, sides: number, grip: THREE.Bone, joint: number) {
  const { position, skinIndex, skinWeight } = sleeve.attributes;
  const point = new THREE.Vector3(), fitted = new THREE.Vector3();
  grip.updateMatrix();
  for (let i = position.count - sides * 12; i < position.count; i++) {
    const fromEdge = Math.floor((position.count - i - 1) / sides);
    const amount = 1 - THREE.MathUtils.smootherstep(fromEdge, 4, 12);
    const turn = (i % sides) * 2 * Math.PI / sides;
    const radius = 0.031 + 0.006 * THREE.MathUtils.smoothstep(fromEdge, 0, 4);
    const x = -0.069 - 0.0026 * fromEdge;
    fitted.set(x, 0.013 + radius * Math.cos(turn), radius * Math.sin(turn)).applyMatrix4(grip.matrix);
    point.fromBufferAttribute(position, i).lerp(fitted, amount);
    position.setXYZ(i, point.x, point.y, point.z);
    skinIndex.setZ(i, joint);
    skinWeight.setXYZW(i, 0, 1 - amount, amount, 0);
  }
}

function handRelief(x: number, z: number) {
  return THREE.MathUtils.smoothstep(x, -0.059, 0) * (0.0019 * (1 - Math.cos(311 * z)) - 0.07 * z);
}

// A thin tab wrapping around the cuff and onto the back of the hand.
// Lay it out before wrist roll, in the same local frame as the palm.
function fasteningTab(side: number) {
  const tab = new THREE.BoxGeometry(1, 1, 1, 16, 1, 16);
  const p = tab.getAttribute("position"), uv = tab.getAttribute("uv");
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) + 0.5, v = p.getZ(i) * 2;
    const x = -0.071 + 0.043 * u + 0.003 * v ** 4 * (1 - 2 * u);
    const z = v * (0.021 - 0.004 * THREE.MathUtils.smoothstep(u, 0.78, 1));
    const cuff = 1 - THREE.MathUtils.smoothstep(x, -0.062, -0.053);
    const top = 0.045 + 0.003 * cuff - 14 * z * z;
    const tendon = handRelief(x, side * z);
    const margin = Math.min(u * 2, (1 - u) * 2, 1 - Math.abs(v));
    const thickness = margin < 0.01 ? 0.0011 : 0.0022;
    const upper = p.getY(i) > 0;
    p.setXYZ(i, x, top + tendon + (upper ? thickness : -0.005), z);
    uv.setXY(i, margin, upper ? 1 : 0);
  }
  return tab;
}

/** The rein runs forward through the grip origin. Its bridge crosses
 * inward at y=17 mm between the thumb pad and the first finger. */
export function racingGlove(side: -1 | 1, white: boolean) {
  const hide = new THREE.Color(white ? "#d2d1cb" : "#373639");
  const palm = new THREE.Color(white ? "#84796b" : "#181616");
  const trim = new THREE.Color(white ? "#b8b6af" : "#4a4542");
  const pieces: THREE.BufferGeometry[] = [];
  const tint = new THREE.Color();
  function panel(g: THREE.BufferGeometry, color: THREE.Color, part: "palm" | "thumb" | "tab" | "cuff" | number) {
    const p = g.getAttribute("position"), uv = g.getAttribute("uv");
    const pigment: number[] = [];
    const dorsal = new THREE.Vector3(), underside = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      // The exposed outside of the fist is one continuous piece of
      // leather. Roll the palm lining under it, away from the side seam.
      const outsideHand = THREE.MathUtils.smoothstep(side * p.getZ(i), 0.016, 0.033);
      const cavity = THREE.MathUtils.smoothstep(0.014 - p.getY(i) - outsideHand * 0.010, 0, 0.032);
      tint.copy(color).lerp(palm, cavity * 0.74);
      const inward = THREE.MathUtils.smoothstep(-side * p.getZ(i), 0.002, 0.042);
      tint.multiplyScalar(1 - 0.23 * inward - 0.27 * cavity);
      if (typeof part === "number" || part === "thumb") {
        // Press a flat sewn panel over each finger. Displace only the
        // outer half of the sweep, leaving the rein contact untouched.
        if (i % DIGIT_SIDES === 0) {
          dorsal.fromBufferAttribute(p, i)
            .sub(underside.fromBufferAttribute(p, i + DIGIT_SIDES / 2)).multiplyScalar(0.5);
        }
        const angle = uv.getX(i) * 2 * Math.PI;
        const edge = side * Math.sin(angle), back = Math.max(0, Math.cos(angle));
        const outside = (part === 3 && edge > 0) || (part === 0 && edge < 0);
        const joint = 1 - uv.getY(i) + edge * 0.024;
        const crease = Math.exp(-(((joint - 0.335) / 0.025) ** 2)) + Math.exp(-(((joint - 0.595) / 0.027) ** 2));
        const seam = Math.exp(-(((back - 0.707) / 0.095) ** 2));
        const dent = 0.94 * back ** 0.52 - back - 0.047 * seam - 0.074 * crease * back;
        p.setXYZ(i, p.getX(i) + dent * dorsal.x, p.getY(i) + dent * dorsal.y, p.getZ(i) + dent * dorsal.z);
        tint.multiplyScalar((1 - (outside ? 0.19 : 0.83) * edge ** 4) * (1 - 0.32 * seam) * (1 - 0.34 * crease));
        // The cosine is continuous across the swept shell's wrap column.
        // Negative codes outside [-1,1] distinguish the panels below.
        uv.setXY(i, Math.cos(angle), (part === "thumb" ? 2 : 0) + joint);
      }
      const x = p.getX(i), y = p.getY(i), z = side * p.getZ(i);
      if (part === "palm") {
        uv.setXY(i, -2, 0);
        const seam = Math.exp(-(((-0.003 - 0.24 * x - y) / 0.0026) ** 2));
        const welt = Math.exp(-(((x + 0.055) / 0.003) ** 2));
        const fold = Math.max(0, Math.cos(311 * z)) ** 4;
        const wrinkle = Math.cos(654 * x - 214 * y + 0.8 * Math.sin(173 * y));
        const tension = THREE.MathUtils.smoothstep(z, 0.023, 0.035) * THREE.MathUtils.smoothstep(x, -0.058, -0.031);
        // Continue the outside edge of the hand into the little finger.
        // Without this pad the rolled knuckle reads as a separate hook.
        const pad = Math.exp(-(((x - 0.011) / 0.013) ** 2 + ((y - 0.009) / 0.018) ** 2));
        p.setZ(i, side * (z + tension * (0.0062 * pad + 0.00037 * wrinkle - 0.00042 * seam)));
        tint.multiplyScalar((1 - 0.39 * seam - 0.31 * welt) * (1 - 0.42 * fold * THREE.MathUtils.smoothstep(x, -0.041, 0))
          * (1 - 0.18 * tension * (1 - wrinkle)));
      } else if (part === "tab") {
        const margin = uv.getX(i);
        uv.setXY(i, -3, margin);
        // Bound edge, line of topstitching and the woven centre.
        if (uv.getY(i) > 0 && margin > 0.01) {
          tint.lerp(hide, margin < 0.17 ? 0.89 : 0.60);
        } else tint.multiplyScalar(0.82);
      } else if (part === "cuff") {
        uv.setXY(i, -4, 0);
        tint.multiplyScalar(x > -0.055 || x < -0.074 ? 0.42 : 1);
      }
      tint.multiplyScalar(0.95 + 0.09 * Math.sin(859 * x + 461 * y) * Math.cos(735 * z - 241 * y));
      // Roll the knuckles out over the rein, preserving the grip origin
      // and the exact wrist that joins the sleeve in the animated rig.
      const roll = 0.32 * THREE.MathUtils.smootherstep(x, -0.067, -0.011)
        * THREE.MathUtils.smoothstep(y, -0.020, 0.018);
      const lateral = side * p.getZ(i);
      p.setY(i, y * Math.cos(roll) - lateral * Math.sin(roll));
      p.setZ(i, side * (lateral * Math.cos(roll) + y * Math.sin(roll)));
      pigment.push(tint.r, tint.g, tint.b);
    }
    g.computeVertexNormals();
    if (part === "palm" || part === 3) {
      // Blend the two shells into a common curved tangent along the
      // outside panel. Keep the knuckle, fingertip and rein slot round.
      const normals = g.getAttribute("normal");
      const current = new THREE.Vector3(), panelNormal = new THREE.Vector3();
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i);
        const panel = THREE.MathUtils.smoothstep(side * p.getZ(i), 0.013, 0.029)
          * THREE.MathUtils.smoothstep(x, -0.036, -0.005)
          * (1 - THREE.MathUtils.smoothstep(x, 0.015, 0.027))
          * (1 - THREE.MathUtils.smoothstep(Math.abs(y), 0.013, 0.026));
        if (!panel) continue;
        current.fromBufferAttribute(normals, i);
        panelNormal.set(19 * x, 36 * y - 0.02, side).normalize();
        const facing = THREE.MathUtils.smoothstep(current.z * side, -0.66, -0.1);
        current.lerp(panelNormal, 0.89 * panel * facing).normalize();
        normals.setXYZ(i, current.x, current.y, current.z);
      }
    }
    g.setAttribute("color", new THREE.Float32BufferAttribute(pigment, 3));
    pieces.push(g);
  }

  // The palm tapers inside the finger roots, leaving the knuckles proud.
  const hand = contour([
    [-0.081, 0.044, -0.012, 0.030], [-0.062, 0.046, -0.019, 0.033],
    [-0.042, 0.045, -0.017, 0.035], [-0.027, 0.044, -0.018, 0.039],
    [-0.017, 0.043, -0.019, 0.041], [-0.009, 0.040, -0.019, 0.040],
    [0.001, 0.035, -0.018, 0.038], [0.010, 0.028, -0.014, 0.034],
    [0.017, 0.019, -0.008, 0.028], [0.019, 0.012, 0.001, 0.013],
  ], 36);
  const p = hand.getAttribute("position");
  for (let i = 0; i < p.count; i++) {
    const z = side * p.getZ(i);
    p.setY(i, p.getY(i) + handRelief(p.getX(i), z) * THREE.MathUtils.smoothstep(p.getY(i), 0.016, 0.035));
  }
  panel(hand, hide, "palm");

  // Index, middle, ring and little fingers curl to different depths. Bury
  // each end in the palm rather than leaving the tip of a tube exposed.
  for (let i = 0; i < 4; i++) {
    const z = side * [-0.030, -0.0097, 0.0102, 0.028][i];
    const x = [0.033, 0.037, 0.031, 0.022][i];
    const y = 0.002 - 0.0016 * i;
    const r = [0.0110, 0.0113, 0.0106, 0.0093][i];
    panel(sweptForm([
      [-0.030, y + 0.021, z * 0.71, r, r], [-0.013, y + 0.025, z * 0.76, r, r],
      [x - 0.028, y + 0.033, z * 0.83, r, r * 1.09], [x - 0.014, y + 0.029, z, r * 0.79, r],
      [x - 0.003, y + 0.021, z, r, r], [x, y + 0.006, z, r * 0.76, r * 0.92],
      [x - 0.003, y - 0.008, z * 0.95, r, r * 0.94],
      // Turn the last phalanx in under the ring finger. A tip that
      // continues straight backwards sticks out past the heel of the palm.
      [x - 0.016, y - 0.014, z * (i === 3 ? 0.55 : 0.75), r * 0.89, r * 0.96],
      [-0.011, y - 0.007, z * 0.58, r * 0.74, r * 0.77],
    ], DIGIT_SIDES), hide, i);
  }
  panel(sweptForm([
    [-0.050, 0.016, -0.022 * side, 0.018, 0.014], [-0.030, 0.020, -0.037 * side, 0.017, 0.014],
    [0.002, 0.025, -0.047 * side, 0.014, 0.012], [0.024, 0.021, -0.043 * side, 0.012, 0.011],
    [0.033, 0.014, -0.034 * side, 0.009, 0.009], [0.028, 0.010, -0.029 * side, 0.004, 0.004],
  ], DIGIT_SIDES), hide, "thumb");

  // Bound elastic with a short fastening tab on the back of the hand.
  panel(contour([
    [-0.080, 0.046, -0.019, 0.036], [-0.077, 0.048, -0.022, 0.038],
    [-0.058, 0.048, -0.022, 0.038], [-0.053, 0.046, -0.020, 0.035],
  ], 20), trim, "cuff");
  panel(fasteningTab(side), trim, "tab");
  return pieces;
}

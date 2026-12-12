import * as THREE from "three";
import { contour, sweptForm } from "./horseAnatomy";

/** The rein runs forward through the grip origin. Its bridge crosses
 * inward at y=17 mm between the thumb pad and the first finger. */
export function racingGlove(side: -1 | 1, white: boolean) {
  const hide = new THREE.Color(white ? "#d1d0c8" : "#211e1a");
  const palm = new THREE.Color(white ? "#93887c" : "#171516");
  const trim = new THREE.Color(white ? "#a7a297" : "#453e39");
  const pieces: THREE.BufferGeometry[] = [];
  const tint = new THREE.Color();
  function panel(g: THREE.BufferGeometry, color: THREE.Color, finger = false) {
    const p = g.getAttribute("position"), uv = g.getAttribute("uv");
    const pigment: number[] = [];
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i);
      const cavity = THREE.MathUtils.smoothstep(0.014 - y, 0, 0.032);
      tint.copy(color).lerp(palm, cavity * 0.74);
      const inward = THREE.MathUtils.smoothstep(-side * p.getZ(i), 0.002, 0.042);
      tint.multiplyScalar(1 - 0.31 * inward - 0.20 * cavity);
      if (finger) {
        // Slightly darker gussets between the white leather fingers.
        const edge = Math.sin(uv.getX(i) * 2 * Math.PI);
        const crease = Math.exp(-(((x - 0.024) / 0.003) ** 2));
        tint.multiplyScalar(1 - 0.35 * edge ** 4 - 0.13 * crease);
      }
      pigment.push(tint.r, tint.g, tint.b);
    }
    g.setAttribute("color", new THREE.Float32BufferAttribute(pigment, 3));
    pieces.push(g);
  }

  // Keep the palm full below the metacarpals. The little finger side
  // drops as the hand pronates over the horse's neck.
  const hand = contour([
    [-0.081, 0.044, -0.012, 0.030], [-0.062, 0.046, -0.019, 0.033],
    [-0.042, 0.048, -0.022, 0.039], [-0.021, 0.049, -0.024, 0.045],
    [0.001, 0.046, -0.021, 0.044], [0.016, 0.039, -0.015, 0.036],
    [0.026, 0.029, -0.009, 0.026], [0.030, 0.019, 0.002, 0.013],
  ], 28);
  const p = hand.getAttribute("position");
  for (let i = 0; i < p.count; i++) {
    const z = side * p.getZ(i);
    const knuckle = THREE.MathUtils.smoothstep(p.getX(i), -0.059, 0);
    p.setY(i, p.getY(i) + knuckle * (0.002 * Math.sin(295 * z) - 0.19 * z));
    const pad = Math.exp(-(((p.getX(i) + 0.012) / 0.032) ** 2 + (p.getY(i) / 0.026) ** 2));
    p.setZ(i, p.getZ(i) + side * 0.0045 * pad * THREE.MathUtils.smoothstep(z, 0.018, 0.038));
  }
  hand.computeVertexNormals();
  panel(hand, hide);

  // Index, middle, ring and little fingers curl to different depths. Bury
  // each end in the palm rather than leaving the tip of a tube exposed.
  for (let i = 0; i < 4; i++) {
    const z = side * (-0.029 + 0.019 * i);
    const x = [0.032, 0.037, 0.034, 0.029][i];
    const y = 0.003 - 0.003 * i;
    const r = [0.0118, 0.012, 0.0113, 0.010][i];
    panel(sweptForm([
      [-0.023, y + 0.022, z * 0.60, r, r], [0.004, y + 0.034, z * 0.82, r, r],
      [x - 0.009, y + 0.025, z, r * 0.97, r], [x, y + 0.010, z, r * 0.89, r * 0.91],
      [x - 0.003, y - 0.007, z * 0.96, r, r * 0.93], [x - 0.018, y - 0.015, z * 0.78, r * 0.87, r * 0.86],
      [-0.010, y - 0.006, z * 0.55, r * 0.74, r * 0.77],
    ], 10), hide, true);
  }
  panel(sweptForm([
    [-0.050, 0.016, -0.022 * side, 0.018, 0.014], [-0.030, 0.027, -0.037 * side, 0.017, 0.014],
    [0.002, 0.033, -0.043 * side, 0.013, 0.012], [0.023, 0.023, -0.041 * side, 0.012, 0.011],
    [0.029, 0.016, -0.034 * side, 0.009, 0.009], [0.027, 0.014, -0.029 * side, 0.004, 0.004],
  ], 12), hide);

  // Bound elastic with a short fastening tab on the back of the hand.
  panel(contour([
    [-0.079, 0.046, -0.017, 0.035], [-0.076, 0.048, -0.020, 0.036],
    [-0.060, 0.048, -0.020, 0.036], [-0.057, 0.046, -0.018, 0.034],
  ], 14), trim);
  panel(sweptForm([
    [-0.074, 0.047, 0, 0.002, 0.013], [-0.054, 0.049, 0, 0.003, 0.015],
    [-0.035, 0.049, 0.002 * side, 0.003, 0.014], [-0.031, 0.047, 0.003 * side, 0.002, 0.010],
  ], 10), hide);
  return pieces;
}

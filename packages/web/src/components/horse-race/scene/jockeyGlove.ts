import * as THREE from "three";
import { contour, sweptForm } from "./horseAnatomy";

/** The rein runs forward through the grip origin. Its bridge crosses
 * inward at y=17 mm between the thumb pad and the first finger. */
export function racingGlove(side: -1 | 1, white: boolean) {
  const hide = new THREE.Color(white ? "#c7c5bd" : "#302e30");
  const palm = new THREE.Color(white ? "#796f68" : "#181616");
  const trim = new THREE.Color(white ? "#827f78" : "#615753");
  const pieces: THREE.BufferGeometry[] = [];
  const tint = new THREE.Color();
  function panel(g: THREE.BufferGeometry, color: THREE.Color, part: "palm" | "thumb" | "tab" | "cuff" | number) {
    const p = g.getAttribute("position"), uv = g.getAttribute("uv");
    const pigment: number[] = [];
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = side * p.getZ(i);
      const cavity = THREE.MathUtils.smoothstep(0.014 - y, 0, 0.032);
      tint.copy(color).lerp(palm, cavity * 0.74);
      const inward = THREE.MathUtils.smoothstep(-z, 0.002, 0.042);
      tint.multiplyScalar(1 - 0.23 * inward - 0.27 * cavity);
      if (typeof part === "number") {
        // Shade the web between neighbouring digits, but let the outside
        // of the little finger catch the light. Fold over both knuckles.
        const edge = side * Math.sin(uv.getX(i) * 2 * Math.PI);
        const outside = (part === 3 && edge > 0) || (part === 0 && edge < 0);
        const joint = 1 - uv.getY(i);
        const crease = Math.exp(-(((joint - 0.34) / 0.028) ** 2)) + Math.exp(-(((joint - 0.626) / 0.026) ** 2));
        const binding = Math.exp(-(((Math.abs(edge) - 0.86) / 0.08) ** 2));
        tint.multiplyScalar((1 - (outside ? 0.16 : 0.74) * edge ** 4 - 0.20 * binding) * (1 - 0.51 * crease));
      } else if (part === "palm") {
        const seam = Math.exp(-(((0.004 - 0.26 * x - y) / 0.004) ** 2));
        const welt = Math.exp(-(((x + 0.055) / 0.003) ** 2));
        const fold = Math.max(0, Math.cos(311 * z)) ** 4;
        tint.multiplyScalar(1 - 0.42 * seam - 0.31 * welt - 0.34 * fold * THREE.MathUtils.smoothstep(x, -0.041, 0));
      } else if (part === "tab") {
        const border = THREE.MathUtils.smoothstep(Math.abs(z), 0.010, 0.016);
        tint.multiplyScalar(1 - 0.76 * border);
        if (y > 0.045 && x > -0.056 && x < -0.036) tint.lerp(hide, 0.76 * (1 - border));
      } else if (part === "cuff") {
        tint.multiplyScalar(x > -0.059 || x < -0.074 ? 0.42 : 1);
      }
      // Roll the knuckles out over the rein, preserving the grip origin
      // and the exact wrist that joins the sleeve in the animated rig.
      const roll = 0.32 * THREE.MathUtils.smootherstep(x, -0.067, -0.011)
        * THREE.MathUtils.smoothstep(y, -0.020, 0.018);
      p.setY(i, y * Math.cos(roll) - z * Math.sin(roll));
      p.setZ(i, side * (z * Math.cos(roll) + y * Math.sin(roll)));
      pigment.push(tint.r, tint.g, tint.b);
    }
    g.computeVertexNormals();
    g.setAttribute("color", new THREE.Float32BufferAttribute(pigment, 3));
    pieces.push(g);
  }

  // The palm tapers inside the finger roots, leaving the knuckles proud.
  const hand = contour([
    [-0.081, 0.044, -0.012, 0.030], [-0.062, 0.046, -0.019, 0.033],
    [-0.042, 0.045, -0.017, 0.035], [-0.027, 0.044, -0.018, 0.039],
    [-0.017, 0.043, -0.019, 0.041], [-0.009, 0.041, -0.019, 0.039],
    [0.001, 0.038, -0.018, 0.035], [0.010, 0.027, -0.010, 0.029],
    [0.017, 0.016, -0.004, 0.020], [0.019, 0.012, 0.001, 0.013],
  ], 36);
  const p = hand.getAttribute("position");
  for (let i = 0; i < p.count; i++) {
    const z = side * p.getZ(i);
    const knuckle = THREE.MathUtils.smoothstep(p.getX(i), -0.059, 0);
    const tendon = 1 - Math.cos(311 * z);
    p.setY(i, p.getY(i) + knuckle * (0.0019 * tendon * THREE.MathUtils.smoothstep(p.getY(i), 0.016, 0.035) - 0.07 * z));
  }
  panel(hand, hide, "palm");

  // Index, middle, ring and little fingers curl to different depths. Bury
  // each end in the palm rather than leaving the tip of a tube exposed.
  for (let i = 0; i < 4; i++) {
    const z = side * (-0.029 + 0.019 * i);
    const x = [0.033, 0.037, 0.031, 0.021][i];
    const y = 0.002 - 0.0013 * i;
    const r = [0.0116, 0.0119, 0.0111, 0.0096][i];
    panel(sweptForm([
      [-0.030, y + 0.021, z * 0.71, r, r], [-0.013, y + 0.027, z * 0.88, r, r],
      [x - 0.028, y + 0.032, z * 0.89, r, r * 1.09], [x - 0.014, y + 0.029, z, r * 0.79, r],
      [x - 0.003, y + 0.021, z, r, r], [x, y + 0.006, z, r * 0.76, r * 0.89],
      [x - 0.003, y - 0.008, z * 0.96, r, r * 0.93], [x - 0.016, y - 0.015, z * 0.82, r * 0.87, r * 0.86],
      [-0.011, y - 0.007, z * 0.58, r * 0.74, r * 0.77],
    ], 12), hide, i);
  }
  panel(sweptForm([
    [-0.050, 0.016, -0.022 * side, 0.018, 0.014], [-0.030, 0.020, -0.037 * side, 0.017, 0.014],
    [0.002, 0.022, -0.043 * side, 0.013, 0.012], [0.023, 0.016, -0.041 * side, 0.012, 0.011],
    [0.029, 0.012, -0.034 * side, 0.009, 0.009], [0.027, 0.010, -0.029 * side, 0.004, 0.004],
  ], 12), hide, "thumb");

  // Bound elastic with a short fastening tab on the back of the hand.
  panel(contour([
    [-0.079, 0.046, -0.017, 0.035], [-0.076, 0.048, -0.020, 0.036],
    [-0.060, 0.048, -0.020, 0.036], [-0.057, 0.046, -0.018, 0.034],
  ], 20), trim, "cuff");
  panel(contour([
    [-0.074, 0.049, 0.042, 0.013], [-0.056, 0.050, 0.039, 0.017],
    [-0.042, 0.049, 0.038, 0.016], [-0.034, 0.047, 0.037, 0.014], [-0.031, 0.044, 0.039, 0.008],
  ], 16), trim, "tab");
  return pieces;
}

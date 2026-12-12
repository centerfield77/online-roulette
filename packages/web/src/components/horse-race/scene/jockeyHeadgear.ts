import * as THREE from "three";

/** Six fabric panels meet at the top button. The seam runs along a
 * longitude of the shell so it stays flush as the sides curve in. */
export function helmetCover() {
  const shell = new THREE.SphereGeometry(1, 96, 15, 0, 2 * Math.PI, 0, 1.654);
  const p = shell.getAttribute("position");
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const a = Math.atan2(z, x);
    const seam = Math.pow(Math.abs(Math.cos(a * 3)), 80);
    const tension = Math.sin(a * 23 + 2 * y) * (1 - THREE.MathUtils.smoothstep(y, 0.0, 0.36));
    // Bias-cut cloth tightens across the crown. Each seam has a soft
    // raised fold either side of the pressed join near the elastic.
    const flank = Math.cos(3 * a) ** 32;
    const gather = 0.56 + 0.44 * (1 - THREE.MathUtils.smoothstep(y, 0.18, 0.96));
    const radius = 1 + 0.026 * tension + (0.029 * flank - 0.064 * seam) * gather;
    p.setXYZ(i, x * radius * 0.132, 0.139 * y + 0.015 * x - 0.005 * z * z,
      z * radius * 0.119);
  }
  shell.computeVertexNormals();
  return shell;
}

/** Curve both the lens and its continuous rubber seal back towards the
 * temple. Relieve the inner corners above the bridge of the nose. */
export function racingGoggle(side: number) {
  const lens = new THREE.SphereGeometry(1, 32, 18).scale(0.016, 0.032, 0.052);
  const gasket = new THREE.TorusGeometry(0.041, 0.0054, 8, 36).scale(1.26, 0.795, 1).rotateY(Math.PI / 2);
  for (const g of [lens, gasket]) {
    const p = g.getAttribute("position");
    for (let i = 0; i < p.count; i++) {
      const u = side * p.getZ(i) / 0.052;
      const y = p.getY(i);
      const bridge = 0.013 * THREE.MathUtils.smoothstep(-u, 0.26, 0.87)
        * THREE.MathUtils.smoothstep(-y, -0.005, 0.018);
      p.setXYZ(i, p.getX(i) - 0.007 * u * u, y * (1 - 0.084 * u) + 0.003 * u + bridge, p.getZ(i));
    }
    g.computeVertexNormals();
  }
  return { lens, gasket };
}

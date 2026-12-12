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
    const radius = 1 + 0.013 * tension - 0.019 * seam;
    p.setXYZ(i, x * radius * 0.132, 0.139 * y + 0.015 * x - 0.005 * z * z,
      z * radius * 0.119);
  }
  shell.computeVertexNormals();
  return shell;
}

/** Curve both the lens and its continuous rubber seal back towards the
 * temple. Relieve the inner corners above the bridge of the nose. */
export function racingGoggle(side: number) {
  const lens = new THREE.SphereGeometry(1, 28, 16).scale(0.014, 0.032, 0.052);
  const gasket = new THREE.TorusGeometry(0.041, 0.0049, 7, 32).scale(1.26, 0.795, 1).rotateY(Math.PI / 2);
  for (const g of [lens, gasket]) {
    const p = g.getAttribute("position");
    for (let i = 0; i < p.count; i++) {
      const u = side * p.getZ(i) / 0.052;
      const y = p.getY(i);
      const bridge = 0.009 * THREE.MathUtils.smoothstep(-u, 0.31, 0.90)
        * THREE.MathUtils.smoothstep(-y, -0.005, 0.018);
      p.setXYZ(i, p.getX(i) - 0.007 * u * u, y * (1 - 0.10 * u) + 0.004 * u + bridge, p.getZ(i));
    }
    g.computeVertexNormals();
  }
  return { lens, gasket };
}

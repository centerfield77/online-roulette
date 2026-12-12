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
    const radius = 1 + 0.014 * tension + (0.024 * flank - 0.048 * seam) * gather;
    p.setXYZ(i, x * radius * 0.132, 0.139 * y + 0.015 * x - 0.005 * z * z,
      z * radius * 0.119);
  }
  shell.computeVertexNormals();
  return shell;
}

/** A flat elastic, with turned edges, follows the pitched bottom of the
 * cover. A closed loop avoids a vertical join right above the peak. */
export function helmetElastic() {
  const p: number[] = [], uv: number[] = [], index: number[] = [];
  const section = [[-0.009, -0.001], [-0.008, 0.0035], [-0.006, 0.0042], [-0.004, 0.0035],
    [0.004, 0.0035], [0.006, 0.0042], [0.008, 0.0035], [0.009, -0.001]];
  const sides = 96;
  for (let i = 0; i < sides; i++) {
    const angle = i * Math.PI * 2 / sides, x = Math.cos(angle), z = Math.sin(angle);
    for (const [height, radius] of section) {
      const a = p.length / 3, b = (a + section.length) % (sides * section.length);
      p.push((0.132 + radius) * x, height + 0.013 * x - 0.005 * z * z, (0.119 + radius) * z);
      uv.push(i / sides, height / 0.018 + 0.5);
      if (height < 0.009) index.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  const band = new THREE.BufferGeometry().setIndex(index);
  band.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
  band.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  band.computeVertexNormals();
  return band;
}

/** A recessed stud with a burnished rim. It shares the vertex-tinted
 * material of the boot shaft rather than picking up the racing colours. */
export function goggleStud(radius: number) {
  const stud = new THREE.SphereGeometry(1, 16, 10);
  const p = stud.getAttribute("position"), colour = new THREE.Color("#b6a996");
  const dye = new THREE.Float32BufferAttribute(p.count * 3, 3);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const d = Math.hypot(x, y);
    const seat = THREE.MathUtils.smoothstep(d, 0.13, 0.45);
    const polish = 0.15 + 0.85 * seat * (1 - 0.55 * THREE.MathUtils.smoothstep(d, 0.72, 1));
    dye.setXYZ(i, polish * colour.r, polish * colour.g, polish * colour.b);
    p.setXYZ(i, radius * x, radius * y, radius * z * (0.11 + 0.52 * seat));
  }
  stud.setAttribute("color", dye);
  stud.computeVertexNormals();
  return stud;
}

/** Curve both the lens and its continuous rubber seal back towards the
 * temple. Relieve the inner corners above the bridge of the nose. */
export function racingGoggle(side: number) {
  const lens = new THREE.SphereGeometry(1, 40, 20).scale(0.014, 0.032, 0.052);
  const gasket = new THREE.TorusGeometry(0.041, 0.0048, 8, 44).scale(1.26, 0.795, 1).rotateY(Math.PI / 2);
  for (const g of [lens, gasket]) {
    const p = g.getAttribute("position");
    for (let i = 0; i < p.count; i++) {
      const u = side * p.getZ(i) / 0.052;
      const y = p.getY(i);
      const bridge = 0.013 * THREE.MathUtils.smoothstep(-u, 0.26, 0.87)
        * THREE.MathUtils.smoothstep(-y, -0.005, 0.018);
      const rim = 1 + 0.21 * u * u - 0.084 * u;
      p.setXYZ(i, p.getX(i) - 0.008 * u * u, y * rim + 0.004 * u + bridge, p.getZ(i));
    }
    g.computeVertexNormals();
  }
  return { lens, gasket };
}

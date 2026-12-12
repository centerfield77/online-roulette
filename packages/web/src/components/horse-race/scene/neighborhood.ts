import * as THREE from "three";
import { boundaryHouses } from "./courseBoundary";

// Distant housing belts around the course. A repeating bay includes recessed glazing,
// balcony rails and weathered render. Roofs and penthouses give the skyline depth.
function createFacade() {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#c7c1b3";
  ctx.fillRect(0, 0, 256, 128);
  for (let bay = 0; bay < 4; bay++) {
    const left = bay * 64;
    ctx.fillStyle = "#969488";
    ctx.fillRect(left + 4, 12, 57, 86);
    const glass = ctx.createLinearGradient(0, 16, 0, 92);
    glass.addColorStop(0, "#9baeb5");
    glass.addColorStop(0.58, "#607780");
    glass.addColorStop(1, "#434e50");
    ctx.fillStyle = glass;
    ctx.fillRect(left + 8, 16, 49, 80);
    ctx.fillStyle = bay % 3 === 0 ? "#c8c3ae" : "#52626a";
    ctx.fillRect(left + 10, 19, 11 + bay * 3, 69);
    ctx.fillStyle = "#b9bab1";
    ctx.fillRect(left + 33, 16, 2, 80);
    ctx.fillStyle = "#676c66";
    ctx.fillRect(left, 71, 64, 3);
    for (let k = 3; k < 64; k += 7) ctx.fillRect(left + k, 73, 2, 29);
    ctx.fillStyle = "#c6c3b9";
    ctx.fillRect(left, 97, 64, 12);
    ctx.fillStyle = "#8c8981";
    ctx.fillRect(left, 108, 64, 5);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  return map;
}

export function createNeighborhood() {
  const group = new THREE.Group();
  const map = createFacade();
  const facade = new THREE.MeshStandardMaterial({ map, roughness: 0.84 });
  facade.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      "#include <uv_vertex>",
      `
      #include <uv_vertex>
      vec3 size = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
      vMapUv *= vec2(abs(normal.z) > 0.5 ? size.x : size.z, size.y) / vec2(13.0, 3.0);
    `,
    );
  };
  const box = new THREE.BoxGeometry(1, 1, 1);
  const roofMaterial = new THREE.MeshStandardMaterial({ roughness: 0.87 });
  const gable = new THREE.Shape();
  gable.moveTo(-0.5, 0);
  gable.lineTo(0.5, 0);
  gable.lineTo(0, 1);
  gable.closePath();
  const roofShape = new THREE.ExtrudeGeometry(gable, { depth: 1, bevelEnabled: false });
  roofShape.translate(0, 0, -0.5);
  let seed = 1972;
  const random = () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const distantCount = 216;
  const plots = boundaryHouses();
  const count = distantCount + plots.length;
  const walls = new THREE.InstancedMesh(box, facade, count);
  const roofs = new THREE.InstancedMesh(roofShape, roofMaterial, count);
  const penthouses = new THREE.InstancedMesh(box, roofMaterial, distantCount + 8 * plots.length);
  const transform = new THREE.Object3D();
  const roofColors = ["#585e60", "#666f72", "#7c716b", "#626865", "#6c7782"];
  let roofCount = 0;
  let penthouseCount = 0;
  for (let i = 0; i < distantCount; i++) {
    const face = i % 4;
    const along = ((Math.floor(i / 4) % 27) + random() * 0.4) / 27;
    const setback = Math.floor(i / 108) * 52 + random() * 38;
    const x = face < 2 ? -360 + along * 1010 : face === 2 ? -320 - setback : 618 + setback;
    const z = face < 2 ? (face === 0 ? 576 + setback : -248 - setback) : -185 + along * 754;
    const apartment = random() < 0.34;
    const height = (apartment ? 3 + Math.floor(random() * 5) : 2) * 3;
    const width = apartment ? 16 + random() * 19 : 7 + random() * 6;
    const depth = apartment ? 9 + random() * 6 : 7 + random() * 4;
    transform.rotation.y = (face >= 2 ? Math.PI * 0.5 : 0) + (random() - 0.5) * 0.25;
    transform.position.set(x, height / 2, z);
    transform.scale.set(width, height, depth);
    transform.updateMatrix();
    walls.setMatrixAt(i, transform.matrix);
    walls.setColorAt(
      i,
      new THREE.Color().setHSL(0.1 + random() * 0.035, 0.04 + random() * 0.08, 0.78 + random() * 0.17),
    );
    if (apartment) {
      transform.position.set(x + width * 0.18, height + 1.1, z);
      transform.scale.set(width * 0.26, 2.2, depth * 0.38);
      transform.updateMatrix();
      penthouses.setMatrixAt(penthouseCount, transform.matrix);
      penthouses.setColorAt(penthouseCount++, new THREE.Color("#a4a39c"));
    } else {
      transform.position.set(x, height, z);
      transform.scale.set(width + 0.8, 1.9 + random(), depth + 1.0);
      transform.updateMatrix();
      roofs.setMatrixAt(roofCount, transform.matrix);
      roofs.setColorAt(roofCount++, new THREE.Color(roofColors[Math.floor(random() * roofColors.length)]));
    }
  }
  // Dark eaves, shallow canopies, roof ridges and ventilation hoods fill
  // the sightline between mature trees. Reuse all three skyline batches.
  plots.forEach(({ x, z, width, depth, angle, height, shade, rise }, i) => {
    const sin = Math.sin(angle), cos = Math.cos(angle);
    const roofColor = new THREE.Color(roofColors[Math.floor(shade * roofColors.length)]);
    const paint = new THREE.Color("#e7e0ce").lerp(new THREE.Color("#a6adac"), random());
    transform.rotation.y = angle;
    const block = (u: number, y: number, v: number, w: number, h: number, d: number, color: THREE.Color) => {
      transform.position.set(x + u * cos + v * sin, y, z - u * sin + v * cos);
      transform.scale.set(w, h, d);
      transform.updateMatrix();
      penthouses.setMatrixAt(penthouseCount, transform.matrix);
      penthouses.setColorAt(penthouseCount++, color);
    };
    transform.position.set(x, (height - 0.55) / 2, z);
    transform.scale.set(width, height + 0.55, depth);
    transform.updateMatrix();
    walls.setMatrixAt(distantCount + i, transform.matrix);
    walls.setColorAt(distantCount + i, paint);
    const roofWidth = width + 1.1, roofDepth = depth + 1.34;
    transform.position.set(x, height, z);
    transform.scale.set(roofWidth, rise, roofDepth);
    transform.updateMatrix();
    roofs.setMatrixAt(roofCount, transform.matrix);
    roofs.setColorAt(roofCount++, roofColor);
    const shadeColor = roofColor.clone().multiplyScalar(0.42);
    block(0, height - 0.18, 0, roofWidth - 0.1, 0.31, roofDepth - 0.14, shadeColor);
    block(0, height + rise, 0, 0.23, 0.22, roofDepth + 0.13, roofColor);
    // Facing the course are a small sliding window under a metal hood and a balcony.
    const porch = width * (shade < 0.5 ? -0.19 : 0.19), face = depth / 2;
    block(porch, height - 1.05, face + 0.24, 3.2, 0.14, 0.65, shadeColor);
    block(porch, height - 2.7, face + 0.48, 3.61, 0.23, 1.19, paint);
    block(porch, height - 2.24, face + 1.00, 3.61, 0.82, 0.15, paint);
    block(porch, height - 1.81, face + 1.04, 3.64, 0.1, 0.09, shadeColor);
    if (shade < 0.58) {
      block(-porch, height + rise * 0.71, -1, 0.52, 1.48, 0.65, paint);
      block(-porch, height + rise * 0.71 + 0.74, -1, 0.74, 0.12, 0.86, shadeColor);
    }
  });
  roofs.count = roofCount;
  penthouses.count = penthouseCount;
  group.add(walls, roofs, penthouses);
  return {
    group,
    dispose() {
      for (const resource of [walls, roofs, penthouses, box, roofShape, facade, roofMaterial, map])
        resource.dispose();
    },
  };
}

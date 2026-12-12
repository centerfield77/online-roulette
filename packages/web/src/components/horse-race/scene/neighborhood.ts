import * as THREE from "three";
import { boundaryHouses } from "./courseBoundary";

// Distant housing belts around the course. A repeating bay includes recessed glazing,
// balcony rails and weathered render. Roofs and penthouses give the skyline depth.
function createFacade() {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  const wall = ctx.createLinearGradient(0, 0, 0, 128);
  wall.addColorStop(0, "#655e59");
  wall.addColorStop(0.19, "#b8b2a8");
  wall.addColorStop(0.87, "#d6cebe");
  wall.addColorStop(1, "#938f80");
  ctx.fillStyle = wall;
  ctx.fillRect(0, 0, 256, 128);
  for (let bay = 0; bay < 4; bay++) {
    const left = bay * 64;
    const inset = [5, 11, 9, 14][bay];
    ctx.fillStyle = "#655e56";
    ctx.fillRect(left + inset - 2, 12, 68 - 2*inset, 86);
    const glass = ctx.createLinearGradient(0, 16, 0, 92);
    glass.addColorStop(0, "#343b40");
    glass.addColorStop(0.29, "#899798");
    glass.addColorStop(0.68, "#465556");
    glass.addColorStop(1, "#24303a");
    ctx.fillStyle = glass;
    ctx.fillRect(left + inset, 16, 64 - 2*inset, 80);
    ctx.fillStyle = ["#948872", "#787f80", "#474a41", "#aea793"][bay];
    ctx.fillRect(left + inset + 1, 19, 6 + bay * 3, 69);
    ctx.fillStyle = "#b9bab1";
    ctx.fillRect(left + 33, 16, 2, 80);
    ctx.fillStyle = "#494f50";
    ctx.fillRect(left, 71, 64, 3);
    for (let k = 3; k < 64; k += 7) ctx.fillRect(left + k, 73, 2, 29);
    ctx.fillStyle = bay === 3 ? "#bbb5aa" : "#8f9590";
    ctx.fillRect(left, 87, 64, 20);
    ctx.fillStyle = "#dfded1";
    ctx.fillRect(left, 106, 64, 6);
    ctx.fillStyle = "#595952";
    ctx.fillRect(left, 112, 64, 9);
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
      float width = abs(normal.z) > 0.5 ? size.x : size.z;
      // Always end at a full storey and vary the spacing of the balconies.
      float block = fract(instanceMatrix[3].x * 0.7253 + instanceMatrix[3].z * 0.4124);
      vMapUv *= vec2(floor(width / (2.36 + block) + 0.5) * 0.25, floor(size.y / 3.0 + 0.5));
      vMapUv.x += floor(block * 4.0) * 0.25;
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
  const penthouses = new THREE.InstancedMesh(box, roofMaterial, 3 * distantCount + 12 * plots.length);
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
      new THREE.Color().setHSL(0.085 + random() * 0.047, 0.04 + random() * 0.09, 0.48 + random() * 0.45),
    );
    if (apartment) {
      const yaw = transform.rotation.y;
      transform.position.set(x + Math.cos(yaw)*width*0.18, height + 1.1, z - Math.sin(yaw)*width*0.18);
      transform.scale.set(width * 0.26, 2.2, depth * 0.38);
      transform.updateMatrix();
      penthouses.setMatrixAt(penthouseCount, transform.matrix);
      penthouses.setColorAt(penthouseCount++, new THREE.Color("#a4a39c"));
      for (const [dy, color] of [[-0.61, "#535755"], [-0.12, "#d6d4c7"]] as const) {
        transform.position.set(x, height + dy, z);
        transform.scale.set(width + 0.68, 0.47, depth + 0.71);
        transform.updateMatrix();
        penthouses.setMatrixAt(penthouseCount, transform.matrix);
        penthouses.setColorAt(penthouseCount++, new THREE.Color(color));
      }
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
    const paint = new THREE.Color("#e7e0ce").lerp(new THREE.Color("#9b9e9d"), random());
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
    block(0, 0.18, 0, width + 0.22, 1.14, depth + 0.29, shadeColor);
    block(0, 1.11, face + 0.51, width * 0.91, 1.92, 0.51, paint);
    block(0, 2.11, face + 0.51, width * 0.94, 0.13, 0.6, shadeColor);
    block(0, height - 0.51, 0, width + 0.03, 0.39, depth + 0.04, shadeColor);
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

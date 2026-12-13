import * as THREE from "three";
import { createCourseHousing } from "./courseHousing";

// Distant housing belts around the course. A repeating bay includes recessed glazing,
// balcony rails and weathered render. Roofs and penthouses give the skyline depth.
function createFacade() {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext("2d")!;
  const wall = ctx.createLinearGradient(0, 0, 0, 128);
  wall.addColorStop(0, "#655e59");
  wall.addColorStop(0.19, "#b8b2a8");
  wall.addColorStop(0.87, "#d6cebe");
  wall.addColorStop(1, "#938f80");
  // Keep the columns aligned but vary curtains, blinds and balcony
  // shadows between flats, even when the lens can't resolve the railings.
  for (let bay = 0; bay < 16; bay++) {
    const column = bay % 4, left = column * 64;
    ctx.setTransform(1, 0, 0, 1, 0, Math.floor(bay / 4) * 128);
    ctx.fillStyle = wall;
    ctx.fillRect(left, 0, 64, 128);
    const inset = [5, 11, 9, 14][column];
    ctx.fillStyle = "#655e56";
    ctx.fillRect(left + inset - 2, 12, 68 - 2*inset, 86);
    const glass = ctx.createLinearGradient(0, 16, 0, 92);
    glass.addColorStop(0, "#343b40");
    glass.addColorStop(0.29, "#899798");
    glass.addColorStop(0.68, "#465556");
    glass.addColorStop(1, "#24303a");
    ctx.fillStyle = glass;
    ctx.fillRect(left + inset, 16, 64 - 2*inset, 80);
    const drawn = ((bay * 7) % 11) / 11;
    ctx.fillStyle = ["#c4baab", "#64676b", "#68645a", "#a19e8b", "#ddd4c4"][bay % 5];
    ctx.fillRect(left + inset + 1, 19, (62 - 2*inset) * drawn, 69);
    if (bay % 5 === 1) {
      ctx.fillStyle = "#818383";
      ctx.fillRect(left + inset, 16, 64 - 2*inset, 34 + bay * 2);
    }
    ctx.fillStyle = "#b9bab1";
    ctx.fillRect(left + 33, 16, 2, 80);
    ctx.fillStyle = "#494f50";
    ctx.fillRect(left, 71, 64, 3);
    for (let k = 3; k < 64; k += 7) ctx.fillRect(left + k, 73, 2, 29);
    ctx.fillStyle = column === 3 ? "#bbb5aa" : "#8f9590";
    ctx.fillRect(left, 87, 64, 20);
    ctx.fillStyle = "#dfded1";
    ctx.fillRect(left, 106, 64, 6);
    ctx.fillStyle = "#595952";
    ctx.fillRect(left, 112, 64, 9);
    ctx.fillStyle = "#181c2292";
    ctx.fillRect(left, 0, 64, 31);
    ctx.fillRect(left, 31, 8, 75);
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
      vMapUv *= floor(vec2(width / (2.36 + block), size.y / 3.0) + 0.5) * 0.25;
      vMapUv += floor(vec2(block, fract(block * 9.3)) * 4.0) * 0.25;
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
  const housing = createCourseHousing();
  const walls = new THREE.InstancedMesh(box, facade, distantCount);
  const roofs = new THREE.InstancedMesh(roofShape, roofMaterial, distantCount);
  // Three rooftop pieces plus at most six projecting floor slabs.
  const penthouses = new THREE.InstancedMesh(box, roofMaterial, 9 * distantCount);
  const transform = new THREE.Object3D();
  const roofColors = ["#585e60", "#666f72", "#7c716b", "#626865", "#6c7782"];
  const slab = new THREE.Color("#9e9f97");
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
      for (let level = 3; level < height; level += 3) {
        transform.position.set(x, level - 0.12, z);
        transform.scale.set(width + 0.28, 0.25, depth + 1.08);
        transform.updateMatrix();
        penthouses.setMatrixAt(penthouseCount, transform.matrix);
        penthouses.setColorAt(penthouseCount++, slab);
      }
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
  roofs.count = roofCount;
  penthouses.count = penthouseCount;
  group.add(walls, roofs, penthouses, housing.mesh);
  return {
    group,
    dispose() {
      housing.dispose();
      for (const resource of [walls, roofs, penthouses, box, roofShape, facade, roofMaterial, map])
        resource.dispose();
    },
  };
}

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

interface Block {
  x: number; z: number; radius: number; yaw: number;
  width: number; depth: number; height: number; floors: number;
  style: number; side: number; finish: number; roof: number; pitch: number;
}

// Keep the four streets beyond the tree line, but stagger the two rows.
// Leave clearance for the projecting balcony and the stairwell, including
// on the corners where the streets meet at right angles.
export function distantBlocks() {
  let seed = 1972;
  const random = () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296);
  const plots: Block[] = [];
  for (let i = 0; i < 216; i++) {
    const face = i % 4;
    const row = Math.floor(i / 108);
    const along = ((Math.floor(i / 4) % 27) + random() * 0.85 + row * 0.36 - 0.22) / 27;
    const setback = row * 64 + random() * 38;
    const x = face < 2 ? -360 + along * 1010 : face === 2 ? -320 - setback : 618 + setback;
    const z = face < 2 ? (face === 0 ? 576 + setback : -248 - setback) : -185 + along * 754;
    const apartment = random() < 0.34;
    const levels = apartment ? 3 + Math.floor(random() * 5) : 2;
    const width = apartment ? 16 + random() * 19 : 7 + random() * 6;
    const depth = apartment ? 9 + random() * 6 : 7 + random() * 4;
    const yaw = (face >= 2 ? Math.PI * 0.5 : 0) + (random() - 0.5) * 0.44;
    const style = Math.floor(random() * 4);
    const side = random() < 0.5 ? -1 : 1;
    const finish = random();
    const pitch = apartment ? 0 : 1.9 + random();
    const roof = apartment ? 0 : Math.floor(random() * 5);
    const floors = style === 2 ? Math.min(levels, 5) : levels;
    const height = floors * (2.84 + finish * 0.32);
    const radius = Math.hypot(width + 1.4, depth + 2.8) / 2;
    for (const delta of [0, 9, -9, 18, -18]) {
      const u = face < 2 ? x + delta : x, v = face < 2 ? z : z + delta;
      if (plots.some(p => Math.hypot(p.x - u, p.z - v) < p.radius + radius + 1.4)) continue;
      plots.push({ x: u, z: v, radius, yaw, width, depth, height, floors, style, side, finish, pitch, roof });
      break;
    }
  }
  return plots;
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
  const plots = distantBlocks();
  const housing = createCourseHousing();
  const flats = plots.filter(p => p.floors > 2).length;
  const walls = new THREE.InstancedMesh(box, facade, plots.length + flats);
  const roofs = new THREE.InstancedMesh(roofShape, roofMaterial, plots.length - flats);
  // At most six balcony slabs, two parapets and three stairwell / lift pieces.
  const penthouses = new THREE.InstancedMesh(box, roofMaterial, 11 * flats);
  const transform = new THREE.Object3D();
  const roofColors = ["#585e60", "#666f72", "#7c716b", "#626865", "#6c7782"];
  const cladding = ["#e2d6c4", "#e2e2dc", "#bcb4a4", "#ba8972"];
  const parapets = ["#d6c9af", "#737e80", "#efe9d7", "#986f5d"];
  let roofCount = 0;
  let wallCount = 0;
  let penthouseCount = 0;
  for (const { x, z, yaw, height, floors, width, depth, style, side, finish, pitch, roof } of plots) {
    const cos = Math.cos(yaw), sin = Math.sin(yaw);
    transform.rotation.y = yaw;
    const part = (u: number, y: number, w: number, h: number, d: number) => {
      transform.position.set(x + cos * u, y, z - sin * u);
      transform.scale.set(w, h, d);
      transform.updateMatrix();
      return transform.matrix;
    };
    const paint = new THREE.Color(cladding[style]).multiplyScalar(0.74 + 0.47 * finish);
    const body = (u: number, y: number, w: number, h: number, d: number) => {
      walls.setMatrixAt(wallCount, part(u, y + h / 2, w, h, d));
      walls.setColorAt(wallCount++, paint);
    };
    if (floors === 2) {
      body(0, 0, width, height, depth);
      roofs.setMatrixAt(roofCount, part(0, height, width + 0.8, pitch, depth + 1.0));
      roofs.setColorAt(roofCount++, new THREE.Color(roofColors[roof]));
      continue;
    }

    // The top one or two levels can step back to leave an open terrace.
    // End the slab at the corresponding wall, including the exposed deck.
    const storey = height / floors;
    const step = style === 3 ? 2 : style === 0 ? 1 : 0;
    const base = floors - step;
    const cut = step ? width * (0.18 + 0.26 * finish) : 0;
    const shift = side * cut / 2;
    const upperWidth = width - cut, upperDepth = depth - step * 0.68;
    body(0, 0, width, base * storey, depth);
    if (step) body(shift, base * storey, upperWidth, step * storey, upperDepth);
    const trim = new THREE.Color(parapets[style]);
    const slab = trim.clone().lerp(paint, 0.32);
    const detail = (u: number, y: number, w: number, h: number, d: number, color: THREE.Color) => {
      penthouses.setMatrixAt(penthouseCount, part(u, y, w, h, d));
      penthouses.setColorAt(penthouseCount++, color);
    };
    for (let i = 1; i < floors; i++) {
      const top = i > base;
      detail(top ? shift : 0, i * storey - 0.12, (top ? upperWidth : width) + 0.28,
        step && i === base ? 0.53 : 0.25, (top ? upperDepth : depth) + 1.08, slab);
    }
    detail(shift, height - 0.53, upperWidth + 0.36, 0.42, upperDepth + 0.43, new THREE.Color("#535755"));
    detail(shift, height - 0.07, upperWidth + 0.68, 0.53, upperDepth + 0.71, trim);

    // Recessed lift rooms alternate with projecting stairwells and plain
    // rooflines. The landing windows run down both long elevations.
    if (style === 1 || style === 3) {
      const tower = side * width * (step ? 0.18 : floors > 5 ? 0.32 : -0.25);
      const top = height + (style === 1 && floors > 5 ? 2.7 : 0.83);
      const span = 3.4 + 1.4 * finish;
      detail(tower, top / 2, span, top, depth + 1.82, slab);
      detail(tower + side * 0.52, top / 2, 1.16, top - 1.75, depth + 1.96, new THREE.Color("#4c5558"));
      detail(tower, top, span + 0.34, 0.34, depth + 2.1, trim);
    } else if (style === 0) {
      detail(shift, height + 1.22, 4.2, 2.1, depth * 0.52, paint);
    }
  }
  walls.count = wallCount;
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

import * as THREE from "three";
import { NAKAYAMA_OUTER, type CoursePath } from "../../../utils/trackPath";
import type { TrackSurface } from "../../../utils/raceCourse";
import { createFurlongNumberAtlas, type FurlongFace } from "./courseSignTextures";

/** The outer course first has its own measurements at the eight pole.
 * The last 600 metres are shared. The dirt chute is blue even over turf. */
export function furlongLayout(path: CoursePath, surface: TrackSurface, distance: number) {
  const markers: { remaining: number; face: FurlongFace }[] = [];
  for (let remaining = 200; remaining <= distance && remaining < path.circumference; remaining += 200) {
    const outer = path.circumference === NAKAYAMA_OUTER.circumference && remaining > 600;
    markers.push({ remaining, face: surface === "dirt" ? "dirt" : outer ? "outer" : "turf" });
  }
  return markers;
}

const cream = new THREE.Color("#faf9f6");
const red = new THREE.Color("#bd1730");
const blue = new THREE.Color("#158ac6");
const green = new THREE.Color("#356a51");
const zinc = new THREE.Color("#8d8e80");
const foot = new THREE.Color("#485745");
const white = new THREE.Color(1, 1, 1);
const boardHeight = 3.66, boardRadius = 0.565;
type Cell = ReturnType<ReturnType<typeof createFurlongNumberAtlas>["cellUv"]>;

/** One indexed mesh per station. The two signs face opposite directions
 * but read left to right from either side of the track. */
export function furlongGeometry(face: FurlongFace, cell: Cell) {
  const positions: number[] = [], colors: number[] = [], uv: number[] = [], indices: number[] = [];
  const stripe = face === "dirt" ? blue : red;
  const vertex = (x: number, y: number, z: number, color: THREE.Color, light = 1, u = 0.99, v = 0.01) => {
    positions.push(x, y, z);
    colors.push(color.r * light, color.g * light, color.b * light);
    uv.push(u, v);
  };
  // Profiles are turned around the pole or the axis of the sign. Duplicate
  // the stripe boundaries to avoid red bleeding across the white paint.
  function profile(points: [number, number, THREE.Color, number?][], sides: number, disc = false) {
    const start = positions.length / 3;
    for (let row = 0; row < points.length; row++) {
      const [h, r, paint, dim] = points[row];
      for (let i = 0; i < sides; i++) {
        const a = i * Math.PI * 2 / sides, x = r * Math.cos(a), b = r * Math.sin(a);
        if (disc) vertex(x, boardHeight + b, h, paint, dim);
        else vertex(x, h, -b, paint, dim);
        if (row > 0) {
          const p = start + row * sides + i, q = start + row * sides + (i + 1) % sides;
          indices.push(p - sides, q - sides, p, p, q - sides, q);
        }
      }
    }
  }
  // White pedestal over a dark green receiver. The lower sleeve sinks
  // below the verge even on the crossfall at the fourth bend.
  profile([[-0.24, 0.238, foot], [0.036, 0.235, green, 0.54], [0.077, 0.218, green],
    [0.084, 0.169, green], [0.096, 0.164, cream, 0.69], [0.37, 0.164, cream],
    [0.38, 0.149, cream], [0.384, 0.131, zinc]], 20);
  const band = (h: number) => profile([
    [h - 0.027, 0.131, foot], [h - 0.023, 0.141, green, 0.46],
    [h + 0.013, 0.141, green], [h + 0.022, 0.138, zinc], [h + 0.023, 0.129, green],
  ], 20);
  const rise = boardHeight - boardRadius;
  for (let i = 0; i < 6; i++) {
    const low = 0.377 + (rise - 0.377) * i / 6;
    const high = 0.377 + (rise - 0.377) * (i + 1) / 6;
    const paint = i % 2 ? stripe : cream;
    profile([[low, 0.131, paint, i ? 1 : 0.67], [high, 0.131, paint, i === 5 ? 0.62 : 1]], 20);
  }
  band(0.401);
  band(1.91);
  band(rise - 0.013);
  const rim = face === "outer" ? stripe : cream;
  profile([[-0.089, 0.549, rim, 0.66], [-0.087, 0.557, rim], [-0.080, boardRadius, rim],
    [-0.057, boardRadius, rim], [-0.045, 0.558, rim, 0.50], [0.045, 0.558, rim, 0.50],
    [0.057, boardRadius, rim], [0.080, boardRadius, rim], [0.087, 0.557, rim], [0.089, 0.549, rim, 0.66]], 56, true);
  for (const side of [-1, 1]) {
    const start = positions.length / 3;
    for (let i = 0; i < 56; i++) {
      const a = side * i * Math.PI / 28;
      const x = Math.cos(a), y = Math.sin(a);
      vertex(x * 0.549, boardHeight + y * 0.549, side * 0.089, white, 1,
        cell.offset.x + (0.5 + side * 0.47 * x) * cell.repeat.x,
        cell.offset.y + (0.5 + 0.47 * y) * cell.repeat.y);
      if (i > 1) indices.push(start, start + i - 1, start + i);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export class FurlongPoles {
  private readonly atlas = createFurlongNumberAtlas();
  private readonly paint = new THREE.MeshStandardMaterial({
    map: this.atlas.texture, vertexColors: true, roughness: 0.54, metalness: 0.035,
  });
  private readonly geometries = new Map<string, THREE.BufferGeometry>();

  pole(remaining: number, face: FurlongFace) {
    const key = face + remaining;
    let geometry = this.geometries.get(key);
    if (!geometry) {
      geometry = furlongGeometry(face, this.atlas.cellUv(remaining, face));
      this.geometries.set(key, geometry);
    }
    const pole = new THREE.Mesh(geometry, this.paint);
    pole.name = "Furlong " + key;
    pole.receiveShadow = pole.castShadow = true;
    return pole;
  }

  dispose() {
    this.atlas.dispose();
    this.paint.dispose();
    for (const geometry of this.geometries.values()) geometry.dispose();
    this.geometries.clear();
  }
}

import * as THREE from "three";

// Small, repeatable, linear-data maps. Avoid the race RNG and a separate
// network fetch. Generate each just once for the lifetime of its material.
const SIZE = 512;

function texture(data: Uint8ClampedArray) {
  const map = new THREE.DataTexture(new Uint8Array(data.buffer), SIZE, SIZE);
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
}

function randomSource() {
  let seed = 8163;
  return () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
}

/** Compression of the grass and breaks through to the roots, left by
 * previous fields. One texel is 31.25 mm. Wrap each impression at the
 * edge of the strip, then let mipmaps integrate the disturbed area. */
export function createTurfWear() {
  const width = 1536, height = 512;
  const data = new Uint8Array(width * height * 2);
  const random = randomSource();
  const press = (x: number, y: number, force: number) => {
    const length = 5.8 + random() * 5.2, radius = 3.1 + random() * 1.9;
    const skew = (random() - 0.5) * 0.36;
    const torn = Math.max(0, force * 1.24 + random() - 1.01);
    for (let i = Math.floor(x - length); i <= x + length; i++) {
      const a = (i - x) / length;
      const centre = y + (i - x) * skew;
      for (let j = Math.floor(centre - radius); j <= centre + radius; j++) {
        const b = (j - centre) / radius;
        const core = 1 - a * a - b * b;
        if (core <= 0) continue;
        const k = 2 * (((j + height) % height) * width + (i + width) % width);
        // The toe tears a shorter, rough-edged hole in the flattened mat.
        const root = Math.max(0, 1 - 2.6 * (a - 0.17) ** 2 - 2.1 * b * b + (random() - 0.5) * 0.56);
        data[k] = Math.max(data[k], 255 * core * force);
        data[k + 1] = Math.max(data[k + 1], Math.min(255, 310 * root * torn));
      }
    }
  };
  // Offset successive pairs of prints to either side of a drifting
  // centreline. Vary stride and load independently for each runner.
  for (let runner = 0; runner < 135; runner++) {
    const step = 186 + 44 * random(), start = random() * height;
    const drift = (random() - 0.5) * 0.057, load = 0.40 + 0.60 * random();
    for (let x = random() * step; x < width; x += step) {
      const y = start + x * drift + 2 * Math.sin(x * 0.012 + start);
      for (const [offset, side] of [[0, 1], [0.19, -1], [0.33, 1], [0.57, -1]]) {
        press(x + step * offset + random() * 8, y + side * (3 + 5 * random()), load * (0.52 + 0.48 * random()));
      }
    }
  }
  const map = new THREE.DataTexture(data, width, height, THREE.RGFormat);
  map.generateMipmaps = true;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
}

/** Eight tufts, each with independent stems, bent tips and translucent
 * midribs. RGB stores light, straw content and the curl of the leaf,
 * premultiplied by coverage to preserve colour in the smaller mip levels. */
export function createBladeAtlas() {
  const data = new Uint8ClampedArray(SIZE * SIZE * 4);
  const random = randomSource();
  const width = SIZE / 2, height = SIZE / 4;
  for (let tuft = 0; tuft < 8; tuft++) {
    const start = (tuft % 2) * width + (tuft >> 1) * height * SIZE;
    const set = (random() - 0.5) * 0.19;
    for (let blade = 0; blade < 46; blade++) {
      const x0 = (0.09 + random() * 0.82) * width;
      const length = (0.35 + random() * 0.62) * height;
      const spread = (random() - 0.5) * 0.58;
      const bow = (random() - 0.5) * length * 0.22;
      const curve = (set + random() * 0.54 - 0.27) * length;
      // Fine young tips lean out of the shorter cut blades. Blunt stems
      // have a wider, straw-coloured cut edge above the darker leaf base.
      const halfWidth = 1.06 + random() * 2.4;
      const cut = random() ** 2 * 0.69;
      const light = 89 + random() * 109;
      const straw = 224 * random() ** 7;
      for (let y = 3; y < length; y++) {
        const t = y / length;
        const center = x0 + y * spread + curve * t * t + bow * (4 * t * (1 - t));
        const r = halfWidth * (1 - (0.96 - cut) * t * t);
        for (let x = Math.max(4, Math.floor(center - r)); x <= Math.min(width - 5, center + r); x++) {
          const a = Math.min(1, r - Math.abs(x - center) + 0.5, length - y + (x - center) * cut);
          if (a <= 0) continue;
          const i = 4 * (start + y * SIZE + x);
          const ridge = (x - center) / r;
          const vein = Math.max(0, 1 - 5 * Math.abs(ridge));
          const tip = cut * Math.max(0, 1 - 32 * (1 - t));
          const reflected = light + 44 * vein + 45 * ridge + 39 * (t - 0.5) + 80 * tip;
          data[i] = data[i] * (1 - a) + a * reflected;
          data[i + 1] = data[i + 1] * (1 - a) + a * (straw + 188 * tip);
          data[i + 2] = data[i + 2] * (1 - a) + a * (128 + 88 * ridge + 63 * spread);
          data[i + 3] = data[i + 3] * (1 - a) + a * 255;
        }
      }
    }
  }
  return texture(data);
}

/** A bed of sand with grains of different sizes, including damp aggregates.
 * Encode the world X/Z slopes before mipmapping. Slopes averaged across a
 * pixel are more stable than differentiating aliased grain heights on screen. */
export function createSandRelief() {
  const data = new Uint8ClampedArray(SIZE * SIZE * 4);
  const heights = new Float32Array(SIZE * SIZE);
  const random = randomSource();
  const at = (x: number, y: number) => (x & (SIZE - 1)) + (y & (SIZE - 1)) * SIZE;
  for (let i = 0; i < heights.length; i++) {
    heights[i] = random() * 0.28;
    data[i * 4 + 3] = 92 + 72 * random();
  }
  for (let i = 0; i < 30000; i++) {
    const x0 = random() * SIZE, y0 = random() * SIZE;
    // A few centimetre-scale clumps survive the harrow. Their broken
    // crust and darker fines remain visible between the finer grains.
    const clump = i < 260;
    const rx = clump ? 5 + random() * 6 : 0.86 + 4.9 * random() ** 5;
    const ry = rx * (0.44 + random() * 0.79);
    const shade = clump ? 53 + random() * 89 : 63 + random() * 138;
    const h = clump ? 1.6 + random() * 0.9 : 0.34 + 0.36 * rx;
    for (let y = Math.ceil(y0 - ry); y <= y0 + ry; y++) {
      for (let x = Math.ceil(x0 - rx); x <= x0 + rx; x++) {
        const idx = at(x, y);
        const crust = clump ? (random() - 0.5) * 0.49 : 0;
        const rise = h * (1 + crust - ((x - x0) / rx) ** 2 - ((y - y0) / ry) ** 2);
        if (rise <= heights[idx]) continue;
        heights[idx] = rise * (0.85 + 0.19 * random());
        data[idx * 4 + 3] = shade;
      }
    }
  }
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const i = at(x, y);
      data[i * 4] = 128 + 87 * (heights[at(x - 1, y)] - heights[at(x + 1, y)]);
      data[i * 4 + 1] = 128 + 87 * (heights[at(x, y - 1)] - heights[at(x, y + 1)]);
      data[i * 4 + 2] = heights[i] * 96;
    }
  }
  const map = texture(data);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 4;
  return map;
}

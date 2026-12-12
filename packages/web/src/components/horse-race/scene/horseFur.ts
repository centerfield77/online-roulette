import * as THREE from "three";

// One periodic, linear-light tile for the entire field. R is the height
// of overlapping guard hairs. G is the change in pigment as lighter tips
// pass over the darker coat. Both average to neutral grey in distant shots.
function shortHair() {
  const size = 256;
  const tile = new Float32Array(size * size * 2);
  let seed = 302423;
  const rand = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < 16000; i++) {
    const x = Math.floor(rand() * size), y = rand() * size;
    const length = 7 + Math.floor(15 * rand());
    const curl = (rand() - 0.5) * 1.7, drift = (rand() - 0.5) * 2.5;
    const pigment = rand() - 0.56;
    for (let j = 0; j <= length; j++) {
      const t = j / length;
      const v = y + drift * t + 4 * curl * t * (1 - t);
      const row = Math.floor(v), fract = v - row;
      const thick = t * (1 - t);
      const at = 2 * (((row + size) % size) * size + (x + j) % size);
      const below = (at + size * 2) % tile.length;
      const shade = pigment + t * 0.12;
      tile[at] += (1 - fract) * thick;
      tile[below] += fract * thick;
      tile[at + 1] += (1 - fract) * thick * shade;
      tile[below + 1] += fract * thick * shade;
    }
  }
  const data = new Uint8ClampedArray(tile.length);
  for (let i = 0; i < tile.length; i += 2) {
    data[i] = 128 + (tile[i] - 0.56) * 140;
    data[i + 1] = 128 + tile[i + 1] * 530;
  }
  const texture = new THREE.DataTexture(new Uint8Array(data.buffer), size, size, THREE.RGFormat);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

let texture: THREE.DataTexture | undefined;
let users = 0;
export function acquireHorseFur() {
  texture ??= shortHair();
  users++;
  return {
    texture,
    dispose() {
      if (--users === 0) {
        texture?.dispose();
        texture = undefined;
      }
    },
  };
}

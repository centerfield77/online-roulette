import * as THREE from "three";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { takeNode } from "../models";
import { createCourseUniforms } from "../surfaceCommon";
import { VISION_CENTER_Y, VISION_HEIGHT, VISION_WIDTH } from "../visionDimensions";
import { createVisionStructure } from "../visionStructure";

jest.mock("../models", () => ({ takeNode: jest.fn() }));

it("preserves the height of the inspection rail and drops its deck and brackets with the opening", () => {
  // Samples from the original glTF – the outer trim sits just behind the handrail returns.
  const geometry = new THREE.BufferGeometry();
  const points = new THREE.Float32BufferAttribute([
    0, 3.85, 1.1, 0, 4.815, 1.1, 0, 4.815, 0.25,
    0, 3.64, -0.33, 0, 3.64, 1.19, 0, 3.86, 0.23,
  ], 3);
  geometry.setAttribute("position", points);
  jest.mocked(takeNode).mockReturnValue({
    origin: new THREE.Vector3(),
    parts: [{ geometry, materialName: "SteelGrey", color: new THREE.Color() }],
  });
  const structure = createVisionStructure({} as GLTF, createCourseUniforms(new THREE.Vector3(0, 1, 0)));
  try {
    const sill = VISION_CENTER_Y - VISION_HEIGHT / 2;
    expect(points.getY(1) - points.getY(0)).toBeCloseTo(0.965, 5);
    expect(points.getY(1)).toBeCloseTo(points.getY(2), 5);
    expect(points.getY(1)).toBeLessThan(sill - 0.15);
    expect(points.getY(3)).toBeCloseTo(points.getY(4), 5);
    expect(points.getY(3)).toBeCloseTo(points.getY(0) - 0.21, 5);
    expect(points.getY(5)).toBeGreaterThan(sill - 0.55);
  } finally {
    structure.dispose();
  }
});

it("keeps the entire display clear and batches the maintenance structure in one draw", () => {
  const uniforms = createCourseUniforms(new THREE.Vector3(0, 1, 0));
  // turf_vision.py の灯体と同じ高さ。枠の縮尺変更で雨樋に埋まらないことも確認する。
  const lamp = new THREE.BoxGeometry(0.21, 0.22, 0.21).translate(18.5, 20.55, -0.15);
  jest.mocked(takeNode).mockReturnValue({
    origin: new THREE.Vector3(),
    parts: [{ geometry: lamp, materialName: "Lamp", color: new THREE.Color() }],
  });
  const structure = createVisionStructure({} as GLTF, uniforms);
  try {
    const batches = structure.group.children.filter((o) => o instanceof THREE.InstancedMesh);
    expect(batches).toHaveLength(1);
    const hardware = batches[0];
    expect(hardware.castShadow).toBe(true);
    expect(hardware.receiveShadow).toBe(true);
    const matrix = new THREE.Matrix4();
    const unit = new THREE.Box3().setFromBufferAttribute(hardware.geometry.attributes.position);
    // 発光面の左右と上下は金物に接している。境界での浮動小数点誤差のみ許容する。
    const screen = new THREE.Box3(
      new THREE.Vector3(-VISION_WIDTH / 2, VISION_CENTER_Y - VISION_HEIGHT / 2, 0),
      new THREE.Vector3(VISION_WIDTH / 2, VISION_CENTER_Y + VISION_HEIGHT / 2, 2)
    ).expandByScalar(-0.0001);
    const covered = [];
    let gutterTop = 0;
    for (let i = 0; i < hardware.count; i++) {
      hardware.getMatrixAt(i, matrix);
      const bounds = unit.clone().applyMatrix4(matrix);
      if (bounds.intersectsBox(screen)) covered.push(i);
      if (bounds.min.z >= 0 && bounds.max.x - bounds.min.x > VISION_WIDTH) {
        gutterTop = Math.max(gutterTop, bounds.max.y);
      }
    }
    expect(covered).toEqual([]);
    expect(gutterTop).toBeGreaterThan(screen.max.y);
    expect(lamp.boundingBox!.max.y - gutterTop).toBeGreaterThan(0.15);
    hardware.computeBoundingBox();
    expect(hardware.boundingBox!.min.y).toBeLessThanOrEqual(0);
    expect(hardware.boundingBox!.max.y).toBeGreaterThan(screen.max.y + 1.5);
  } finally {
    structure.dispose();
  }
});

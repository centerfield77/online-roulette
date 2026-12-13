import * as THREE from "three";
import { createCourseWoods } from "../courseWoods";
import { createCourseUniforms } from "../surfaceCommon";

// One isolated crown and one low shrub. No neighbouring canopy can
// account for an exposure difference between the sides of this tree.
jest.mock("../infieldLayout", () => ({
  racePlantings: () => [{ x: 0, z: 0, height: 12 }, { x: 15, z: 0, height: 2, shrub: true }],
}));

it.each([true, false])("shades the far side of each fork without moving the branches (detailed=%s)", detailed => {
  const map = new THREE.Texture();
  const make = (sunX: number) => createCourseWoods(map,
    createCourseUniforms(new THREE.Vector3(sunX, 1, 0)), detailed, () => 0);
  const east = make(1), west = make(-1);
  try {
    const forks = detailed ? 3 : 2;
    expect(east.group.children).toHaveLength(2);
    const [wood, leaves] = east.group.children as THREE.InstancedMesh[];
    const reversed = west.group.children[1] as THREE.InstancedMesh;
    expect(wood.count).toBe(2 + forks);
    expect(leaves.count).toBe(2 + forks);
    expect(leaves.instanceMatrix.array).toEqual(reversed.instanceMatrix.array);
    const growth = leaves.geometry.getAttribute("spray");
    const light = leaves.geometry.getAttribute("canopySun");
    const reverseLight = reversed.geometry.getAttribute("canopySun");
    let contrast = 0;
    for (let i = 1; i <= forks; i++) {
      const branchX = leaves.instanceMatrix.array[i * 16 + 12];
      const change = light.getX(i) - reverseLight.getX(i);
      expect(change * branchX).toBeGreaterThanOrEqual(0);
      expect(light.getY(i)).toBeGreaterThanOrEqual(light.getX(i));
      expect(growth.getY(i)).toBeGreaterThan(0);
      contrast = Math.max(contrast, Math.abs(change));
    }
    expect(contrast).toBeGreaterThan(0.3);
    expect(growth.getY(forks + 1)).toBeLessThan(0);
  } finally {
    east.dispose();
    west.dispose();
    map.dispose();
  }
});

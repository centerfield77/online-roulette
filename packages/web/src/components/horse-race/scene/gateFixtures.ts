import * as THREE from "three";
import { axleHeight, axleOffset } from "./gateWheel";

type Point = [number, number, number];
type Mount = (name: string, geometry: THREE.BufferGeometry, x: number, y: number, z: number) => void;
export const NUMBER_PLATE = { forward: 0.135, y: 3.73, width: 0.465, height: 0.62 };

/** Fixed fittings join the same three painted/rubber batches as the GLB.
 * All runs end at a terminal or clamp instead of hanging in the stalls. */
export function gateFixtures(add: Mount) {
  function strip(center: Point, size: Point, material = "GateWhite") {
    add(material, new THREE.BoxGeometry(...size), ...center);
  }
  function hose(center: Point, route: Point[], radius: number) {
    const path = new THREE.CatmullRomCurve3(route.map(p => new THREE.Vector3(...p)));
    add("GateRubber", new THREE.TubeGeometry(path, 10, radius, 5), ...center);
  }
  return {
    numberCase(x: number, z: number, pitch: number) {
      // Recess the backing well behind the enamel. Only the two folded
      // sides meet its face: a flush backing z-fights in the long shot.
      const { forward, y, width, height } = NUMBER_PLATE;
      strip([x + 0.064, y, z], [0.074, height + 0.012, width + 0.015], "GateGreen");
      strip([x + forward - 0.030, y, z], [0.014, height + 0.013, width + 0.028], "GateRubber");
      const top = y + height / 2;
      strip([x + 0.125, top + 0.026, z], [0.25, 0.044, 0.556], "GateGreen");
      strip([x + 0.247, top + 0.009, z], [0.017, 0.052, 0.56]);
      strip([x + 0.114, y - height / 2 - 0.012, z], [0.071, 0.022, 0.515]);
      for (const side of [-1, 1]) {
        strip([x + 0.124, y, z + side * 0.239], [0.044, height, 0.019], "GateRubber");
        strip([x + 0.121, y, z + side * 0.252], [0.068, height + 0.009, 0.018]);
        strip([x + 0.16, top - 0.031, z + side * 0.268], [0.166, 0.07, 0.018], "GateGreen");
        strip([x + 0.05, 4.103, z + side * 0.154], [0.071, 0.13, 0.063]);
      }
      // White galvanized channel and a protected loom inside the truss.
      strip([x + 0.087, 3.608, z], [0.035, 0.073, pitch - 0.09]);
      strip([x + 0.087, 4.204, z], [0.071, 0.052, pitch - 0.022]);
      const span = pitch * 0.5 - 0.265;
      hose([x, 0, z + 0.255], [
        [0.117,3.83,0], [0.135,3.79,0.30*span], [0.124,3.88,0.60*span],
        [0.105,3.989,0.83*span], [0.087,4.016,span],
      ], 0.015);
    },
    lamp(x: number, z: number) {
      // Feed each lamp around the side of the rain hood, clear of the
      // lens and the moving leaves below. The post hides the return.
      hose([x, 0, z], [
        [0.065,3.23,0.10], [0.074,3.26,0.155], [0.066,3.40,0.157],
        [0.047,3.49,0.116], [0.041,3.58,0.044],
      ], 0.013);
      strip([x + 0.085, 3.844, z], [0.048, 0.31, 0.165], "GateGreen");
      strip([x + 0.114, 3.824, z], [0.022, 0.094, 0.118]);
    },
    jack(x: number, edge: number, side: number) {
      const z = edge + side * 0.24;
      strip([x + 0.16, 3.89, z], [0.031, 0.36, 0.22]);
      strip([x + 0.18, 3.902, z], [0.017, 0.296, 0.167], "GateGreen");
      for (const y of [1.09, 1.595, 2.305]) {
        add("GateWhite", new THREE.CylinderGeometry(0.084, 0.084, 0.057, 10), x + 0.128, y, z);
      }
      // Hydraulic hose from the lift cylinder to the lower coupling.
      hose([x, 0, z], [
        [0.13,2.25,side*0.06], [0.15,2.22,side*0.151], [0.15,1.95,side*0.198],
        [0.128,1.37,side*0.181], [0.092,1.005,side*0.108],
      ], 0.023);
      strip([x + 0.126, 1.97, z + side * 0.15], [0.083, 0.053, 0.162]);
      // Six studs are already present on the GLB hub. Seat the nuts on
      // those studs, keeping the disc and axle visible between them.
      const axle = edge + side * axleOffset;
      for (let i = 0; i < 6; i++) {
        const angle = i * Math.PI / 3;
        add("GateWhite", new THREE.CylinderGeometry(0.022, 0.022, 0.026, 6).rotateX(Math.PI / 2),
          x + 0.18 * Math.cos(angle), axleHeight + 0.18 * Math.sin(angle), axle + side * 0.195);
      }
      add("GateRubber", new THREE.CylinderGeometry(0.123, 0.123, 0.032, 16).rotateX(Math.PI / 2),
        x, axleHeight, axle + side * 0.183);
      add("GateWhite", new THREE.CylinderGeometry(0.066, 0.078, 0.025, 12).rotateX(side * Math.PI / 2),
        x, axleHeight, axle + side * 0.249);
    },
    runningBoard(edge: number, side: number) {
      // Outboard sill between the wheels. The rear crew step remains at
      // its surveyed height and the exit side of the gates stays clear.
      const z = edge + side * 0.512;
      strip([0, 0.41, z], [3.17, 0.067, 0.406], "GateGreen");
      strip([0, 0.422, z + side * 0.205], [3.17, 0.073, 0.027]);
      for (let i = 0; i < 4; i++) {
        strip([0, 0.454, z + side * (0.096 * i - 0.144)], [3.15, 0.028, 0.053]);
      }
      for (const x of [-1.4, -0.46, 0.46, 1.4]) {
        strip([x, 0.339, z - side * 0.065], [0.068, 0.075, 0.493], "GateGreen");
      }
    },
  };
}

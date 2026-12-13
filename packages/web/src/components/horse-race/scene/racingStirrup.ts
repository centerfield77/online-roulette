import * as THREE from "three";
import { contour, sweptForm } from "./horseAnatomy";
import { STIRRUP_TREAD } from "./jockeyPose";

// Build in the boot's frame, with the ball of the foot at the origin.
// sweptForm runs in XY. Turn its section so that station X is now
// across the horse and the broad face of the iron points forwards.
type Station = [across: number, up: number, aft: number, thickness: number, width: number];
const bow = (profile: Station[]) => sweptForm(profile, 8).rotateY(-Math.PI / 2);

export function racingStirrup() {
  const branches = bow([
    [-0.058, -0.004, 0, 0.004, 0.015],
    [-0.058, 0.015, 0, 0.004, 0.008],
    [-0.052, 0.052, 0, 0.0035, 0.006],
    [-0.033, 0.086, 0, 0.0036, 0.007],
    [-0.013, 0.096, 0, 0.004, 0.012],
    [0.012, 0.096, 0, 0.004, 0.012],
    [0.033, 0.086, 0, 0.0036, 0.007],
    [0.052, 0.052, 0, 0.0035, 0.006],
    [0.058, 0.015, 0, 0.004, 0.008],
    [0.058, -0.004, 0, 0.004, 0.015],
  ]);
  const eye = sweptForm([
    [-0.009, 0.096, 0, 0.003, 0.004],
    [-0.016, 0.101, 0, 0.003, 0.004],
    [-0.016, 0.110, 0, 0.003, 0.004],
    [-0.010, 0.112, 0, 0.003, 0.004],
    [0.010, 0.112, 0, 0.003, 0.004],
    [0.016, 0.110, 0, 0.003, 0.004],
    [0.016, 0.101, 0, 0.003, 0.004],
    [0.009, 0.096, 0, 0.003, 0.004],
  ], 6);

  // Fold the leather through the eye. The cut edge and the return
  // remain visible from either side, including under the rider's leg.
  const strap = bow([
    [-0.207, 0.164, 0.108, 0.003, 0.014],
    [-0.148, 0.162, 0.080, 0.003, 0.014],
    [-0.064, 0.140, 0.032, 0.003, 0.014],
    [-0.014, 0.111, 0.004, 0.002, 0.012],
    [0, 0.1045, 0, 0.002, 0.012],
    [0.007, 0.109, 0, 0.002, 0.012],
    [0.005, 0.117, 0, 0.002, 0.012],
    [-0.007, 0.121, 0.004, 0.002, 0.012],
    [-0.044, 0.137, 0.024, 0.0025, 0.013],
  ]);
  // The leather shader uses distance along the strap and signed width.
  const uv = strap.getAttribute("uv");
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, 5 + 0.3 * (1 - uv.getY(i)), Math.sin(2 * Math.PI * uv.getX(i)));
  }
  const tread = contour([
    [-0.022, -0.002, -0.006, 0.052], [-0.019, 0, -0.009, 0.060],
    [-0.015, 0, -0.009, 0.062], [0.015, 0, -0.009, 0.062],
    [0.019, 0, -0.009, 0.060], [0.022, -0.002, -0.006, 0.052],
  ], 16);
  const rotation = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0.035, 0.28, "YXZ"));
  const { x, y, z } = STIRRUP_TREAD;
  for (const part of [branches, eye, tread, strap]) part.applyQuaternion(rotation).translate(x, y, z);
  return { branches, eye, tread, strap };
}

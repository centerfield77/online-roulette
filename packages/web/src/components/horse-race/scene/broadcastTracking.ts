import type { Vector3 } from "three";

// 従来の60fpsでの追従遅れを保つ。ズームはパンより緩やかに追う。
const PAN_SECONDS = 0.040;
const ZOOM_SECONDS = 0.117;

// フレーム内で狙いが等速移動するとして、一次遅れを積分する。
// 終点を固定して lerp すると、描画間隔が長いほど馬に追いつき過ぎる。
function lagSeconds(dt: number, tau: number, blend: number) {
  return tau * blend - dt * (1 - blend);
}

export function panBroadcast(lookAt: Vector3, aim: Vector3, aimVelocity: Vector3, dt: number) {
  if (dt <= 0) return;
  const blend = -Math.expm1(-dt / PAN_SECONDS);
  lookAt.lerp(aim, blend).addScaledVector(aimVelocity, -lagSeconds(dt, PAN_SECONDS, blend));
}

export function zoomBroadcast(current: number, previousTarget: number, target: number, dt: number) {
  if (dt <= 0) return current;
  const blend = -Math.expm1(-dt / ZOOM_SECONDS);
  const velocity = (target - previousTarget) / dt;
  return current + (target - current) * blend - velocity * lagSeconds(dt, ZOOM_SECONDS, blend);
}

import * as THREE from "three";
import { makeCanvas, toSignTexture } from "./courseSignTextures";
import type { VisionInfo } from "./turfVision";

// A removable fascia surrounds the permanent photo-finish mirror on
// G1 days. Artwork is original, using the colours of the meeting.
function colours(title: string) {
  if (/皐月賞|Satsuki Sho/i.test(title)) return ["#c0d77a", "#7daa43", "#347742", "#173c2d"];
  if (/有馬記念|Arima Kinen/i.test(title)) return ["#a82233", "#85192c", "#4a1031", "#fff0bc"];
  if (/ホープフル|Hopeful Stakes/i.test(title)) return ["#158c6c", "#007457", "#0c3e44", "#fff9df"];
  return ["#216496", "#154278", "#0a235a", "#fffcf0"];
}

function surround() {
  // Top of the opening clears the lip of the mirror at 4.16 m.
  const profile = new THREE.Shape();
  profile.moveTo(-1.14, 0.37);
  profile.lineTo(-1.14, 5.18);
  profile.quadraticCurveTo(-1.14, 5.38, -0.94, 5.38);
  profile.lineTo(0.94, 5.38);
  profile.quadraticCurveTo(1.14, 5.38, 1.14, 5.18);
  profile.lineTo(1.14, 0.37);
  profile.lineTo(0.724, 0.37);
  profile.lineTo(0.724, 3.53);
  profile.absarc(0, 3.53, 0.724, 0, Math.PI, false);
  profile.lineTo(-0.724, 0.37);
  profile.closePath();
  const geometry = new THREE.ExtrudeGeometry(profile, {
    depth: 0.32, bevelThickness: 0.025, bevelSize: 0.022, bevelSegments: 3, curveSegments: 32,
  });
  const { position, uv } = geometry.attributes;
  for (let i = 0; i < position.count; i++) {
    uv.setXY(i, 0.5 + position.getX(i) / 2.34, (position.getY(i) - 0.34) / 5.07);
  }
  return geometry;
}

function paint(ctx: CanvasRenderingContext2D, title: string) {
  const [top, centre, low, ink] = colours(title);
  const { width, height } = ctx.canvas;
  const paint = ctx.createLinearGradient(0, 0, 0, height);
  paint.addColorStop(0, top);
  paint.addColorStop(0.36, centre);
  paint.addColorStop(1, low);
  ctx.fillStyle = paint;
  ctx.fillRect(0, 0, width, height);
  ctx.save();
  ctx.translate(width / 2, 382);
  // Graduated foil bands sweep behind the opening and around the sides.
  for (const [radius, thickness, tint] of [
    [520, 195, top], [433, 4, "#f0cd78"], [346, 108, centre],
    [284, 4, "#fff4b3"], [236, 54, low], [178, 15, "#eee1a7"],
  ] as const) {
    ctx.strokeStyle = tint;
    ctx.lineWidth = thickness;
    ctx.beginPath();
    ctx.ellipse(-166, 180, radius, radius * 0.56, -0.63, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
  // Raised edging follows the cutout. The inner lip turns into the
  // recess, catching less skylight than the rolled edge of the face.
  for (const [radius, tint, weight] of [
    [162, "rgba(9,21,37,0.55)", 20], [167, "#e8d9aa", 5], [164, "#998574", 2],
  ] as const) {
    ctx.strokeStyle = tint;
    ctx.lineWidth = weight;
    ctx.beginPath();
    ctx.moveTo(256 - radius, height);
    ctx.lineTo(256 - radius, 409);
    ctx.arc(256, 409, radius, Math.PI, Math.PI * 2);
    ctx.lineTo(256 + radius, height);
    ctx.stroke();
  }
  ctx.fillStyle = ink;
  ctx.textAlign = "center";
  ctx.font = "bold 28px Georgia, serif";
  ctx.fillText("N A K A Y A M A", 256, 59);
  const size = Math.max(47, Math.min(79, 594 / Array.from(title).length));
  ctx.font = `bold ${size}px "Hiragino Sans", "Noto Sans JP", sans-serif`;
  ctx.fillText(title, 256, 119 + 0.37 * size, 416);
  ctx.font = "bold 45px Georgia, serif";
  ctx.fillText("GⅠ", 256, 211);
  const edge = ctx.createLinearGradient(0, 0, width, 0);
  edge.addColorStop(0, "rgba(5, 12, 31, .62)");
  edge.addColorStop(0.06, "rgba(5, 12, 31, .04)");
  edge.addColorStop(0.5, "rgba(255, 254, 250, .03)");
  edge.addColorStop(0.96, "rgba(5, 12, 31, .08)");
  edge.addColorStop(1, "rgba(5, 12, 31, .53)");
  ctx.fillStyle = edge;
  ctx.fillRect(0, 0, width, height);
  for (const x of [28, width - 28]) {
    ctx.fillStyle = "#eed692";
    ctx.fillRect(x - 2, 38, 4, height - 58);
    for (let y = 57; y < height; y += 153) {
      ctx.fillStyle = "#123031";
      ctx.fillRect(x - 5, y, 10, 13);
      ctx.fillStyle = "#efe6c2";
      ctx.fillRect(x - 4, y, 8, 8);
    }
  }
}

export function createEventPost() {
  const { canvas, ctx } = makeCanvas(512, 1104);
  const texture = toSignTexture(canvas);
  const material = new THREE.MeshStandardMaterial({ map: texture, roughness: 0.46, metalness: 0.12 });
  const mesh = new THREE.Mesh(surround(), material);
  mesh.position.z = 0.24;
  mesh.castShadow = mesh.receiveShadow = true;
  // The removable fascia has a real opening on either side of the
  // timing column. Leave the service road and the inner rails visible.
  const backing = new THREE.BoxGeometry(0.346, 3.96, 0.24);
  const recess = new THREE.MeshStandardMaterial({ color: "#427163", metalness: 0.18, roughness: 0.44 });
  const inset = new THREE.Mesh(backing, recess);
  inset.position.set(0, 2.37, -0.22);
  inset.castShadow = inset.receiveShadow = true;
  mesh.add(inset);
  mesh.visible = false;
  let printed: string | undefined;
  function update(info: Pick<VisionInfo, "grade" | "title"> | null) {
    mesh.visible = info?.grade === "G1";
    if (!mesh.visible || !info) return;
    const title = info.title.replace(/\s*\(G1\)$/, "");
    if (title === printed) return;
    paint(ctx, title);
    texture.needsUpdate = true;
    printed = title;
  }
  return {
    mesh, update,
    dispose() {
      backing.dispose();
      recess.dispose();
      mesh.geometry.dispose();
      material.dispose();
      texture.dispose();
    },
  };
}

import * as THREE from "three";

/** Static contact on flat ground. A unit square per instance, no shadow-map passes. */
export function createSceneryShade(count: number, opacity: number) {
  const geometry = new THREE.PlaneGeometry().rotateX(-Math.PI / 2);
  const material = new THREE.MeshBasicMaterial({
    color: "#101d25", opacity, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1,
  });
  material.onBeforeCompile = shader => {
    shader.vertexShader = "varying vec2 vFoot;\n" + shader.vertexShader.replace("#include <begin_vertex>",
      "#include <begin_vertex>\n vFoot = uv * 2.0 - 1.0;");
    shader.fragmentShader = "varying vec2 vFoot;\n" + shader.fragmentShader.replace("#include <color_fragment>",
      "diffuseColor.a *= 1.0 - smoothstep(0.0, 1.0, length(vFoot));");
  };
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  mesh.renderOrder = -1;
  mesh.addEventListener("dispose", () => {
    geometry.dispose();
    material.dispose();
  });
  return mesh;
}

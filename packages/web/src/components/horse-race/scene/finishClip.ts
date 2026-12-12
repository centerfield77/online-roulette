import { BufferTarget, CanvasSource, Mp4OutputFormat, Output } from "mediabunny";
import * as THREE from "three";
import { FullScreenQuad } from "three/examples/jsm/postprocessing/Pass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { exposureSamples, FINISH_CLIP } from "../../../utils/raceResolution";

/** Integrate the four poses in linear light. Apply the output transform
 * only once, after the last sample. Never keep a sequence of raw frames. */
export class ExposurePass extends OutputPass {
  sample = 0;
  private readonly target = new THREE.WebGLRenderTarget(FINISH_CLIP.width, FINISH_CLIP.height, {
    type: THREE.HalfFloatType, depthBuffer: false,
  });
  private readonly blend = new THREE.ShaderMaterial({
    uniforms: { image: { value: null }, weight: { value: 1 / FINISH_CLIP.samples } },
    vertexShader: 'varying vec2 v; void main() { v = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: 'uniform sampler2D image; uniform float weight; varying vec2 v; void main() { gl_FragColor = texture2D(image, v) * weight; }',
    transparent: true, premultipliedAlpha: true, blending: THREE.AdditiveBlending,
    depthTest: false, depthWrite: false,
  });
  private readonly quad = new FullScreenQuad(this.blend);

  override render(renderer: THREE.WebGLRenderer, write: THREE.WebGLRenderTarget, read: THREE.WebGLRenderTarget) {
    const autoClear = renderer.autoClear;
    try {
      this.blend.uniforms.image.value = read.texture;
      renderer.setRenderTarget(this.target);
      renderer.autoClear = false;
      // The first exposure overwrites the last frame, independent of clear colour.
      this.blend.blending = this.sample === 0 ? THREE.NoBlending : THREE.AdditiveBlending;
      this.quad.render(renderer);
    } finally {
      renderer.autoClear = autoClear;
    }
    if (this.sample === FINISH_CLIP.samples - 1) super.render(renderer, write, this.target, 0, false);
  }

  override dispose() {
    super.dispose();
    this.blend.dispose();
    this.quad.dispose();
    this.target.dispose();
  }
}

export async function encodeFinishClip(
  canvas: HTMLCanvasElement,
  render: (time: number, x: number, y: number, index: number) => void,
  signal: AbortSignal,
  progress: (percent: number) => void
) {
  const { fps, seconds, bitrate, codec } = FINISH_CLIP;
  const source = new CanvasSource(canvas, {
    codec: "hevc", fullCodecString: codec, bitrate, latencyMode: "quality", keyFrameInterval: 1,
  });
  const target = new BufferTarget();
  const output = new Output({ format: new Mp4OutputFormat(), target });
  output.addVideoTrack(source, { frameRate: fps });
  try {
    await output.start();
    for (let frame = 0; frame < fps * seconds; frame++) {
      for (const [index, sample] of exposureSamples(frame).entries()) {
        signal.throwIfAborted();
        render(sample.time, sample.x, sample.y, index);
      }
      // Read the default framebuffer before returning control to the browser.
      await source.add(frame / fps, 1 / fps);
      progress(Math.floor((frame + 1) * 100 / (fps * seconds)));
      await new Promise(resolve => setTimeout(resolve, 0));
    }
    signal.throwIfAborted();
    source.close();
    await output.finalize();
    if (!target.buffer?.byteLength) throw new Error("Empty finish clip");
    return new Blob([target.buffer], { type: "video/mp4" });
  } catch (error) {
    await output.cancel();
    throw error;
  }
}

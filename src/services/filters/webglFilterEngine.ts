import type { AspectRatioKey, EffectItem, FilterParameters } from '../../types';
import { getAspectRatioValue } from '../filterEngine';

const VERTEX_SHADER_SRC = `
  attribute vec2 aPosition;
  attribute vec2 aTexCoord;
  varying vec2 vTexCoord;
  void main() {
    gl_Position = vec4(aPosition, 0.0, 1.0);
    vTexCoord = aTexCoord;
  }
`;

// Real-time GPU fragment shader supporting VibeVerse unified FilterParameters,
// zoom/crop aspect framing, mirror split, chromatic shift, bloom glow, grain, vignette & light leaks.
const FRAGMENT_SHADER_SRC = `
  precision mediump float;
  varying vec2 vTexCoord;

  uniform sampler2D uTexture;
  uniform vec2 uResolution;
  uniform vec2 uCropScale;
  uniform vec2 uCropOffset;
  uniform float uMirrorX;
  uniform float uMirrorSplit;
  uniform float uTime;

  uniform float uExposure;
  uniform float uBrightness;
  uniform float uContrast;
  uniform float uSaturation;
  uniform float uTemperature;
  uniform float uTint;
  uniform float uHighlights;
  uniform float uShadows;
  uniform float uSepia;
  uniform float uFade;
  uniform float uGrain;
  uniform float uVignette;
  uniform float uSharpness;
  uniform float uBloom;
  uniform float uChromatic;
  uniform float uLeakMode; // 0 none, 1 warm-edge, 2 silver-haze, 3 sunset-streak, 4 cool-prism
  uniform float uLeakStrength;

  float rand(vec2 co) {
    return fract(sin(dot(co.xy, vec2(12.9898, 78.233))) * 43758.5453);
  }

  vec3 applySepia(vec3 c, float amount) {
    vec3 sep = vec3(
      dot(c, vec3(0.393, 0.769, 0.189)),
      dot(c, vec3(0.349, 0.686, 0.168)),
      dot(c, vec3(0.272, 0.534, 0.131))
    );
    return mix(c, sep, amount);
  }

  void main() {
    vec2 uv = vTexCoord;

    // Optional mirror-split creative distortion
    if (uMirrorSplit > 0.5) {
      uv.x = uv.x < 0.5 ? uv.x : 1.0 - uv.x;
    }

    // Horizontal mirroring for selfie preview
    if (uMirrorX > 0.5) {
      uv.x = 1.0 - uv.x;
    }

    // Aspect-preserving crop & digital zoom transform (never stretches!)
    vec2 sampleUv = uv * uCropScale + uCropOffset;
    sampleUv = clamp(sampleUv, 0.0, 1.0);

    vec2 texel = 1.0 / max(uResolution, vec2(1.0));
    vec3 color;

    // Optional optical chromatic edge shift
    if (uChromatic > 0.01) {
      float dist = length(uv - vec2(0.5));
      float shift = uChromatic * 0.008 * dist;
      float r = texture2D(uTexture, clamp(sampleUv + vec2(shift, 0.0), 0.0, 1.0)).r;
      float g = texture2D(uTexture, sampleUv).g;
      float b = texture2D(uTexture, clamp(sampleUv - vec2(shift, 0.0), 0.0, 1.0)).b;
      color = vec3(r, g, b);
    } else {
      color = texture2D(uTexture, sampleUv).rgb;
    }

    // Optional GPU 3x3 unsharp pass
    if (uSharpness > 0.02) {
      vec3 blur =
        texture2D(uTexture, clamp(sampleUv + vec2(-texel.x, 0.0), 0.0, 1.0)).rgb +
        texture2D(uTexture, clamp(sampleUv + vec2(texel.x, 0.0), 0.0, 1.0)).rgb +
        texture2D(uTexture, clamp(sampleUv + vec2(0.0, -texel.y), 0.0, 1.0)).rgb +
        texture2D(uTexture, clamp(sampleUv + vec2(0.0, texel.y), 0.0, 1.0)).rgb;
      blur *= 0.25;
      color = mix(color, color + (color - blur) * 1.4, uSharpness * 0.65);
    }

    // Soft bloom / halation approximation (GPU box sample on highlights)
    if (uBloom > 0.01) {
      vec3 glow =
        texture2D(uTexture, clamp(sampleUv + vec2(-2.5, -2.5) * texel, 0.0, 1.0)).rgb +
        texture2D(uTexture, clamp(sampleUv + vec2(2.5, -2.5) * texel, 0.0, 1.0)).rgb +
        texture2D(uTexture, clamp(sampleUv + vec2(-2.5, 2.5) * texel, 0.0, 1.0)).rgb +
        texture2D(uTexture, clamp(sampleUv + vec2(2.5, 2.5) * texel, 0.0, 1.0)).rgb;
      glow *= 0.25;
      float lum = dot(glow, vec3(0.299, 0.587, 0.114));
      vec3 bright = glow * smoothstep(0.45, 1.0, lum);
      color += bright * uBloom * 0.55;
    }

    // Exposure & brightness
    color *= pow(2.0, uExposure * 0.75);
    color += uBrightness * 0.22;

    // Shadows & Highlights curve
    float luma = dot(color, vec3(0.299, 0.587, 0.114));
    float shadowMask = 1.0 - smoothstep(0.0, 0.55, luma);
    float highlightMask = smoothstep(0.45, 1.0, luma);
    color += shadowMask * uShadows * 0.18;
    color += highlightMask * uHighlights * 0.18;

    // Contrast
    color = (color - 0.5) * (1.0 + uContrast * 0.95) + 0.5;

    // Temperature & Tint
    color.r += uTemperature * 0.14;
    color.b -= uTemperature * 0.14;
    color.g -= uTint * 0.08;
    color.r += uTint * 0.05;
    color.b += uTint * 0.05;

    // Saturation
    float gray = dot(color, vec3(0.299, 0.587, 0.114));
    color = mix(vec3(gray), color, max(0.0, 1.0 + uSaturation));

    // Sepia
    if (uSepia > 0.005) {
      color = applySepia(color, uSepia);
    }

    // Matte Fade (film black lift)
    if (uFade > 0.005) {
      color = mix(color, vec3(0.11, 0.10, 0.10) + color * 0.88, uFade * 0.65);
    }

    // Optical light leaks (monochromatic silver or classic amber film leaks)
    if (uLeakMode > 0.5 && uLeakStrength > 0.01) {
      float drift = sin(uTime * 0.5) * 0.03;
      if (uLeakMode < 1.5) {
        // warm-edge
        float d = length((uv - vec2(0.04 + drift, 0.44)) * vec2(1.15, 0.8));
        float m = pow(max(0.0, 1.0 - d * 1.4), 2.2);
        color = 1.0 - (1.0 - color) * (1.0 - vec3(1.0, 0.55, 0.25) * m * 0.52 * uLeakStrength);
      } else if (uLeakMode < 2.5) {
        // silver-haze
        float d = length((uv - vec2(0.84, 0.2 + drift)) * vec2(0.95, 0.95));
        float m = pow(max(0.0, 1.0 - d * 1.3), 2.0);
        color = 1.0 - (1.0 - color) * (1.0 - vec3(0.82, 0.85, 0.90) * m * 0.46 * uLeakStrength);
      } else if (uLeakMode < 3.5) {
        // sunset-streak
        float d = length((uv - vec2(0.92, 0.28 + drift)) * vec2(1.0, 0.85));
        float m = pow(max(0.0, 1.0 - d * 1.35), 2.1);
        color = 1.0 - (1.0 - color) * (1.0 - vec3(1.0, 0.62, 0.42) * m * 0.5 * uLeakStrength);
      } else {
        // cool-prism
        float diag = smoothstep(0.0, 0.75, 1.0 - abs(uv.x + uv.y - 0.85 + drift));
        vec3 prism = mix(vec3(0.72, 0.84, 0.94), vec3(0.92, 0.88, 0.84), uv.y);
        color = 1.0 - (1.0 - color) * (1.0 - prism * diag * 0.28 * uLeakStrength);
      }
    }

    // Vignette
    if (uVignette > 0.01) {
      float dist = length((uv - vec2(0.5)) * vec2(1.12, 1.05));
      float vig = smoothstep(0.32, 0.92, dist);
      color *= 1.0 - vig * uVignette * 0.72;
    }

    // Organic animated film grain
    if (uGrain > 0.01) {
      float n = rand(sampleUv * uResolution * 0.35 + vec2(fract(uTime * 13.7), fract(uTime * 9.3))) - 0.5;
      color += n * uGrain * 0.22;
    }

    gl_FragColor = vec4(clamp(color, 0.0, 1.0), 1.0);
  }
`;

export interface WebGLRenderOptions {
  source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement;
  sourceWidth: number;
  sourceHeight: number;
  aspectRatio: AspectRatioKey | 'original';
  zoom: number;
  mirrorHorizontal: boolean;
  params: FilterParameters;
  effect?: EffectItem;
  effectIntensity?: number;
  timeSeconds?: number;
  maxDimension?: number;
}

export class WebGLFilterEngine {
  private canvas: HTMLCanvasElement;
  private gl: WebGLRenderingContext | null = null;
  private program: WebGLProgram | null = null;
  private texture: WebGLTexture | null = null;
  private posBuffer: WebGLBuffer | null = null;
  private texBuffer: WebGLBuffer | null = null;
  private uniforms: Record<string, WebGLUniformLocation | null> = {};
  private contextLost = false;
  private preserveDrawingBuffer: boolean;
  private onContextLostBound: (e: Event) => void;
  private onContextRestoredBound: () => void;

  constructor(canvas: HTMLCanvasElement, options?: { preserveDrawingBuffer?: boolean }) {
    this.canvas = canvas;
    this.preserveDrawingBuffer = Boolean(options?.preserveDrawingBuffer);
    this.onContextLostBound = (e: Event) => {
      e.preventDefault();
      this.contextLost = true;
    };
    this.onContextRestoredBound = () => {
      this.contextLost = false;
      this.init();
    };
    this.canvas.addEventListener('webglcontextlost', this.onContextLostBound);
    this.canvas.addEventListener('webglcontextrestored', this.onContextRestoredBound);
    this.init();
  }

  public isAvailable(): boolean {
    return Boolean(this.gl && this.program && !this.contextLost);
  }

  private compileShader(type: number, source: string): WebGLShader | null {
    const gl = this.gl;
    if (!gl) return null;
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      console.warn('WebGL shader compile error:', gl.getShaderInfoLog(shader));
      gl.deleteShader(shader);
      return null;
    }
    return shader;
  }

  private init(): boolean {
    const contextAttrs: WebGLContextAttributes = {
      preserveDrawingBuffer: this.preserveDrawingBuffer,
      premultipliedAlpha: false,
      antialias: false,
      powerPreference: 'default',
    };
    const gl =
      (this.canvas.getContext('webgl', contextAttrs) as WebGLRenderingContext | null) ||
      (this.canvas.getContext('experimental-webgl', contextAttrs) as WebGLRenderingContext | null);

    if (!gl) {
      this.gl = null;
      return false;
    }

    this.gl = gl;
    const vert = this.compileShader(gl.VERTEX_SHADER, VERTEX_SHADER_SRC);
    const frag = this.compileShader(gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SRC);
    if (!vert || !frag) {
      this.gl = null;
      return false;
    }

    const program = gl.createProgram();
    if (!program) return false;
    gl.attachShader(program, vert);
    gl.attachShader(program, frag);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      console.warn('WebGL program link error:', gl.getProgramInfoLog(program));
      return false;
    }

    gl.useProgram(program);
    this.program = program;

    // Fullscreen quad vertices
    this.posBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.posBuffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW
    );
    const aPos = gl.getAttribLocation(program, 'aPosition');
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    // Texture coords (Y flipped for HTML video/image top-left origin)
    this.texBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.texBuffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([0, 1, 1, 1, 0, 0, 0, 0, 1, 1, 1, 0]),
      gl.STATIC_DRAW
    );
    const aTex = gl.getAttribLocation(program, 'aTexCoord');
    gl.enableVertexAttribArray(aTex);
    gl.vertexAttribPointer(aTex, 2, gl.FLOAT, false, 0, 0);

    // Reusable dynamic texture
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    this.texture = tex;

    const uniformNames = [
      'uTexture',
      'uResolution',
      'uCropScale',
      'uCropOffset',
      'uMirrorX',
      'uMirrorSplit',
      'uTime',
      'uExposure',
      'uBrightness',
      'uContrast',
      'uSaturation',
      'uTemperature',
      'uTint',
      'uHighlights',
      'uShadows',
      'uSepia',
      'uFade',
      'uGrain',
      'uVignette',
      'uSharpness',
      'uBloom',
      'uChromatic',
      'uLeakMode',
      'uLeakStrength',
    ];
    for (const name of uniformNames) {
      this.uniforms[name] = gl.getUniformLocation(program, name);
    }

    return true;
  }

  public render(options: WebGLRenderOptions): boolean {
    const gl = this.gl;
    if (!gl || !this.program || !this.texture || this.contextLost) return false;

    const {
      source,
      sourceWidth,
      sourceHeight,
      aspectRatio,
      zoom,
      mirrorHorizontal,
      params,
      effect,
      effectIntensity = 60,
      timeSeconds = 0,
      maxDimension = 1280,
    } = options;

    if (sourceWidth <= 0 || sourceHeight <= 0) return false;

    const srcRatio = sourceWidth / sourceHeight;
    const targetRatio =
      aspectRatio === 'original' ? srcRatio : getAspectRatioValue(aspectRatio);

    let scaleX = 1;
    let scaleY = 1;
    if (srcRatio > targetRatio) {
      scaleX = targetRatio / srcRatio;
    } else {
      scaleY = srcRatio / targetRatio;
    }

    const safeZoom = Math.max(1, Math.min(5, zoom));
    scaleX /= safeZoom;
    scaleY /= safeZoom;
    const offsetX = (1 - scaleX) / 2;
    const offsetY = (1 - scaleY) / 2;

    const maxDim = Math.max(320, Math.min(4096, Math.round(maxDimension)));
    const outW =
      srcRatio > targetRatio
        ? Math.round(sourceHeight * targetRatio)
        : sourceWidth;
    const outH =
      srcRatio > targetRatio
        ? sourceHeight
        : Math.round(sourceWidth / targetRatio);
    const down = Math.min(1, maxDim / Math.max(outW, outH));
    const finalW = Math.max(2, Math.round(outW * down));
    const finalH = Math.max(2, Math.round(outH * down));

    if (this.canvas.width !== finalW || this.canvas.height !== finalH) {
      this.canvas.width = finalW;
      this.canvas.height = finalH;
    }

    gl.viewport(0, 0, finalW, finalH);
    gl.useProgram(this.program);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    try {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    } catch {
      return false;
    }

    const eAmt =
      effect && effect.status === 'live' ? Math.max(0, Math.min(1, effectIntensity / 100)) : 0;

    let leakMode = 0;
    let leakStrength = 0;
    if (params.lightLeak === 'warm-edge') {
      leakMode = 1;
      leakStrength = 0.72;
    } else if (params.lightLeak === 'silver-haze') {
      leakMode = 2;
      leakStrength = 0.65;
    } else if (params.lightLeak === 'sunset-streak') {
      leakMode = 3;
      leakStrength = 0.68;
    } else if (params.lightLeak === 'cool-prism') {
      leakMode = 4;
      leakStrength = 0.65;
    }

    if (effect && effect.status === 'live' && eAmt > 0) {
      if (effect.renderKind === 'warm-leak') {
        leakMode = 1;
        leakStrength = Math.max(leakStrength, eAmt);
      } else if (effect.renderKind === 'silver-flare') {
        leakMode = 2;
        leakStrength = Math.max(leakStrength, eAmt);
      } else if (effect.renderKind === 'prism-refract' || effect.renderKind === 'shimmer-drift') {
        leakMode = 4;
        leakStrength = Math.max(leakStrength, eAmt);
      }
    }

    const chromaticBoost =
      effect?.renderKind === 'chromatic-shift'
        ? eAmt * 0.95
        : effect?.renderKind === 'rgb-split'
          ? eAmt * 1.45
          : effect?.renderKind === 'glitch-shift'
            ? eAmt * 1.25
            : effect?.renderKind === 'vhs-tape'
              ? eAmt * 0.85
              : 0;
    const bloomBoost =
      effect?.renderKind === 'soft-bloom'
        ? eAmt * 0.7
        : effect?.renderKind === 'neon-glow'
          ? eAmt * 0.85
          : effect?.renderKind === 'motion-trails'
            ? eAmt * 0.45
            : 0;
    const vignetteBoost =
      effect?.renderKind === 'vignette-tunnel'
        ? eAmt * 0.95
        : effect?.renderKind === 'vhs-tape'
          ? eAmt * 0.35
          : 0;
    const grainBoost =
      effect?.renderKind === 'film-dust'
        ? eAmt * 0.55
        : effect?.renderKind === 'vhs-tape'
          ? eAmt * 0.48
          : effect?.renderKind === 'scan-lines'
            ? eAmt * 0.25
            : 0;
    const mirrorSplit = effect?.renderKind === 'mirror-split' ? 1 : 0;

    gl.uniform1i(this.uniforms.uTexture, 0);
    gl.uniform2f(this.uniforms.uResolution, finalW, finalH);
    gl.uniform2f(this.uniforms.uCropScale, scaleX, scaleY);
    gl.uniform2f(this.uniforms.uCropOffset, offsetX, offsetY);
    gl.uniform1f(this.uniforms.uMirrorX, mirrorHorizontal ? 1 : 0);
    gl.uniform1f(this.uniforms.uMirrorSplit, mirrorSplit);
    gl.uniform1f(this.uniforms.uTime, timeSeconds);

    gl.uniform1f(this.uniforms.uExposure, params.exposure / 50);
    gl.uniform1f(this.uniforms.uBrightness, params.brightness / 50);
    gl.uniform1f(this.uniforms.uContrast, params.contrast / 50);
    gl.uniform1f(this.uniforms.uSaturation, params.saturation / 100);
    gl.uniform1f(this.uniforms.uTemperature, params.temperature / 50);
    gl.uniform1f(this.uniforms.uTint, params.tint / 50);
    gl.uniform1f(this.uniforms.uHighlights, params.highlights / 50);
    gl.uniform1f(this.uniforms.uShadows, params.shadows / 50);
    gl.uniform1f(this.uniforms.uSepia, params.sepia / 100);
    gl.uniform1f(this.uniforms.uFade, params.fade / 50);
    gl.uniform1f(this.uniforms.uGrain, Math.min(1, params.grain / 100 + grainBoost));
    gl.uniform1f(this.uniforms.uVignette, Math.min(1, params.vignette / 100 + vignetteBoost));
    gl.uniform1f(this.uniforms.uSharpness, params.sharpness / 100);
    gl.uniform1f(this.uniforms.uBloom, Math.min(1, params.bloom / 100 + bloomBoost));
    gl.uniform1f(this.uniforms.uChromatic, Math.min(1, (params.chromatic || 0) / 100 + chromaticBoost));
    gl.uniform1f(this.uniforms.uLeakMode, leakMode);
    gl.uniform1f(this.uniforms.uLeakStrength, leakStrength);

    gl.drawArrays(gl.TRIANGLES, 0, 6);
    return true;
  }

  public dispose(): void {
    this.canvas.removeEventListener('webglcontextlost', this.onContextLostBound);
    this.canvas.removeEventListener('webglcontextrestored', this.onContextRestoredBound);
    const gl = this.gl;
    if (gl) {
      if (this.texture) gl.deleteTexture(this.texture);
      if (this.posBuffer) gl.deleteBuffer(this.posBuffer);
      if (this.texBuffer) gl.deleteBuffer(this.texBuffer);
      if (this.program) gl.deleteProgram(this.program);
    }
    this.gl = null;
    this.program = null;
    this.texture = null;
  }
}

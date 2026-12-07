import { useEffect, useRef } from "react";

const VERTEX = `attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}`;

// Original caustic shader: two layers of domain-warped value noise whose
// contour bands read as light refracted through moving water.
const FRAGMENT = `
precision mediump float;
uniform vec2 uRes;
uniform float uTime;
uniform vec2 uPointer;

float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){
  vec2 i = floor(p); vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p){
  float v = 0.0; float a = 0.5;
  for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; }
  return v;
}
float caustic(vec2 uv, float t, float scale){
  vec2 q = vec2(fbm(uv * scale + vec2(0.0, t * 0.12)), fbm(uv * scale + vec2(5.2, -t * 0.1)));
  float v = fbm(uv * scale * 1.4 + q * 2.2 + t * 0.05);
  return pow(1.0 - abs(sin(v * 14.0)), 7.0);
}
void main(){
  vec2 uv = gl_FragCoord.xy / uRes.y;
  vec2 pointer = uPointer * vec2(uRes.x / uRes.y, 1.0);
  float ripple = 0.012 * sin(length(uv - pointer) * 40.0 - uTime * 3.0) * exp(-length(uv - pointer) * 4.0);
  uv += ripple;
  float t = uTime;
  float c = caustic(uv, t, 2.2) * 0.75 + caustic(uv + 3.1, t * 1.3, 3.6) * 0.45;
  float depth = fbm(uv * 1.2 + t * 0.03);
  vec3 deep = vec3(0.27, 0.57, 0.5);
  vec3 shallow = vec3(0.55, 0.8, 0.73);
  vec3 col = mix(deep, shallow, smoothstep(0.25, 0.85, depth));
  col += vec3(0.86, 1.0, 0.95) * c * 0.38;
  vec2 vig = gl_FragCoord.xy / uRes - 0.5;
  col *= 1.0 - dot(vig, vig) * 0.55;
  gl_FragColor = vec4(col, 1.0);
}`;

function compile(gl: WebGLRenderingContext, type: number, source: string): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  return gl.getShaderParameter(shader, gl.COMPILE_STATUS) ? shader : null;
}

export function WaterCaustics({ paused = false }: { paused?: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const gl = canvas?.getContext("webgl", { antialias: false, premultipliedAlpha: false });
    if (!canvas || !gl) return;

    const vs = compile(gl, gl.VERTEX_SHADER, VERTEX);
    const fs = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT);
    const program = gl.createProgram();
    if (!vs || !fs || !program) return;
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    gl.useProgram(program);

    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(program, "a");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    const uRes = gl.getUniformLocation(program, "uRes");
    const uTime = gl.getUniformLocation(program, "uTime");
    const uPointer = gl.getUniformLocation(program, "uPointer");
    const pointer = { x: 0.5, y: 0.5 };
    const onMove = (event: PointerEvent) => {
      pointer.x = event.clientX / window.innerWidth;
      pointer.y = 1 - event.clientY / window.innerHeight;
    };
    window.addEventListener("pointermove", onMove);

    const resize = () => {
      const scale = Math.min(window.devicePixelRatio, 1.5) * 0.6;
      canvas.width = Math.floor(canvas.clientWidth * scale);
      canvas.height = Math.floor(canvas.clientHeight * scale);
      gl.viewport(0, 0, canvas.width, canvas.height);
    };
    resize();
    window.addEventListener("resize", resize);

    let frame = 0;
    const start = performance.now();
    const draw = () => {
      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform1f(uTime, (performance.now() - start) / 1000);
      gl.uniform2f(uPointer, pointer.x, pointer.y);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (!paused) frame = requestAnimationFrame(draw);
    };
    draw();

    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onMove);
      gl.deleteProgram(program);
      gl.deleteBuffer(buffer);
    };
  }, [paused]);

  return <canvas ref={canvasRef} className="water" />;
}

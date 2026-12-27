import type { CustomLayerInterface, CustomRenderMethodInput, Map as MapLibre } from 'maplibre-gl'
import { distanceKm, greatCircle, type LngLat } from '../../domain/geo.ts'

type Point = { lat: number; lon: number }
export type Arc = { id: string; from: Point; to: Point; color: [number, number, number]; width: number; alpha: number; flow: boolean; label: string }

const STEPS = 80
const EARTH = 6371008.8
const STRIDE = 13
const mercator = (p: LngLat): [number, number] => [(p[0] + 180) / 360, (1 - Math.log(Math.tan(Math.PI / 4 + (Math.max(-85, Math.min(85, p[1])) * Math.PI) / 360)) / Math.PI) / 2]
const lift = (km: number, t: number) => Math.sin(Math.PI * t) * Math.min(1_150_000, km * 1000 * 0.16)

const FRAGMENT = `#version 300 es
precision highp float;
in float v_t; in float v_side; in float v_show; in vec4 v_color; in float v_flow;
uniform float u_time; uniform float u_draw;
out vec4 color;
void main() {
  if (v_t > u_draw || v_show <= 0.0) discard;
  float edge = 1.0 - smoothstep(0.55, 1.0, abs(v_side));
  float pulse = v_flow * smoothstep(0.90, 1.0, fract(v_t * 1.0 - u_time * 0.16));
  float a = v_color.a * edge * v_show * (0.78 + 0.22 * pulse);
  vec3 c = mix(v_color.rgb, vec3(1.0), pulse * 0.85);
  color = vec4(c * a, a);
}`

/** Elevated great-circle ribbons drawn with MapLibre's own globe projection. They are schematic, never operational flight paths. */
export class ArcLayer implements CustomLayerInterface {
  id = 'arcs'
  type = 'custom' as const
  renderingMode = '3d' as const
  still = false
  private map!: MapLibre
  private programs = new Map<string, WebGLProgram>()
  private buffer: WebGLBuffer | null = null
  private count = 0
  private dirty = false
  private arcs: Arc[] = []
  private paths = new Map<string, { path: LngLat[]; km: number }>()
  private started = 0
  private last: CustomRenderMethodInput['defaultProjectionData'] | null = null

  onAdd(map: MapLibre, gl: WebGL2RenderingContext) { this.map = map; this.buffer = gl.createBuffer(); this.dirty = true }
  onRemove(_: MapLibre, gl: WebGL2RenderingContext) { gl.deleteBuffer(this.buffer); this.programs.forEach((p) => gl.deleteProgram(p)); this.programs.clear() }

  set(arcs: Arc[], redraw: boolean) {
    this.arcs = arcs; this.dirty = true
    if (redraw) this.started = performance.now()
    this.map?.triggerRepaint()
  }

  private upload(gl: WebGL2RenderingContext) {
    const data: number[] = []
    this.paths.clear()
    for (const a of this.arcs) {
      const path = greatCircle(a.from, a.to, STEPS), km = distanceKm(a.from, a.to)
      this.paths.set(a.id, { path, km })
      const pts = path.map((p, i) => [...mercator(p), lift(km, i / STEPS)])
      for (let i = 0; i < STEPS; i++) {
        const quad: [number, number][] = [[i, -1], [i, 1], [i + 1, -1], [i + 1, -1], [i, 1], [i + 1, 1]]
        for (const [k, side] of quad) {
          const p = pts[k], n = pts[Math.min(STEPS, k + 1)], q = pts[Math.max(0, k - 1)]
          data.push(p[0], p[1], p[2], n[0] - q[0], n[1] - q[1], n[2] - q[2], side * a.width, k / STEPS, ...a.color, a.alpha, a.flow ? 1 : 0)
        }
      }
    }
    this.count = data.length / STRIDE
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW)
    this.dirty = false
  }

  private program(gl: WebGL2RenderingContext, s: CustomRenderMethodInput['shaderData']) {
    const hit = this.programs.get(s.variantName)
    if (hit) return hit
    const vertex = `#version 300 es
${s.vertexShaderPrelude}
${s.define}
layout(location=0) in vec3 a_pos; layout(location=1) in vec3 a_dir; layout(location=2) in vec2 a_side_t; layout(location=3) in vec4 a_color; layout(location=4) in float a_flow;
uniform vec2 u_viewport;
out float v_t; out float v_side; out float v_show; out vec4 v_color; out float v_flow;
void main() {
  vec4 p = projectTileFor3D(a_pos.xy, a_pos.z);
  vec4 n = projectTileFor3D(a_pos.xy + a_dir.xy * 0.5, a_pos.z + a_dir.z * 0.5);
  vec2 d = (n.xy / n.w - p.xy / p.w) * u_viewport;
  vec2 normal = length(d) > 0.0 ? normalize(vec2(-d.y, d.x)) : vec2(0.0);
  v_side = sign(a_side_t.x);
  p.xy += normal * a_side_t.x / u_viewport * p.w;
  v_t = a_side_t.y; v_color = a_color; v_flow = a_flow; v_show = 1.0;
#ifdef GLOBE
  vec3 sphere = projectToSphere(a_pos.xy) * (1.0 + a_pos.z / ${EARTH.toFixed(1)});
  v_show = smoothstep(-0.03, 0.03, dot(sphere, u_projection_clipping_plane.xyz) + u_projection_clipping_plane.w);
#endif
  gl_Position = p;
}`
    const program = gl.createProgram()!
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
      const shader = gl.createShader(type)!
      gl.shaderSource(shader, source); gl.compileShader(shader)
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error('Arc shader: ' + gl.getShaderInfoLog(shader))
      gl.attachShader(program, shader)
    }
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error('Arc program: ' + gl.getProgramInfoLog(program))
    this.programs.set(s.variantName, program)
    return program
  }

  render(gl: WebGL2RenderingContext, { shaderData, defaultProjectionData: d }: CustomRenderMethodInput) {
    this.last = d
    if (this.dirty) this.upload(gl)
    if (!this.count) return
    const p = this.program(gl, shaderData), u = (n: string) => gl.getUniformLocation(p, n)
    gl.useProgram(p)
    gl.uniformMatrix4fv(u('u_projection_matrix'), false, d.mainMatrix as Float32List)
    gl.uniformMatrix4fv(u('u_projection_fallback_matrix'), false, d.fallbackMatrix as Float32List)
    gl.uniform4f(u('u_projection_tile_mercator_coords'), ...(d.tileMercatorCoords as [number, number, number, number]))
    gl.uniform4f(u('u_projection_clipping_plane'), ...(d.clippingPlane as [number, number, number, number]))
    gl.uniform1f(u('u_projection_transition'), d.projectionTransition)
    gl.uniform2f(u('u_viewport'), gl.drawingBufferWidth / devicePixelRatio, gl.drawingBufferHeight / devicePixelRatio)
    const now = performance.now(), draw = this.still ? 1 : Math.min(1, (now - this.started) / 1900)
    gl.uniform1f(u('u_time'), this.still ? 0.4 : now / 1000)
    gl.uniform1f(u('u_draw'), 1 - (1 - draw) ** 3)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer)
    const sizes = [3, 3, 2, 4, 1]
    let offset = 0
    sizes.forEach((size, i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, size, gl.FLOAT, false, STRIDE * 4, offset * 4); offset += size })
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE)
    gl.drawArrays(gl.TRIANGLES, 0, this.count)
    // Keep animating only while something moves and the arcs are actually in view
    if (!this.still && (draw < 1 || (this.arcs.some((a) => a.flow) && this.map.getZoom() < 7))) this.map.triggerRepaint()
  }

  /** Nearest arc within `reach` pixels, using the matrix of the last frame. */
  pick(x: number, y: number, reach = 9): Arc | null {
    const d = this.last
    if (!d || d.projectionTransition < 0.5) return null
    const m = d.mainMatrix as unknown as number[], c = d.clippingPlane as number[], box = this.map.getContainer()
    let best: Arc | null = null, near = reach
    for (const a of this.arcs) {
      const g = this.paths.get(a.id)
      if (!g) continue
      let prev: [number, number] | null = null
      g.path.forEach(([lon, lat], i) => {
        const r = 1 + lift(g.km, i / STEPS) / EARTH, φ = (lat * Math.PI) / 180, λ = (lon * Math.PI) / 180
        const v = [Math.sin(λ) * Math.cos(φ) * r, Math.sin(φ) * r, Math.cos(λ) * Math.cos(φ) * r]
        if (v[0] * c[0] + v[1] * c[1] + v[2] * c[2] + c[3] < 0) { prev = null; return }
        const w = m[3] * v[0] + m[7] * v[1] + m[11] * v[2] + m[15]
        const at: [number, number] = [((m[0] * v[0] + m[4] * v[1] + m[8] * v[2] + m[12]) / w / 2 + 0.5) * box.clientWidth, (0.5 - (m[1] * v[0] + m[5] * v[1] + m[9] * v[2] + m[13]) / w / 2) * box.clientHeight]
        if (prev) {
          const [px, py] = prev, dx = at[0] - px, dy = at[1] - py, t = Math.max(0, Math.min(1, ((x - px) * dx + (y - py) * dy) / (dx * dx + dy * dy || 1)))
          const dist = Math.hypot(x - px - t * dx, y - py - t * dy)
          if (dist < near) { near = dist; best = a }
        }
        prev = at
      })
    }
    return best
  }
}

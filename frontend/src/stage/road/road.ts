import {
  BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, Color, InstancedBufferAttribute, InstancedBufferGeometry, LinearFilter, Mesh, Object3D,
  PerspectiveCamera, PlaneGeometry, Points, Scene, ShaderMaterial, Vector3, WebGLRenderer, type IUniform,
} from 'three'
import { buildSkull, type Skull } from '../logo3d'
import type { RoadPlan } from './layout'

/**
 * The part coming at you down a road, with the skull singing at the far end. Every note is placed once and
 * moved by the graphics chip from the song's own clock, so what you see can't drift from what you hear.
 */

export interface RoadColors { background: string; primary: string; secondary: string; foreground: string }
export interface RoadFeel { singer: number; kick: number; bass: number; band: number }

/** How far a note travels in a second, and how far ahead you can see. */
const SPEED = 8.5
const AHEAD = 46
const FLASHES = 48

const TRAVEL = /* glsl */ `
uniform float uTime, uSpeed;
float away(float when) { return -(when - uTime) * uSpeed; }
float haze(float z) { return smoothstep(-${AHEAD.toFixed(1)}, -${(AHEAD * 0.45).toFixed(1)}, z); }`

/** Notes that are held lie on the road and are used up at the line. */
const TAIL_VERTEX = /* glsl */ `
attribute vec4 place; attribute float number;
uniform float uPicked;
${TRAVEL}
varying float vHaze, vHot, vEdge; varying vec3 vAt; varying float vUp;
void main() {
  float front = away(max(place.z, min(uTime, place.w)));
  float back = away(place.w);
  float held = step(place.z, uTime) * step(uTime, place.w);
  float size = max(0.0, front - back);
  vec3 at = vec3(place.x + position.x * place.y * 0.42, 0.06 + (position.y + 0.5) * (0.1 + held * 0.08), back + (position.z + 0.5) * size);
  float gone = step(place.w, uTime) + step(back + ${AHEAD.toFixed(1)}, 0.0) * step(front + ${AHEAD.toFixed(1)}, 0.0);
  at.y -= gone * 100.0;
  vHaze = haze(at.z); vHot = max(held, step(abs(number - uPicked), 0.1)); vAt = position; vUp = normal.y; vEdge = abs(position.x) * 2.0;
  gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
}`
const TAIL_FRAGMENT = /* glsl */ `
uniform vec3 uPrimary, uSecondary, uGround;
varying float vHaze, vHot, vEdge; varying vec3 vAt; varying float vUp;
void main() {
  vec3 color = mix(uSecondary * 0.6, uPrimary * 0.92, vHot) * (0.62 + 0.38 * vUp) + uPrimary * smoothstep(0.75, 1.0, vEdge) * 0.1;
  gl_FragColor = vec4(mix(uGround, color, vHaze), 1.0);
}`

/** The front of a note stands up and faces you, with its fret on it. */
const HEAD_VERTEX = /* glsl */ `
attribute vec4 place; attribute vec2 cell; attribute float number;
uniform float uPicked, uTall, uGrid;
${TRAVEL}
varying vec2 vUv, vCell; varying float vHaze, vHot, vShape, vLabel;
void main() {
  float held = step(place.z, uTime) * step(uTime, max(place.w, place.z + 0.12));
  float z = min(0.0, away(place.z));
  float wide = min(place.y * 0.88, 1.35), tall = min(uTall, wide * 0.86);
  float grow = 1.0 + held * 0.16;
  vec4 view = viewMatrix * vec4(place.x, 0.12 + tall * 0.5 * grow, z, 1.0);
  view.xy += position.xy * vec2(wide, tall) * grow;
  float over = step(max(place.w, place.z + 0.12), uTime) + step(z, -${AHEAD.toFixed(1)});
  vUv = position.xy + 0.5; vCell = cell; vLabel = step(0.0, cell.x); vShape = wide / tall;
  vHaze = haze(z); vHot = max(held, step(abs(number - uPicked), 0.1));
  gl_Position = projectionMatrix * view + vec4(0.0, 0.0, 0.0, 0.0);
  gl_Position.y -= over * 1000.0;
}`
const HEAD_FRAGMENT = /* glsl */ `
uniform vec3 uPrimary, uInk, uGround; uniform sampler2D uSheet; uniform float uGrid;
varying vec2 vUv, vCell; varying float vHaze, vHot, vShape, vLabel;
void main() {
  // A rounded tile, drawn from its outline so the edge is clean at any size.
  vec2 p = (vUv - 0.5) * vec2(vShape, 1.0), half_ = vec2(vShape, 1.0) * 0.5 - 0.2;
  float d = length(max(abs(p) - half_, 0.0)) - 0.2;
  float soft = fwidth(d) * 1.2;
  if (d > soft) discard;
  float rim = smoothstep(-0.10, -0.10 + soft, d);
  vec3 face = mix(uInk, uPrimary, vHot) * (0.82 + 0.18 * vUv.y);
  vec3 color = mix(face, uPrimary * 0.85, rim * (1.0 - vHot));
  vec2 letter = vec2((vUv.x - 0.5) * vShape + 0.5, vUv.y);
  float ink = vLabel * step(abs(letter.x - 0.5), 0.5) * texture2D(uSheet, (vCell + letter) / uGrid).a;
  color = mix(color, uGround * 0.6, ink);
  gl_FragColor = vec4(mix(uGround, color, vHaze), 1.0 - smoothstep(0.0, soft, d));
}`

/** Bars across the road: beats, whole chords and the kick drum. */
const BAR_VERTEX = /* glsl */ `
attribute vec4 place; attribute float number;
uniform float uPicked;
${TRAVEL}
varying float vHaze, vKind, vHot; varying vec2 vUv;
void main() {
  // place: x, width, time, kind (0 beat, 1 first beat of a bar, 2 chord, 3 kick)
  float kind = place.w, z = away(place.z);
  float deep = kind > 2.5 ? 0.34 : kind > 1.5 ? 0.14 : kind > 0.5 ? 0.07 : 0.035;
  float high = kind > 2.5 ? 0.2 : kind > 1.5 ? 0.16 : 0.012;
  float past = step(place.z + (kind > 1.5 ? 0.02 : 0.0), uTime);
  vec3 at = vec3(place.x + position.x * place.y, 0.012 + (position.y + 0.5) * high, min(z, 0.0) + position.z * deep);
  at.y -= (past + step(z, -${AHEAD.toFixed(1)})) * 100.0;
  vHaze = haze(z); vKind = kind; vUv = position.xz + 0.5; vHot = step(abs(number - uPicked), 0.1) * step(1.5, kind);
  gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
}`
const BAR_FRAGMENT = /* glsl */ `
uniform vec3 uPrimary, uSecondary, uInk, uGround;
varying float vHaze, vKind, vHot; varying vec2 vUv;
void main() {
  vec3 color = vKind > 2.5 ? uSecondary * 1.05 : vKind > 1.5 ? mix(uSecondary, uInk, 0.25) * 0.8 : mix(uGround, uInk, vKind > 0.5 ? 0.42 : 0.14);
  gl_FragColor = vec4(mix(uGround, mix(color, uPrimary, vHot), vHaze), 1.0);
}`

const ROAD_VERTEX = /* glsl */ `varying vec3 vAt; void main() { vAt = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`
const ROAD_FRAGMENT = /* glsl */ `
uniform vec3 uPrimary, uSecondary, uInk, uGround; uniform float uWidth, uKick, uBass, uBand, uTime;
uniform vec4 uFlash[${FLASHES}]; uniform float uLanes[8]; uniform int uLaneCount;
varying vec3 vAt;
void main() {
  float far = smoothstep(-${AHEAD.toFixed(1)}, -6.0, vAt.z);
  float inside = 1.0 - smoothstep(uWidth * 0.5 - 0.02, uWidth * 0.5 + 0.02, abs(vAt.x));
  vec3 color = mix(uGround, mix(uGround, uSecondary, 0.07 + uBass * 0.07), inside * far);
  for (int i = 0; i < 8; i++) { if (i >= uLaneCount) break; color += (uInk * 0.24) * inside * far * (1.0 - smoothstep(0.012, 0.03, abs(vAt.x - uLanes[i]))); }
  // The road's edges carry the kick away from you.
  float edge = 1.0 - smoothstep(0.03, 0.09, abs(abs(vAt.x) - uWidth * 0.5 - 0.06));
  float wave = exp(-abs(-vAt.z - (1.0 - uKick) * 26.0) * 0.32) * step(0.02, uKick);
  color += uPrimary * edge * far * (0.42 + wave * 1.3);
  color += uSecondary * inside * wave * 0.16;
  // Light under each note as it's played.
  for (int i = 0; i < ${FLASHES}; i++) {
    vec4 flash = uFlash[i];
    if (flash.z <= 0.001) continue;
    vec2 from = vec2((vAt.x - flash.x) / max(0.2, flash.y), vAt.z * 0.55);
    color += uPrimary * flash.z * exp(-dot(from, from) * 5.5) * 1.1;
  }
  // The line you play on.
  float line = 1.0 - smoothstep(0.035, 0.06, abs(vAt.z));
  color = mix(color, uPrimary, line * inside * 0.95);
  gl_FragColor = vec4(color, max(inside, edge));
}`

/** A few sparks thrown up by every note, worked out from the clock alone. */
const SPARK_VERTEX = /* glsl */ `
attribute vec4 place; attribute vec2 seed;
uniform float uSize;
${TRAVEL}
varying float vLife;
void main() {
  float age = (uTime - place.z) / 0.55;
  vLife = age > 0.0 && age < 1.0 ? 1.0 - age : 0.0;
  float turn = seed.x * 6.2832, push = 0.5 + seed.y;
  vec3 at = vec3(place.x + cos(turn) * push * age * 1.1, 0.3 + (2.6 * push * age - 3.1 * age * age), 0.1 + sin(turn) * push * age * 0.8);
  if (vLife <= 0.0) at.y = -100.0;
  gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
  gl_PointSize = uSize * (0.4 + vLife) * (0.6 + seed.y * 0.6) / gl_Position.w;
}`
const SPARK_FRAGMENT = /* glsl */ `
uniform vec3 uPrimary; varying float vLife;
void main() { float d = length(gl_PointCoord - 0.5); if (d > 0.5) discard; gl_FragColor = vec4(mix(uPrimary, vec3(1.0), 0.4), vLife * (1.0 - d * 2.0)); }`

const KEY_VERTEX = /* glsl */ `
attribute vec4 place; attribute float down;
varying float vDown, vBlack; varying vec3 vNormal_;
void main() {
  float dark = place.z;
  vec3 at = vec3(place.x + position.x * (place.y - (dark > 0.5 ? 0.0 : 0.025)), (dark > 0.5 ? 0.13 : 0.0) + position.y * 0.2 - down * 0.07, (dark > 0.5 ? 0.42 : 0.72) + position.z * (dark > 0.5 ? 0.78 : 1.35));
  vDown = down; vBlack = dark; vNormal_ = normal;
  gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
}`
const KEY_FRAGMENT = /* glsl */ `
uniform vec3 uPrimary, uInk, uGround; varying float vDown, vBlack; varying vec3 vNormal_;
void main() { vec3 color = mix(mix(uInk, uGround, 0.12), uGround * 1.6 + 0.03, vBlack); gl_FragColor = vec4(mix(color, uPrimary, vDown) * (0.55 + 0.45 * vNormal_.y + 0.2 * vNormal_.z), 1.0); }`

const GRID = 6
/** Every number and name used, drawn once on a sheet. */
function sheetOf(labels: readonly string[]): CanvasTexture {
  const size = 128, canvas = document.createElement('canvas')
  canvas.width = canvas.height = size * GRID
  const pen = canvas.getContext('2d')
  if (!pen) throw new Error('No canvas')
  pen.textAlign = 'center'; pen.textBaseline = 'middle'
  labels.slice(0, GRID * GRID).forEach((label, i) => {
    pen.font = `900 ${size * (label.length > 2 ? 1.75 / label.length : 0.74)}px Inter, system-ui, sans-serif`
    pen.fillText(label, ((i % GRID) + 0.5) * size, (Math.floor(i / GRID) + 0.54) * size, size * 0.96)
  })
  const sheet = new CanvasTexture(canvas)
  sheet.minFilter = LinearFilter; sheet.generateMipmaps = false
  return sheet
}

const many = (shape: BoxGeometry | PlaneGeometry, count: number, traits: Record<string, [Float32Array, number]>) => {
  const made = new InstancedBufferGeometry()
  made.index = shape.index
  for (const name of ['position', 'normal']) made.setAttribute(name, shape.getAttribute(name))
  for (const [name, [values, size]] of Object.entries(traits)) made.setAttribute(name, new InstancedBufferAttribute(values, size))
  made.instanceCount = count
  return made
}

export class RoadScene {
  private readonly renderer: WebGLRenderer
  private readonly scene = new Scene()
  private readonly camera = new PerspectiveCamera(56, 1, 0.1, 90)
  private readonly shared: Record<string, IUniform> = {
    uTime: { value: 0 }, uSpeed: { value: SPEED }, uPicked: { value: -1 }, uKick: { value: 0 }, uBass: { value: 0 }, uBand: { value: 0 }, uTall: { value: 0.62 }, uGrid: { value: GRID }, uSize: { value: 60 }, uSheet: { value: null },
    uPrimary: { value: new Color() }, uSecondary: { value: new Color() }, uInk: { value: new Color() }, uGround: { value: new Color() }, uWidth: { value: 6 }, uFlash: { value: new Float32Array(FLASHES * 4) }, uLanes: { value: new Float32Array(8) }, uLaneCount: { value: 0 },
  }
  private road = new Object3D()
  private skull?: Skull
  private readonly seat = new Object3D()
  private plan?: RoadPlan
  private keysDown?: InstancedBufferAttribute
  private from = 0
  private lastTime = 0
  private lift = 0
  private jaw = 0
  private clock = 0
  private sharpness: number
  private frames: number[] = []
  private before?: { usual: number; sharpness: number }
  private settled = false
  private size = { width: 1, height: 1, top: 0 }

  constructor(private readonly canvas: HTMLCanvasElement, colors: RoadColors, private readonly calm: boolean) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
    this.sharpness = Math.min(window.devicePixelRatio || 1, 2)
    this.renderer.setPixelRatio(this.sharpness)
    this.scene.add(this.road, this.seat)
    this.colors(colors)
  }

  /** The skull arrives when its picture has loaded. Nothing waits for it. */
  addSkull(image: HTMLImageElement) {
    this.skull = buildSkull(image, 144, false)
    this.skull.material.uniforms.uPrimary = this.shared.uPrimary
    this.skull.material.uniforms.uSecondary = this.shared.uSecondary
    this.skull.material.uniforms.uRise.value = this.calm ? 1 : 0
    this.skull.material.uniforms.uMouth.value = 0
    this.seat.add(this.skull.mesh)
    this.seat.position.set(0, 4.5, -AHEAD + 4)
  }

  colors({ background, primary, secondary, foreground }: RoadColors) {
    // Raw values: the shaders write straight to the screen, so they match the page.
    for (const [name, value] of [['uPrimary', primary], ['uSecondary', secondary], ['uInk', foreground], ['uGround', background]] as const) (this.shared[name].value as Color).setStyle(value, '')
    this.renderer.setClearColor(new Color().setStyle(background), 1)
  }

  private material(vertexShader: string, fragmentShader: string, clear = false) {
    return new ShaderMaterial({ vertexShader, fragmentShader, uniforms: this.shared, transparent: clear, depthWrite: !clear })
  }

  /** A new part, or a changed one. */
  load(plan: RoadPlan, beats: readonly number[], downbeat: number) {
    this.clear()
    this.plan = plan
    this.from = 0
    this.lastTime = 0
    this.shared.uWidth.value = plan.width
    const lanes = plan.lanes.slice(0, 8)
    this.shared.uLanes.value = Float32Array.from({ length: 8 }, (_, i) => lanes[i]?.x ?? 99)
    this.shared.uLaneCount.value = lanes.length
    this.shared.uTall.value = plan.keys.length ? 0.3 : 0.68

    const floor = new PlaneGeometry(plan.width + 1, AHEAD + 5)
    floor.rotateX(-Math.PI / 2); floor.translate(0, 0, -(AHEAD + 5) / 2 + 5)
    const ground = new Mesh(floor, this.material(ROAD_VERTEX, ROAD_FRAGMENT, true))
    ground.renderOrder = -1
    this.road.add(ground)

    const box = new BoxGeometry(1, 1, 1), flat = new PlaneGeometry(1, 1)
    const labels = [...new Set([...plan.notes.map((note) => note.label), ...plan.lanes.map((lane) => lane.label), ...plan.keys.map((key) => key.label)])].filter(Boolean)
    this.shared.uSheet.value = sheetOf(labels)
    const cellOf = (label: string) => { const at = labels.indexOf(label); return at < 0 || at >= GRID * GRID ? [-1, -1] : [at % GRID, GRID - 1 - Math.floor(at / GRID)] }

    const { notes, strums } = plan, count = notes.length
    const place = new Float32Array(count * 4), cell = new Float32Array(count * 2), number = new Float32Array(count)
    notes.forEach((note, i) => { place.set([note.x, note.width, note.start, note.end], i * 4); cell.set(cellOf(note.label), i * 2); number[i] = note.index })
    if (count) {
      this.add(many(box, count, { place: [place, 4], number: [number, 1] }), TAIL_VERTEX, TAIL_FRAGMENT)
      // Far notes are drawn first so near ones cover them.
      const back = Array.from({ length: count }, (_, i) => count - 1 - i)
      const heads = this.add(many(flat, count, { place: [Float32Array.from(back.flatMap((i) => [...place.subarray(i * 4, i * 4 + 4)])), 4], cell: [Float32Array.from(back.flatMap((i) => [cell[i * 2], cell[i * 2 + 1]])), 2], number: [Float32Array.from(back, (i) => number[i]), 1] }), HEAD_VERTEX, HEAD_FRAGMENT, true)
      heads.renderOrder = 2
      if (!this.calm) this.sparks(notes)
    }
    const bars = [
      ...beats.map((time, i) => [0, plan.width, time, (((i - downbeat) % 4) + 4) % 4 === 0 ? 1 : 0, -2]),
      ...strums.map((strum) => [strum.x, strum.width, strum.time, strum.kick ? 3 : 2, strum.index]),
    ]
    if (bars.length) this.add(many(box, bars.length, { place: [Float32Array.from(bars.flatMap((bar) => bar.slice(0, 4))), 4], number: [Float32Array.from(bars, (bar) => bar[4]), 1] }), BAR_VERTEX, BAR_FRAGMENT)
    if (plan.keys.length) {
      const down = new Float32Array(plan.keys.length)
      const shape = many(box, plan.keys.length, { place: [Float32Array.from(plan.keys.flatMap((key) => [key.x, key.width, key.black ? 1 : 0, key.midi])), 4], down: [down, 1] })
      this.keysDown = shape.getAttribute('down') as InstancedBufferAttribute
      this.add(shape, KEY_VERTEX, KEY_FRAGMENT)
    }
    this.frame()
  }

  private add(shape: BufferGeometry, vertex: string, fragment: string, clear = false) {
    const mesh = new Mesh(shape, this.material(vertex, fragment, clear))
    mesh.frustumCulled = false
    this.road.add(mesh)
    return mesh
  }

  private sparks(notes: RoadPlan['notes']) {
    const each = Math.max(1, Math.min(7, Math.floor(24000 / notes.length)))
    const place = new Float32Array(notes.length * each * 4), seed = new Float32Array(notes.length * each * 2)
    notes.forEach((note, i) => { for (let k = 0; k < each; k++) { place.set([note.x, note.width, note.start, note.end], (i * each + k) * 4); seed.set([((i * 31 + k * 47) % 97) / 97, ((i * 53 + k * 29) % 89) / 89], (i * each + k) * 2) } })
    const shape = new BufferGeometry()
    shape.setAttribute('position', new BufferAttribute(new Float32Array(notes.length * each * 3), 3))
    shape.setAttribute('place', new BufferAttribute(place, 4)); shape.setAttribute('seed', new BufferAttribute(seed, 2))
    const points = new Points(shape, this.material(SPARK_VERTEX, SPARK_FRAGMENT, true))
    points.frustumCulled = false; points.renderOrder = 3
    this.road.add(points)
  }

  /** `top` is how much of the canvas the page's menus cover. The scene is framed below that, and the road's haze fills behind them. */
  resize(width: number, height: number, top = this.size.top) {
    if (!width || !height) return
    const above = Math.min(top, height * 0.45)
    // On a short window the words get their own strip under the road.
    const open = height - above - (height - above < 460 ? 44 : 0)
    this.size = { width, height, top }
    this.renderer.setSize(width, height, false)
    this.camera.aspect = width / open
    this.camera.setViewOffset(width, open, 0, -above, width, height)
    this.shared.uSize.value = open * this.sharpness * 0.16
    this.frame()
  }

  /** Far enough back that the whole road fits, on a phone as on a wide screen. */
  private frame() {
    const wide = (this.plan?.width ?? 6) + 1.4, keys = Boolean(this.plan?.keys.length)
    const half = Math.tan((this.camera.fov * Math.PI) / 360)
    const fit = Math.max(5.7, wide / 2 / (half * this.camera.aspect) + 0.6)
    this.base.set(0, fit * 0.72, fit + (keys ? 0.5 : 0))
    this.aim.set(0, 0, this.base.z - this.base.y * 3.1)
    this.camera.updateProjectionMatrix()
  }
  private readonly base = new Vector3(0, 4, 5.7)
  private readonly aim = new Vector3(0, 0, -7)

  /** What can be tapped: the note nearest a spot on the canvas. */
  pick(x: number, y: number): number | undefined {
    if (!this.plan) return undefined
    const now = this.shared.uTime.value as number, at = new Vector3()
    let best: number | undefined, near = 34
    const look = (index: number, px: number, start: number, end: number, reach: number) => {
      if (end < now - 0.05 || start > now + 3.2) return
      at.set(px, 0.35, Math.min(0, -(start - now) * SPEED)).project(this.camera)
      const dx = Math.max(0, Math.abs(((at.x + 1) / 2) * this.size.width - x) - reach * 18), dy = ((1 - at.y) / 2) * this.size.height - y
      const far = Math.hypot(dx, dy)
      if (far < near) { near = far; best = index }
    }
    for (const note of this.plan.notes) look(note.index, note.x, note.start, note.end, 1)
    for (const strum of this.plan.strums) if (strum.kick) look(strum.index, strum.x, strum.time, strum.time + 0.05, 8)
    return best
  }

  /** One picture of the song at `time`. */
  draw(time: number, feel: RoadFeel, picked: number | undefined, seconds: number) {
    this.clock += seconds
    const { uTime, uKick, uBass, uBand, uPicked } = this.shared
    uTime.value = time; uKick.value = this.calm ? 0 : feel.kick; uBass.value = feel.bass; uBand.value = feel.band; uPicked.value = picked ?? -1
    this.light(time)
    // Loud sections lift the view and bring the skull closer; a kick nudges it.
    const ease = 1 - Math.exp(-seconds * 1.4)
    this.lift += (feel.band - this.lift) * ease
    const sway = this.calm ? 0 : Math.sin(this.clock * 0.35) * 0.16
    this.camera.position.set(this.base.x + sway, this.base.y + (this.calm ? 0 : this.lift * 0.45 - feel.kick * 0.035), this.base.z)
    this.camera.lookAt(this.aim)
    if (this.skull) {
      const { uniforms } = this.skull.material
      uniforms.uTime.value = this.clock
      uniforms.uRise.value = Math.min(1, uniforms.uRise.value + seconds / 2.4)
      this.jaw += (Math.min(1, feel.singer * 1.15) - this.jaw) * (1 - Math.exp(-seconds * 22))
      uniforms.uMouth.value = this.jaw
      uniforms.uBeat.value = this.calm ? 0 : feel.kick
      uniforms.uFade.value = 0.42 + this.lift * 0.4 + this.jaw * 0.18
      this.seat.rotation.set(0.05, this.calm ? 0 : Math.sin(this.clock * 0.4) * 0.16, 0)
      this.seat.scale.setScalar(7.6 + (this.calm ? 0 : this.lift * 0.7 + feel.kick * 0.16))
    }
    this.renderer.render(this.scene, this.camera)
    this.keepUp(seconds)
  }

  /** Lights the road under notes being played, and presses the piano's keys. */
  private light(time: number) {
    const flash = this.shared.uFlash.value as Float32Array
    flash.fill(0)
    this.keysDown?.array.fill(0)
    const notes = this.plan?.notes
    if (!notes) return
    if (time < this.lastTime - 0.05) this.from = 0
    this.lastTime = time
    // Notes start in order, so everything long gone can be skipped for good. No note rings for 20 seconds.
    while (this.from < notes.length && notes[this.from].start < time - 20) this.from++
    let slot = 0
    for (let i = this.from; i < notes.length && notes[i].start <= time; i++) {
      const note = notes[i], held = time < note.end
      const glow = held ? 0.55 : Math.exp(-(time - Math.max(note.start, note.end)) * 9) * 0.55
      if (glow < 0.03) continue
      const spike = Math.exp(-(time - note.start) * 7) * 0.55
      if (slot < FLASHES) { flash.set([note.x, note.width, glow + spike, 0], slot * 4); slot++ }
      if (held && this.keysDown && this.plan) for (let k = 0; k < this.plan.keys.length; k++) if (this.plan.keys[k].x === note.x) this.keysDown.array[k] = 1
    }
    if (this.keysDown) this.keysDown.needsUpdate = true
  }

  /** Draws fewer pixels on a computer that can't keep up, and goes back to a sharp picture if that didn't help. */
  private keepUp(seconds: number) {
    if (this.settled || seconds > 0.2) return // Decided, or the page was away.
    this.frames.push(seconds)
    if (this.frames.length < 90) return
    const usual = this.frames.sort((a, b) => a - b)[45]
    this.frames = []
    if (this.before && usual > this.before.usual * 0.85) { this.sharpen(this.before.sharpness); this.settled = true; return }
    if (usual < 0.022) { this.before = undefined; return }
    if (this.sharpness <= 0.75) { this.settled = true; return }
    this.before = { usual, sharpness: this.sharpness }
    this.sharpen(Math.max(0.75, this.sharpness * 0.7))
  }
  private sharpen(value: number) {
    this.sharpness = value
    this.renderer.setPixelRatio(value)
    this.resize(this.size.width, this.size.height)
  }

  private clear() {
    for (const item of [...this.road.children] as (Mesh | Points)[]) { item.geometry.dispose(); (item.material as ShaderMaterial).dispose(); this.road.remove(item) }
    ;(this.shared.uSheet.value as CanvasTexture | null)?.dispose()
    this.keysDown = undefined
  }

  dispose() {
    this.clear()
    if (this.skull) { this.skull.mesh.dispose(); this.skull.geometry.dispose(); this.skull.material.dispose() }
    this.renderer.dispose()
  }
}

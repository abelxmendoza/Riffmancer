import { AmbientLight, BoxGeometry, Color, InstancedBufferAttribute, InstancedMesh, Object3D, PerspectiveCamera, Scene, ShaderMaterial, Vector2, WebGLRenderer } from 'three'

/**
 * The logo in 3D. Every lit pixel of the real emblem becomes a small block, so it is always the same
 * artwork. The blocks rise out of the ground, the jaw sings, and the waveform eyes move.
 */
const GRID = 256
/** Where things are in the emblem, as fractions of its width and height from the top left. */
const JAW_TOP = 0.592
const LETTERS_TOP = 0.79
/** The lettering stands flat, in front of the skull. */
const LETTERS_Z = 0.3
const EYE = { left: 0.29, right: 0.71, top: 0.36, bottom: 0.482, y: 0.4255 }

export interface LogoColors { primary: string; secondary: string }
export interface LogoBlock { x: number; y: number; z: number; tone: number; jaw: number; eye: number }

const isChin = (u: number, v: number) => v < 0.8 && Math.abs(u - 0.5) < 0.022

/** Reads blocks from the emblem's pixels. x and y run from -1 to 1, up is positive. */
export function logoBlocks(data: Uint8ClampedArray, size: number): LogoBlock[] {
  const blocks: LogoBlock[] = []
  for (let row = 0; row < size; row++) for (let column = 0; column < size; column++) {
    const at = (row * size + column) * 4
    const [red, green] = [data[at], data[at + 1]]
    if (green < 105) continue
    const u = (column + 0.5) / size, v = (row + 0.5) / size
    // The first and last letters reach up beside the chin.
    const letters = (v > LETTERS_TOP && !isChin(u, v)) || (v > 0.745 && Math.abs(u - 0.5) > 0.2)
    const eye = !letters && v > EYE.top && v < EYE.bottom && ((u > EYE.left && u < 0.452) || (u < EYE.right && u > 0.548)) && Math.abs(v - EYE.y) < 0.062 && red > 90 && inEye(u, v)
    // A skull is a dome: the middle comes forward, the sides fall away. The letters stay flat, in front.
    const dome = Math.sqrt(Math.max(0, 1 - ((u - 0.5) / 0.34) ** 2 * 0.9 - ((v - 0.42) / 0.5) ** 2 * 0.55))
    blocks.push({ x: u * 2 - 1, y: 1 - v * 2, z: letters ? LETTERS_Z : dome * 0.62 - 0.12 - (eye ? 0.2 : 0), tone: Math.min(1, Math.max(0, (red - 40) / 110)), jaw: !letters && v > JAW_TOP ? 1 : 0, eye: eye ? 1 : 0 })
  }
  return blocks
}

/** The waveform in each eye socket, without the bone around it. */
function inEye(u: number, v: number): boolean {
  const middle = u < 0.5 ? 0.35 : 0.65
  return Math.abs(u - middle) < 0.09 && Math.abs(v - EYE.y) < 0.06 * (1 - Math.abs(u - middle) / 0.1) + 0.008
}

const VERTEX = /* glsl */ `
attribute vec3 home; attribute vec4 trait;
uniform float uTime, uRise, uBurst, uMouth, uBeat; uniform vec2 uPointer;
varying float vTone, vLight, vGlow;
float ease(float t) { t = clamp(t, 0.0, 1.0); return 1.0 - pow(1.0 - t, 3.0); }
void main() {
  float seed = trait.w;
  // Singing: two rates against each other, so it reads as words and not a metronome.
  // With a real singer to follow, the mouth is theirs.
  float mouth = uMouth < 0.0 ? max(0.0, sin(uTime * 5.1)) * (0.55 + 0.45 * sin(uTime * 1.7)) : uMouth * 1.9;
  vec3 at = home;
  at.y -= trait.y * mouth * 0.042 * step(0.98, uRise);
  float bar = trait.z * (0.55 + 0.75 * abs(sin(uTime * 4.0 + home.x * 26.0)));
  at.y = mix(at.y, ${(1 - EYE.y * 2).toFixed(4)} + (home.y - ${(1 - EYE.y * 2).toFixed(4)}) * bar, trait.z);
  // Rising: bottom rows leave the ground first, and each block swirls in on its own path.
  float turn = ease(uRise * 2.0 - (home.y + 1.0) * 0.32 - seed * 0.35);
  vec3 grave = vec3(home.x * 1.5 + sin(seed * 40.0) * 0.5, -1.75 - seed * 0.7, cos(seed * 31.0) * 0.9);
  vec3 place = mix(grave, at, turn);
  place.x += sin(turn * 3.1416) * sin(seed * 60.0) * 0.45;
  // Shattering: everything flies outward and comes back.
  vec3 away = normalize(vec3(home.xy, 0.55) + vec3(sin(seed * 91.0), cos(seed * 57.0), sin(seed * 23.0)) * 0.7);
  place += away * uBurst * (0.5 + seed * 1.1);
  float spin = (1.0 - turn) * 6.0 * (seed - 0.5) + uBurst * 7.0 * (seed - 0.5);
  float c = cos(spin), s = sin(spin);
  mat3 roll = mat3(c, s, 0.0, -s, c, 0.0, 0.0, 0.0, 1.0) * mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c);
  vec3 shape = roll * (position * vec3(1.0, 1.0, 1.0 + 9.0 * (1.0 - trait.z)));
  vec4 world = modelMatrix * vec4(place + shape, 1.0);
  vec3 face = normalize(mat3(modelMatrix) * roll * normal);
  vLight = 0.42 + 0.72 * max(0.0, dot(face, normalize(vec3(-0.35 + uPointer.x * 0.6, 0.45, 0.85))));
  vTone = trait.x;
  // A wave of light runs up the skull now and then.
  vGlow = smoothstep(0.16, 0.0, abs(home.y - (mod(uTime * 0.55, 4.0) - 1.4))) * 0.5 + trait.z * (0.25 + uBeat * 0.9) + (1.0 - turn) * 0.4;
  gl_Position = projectionMatrix * viewMatrix * world;
}`

const FRAGMENT = /* glsl */ `
uniform vec3 uPrimary, uSecondary; uniform float uFade;
varying float vTone, vLight, vGlow;
void main() {
  vec3 color = mix(uSecondary, uPrimary, vTone) * vLight;
  gl_FragColor = vec4((color + mix(uPrimary, vec3(1.0), 0.35) * vGlow * vLight) * uFade, 1.0);
}`

export interface Skull { mesh: InstancedMesh; material: ShaderMaterial; geometry: BoxGeometry }

/** The emblem as blocks, ready to put in a scene. Fewer blocks (`grid`) and no lettering suit a smaller place. */
export function buildSkull(image: HTMLImageElement, grid = GRID, lettering = true): Skull {
  const sheet = document.createElement('canvas')
  sheet.width = sheet.height = grid
  const paper = sheet.getContext('2d', { willReadFrequently: true })
  if (!paper) throw new Error('No canvas')
  paper.imageSmoothingQuality = 'high'
  paper.drawImage(image, 0, 0, grid, grid)
  const blocks = logoBlocks(paper.getImageData(0, 0, grid, grid).data, grid).filter((block) => lettering || block.z !== LETTERS_Z)
  const side = 2 / grid
  const geometry = new BoxGeometry(side * 0.94, side * 0.94, side)
  const home = new Float32Array(blocks.length * 3), trait = new Float32Array(blocks.length * 4)
  blocks.forEach((block, i) => {
    home.set([block.x, block.y, block.z], i * 3)
    trait.set([block.tone, block.jaw, block.eye, ((i * 7919) % 1009) / 1009], i * 4)
  })
  geometry.setAttribute('home', new InstancedBufferAttribute(home, 3))
  geometry.setAttribute('trait', new InstancedBufferAttribute(trait, 4))
  const material = new ShaderMaterial({ vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms: { uTime: { value: 0 }, uRise: { value: 0 }, uBurst: { value: 0 }, uMouth: { value: -1 }, uBeat: { value: 0 }, uFade: { value: 1 }, uPointer: { value: new Vector2() }, uPrimary: { value: new Color() }, uSecondary: { value: new Color() } } })
  const mesh = new InstancedMesh(geometry, material, blocks.length)
  mesh.frustumCulled = false
  return { mesh, material, geometry }
}

export class LogoScene {
  private readonly renderer: WebGLRenderer
  private readonly scene = new Scene()
  private readonly camera = new PerspectiveCamera(32, 1, 0.1, 20)
  private readonly material: ShaderMaterial
  private readonly geometry: BoxGeometry
  private readonly holder = new Object3D()
  private readonly pointer: Vector2
  private readonly mesh: InstancedMesh
  private frame = 0
  private last = 0
  private burst = 0
  private push = 0
  private awake = false

  constructor(canvas: HTMLCanvasElement, image: HTMLImageElement, colors: LogoColors) {
    this.renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    const { mesh, material, geometry } = buildSkull(image)
    this.mesh = mesh; this.material = material; this.geometry = geometry
    this.pointer = material.uniforms.uPointer.value as Vector2
    this.holder.add(this.mesh)
    this.scene.add(this.holder, new AmbientLight())
    this.camera.position.set(0, 0, 4.15)
    this.colors(colors)
  }

  colors({ primary, secondary }: LogoColors) {
    // Raw values: the shader writes straight to the screen, so the greens match the page.
    ;(this.material.uniforms.uPrimary.value as Color).setStyle(primary, '')
    ;(this.material.uniforms.uSecondary.value as Color).setStyle(secondary, '')
  }

  resize(width: number, height: number) {
    if (!width || !height) return
    this.renderer.setSize(width, height, false)
    this.camera.aspect = width / height
    this.camera.updateProjectionMatrix()
  }

  /** Where the mouse is, from -1 to 1 each way. */
  look(x: number, y: number) { this.pointer.set(x, y) }

  /** Breaks it apart; it pulls itself back together. */
  shatter() { this.push = 5.2; this.wake() }

  wake() {
    if (this.awake) return
    this.awake = true
    this.last = performance.now()
    const draw = (now: number) => {
      if (!this.awake) return
      this.frame = requestAnimationFrame(draw)
      this.step(Math.min(0.05, (now - this.last) / 1000))
      this.last = now
    }
    this.frame = requestAnimationFrame(draw)
  }

  sleep() { this.awake = false; cancelAnimationFrame(this.frame) }

  step(seconds: number) {
    const { uTime, uRise, uBurst } = this.material.uniforms
    uTime.value += seconds
    uRise.value = Math.min(1, uRise.value + seconds / 2.4)
    this.push += (-this.burst * 16 - this.push * 5) * seconds
    this.burst = Math.max(0, this.burst + this.push * seconds)
    uBurst.value = this.burst
    const ease = 1 - Math.exp(-seconds * 5)
    this.holder.rotation.y += (Math.sin(uTime.value * 0.5) * 0.24 + this.pointer.x * 0.5 - this.holder.rotation.y) * ease
    this.holder.rotation.x += (this.pointer.y * 0.28 - this.holder.rotation.x) * ease
    this.renderer.render(this.scene, this.camera)
  }

  dispose() {
    this.sleep()
    this.mesh.dispose(); this.geometry.dispose(); this.material.dispose(); this.renderer.dispose()
  }
}

import * as THREE from 'three'
import type { StageEvent, StagePart } from './bus'
import {
  BASS_STRINGS,
  DRUM_PIECE,
  FRETS,
  GUITAR_STRINGS,
  KEY_COUNT,
  KEY_LOW,
  decay,
  fretNotes,
  fretPosition,
  isBlackKey,
  keyFor,
  stringOffset,
  type DrumPiece,
} from './layout'

/**
 * The band on a stage, built from plain shapes (no downloaded models): a drum kit, a bass and a
 * guitar with strings that really vibrate from the fret that was played, and three octaves of
 * keys that go down. Everything moves only when the audio engine says a sound was heard.
 */

export interface StageColors {
  primary: string
  secondary: string
  foreground: string
  surface: string
}

export interface StageOptions {
  /** Shake, wobble and vibrate. Off for people who prefer reduced motion: things only light up. */
  motion: boolean
  colors: StageColors
  /** Guitar strings, lowest first (from the song's tuning). */
  guitarStrings?: number[]
  /** Which instrument plays the chords and the lead (stage/instruments.ts). Default: guitar chords, keys lead. */
  chordsOn?: 'guitar' | 'keys'
  leadOn?: 'guitar' | 'keys'
}

const SEGMENTS = 48
const now = () => performance.now() / 1000

interface DrumState {
  mesh: THREE.Object3D
  material: THREE.MeshStandardMaterial
  cymbal: boolean
  baseRotation: THREE.Euler
  baseScaleY: number
  hitAt: number
  velocity: number
}

interface StringState {
  line: THREE.Line
  positions: Float32Array
  material: THREE.LineBasicMaterial
  finger: THREE.Mesh
  open: number
  plucked: number
  velocity: number
  fret: number
  /** When it was let go (Infinity while held or still ringing on its own). */
  releasedAt: number
  /** For timed notes: when to let go. */
  endsAt: number
  muted: boolean
}

interface Neck {
  group: THREE.Group
  strings: StringState[]
  length: number
  tuning: number[]
}

interface KeyState {
  pivot: THREE.Group
  material: THREE.MeshStandardMaterial
  baseColor: THREE.Color
  down: number
  held: boolean
  endsAt: number
}

export class BandScene {
  readonly renderer: THREE.WebGLRenderer
  private readonly scene = new THREE.Scene()
  private readonly camera = new THREE.PerspectiveCamera(40, 2, 0.1, 50)
  private readonly drums = new Map<DrumPiece, DrumState>()
  private readonly bass: Neck
  private guitar: Neck
  private readonly keys: KeyState[] = []
  private readonly glow: THREE.PointLight
  private readonly glowColor: THREE.Color
  private lastActivity = 0
  private frame = 0
  private running = false
  private disposed = false

  constructor(private readonly canvas: HTMLCanvasElement, private options: StageOptions) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' })
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1))
    this.renderer.outputColorSpace = THREE.SRGBColorSpace

    const { colors } = options
    this.glowColor = new THREE.Color(colors.primary)
    this.scene.add(new THREE.HemisphereLight(0xffffff, new THREE.Color(colors.surface), 1.1))
    const key = new THREE.DirectionalLight(0xffffff, 1.6)
    key.position.set(2, 5, 4)
    this.scene.add(key)
    this.glow = new THREE.PointLight(this.glowColor, 0, 6)
    this.glow.position.set(0, 1.2, 0.6)
    this.scene.add(this.glow)

    this.buildFloor()
    this.buildDrums()
    this.bass = this.buildNeck(BASS_STRINGS, -1)
    this.guitar = this.buildNeck(options.guitarStrings ?? GUITAR_STRINGS, 1)
    this.buildKeys()
    this.camera.position.set(0, 2.2, 5)
    this.camera.lookAt(0, 0.95, 0)
  }

  // ---- Building ----

  private material(color: THREE.ColorRepresentation, metal = 0.1, rough = 0.6) {
    return new THREE.MeshStandardMaterial({ color, metalness: metal, roughness: rough, emissive: this.glowColor.clone(), emissiveIntensity: 0 })
  }

  private buildFloor() {
    const floor = new THREE.Mesh(new THREE.CircleGeometry(6, 64), new THREE.MeshStandardMaterial({ color: new THREE.Color(this.options.colors.surface), roughness: 0.95 }))
    floor.rotation.x = -Math.PI / 2
    this.scene.add(floor)
  }

  private buildDrums() {
    const kit = new THREE.Group()
    kit.position.set(0, 0, -0.9)
    this.scene.add(kit)
    const shell = new THREE.Color(this.options.colors.secondary)
    const brass = new THREE.Color('#d6b25e')
    const add = (piece: DrumPiece, mesh: THREE.Mesh, cymbal = false) => {
      kit.add(mesh)
      this.drums.set(piece, { mesh, material: mesh.material as THREE.MeshStandardMaterial, cymbal, baseRotation: mesh.rotation.clone(), baseScaleY: mesh.scale.y, hitAt: -10, velocity: 0 })
    }
    const drum = (radius: number, depth: number) => new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, depth, 40), this.material(shell, 0.2, 0.45))
    const cymbal = (radius: number) => new THREE.Mesh(new THREE.CylinderGeometry(radius, radius * 0.92, 0.02, 48), this.material(brass, 0.85, 0.3))

    const kick = drum(0.45, 0.42)
    kick.rotation.x = Math.PI / 2
    kick.position.set(0, 0.46, 0)
    add('kick', kick)
    const snare = drum(0.3, 0.16)
    snare.position.set(-0.68, 0.78, 0.45)
    snare.rotation.x = 0.18
    add('snare', snare)
    const tomHigh = drum(0.22, 0.2)
    tomHigh.position.set(-0.25, 1.05, -0.05)
    tomHigh.rotation.x = 0.35
    add('tomHigh', tomHigh)
    const tomLow = drum(0.32, 0.4)
    tomLow.position.set(0.78, 0.58, 0.35)
    add('tomLow', tomLow)
    const hat = cymbal(0.3)
    hat.position.set(-1.18, 1.08, 0.3)
    add('hat', hat, true)
    const crash = cymbal(0.45)
    crash.position.set(-0.8, 1.62, -0.35)
    crash.rotation.set(0.45, 0, 0.25)
    add('crash', crash, true)
    const ride = cymbal(0.5)
    ride.position.set(0.95, 1.42, -0.25)
    ride.rotation.set(0.4, 0, -0.2)
    add('ride', ride, true)

    // Stands, so the cymbals aren't floating.
    const stand = new THREE.MeshStandardMaterial({ color: 0x888888, metalness: 0.8, roughness: 0.35 })
    for (const [x, z, height] of [[-1.18, 0.3, 1.08], [-0.8, -0.35, 1.6], [0.95, -0.25, 1.4], [-0.68, 0.45, 0.72]] as const) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, height, 8), stand)
      pole.position.set(x, height / 2, z)
      kit.add(pole)
    }
  }

  /**
   * A bass (side -1, stage left) or guitar (side 1, stage right): the headstock points in over
   * the drums and the body sits out at the side, tilted down like it's being played.
   */
  private buildNeck(tuning: number[], side: 1 | -1): Neck {
    const group = new THREE.Group()
    group.position.set(1.45 * side, 1.45, 0.55)
    group.rotation.set(0, -0.35 * side, -0.32 * side)
    group.scale.x = side
    this.scene.add(group)
    const length = 2.05
    const spacing = tuning.length > 4 ? 0.045 : 0.06
    const width = spacing * (tuning.length + 0.5)
    const wood = new THREE.Color(this.options.colors.secondary).lerp(new THREE.Color('#3b2414'), 0.7)
    const neck = new THREE.Mesh(new THREE.BoxGeometry(length * 0.74, width, 0.06), new THREE.MeshStandardMaterial({ color: wood, roughness: 0.8 }))
    neck.position.set((length * 0.74) / 2, 0, -0.04)
    group.add(neck)
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.32, width * 1.4, 0.05), new THREE.MeshStandardMaterial({ color: wood, roughness: 0.8 }))
    head.position.set(-0.16, 0, -0.04)
    group.add(head)
    group.add(this.guitarBody(tuning.length > 4, length * 0.9, width))
    const chrome = new THREE.MeshStandardMaterial({ color: 0xd8d8d8, metalness: 0.9, roughness: 0.25 })
    tuning.forEach((_, index) => {
      const peg = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.09, 10), chrome)
      peg.position.set(-0.28 + (index % 3) * 0.1, (index < tuning.length / 2 ? 1 : -1) * width * 0.78, -0.02)
      group.add(peg)
    })
    const fretMaterial = new THREE.MeshStandardMaterial({ color: 0xcfcfcf, metalness: 0.9, roughness: 0.25 })
    for (let fret = 1; fret <= FRETS; fret++) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.012, width, 0.015), fretMaterial)
      bar.position.set(fretPosition(fret) * length, 0, 0)
      group.add(bar)
    }
    const strings: StringState[] = tuning.map((open, index) => {
      const positions = new Float32Array((SEGMENTS + 1) * 3)
      const yAt = (index - (tuning.length - 1) / 2) * spacing
      for (let point = 0; point <= SEGMENTS; point++) {
        positions[point * 3] = (point / SEGMENTS) * length
        positions[point * 3 + 1] = yAt
        positions[point * 3 + 2] = 0.03
      }
      const geometry = new THREE.BufferGeometry()
      geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
      const material = new THREE.LineBasicMaterial({ color: new THREE.Color(this.options.colors.foreground) })
      const line = new THREE.Line(geometry, material)
      group.add(line)
      const finger = new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 12), new THREE.MeshBasicMaterial({ color: this.glowColor }))
      finger.visible = false
      finger.position.set(0, yAt, 0.05)
      group.add(finger)
      return { line, positions, material, finger, open, plucked: -10, velocity: 0, fret: 0, releasedAt: Infinity, endsAt: Infinity, muted: false }
    })
    return { group, strings, length, tuning }
  }

  /** A pointed V for the guitar, a horned body for the bass, with pickups, a bridge and knobs. */
  private guitarBody(guitar: boolean, at: number, width: number) {
    const shape = new THREE.Shape()
    if (guitar) {
      shape.moveTo(-0.42, 0.08); shape.lineTo(-0.2, 0.2); shape.lineTo(0.62, 0.62); shape.lineTo(0.52, 0.26); shape.lineTo(0.26, 0)
      shape.lineTo(0.52, -0.26); shape.lineTo(0.62, -0.62); shape.lineTo(-0.2, -0.2); shape.lineTo(-0.42, -0.08)
    } else {
      shape.moveTo(-0.3, 0.1); shape.quadraticCurveTo(-0.34, 0.24, -0.52, 0.34); shape.quadraticCurveTo(-0.2, 0.46, 0, 0.3); shape.quadraticCurveTo(0.3, 0.5, 0.5, 0.3)
      shape.quadraticCurveTo(0.62, 0, 0.48, -0.32); shape.quadraticCurveTo(0.24, -0.48, 0, -0.3); shape.quadraticCurveTo(-0.16, -0.4, -0.36, -0.32); shape.quadraticCurveTo(-0.28, -0.2, -0.3, -0.1)
    }
    shape.closePath()
    const body = new THREE.Group()
    const slab = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.08, bevelEnabled: true, bevelSize: 0.025, bevelThickness: 0.025, bevelSegments: 3, curveSegments: 20 }), this.material(new THREE.Color(this.options.colors.primary).lerp(new THREE.Color('#1a0808'), 0.25), 0.35, 0.3))
    slab.position.z = -0.17
    body.add(slab)
    const black = new THREE.MeshStandardMaterial({ color: 0x121212, roughness: 0.5 })
    const chrome = new THREE.MeshStandardMaterial({ color: 0xd8d8d8, metalness: 0.9, roughness: 0.25 })
    const part = (x: number, y: number, w: number, h: number, finish: THREE.Material) => { const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.05), finish); mesh.position.set(x, y, -0.04); body.add(mesh) }
    part(-0.16, 0, 0.08, width * 1.1, black); part(0.02, 0, 0.08, width * 1.1, black); part(0.19, 0, 0.05, width * 1.2, chrome)
    for (const [x, y] of [[0.3, -0.24], [0.42, -0.34]]) { const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.05, 16), chrome); knob.rotation.x = Math.PI / 2; knob.position.set(x, y, -0.03); body.add(knob) }
    body.position.set(at, 0, 0)
    return body
  }

  private buildKeys() {
    const board = new THREE.Group()
    board.position.set(0, 0.72, 1.75)
    this.scene.add(board)
    const whiteWidth = 0.15
    const whites = Array.from({ length: KEY_COUNT }, (_, index) => KEY_LOW + index).filter((midi) => !isBlackKey(midi)).length
    const left = -(whites * whiteWidth) / 2
    const base = new THREE.Mesh(new THREE.BoxGeometry(whites * whiteWidth + 0.2, 0.12, 0.75), new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.6 }))
    base.position.set(0, -0.08, -0.05)
    board.add(base)
    let white = 0
    for (let index = 0; index < KEY_COUNT; index++) {
      const black = isBlackKey(KEY_LOW + index)
      const keyLength = black ? 0.36 : 0.6
      const color = new THREE.Color(black ? 0x1b1b1b : 0xf2f2ee)
      const material = new THREE.MeshStandardMaterial({ color, roughness: 0.4, emissive: this.glowColor.clone(), emissiveIntensity: 0 })
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(black ? 0.09 : whiteWidth - 0.012, black ? 0.08 : 0.06, keyLength), material)
      // The key turns around its back edge, like a real key.
      const pivot = new THREE.Group()
      const x = black ? left + white * whiteWidth : left + (white + 0.5) * whiteWidth
      pivot.position.set(x, black ? 0.05 : 0, -0.3)
      mesh.position.set(0, 0, keyLength / 2)
      pivot.add(mesh)
      board.add(pivot)
      this.keys.push({ pivot, material, baseColor: color, down: 0, held: false, endsAt: 0 })
      if (!black) white += 1
    }
  }

  // ---- Events ----

  handle(event: StageEvent) {
    const time = now()
    this.lastActivity = time
    this.wake()
    if (event.kind === 'stop') {
      for (const neck of [this.bass, this.guitar]) for (const string of neck.strings) string.releasedAt = Math.min(string.releasedAt, time)
      for (const key of this.keys) key.held = false
      return
    }
    if (event.kind === 'hit') {
      const drum = this.drums.get(DRUM_PIECE[event.voice])
      if (drum) {
        drum.hitAt = time
        drum.velocity = Math.max(0.25, event.velocity)
      }
      if (event.voice === 'kick') this.glow.intensity = 3 * event.velocity
      return
    }
    if (event.part === 'bass') return this.handleNeck(this.bass, event, time)
    const on = event.part === 'lead' ? (this.options.leadOn ?? 'keys') : (this.options.chordsOn ?? 'guitar')
    if (on === 'keys') return this.handleKeys(event, time)
    this.handleNeck(this.guitar, event, time)
  }

  private handleNeck(neck: Neck, event: Extract<StageEvent, { part: StagePart }>, time: number) {
    const fretted = fretNotes(event.notes, neck.tuning)
    if (event.kind === 'off') {
      for (const { string } of fretted) neck.strings[string].releasedAt = time
      return
    }
    // A new chord replaces whatever the strings were doing.
    if (neck === this.guitar || event.notes.length > 1) for (const string of neck.strings) string.releasedAt = Math.min(string.releasedAt, time)
    for (const { string, fret } of fretted) {
      const state = neck.strings[string]
      state.plucked = time
      state.velocity = Math.max(0.3, event.velocity)
      state.fret = fret
      state.releasedAt = Infinity
      state.endsAt = event.seconds !== undefined ? time + event.seconds : Infinity
      state.muted = Boolean(event.muted)
    }
  }

  private handleKeys(event: Extract<StageEvent, { part: StagePart }>, time: number) {
    for (const note of event.notes) {
      const key = this.keys[keyFor(note)]
      if (!key) continue
      if (event.kind === 'off') {
        key.held = false
        key.endsAt = time
      } else {
        key.held = event.seconds === undefined
        key.endsAt = event.seconds !== undefined ? time + Math.max(0.08, event.seconds) : Infinity
        key.down = Math.max(key.down, 0.5)
      }
    }
  }

  // ---- Drawing ----

  resize(width: number, height: number) {
    if (width <= 0 || height <= 0) return
    this.renderer.setSize(width, height, false)
    this.camera.aspect = width / height
    // Keep the whole band in view on narrow screens by stepping back.
    const fit = Math.max(1, 2.5 / this.camera.aspect)
    this.camera.position.set(0, 2.2 * Math.min(fit, 1.6), 5 * fit)
    this.camera.lookAt(0, 0.95, 0)
    this.camera.updateProjectionMatrix()
    this.lastActivity = now()
    this.wake()
  }

  setOptions(options: Partial<StageOptions>) {
    this.options = { ...this.options, ...options }
    if (options.colors) {
      this.glowColor.set(options.colors.primary)
      this.glow.color.set(options.colors.primary)
    }
    if (options.guitarStrings && options.guitarStrings.join() !== this.guitar.tuning.join()) {
      this.scene.remove(this.guitar.group)
      disposeTree(this.guitar.group)
      this.guitar = this.buildNeck(options.guitarStrings, 1)
    }
    this.lastActivity = now()
    this.wake()
  }

  /** Starts drawing if it was asleep. It goes back to sleep a few seconds after the last sound. */
  wake() {
    if (this.running || this.disposed) return
    this.running = true
    this.frame = requestAnimationFrame(this.draw)
  }

  sleep() {
    this.running = false
    cancelAnimationFrame(this.frame)
  }

  private readonly draw = () => {
    if (!this.running) return
    const time = now()
    this.animate(time)
    this.renderer.render(this.scene, this.camera)
    if (time - this.lastActivity > 4) {
      this.running = false
      return
    }
    this.frame = requestAnimationFrame(this.draw)
  }

  private animate(time: number) {
    const motion = this.options.motion
    for (const drum of this.drums.values()) {
      const amount = decay(time - drum.hitAt, drum.velocity, drum.cymbal ? 0.5 : 0.12)
      drum.material.emissiveIntensity = amount * 0.9
      if (!motion) continue
      if (drum.cymbal) {
        const swing = decay(time - drum.hitAt, drum.velocity, 0.7) * 0.22 * Math.sin((time - drum.hitAt) * 18)
        drum.mesh.rotation.set(drum.baseRotation.x + swing, drum.baseRotation.y, drum.baseRotation.z + swing * 0.6)
      } else {
        drum.mesh.scale.y = drum.baseScaleY * (1 - amount * 0.12)
      }
    }
    this.glow.intensity *= 0.9

    for (const neck of [this.bass, this.guitar]) {
      for (const string of neck.strings) {
        if (time >= string.endsAt && string.releasedAt === Infinity) string.releasedAt = string.endsAt
        const age = time - string.plucked
        const damp = string.releasedAt === Infinity ? 1 : Math.exp(-(time - string.releasedAt) / (string.muted ? 0.03 : 0.09))
        const strength = string.velocity * damp * (string.muted ? 0.5 : 1)
        const fretX = fretPosition(string.fret)
        const pitch = string.open + string.fret
        const alive = decay(age, strength, 0.9) > 0.01
        for (let point = 0; point <= SEGMENTS; point++) {
          const x = point / SEGMENTS
          const offset = motion && alive ? stringOffset(x, age, strength, fretX, pitch) * 0.035 : 0
          string.positions[point * 3 + 2] = 0.03 + offset
        }
        string.line.geometry.attributes.position.needsUpdate = true
        string.material.color.set(this.options.colors.foreground).lerp(this.glowColor, Math.min(1, decay(age, strength, 0.5)))
        string.finger.visible = alive && string.fret > 0 && damp > 0.2
        if (string.finger.visible) {
          const between = (fretPosition(string.fret - 1) + fretX) / 2
          string.finger.position.x = between * neck.length
        }
      }
    }

    for (const key of this.keys) {
      const target = key.held || time < key.endsAt ? 1 : 0
      key.down += (target - key.down) * 0.45
      if (key.down < 0.001) key.down = 0
      key.pivot.rotation.x = motion ? key.down * 0.09 : 0
      key.material.emissiveIntensity = key.down * 0.8
    }
  }

  dispose() {
    this.disposed = true
    this.sleep()
    disposeTree(this.scene)
    this.renderer.dispose()
  }
}

function disposeTree(root: THREE.Object3D) {
  root.traverse((object) => {
    const mesh = object as THREE.Mesh
    mesh.geometry?.dispose()
    const material = mesh.material as THREE.Material | THREE.Material[] | undefined
    if (Array.isArray(material)) material.forEach((item) => item.dispose())
    else material?.dispose()
  })
}

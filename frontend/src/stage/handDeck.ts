import {
  AmbientLight, CanvasTexture, CircleGeometry, Color, CylinderGeometry, DirectionalLight, DynamicDrawUsage, ExtrudeGeometry, Group, InstancedMesh, LatheGeometry, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  Object3D, PCFShadowMap, PerspectiveCamera, PlaneGeometry, PointLight, Raycaster, RingGeometry, Scene, Shape, SphereGeometry, SRGBColorSpace, TorusGeometry, Vector2, Vector3, WebGLRenderer, type BufferGeometry, type Material,
} from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

/**
 * Your AI at the controls: a skeleton hand works a glowing deck, one button per step of a song. It never
 * presses the red one. That's Record, and it waits for you.
 */
export interface DeckColors { background: string; surface: string; primary: string; secondary: string; foreground: string }

/** The jobs an AI does, in order, and what the deck's screen says while it does them. */
export const DECK_STEPS = [
  { label: 'WRITE', says: 'Writing the words' },
  { label: 'SUNO', says: 'Filling in Suno' },
  { label: 'SET UP', says: 'Setting up the song' },
  { label: 'TAKES', says: 'Picking your best takes' },
  { label: 'FINISH', says: 'Finishing your vocal' },
] as const
export const RECORD = DECK_STEPS.length
export const YOUR_TURN = 'Your turn: press Record'

const TRAVEL = 0.75, PRESS = 0.34, REST = 0.75, WAIT = 4.2
const TURN = TRAVEL + PRESS + REST

export interface DeckMoment { button: number; phase: 'travel' | 'press' | 'rest' | 'wait'; at: number }

/** Where the hand is in its round, from seconds since the round began. After the last job it waits by Record. */
export function deckMoment(seconds: number): DeckMoment {
  const time = ((seconds % (TURN * RECORD + WAIT)) + TURN * RECORD + WAIT) % (TURN * RECORD + WAIT)
  if (time >= TURN * RECORD) return { button: RECORD, phase: 'wait', at: (time - TURN * RECORD) / WAIT }
  const button = Math.floor(time / TURN), into = time - button * TURN
  if (into < TRAVEL) return { button, phase: 'travel', at: into / TRAVEL }
  if (into < TRAVEL + PRESS) return { button, phase: 'press', at: (into - TRAVEL) / PRESS }
  return { button, phase: 'rest', at: (into - TRAVEL - PRESS) / REST }
}

/** The start of a button's turn, so clicking it sends the hand there next. */
export const turnStart = (button: number) => TURN * button

const RED = '#EF4444'
const NOTES = 28
const UP = new Vector3(0, 1, 0)
const smooth = (t: number) => t * t * (3 - 2 * t)

/** A bone from one point to another: a shaft with a knuckle at each end. */
function bone(from: Vector3, to: Vector3, width: number, material: Material): Mesh {
  const length = from.distanceTo(to), w = width
  const outline = [[0, 0], [0.6, 0.02], [0.98, 0.1], [1, 0.2], [0.78, 0.34], [0.56, 0.5]].map(([x, y]) => new Vector2(x * w, y * w * 2.4))
  const profile = [...outline, ...outline.slice().reverse().map((point) => new Vector2(point.x * 0.92, length - point.y))]
  const mesh = new Mesh(new LatheGeometry(profile, 16), material)
  mesh.position.copy(from)
  mesh.quaternion.setFromUnitVectors(UP, to.clone().sub(from).normalize())
  mesh.castShadow = true
  return mesh
}

function noteShape(): BufferGeometry {
  const head = new SphereGeometry(0.1, 12, 8).scale(1.25, 0.85, 0.6).rotateZ(0.35)
  const stem = new CylinderGeometry(0.022, 0.022, 0.42, 6).translate(0.1, 0.22, 0)
  const flag = new CylinderGeometry(0.03, 0.012, 0.2, 6).rotateZ(0.9).translate(0.18, 0.36, 0)
  const all = mergeGeometries([head, stem, flag])
  ;[head, stem, flag].forEach((part) => part.dispose())
  return all
}

interface Key { cap: Group; face: MeshStandardMaterial; ring: MeshBasicMaterial; label: MeshBasicMaterial; spot: Vector3; down: number; glow: number }

export class HandDeck {
  private readonly renderer: WebGLRenderer
  private readonly scene = new Scene()
  private readonly camera = new PerspectiveCamera(30, 1, 0.1, 60)
  private readonly rig = new Group()
  private readonly hand = new Group()
  private readonly keys: Key[] = []
  private readonly pointer = new Vector2()
  private readonly ray = new Raycaster()
  private readonly deckMat = new MeshStandardMaterial({ roughness: 0.55, metalness: 0.35 })
  private readonly wellMat = new MeshStandardMaterial({ roughness: 0.8, metalness: 0.2 })
  private readonly boneMat = new MeshStandardMaterial({ roughness: 0.5, metalness: 0.05 })
  private readonly jointMat = new MeshStandardMaterial({ roughness: 0.4, emissiveIntensity: 1.3 })
  private readonly trimMat = new MeshBasicMaterial()
  private readonly noteMat = new MeshStandardMaterial({ roughness: 0.4, emissiveIntensity: 0.7 })
  private readonly waveMat: MeshBasicMaterial[] = []
  private readonly waves: Mesh[] = []
  private readonly glowLight = new PointLight('#fff', 26, 9)
  private readonly edgeLight = new PointLight('#fff', 40, 14)
  private readonly notes: InstancedMesh
  private readonly noteState = Array.from({ length: NOTES }, () => ({ life: 0, place: new Vector3(), speed: new Vector3(), spin: 0 }))
  private readonly dummy = new Object3D()
  private readonly screen = document.createElement('canvas')
  private readonly screenMap: CanvasTexture
  private readonly from = new Vector3(0.6, 1.7, 0.4)
  private readonly tip = new Vector3(0.6, 1.7, 0.4)
  private nextNote = 0
  private clock = -0.4
  private life = 0
  private lastPress = -1
  private lastTurn = -1
  private sung = 0
  private said = ''
  private colorSet: DeckColors
  private frame = 0
  private last = 0
  private awake = false

  constructor(canvas: HTMLCanvasElement, colors: DeckColors) {
    this.colorSet = colors
    this.renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = PCFShadowMap
    this.screen.width = 1024; this.screen.height = 224
    this.screenMap = new CanvasTexture(this.screen)
    this.screenMap.colorSpace = SRGBColorSpace
    this.screenMap.anisotropy = 4

    this.buildDeck()
    this.buildHand()
    this.notes = new InstancedMesh(noteShape(), this.noteMat, NOTES)
    this.notes.instanceMatrix.setUsage(DynamicDrawUsage)
    this.notes.frustumCulled = false
    this.rig.add(this.hand, this.notes)

    const sun = new DirectionalLight('#ffffff', 2.6)
    sun.position.set(-3.2, 7.5, 4.2)
    sun.castShadow = true
    sun.shadow.mapSize.set(1024, 1024)
    Object.assign(sun.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 1, far: 18 })
    sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03; sun.shadow.radius = 5
    this.edgeLight.position.set(4.6, 2.6, -3.4)
    this.scene.add(this.rig, sun, new AmbientLight('#ffffff', 0.75), this.edgeLight)
    this.rig.add(this.glowLight)
    this.colors(colors)
    this.say(DECK_STEPS[0].says)
    this.step(0)
  }

  private buildDeck() {
    const body = new Mesh(new RoundedBoxGeometry(7, 0.8, 4.3, 5, 0.26), this.deckMat)
    body.position.y = -0.4
    body.receiveShadow = body.castShadow = true
    // A lit strip round the middle, with the same corners as the body.
    const w = 3.54, d = 2.19, r = 0.3, outline = new Shape()
    outline.moveTo(-w + r, -d).lineTo(w - r, -d).quadraticCurveTo(w, -d, w, -d + r).lineTo(w, d - r).quadraticCurveTo(w, d, w - r, d).lineTo(-w + r, d).quadraticCurveTo(-w, d, -w, d - r).lineTo(-w, -d + r).quadraticCurveTo(-w, -d, -w + r, -d)
    const trim = new Mesh(new ExtrudeGeometry(outline, { depth: 0.07, bevelEnabled: false, curveSegments: 8 }), this.trimMat)
    trim.rotation.x = -Math.PI / 2
    trim.position.y = -0.46
    const face = new Mesh(new RoundedBoxGeometry(4.5, 0.12, 1.24, 3, 0.05), this.wellMat)
    face.position.set(-0.98, 0.05, -1.12)
    face.receiveShadow = true
    const glass = new Mesh(new PlaneGeometry(4.26, 0.94), new MeshBasicMaterial({ map: this.screenMap }))
    glass.rotation.x = -Math.PI / 2
    glass.position.set(-0.98, 0.116, -1.12)
    this.rig.add(body, trim, face, glass)
    for (const x of [-3.22, 3.22]) for (const z of [-1.87, 1.87]) {
      const screw = new Mesh(new CylinderGeometry(0.075, 0.075, 0.05, 6), this.boneMat)
      screw.position.set(x, 0.015, z)
      this.rig.add(screw)
    }

    DECK_STEPS.forEach(({ label }, index) => {
      const x = (index - (RECORD - 1) / 2) * 1.3
      this.addKey(new RoundedBoxGeometry(1.02, 0.42, 1.02, 5, 0.13), new RoundedBoxGeometry(1.18, 0.1, 1.18, 3, 0.05), label, new Vector3(x, 0, 0.86), 0.21)
    })
    this.addKey(new CylinderGeometry(0.56, 0.62, 0.42, 40), new CylinderGeometry(0.76, 0.78, 0.1, 40), 'REC', new Vector3(2.38, 0, -1.12), 0.21)
    for (let i = 0; i < 3; i++) {
      const material = new MeshBasicMaterial({ color: RED, transparent: true, opacity: 0, depthWrite: false })
      const wave = new Mesh(new TorusGeometry(0.8, 0.028, 8, 56), material)
      wave.rotation.x = Math.PI / 2
      wave.position.set(2.38, 0.2, -1.12)
      this.waveMat.push(material); this.waves.push(wave); this.rig.add(wave)
    }
  }

  private addKey(shape: BufferGeometry, wellShape: BufferGeometry, text: string, place: Vector3, half: number) {
    const cap = new Group(), red = text === 'REC'
    const face = new MeshStandardMaterial({ roughness: 0.38, metalness: 0.05 })
    const block = new Mesh(shape, face)
    block.position.y = half; block.castShadow = block.receiveShadow = true
    const paper = document.createElement('canvas')
    paper.width = paper.height = 256
    const pen = paper.getContext('2d')!
    pen.fillStyle = '#fff'; pen.textAlign = 'center'; pen.textBaseline = 'middle'
    pen.font = `900 ${red ? 74 : text.length > 5 ? 54 : 60}px "Arial Black", Inter, system-ui, sans-serif`
    pen.fillText(text, 128, 134, 224)
    const map = new CanvasTexture(paper)
    map.anisotropy = 4
    const label = new MeshBasicMaterial({ map, transparent: true, depthWrite: false })
    const print = new Mesh(new PlaneGeometry(0.98, 0.98), label)
    print.rotation.x = -Math.PI / 2; print.position.y = half * 2 + 0.006
    cap.add(block, print)
    cap.position.copy(place).setY(0.08)
    const well = new Mesh(wellShape, this.wellMat)
    well.position.copy(place).setY(0.04); well.receiveShadow = true
    const ring = new MeshBasicMaterial({ transparent: true, opacity: 0.25, depthWrite: false })
    const halo = new Mesh(red ? new RingGeometry(0.77, 0.84, 48) : new RingGeometry(0.84, 0.9, 4, 1), ring)
    halo.rotation.set(-Math.PI / 2, 0, red ? 0 : Math.PI / 4); halo.position.copy(place).setY(0.012)
    block.userData.key = this.keys.length
    this.rig.add(well, halo, cap)
    this.keys.push({ cap, face, ring, label, spot: place.clone().setY(0.08 + half * 2), down: 0, glow: 0 })
  }

  /** Built around the tip of the pointing finger, so moving the hand puts the fingertip exactly there. */
  private buildHand() {
    const at = (x: number, y: number, z: number) => new Vector3(x, y, z)
    const add = (points: Vector3[], width: number) => points.slice(1).forEach((point, i) => {
      this.hand.add(bone(points[i], point, width * (1 + i * 0.12), this.boneMat))
      const joint = new Mesh(new SphereGeometry(width * 0.8, 14, 10), this.jointMat)
      joint.position.copy(points[i + 1])
      this.hand.add(joint)
    })
    const wrist = at(0.62, 2.5, -1.62)
    // Pointing finger, then three curled ones, then the thumb.
    add([at(0, 0.02, 0), at(0.02, 0.46, -0.1), at(0.06, 0.98, -0.28), at(0.14, 1.66, -0.62), wrist.clone().add(at(-0.2, 0, 0.06))], 0.115)
    ;[[0.46, 0], [0.76, 0.05], [1.03, 0.13]].forEach(([x, short], i) => add([
      at(x - 0.04, 1.12 + short, -0.46), at(x - 0.02, 0.98 + short, -0.06), at(x, 1.34 + short, 0.12), at(x, 1.76 + short * 0.3, -0.52 - short), wrist.clone().add(at(-0.04 + i * 0.13, 0.02, 0)),
    ], 0.11 - i * 0.008))
    add([at(0.16, 1.06, 0.06), at(-0.22, 1.32, -0.12), at(-0.3, 1.86, -0.72), wrist.clone().add(at(-0.24, -0.04, 0.1))], 0.115)
    ;[[-0.17, 0], [0, 0.08], [0.17, 0.02]].forEach(([x, y]) => {
      const pebble = new Mesh(new SphereGeometry(0.17, 14, 10), this.boneMat)
      pebble.position.copy(wrist).add(at(x, y + 0.1, -0.1)); pebble.castShadow = true
      this.hand.add(pebble)
    })
    const elbow = at(1.9, 7.4, -5.6)
    this.hand.add(
      bone(wrist.clone().add(at(-0.13, 0.2, -0.2)), elbow.clone().add(at(-0.16, 0, 0)), 0.17, this.boneMat),
      bone(wrist.clone().add(at(0.17, 0.2, -0.2)), elbow.clone().add(at(0.22, 0, 0)), 0.14, this.boneMat),
    )
    // The cable between the arm bones: this one is a machine's.
    const cable = new Mesh(new CylinderGeometry(0.045, 0.045, wrist.distanceTo(elbow), 8), this.trimMat)
    cable.position.copy(wrist).lerp(elbow, 0.5)
    cable.quaternion.setFromUnitVectors(UP, elbow.clone().sub(wrist).normalize())
    this.hand.add(cable)
    this.hand.rotation.y = -0.16
  }

  colors(colors: DeckColors) {
    this.colorSet = colors
    const { background, surface, primary, secondary, foreground } = colors
    this.deckMat.color.set(surface).lerp(new Color(foreground), 0.05)
    this.wellMat.color.set(background).multiplyScalar(0.7)
    this.boneMat.color.set(foreground)
    this.jointMat.color.set(secondary); this.jointMat.emissive.set(primary)
    this.trimMat.color.set(primary)
    this.noteMat.color.set(primary); this.noteMat.emissive.set(primary)
    this.edgeLight.color.set(secondary); this.glowLight.color.set(primary)
    this.keys.forEach((key, index) => {
      key.ring.color.set(index === RECORD ? RED : primary)
      key.face.emissive.set(index === RECORD ? RED : primary)
    })
    this.draw()
  }

  private say(text: string) {
    if (text === this.said) return
    this.said = text
    this.draw()
  }

  private draw() {
    const pen = this.screen.getContext('2d')
    if (!pen) return
    const { width, height } = this.screen, yours = this.said === YOUR_TURN || this.sung > 0
    const ink = yours ? '#FCA5A5' : this.colorSet.primary
    pen.fillStyle = '#030706'; pen.fillRect(0, 0, width, height)
    pen.fillStyle = ink
    pen.globalAlpha = 0.07
    for (let y = 0; y < height; y += 8) pen.fillRect(0, y, width, 3)
    pen.globalAlpha = 1
    pen.textBaseline = 'middle'; pen.textAlign = 'left'
    pen.font = '900 78px "Arial Black", Inter, system-ui, sans-serif'
    pen.fillText(this.said, 44, height / 2 + 4, width - 88)
    this.screenMap.needsUpdate = true
  }

  resize(width: number, height: number) {
    if (!width || !height) return
    this.renderer.setSize(width, height, false)
    this.camera.aspect = width / height
    // The whole deck stays in view in a tall box as well as a wide one.
    const back = Math.max(13.6, 16.9 / Math.min(1.25, this.camera.aspect))
    this.camera.position.set(-0.27, 0.72, 0.9).normalize().multiplyScalar(back)
    this.camera.position.y += 0.5
    this.camera.lookAt(0.05, 0.5, 0)
    this.camera.updateProjectionMatrix()
    if (!this.awake) this.renderer.render(this.scene, this.camera)
  }

  look(x: number, y: number) { this.pointer.set(x, y) }

  /** Which button is under a point on the canvas, given from -1 to 1 each way. */
  keyAt(x: number, y: number): number | undefined {
    this.ray.setFromCamera(new Vector2(x, y), this.camera)
    const hit = this.ray.intersectObjects(this.keys.map((key) => key.cap), true).find((item) => item.object.userData.key !== undefined)
    return hit?.object.userData.key as number | undefined
  }

  /** Your click. The hand goes to press a job for you; Record you press yourself. */
  press(button: number) {
    if (button === RECORD) {
      this.keys[RECORD].down = 1; this.keys[RECORD].glow = 1
      this.sung = 3.4
      this.burst(this.keys[RECORD].spot, 14)
      this.clock = turnStart(RECORD)
      this.said = ''
      this.say('That’s you. Sing!')
    } else {
      this.sung = 0
      this.clock = turnStart(button)
      this.lastTurn = -1
    }
  }

  private burst(from: Vector3, count: number) {
    for (let i = 0; i < count; i++) {
      const turn = this.nextNote++, note = this.noteState[turn % NOTES]
      // The golden angle: notes one at a time spread out as evenly as a whole ring of them.
      const way = turn * 2.4
      note.life = 1
      note.place.copy(from)
      note.speed.set(Math.cos(way) * (0.8 + (turn % 3) * 0.4), 2.4 + (turn % 4) * 0.45, Math.sin(way) * 0.9 + 0.3)
      note.spin = way
    }
  }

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

  /** One picture with nothing moving, for people who turn motion off: the hand waiting by Record. */
  still() {
    this.clock = turnStart(RECORD) + WAIT * 0.5
    this.step(0)
  }

  step(seconds: number) {
    this.life += seconds; this.clock += seconds
    const now = deckMoment(Math.max(0, this.clock)), record = this.keys[RECORD].spot
    const turn = Math.floor(Math.max(0, this.clock) / (TURN * RECORD + WAIT)) * 10 + now.button
    if (turn !== this.lastTurn) { this.lastTurn = turn; this.from.copy(this.tip); if (now.button < RECORD) this.sung = 0 }

    // The hand
    const goal = this.keys[now.button].spot
    if (now.phase === 'travel') {
      this.tip.lerpVectors(this.from, goal, smooth(now.at))
      this.tip.y = this.from.y + (goal.y + 0.42 - this.from.y) * smooth(now.at) + Math.sin(now.at * Math.PI) * 0.5
    } else if (now.phase === 'press') {
      const dip = now.at < 0.45 ? smooth(now.at / 0.45) : 1
      this.tip.set(goal.x, goal.y + 0.42 - dip * 0.62, goal.z)
      if (now.at >= 0.4 && this.lastPress !== turn) {
        this.lastPress = turn
        this.keys[now.button].glow = 1
        this.burst(goal, 7)
        this.say(DECK_STEPS[now.button].says)
      }
      this.keys[now.button].down = Math.max(0, Math.min(1, (0.62 * dip - 0.42) / 0.2))
    } else if (now.phase === 'rest') {
      this.tip.y = goal.y - 0.2 + smooth(Math.min(1, now.at * 1.4)) * 0.85
    } else {
      // Held back, well clear of Record, so it's plainly yours.
      const arrive = smooth(Math.min(1, now.at * 5))
      this.tip.lerp(new Vector3(record.x - 1.5, record.y + 1.15 + Math.sin(this.life * 3) * 0.1, record.z - 0.1), arrive * (seconds ? 0.12 : 1))
      if (this.sung <= 0) this.say(YOUR_TURN)
    }
    this.hand.position.copy(this.tip)
    this.hand.rotation.z = Math.sin(this.life * 1.7) * 0.025
    this.hand.rotation.x = Math.sin(this.life * 1.2) * 0.02

    // Buttons, sound and light
    const invite = now.phase === 'wait' || this.sung > 0
    this.sung = Math.max(0, this.sung - seconds)
    this.keys.forEach((key, index) => {
      if (!(now.phase === 'press' && index === now.button)) key.down = Math.max(0, key.down - seconds * 5)
      key.glow = Math.max(index === RECORD && invite ? 0.55 + Math.sin(this.life * 6) * 0.35 : 0, key.glow - seconds * 0.55)
      key.cap.position.y = 0.08 - key.down * 0.2
      const base = index === RECORD ? RED : this.colorSet.secondary
      key.face.color.set(base).multiplyScalar(index === RECORD ? 0.75 : 0.42).lerp(new Color(index === RECORD ? RED : this.colorSet.primary), key.glow)
      key.face.emissiveIntensity = key.glow * (index === RECORD ? 0.75 : 0.5)
      key.ring.opacity = 0.22 + key.glow * 0.78
      key.label.color.set(index !== RECORD && key.glow > 0.35 ? this.colorSet.background : '#ffffff')
    })
    const lit = this.keys[now.button]
    this.glowLight.position.copy(lit.spot).setY(1.1)
    this.glowLight.color.set(now.button === RECORD ? RED : this.colorSet.primary)
    this.glowLight.intensity = 3 + lit.glow * 16
    this.waves.forEach((wave, i) => {
      const t = (this.life * (this.sung > 0 ? 1.1 : 0.6) + i / 3) % 1
      wave.scale.setScalar(1 + t * (this.sung > 0 ? 2.2 : 0.75))
      this.waveMat[i].opacity = invite ? (1 - t) * (this.sung > 0 ? 0.9 : 0.6) : 0
    })
    if (this.sung > 0 && Math.random() < seconds * 7) this.burst(record, 1)

    this.noteState.forEach((note, i) => {
      note.life = Math.max(0, note.life - seconds * 0.62)
      note.speed.y -= seconds * 1.5
      note.place.addScaledVector(note.speed, seconds)
      this.dummy.position.copy(note.place)
      this.dummy.rotation.set(-0.5, Math.sin(note.spin + this.life * 2) * 0.7, Math.sin(note.spin * 3 + this.life) * 0.4)
      this.dummy.scale.setScalar(note.life ? Math.min(1, note.life * 3) * Math.min(1, (1 - note.life) * 9 + 0.2) * 1.15 : 0)
      this.dummy.updateMatrix()
      this.notes.setMatrixAt(i, this.dummy.matrix)
    })
    this.notes.instanceMatrix.needsUpdate = true

    const ease = seconds ? 1 - Math.exp(-seconds * 4) : 1
    this.rig.rotation.y += (0.1 + Math.sin(this.life * 0.45) * 0.06 + this.pointer.x * 0.2 - this.rig.rotation.y) * ease
    this.rig.rotation.x += (this.pointer.y * 0.09 - this.rig.rotation.x) * ease
    this.rig.position.y = Math.sin(this.life * 1.1) * 0.05
    this.renderer.render(this.scene, this.camera)
  }

  dispose() {
    this.sleep()
    this.scene.traverse((item) => {
      if (!(item instanceof Mesh)) return
      item.geometry.dispose()
      for (const material of [item.material].flat() as (Material & { map?: { dispose: () => void } | null })[]) { material.map?.dispose(); material.dispose() }
    })
    this.notes.dispose()
    this.renderer.dispose()
  }
}

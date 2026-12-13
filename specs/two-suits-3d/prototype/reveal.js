import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { ParametricGeometry } from 'three/addons/geometries/ParametricGeometry.js'
import { canvas as paint, face, texture } from './paint.js'

const smooth = (x, a, b) => T.MathUtils.smoothstep(x, a, b)
const lit = (color, opts) => new T.MeshPhongMaterial({color, specular: 0x281c17, shininess: 24, ...opts})
function mesh(parent, geometry, material, x = 0, y = 0, z = 0) {
  const part = new T.Mesh(geometry, material)
  part.position.set(x, y, z)
  part.castShadow = part.receiveShadow = true
  parent.add(part)
  return part
}

// s measures distance from the fingertip. The pad flattens against the tile;
// the nail and two joint creases follow the same curved dorsal surface.
function makeThumb() {
  const thumb = new T.Group()
  const cap = s => Math.sqrt(1 - Math.max(0, 1 - s / .335) ** 2)
  const width = s => cap(s) * (.325 - .055 * smooth(s,.39,.69) + .164 * smooth(s,.82,1.7))
  const center = s => .207 * smooth(s,.53,1.75)
  const depth = (s, cos) => .231 + .229 * cos * cap(s) + .032 * smooth(s,.5,.81) - .72 * smooth(s,1.32,2.8)
  const surface = (s, x) => depth(s, Math.sqrt(1 - (x / width(s)) ** 2))
  const skin = new ParametricGeometry((u, v, p) => {
    const s = (1 - v) * 2.85 + .000001, a = u * Math.PI * 2
    p.set(center(s) + width(s) * Math.sin(a), -s, depth(s, Math.cos(a)))
  }, 44, 96)
  const colors = [], peach = new T.Color(0xffbd8d), blush = new T.Color(0xec7961)
  for (let i=0; i<skin.attributes.position.count; i++) {
    const s = -skin.attributes.position.getY(i)
    const tint = .43 * (1 - smooth(s,.03,.43)) + .27 * Math.exp(-((s-.73)**2)/.022)
    colors.push(...peach.clone().lerp(blush,tint).toArray())
  }
  skin.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  mesh(thumb, skin, lit(0xffffff,{vertexColors:true}))

  const nail = new ParametricGeometry((u, v, p) => {
    const r = Math.sin((u-.5)*Math.PI), x = .203*r
    const s = .325 + (.5-v)*.445*Math.sqrt(1-.999*r**4)
    p.set(center(s)+x, -s, surface(s,x) + .009 + .015*(1-r*r))
  }, 36, 36)
  const polish = []
  for (let i=0; i<nail.attributes.position.count; i++) {
    const s = -nail.attributes.position.getY(i), x = nail.attributes.position.getX(i)
    const color = new T.Color(0xffb2a1).lerp(new T.Color(0xffecce), 1-smooth(s-.62*x*x,.137,.155))
    color.lerp(new T.Color(0xffdcc2),smooth(s-2*x*x,.485,.51))
    polish.push(...color.toArray())
  }
  nail.setAttribute('color',new T.Float32BufferAttribute(polish,3))
  mesh(thumb,nail,lit(0xffffff,{vertexColors:true,specular:0x854c3d,shininess:52}))
  const crease = lit(0xe79168)
  for (const offset of [.67,.735]) {
    const curve = Array.from({length:12}, (_,i) => {
      const x = (i/11-.5)*(offset===.67 ? .30 : .21), s = offset - .93*x*x
      return new T.Vector3(center(s)+x,-s,surface(s,x))
    })
    mesh(thumb,new T.TubeGeometry(new T.CatmullRomCurve3(curve),16,.006,5),crease)
  }
  return thumb
}

function makeGrip(parent) {
  const skin = lit(0xffb586)
  const sphere = new T.SphereGeometry(1,32,20)
  const palm = new ParametricGeometry((u,v,p) => {
    const s = (1-v)*2.74+.000001, a = u*2*Math.PI
    const r = Math.sqrt(1-Math.max(0,1-s/.56)**2)
    const wrist = smooth(s,.42,2.45)
    const x = .447+.99*wrist + (.487+.052*wrist)*r*Math.sin(a)
    const z = -.47+.434*smooth(s,.06,1.65) + (.45+.157*smooth(s,.13,.82))*r*Math.cos(a)
    p.set(x, .546-s, z)
  },40,48)
  mesh(parent,palm,skin)
  for (let i=0; i<4; i++) {
    const r = .18-i*.009, y = .49-i*.33, x = -.46+.023*i
    const finger = mesh(parent,new T.CapsuleGeometry(r,1.09,8,24),skin,x+.555,y,-.502)
    finger.rotation.z = 1.592-i*.06
    mesh(parent,sphere,skin,x,y-.02,-.33).scale.set(r,r,.26)
  }
  const thumb = makeThumb()
  parent.add(thumb)
  return thumb
}

// A thin illuminated bevel follows the tile. All sparks share one mesh and
// start outside the printed area, with depth testing against the thumb.
function goldLight(grip) {
  const edge = paint(384,480)
  edge.beginPath()
  edge.roundRect(57,51,270,378,27)
  edge.shadowColor = '#ffa315'
  edge.strokeStyle = '#fffbc1'
  for (const blur of [30,15,5]) {
    edge.shadowBlur = blur
    edge.lineWidth = blur===5 ? 4 : 8
    edge.stroke()
  }
  const spark = paint(96,96)
  spark.translate(48,48)
  spark.beginPath()
  spark.moveTo(0,-45)
  for (let i=0;i<4;i++) {
    spark.quadraticCurveTo(4,-4,45,0)
    spark.rotate(Math.PI/2)
  }
  spark.shadowColor = '#ff9900'
  spark.shadowBlur = 12
  spark.fillStyle = '#ffe780'
  spark.fill()
  spark.scale(.61,.73)
  spark.fillStyle = '#fffce6'
  spark.fill()
  const glow = ctx => new T.MeshBasicMaterial({map:texture(ctx),transparent:true,depthWrite:false})
  const halo = new T.Mesh(new T.PlaneGeometry(1.315,1.66),glow(edge))
  halo.position.z = .361
  const seeds = [[-.46,.56],[-.49,.16],[-.49,-.25],[-.39,-.65],
    [-.15,.68],[.29,.68],[.49,.26],[.49,-.03]]
  const motes = new T.InstancedMesh(new T.PlaneGeometry(1,1),glow(spark),seeds.length)
  motes.frustumCulled = false
  motes.instanceMatrix.setUsage(T.DynamicDrawUsage)
  const pose = new T.Object3D()
  grip.add(halo,motes)
  return t => {
    const light = (.32*smooth(t,.28,.53)+.68*smooth(t,.57,.66))*(1-smooth(t,.66,.85))
    halo.visible = light>0
    halo.material.opacity = light
    motes.visible = t>.59 && t<.86
    if (!motes.visible) return
    for (const [i,[x,y]] of seeds.entries()) {
      const k = smooth(t,.59+.013*(i%4),.806+.016*(i%4))
      const flight = .36*Math.sqrt(k)
      const size = (.115+.043*(i%3))*Math.sin(Math.PI*Math.sqrt(k))
      pose.position.set(x*(1+flight*1.85),y*(1+flight)+.14*k,.416)
      pose.scale.set(size,size*1.25,1)
      pose.rotation.z = .58*k-.14
      pose.updateMatrix()
      motes.setMatrixAt(i,pose.matrix)
    }
    motes.instanceMatrix.needsUpdate = true
  }
}

function closeup(canvas) {
  const renderer = new T.WebGLRenderer({canvas,alpha:true,antialias:true})
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFSoftShadowMap
  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera(31,1,.1,12)
  camera.position.z = 5
  const light = new T.DirectionalLight(0xfff4e9,2.12)
  light.position.set(-2.4,3.7,5)
  light.castShadow = true
  Object.assign(light.shadow.camera,{left:-1.6,right:1.6,top:1.6,bottom:-1.6,near:3,far:11})
  light.shadow.normalBias = .009
  light.shadow.camera.updateProjectionMatrix()
  const rim = new T.DirectionalLight(0xffd092,2.4)
  rim.position.set(2,2,-3)
  const grip = new T.Group()
  scene.add(grip, new T.HemisphereLight(0xf4fcff,0xffbdaf,1.66),light,rim)

  // Match the layer dimensions and tile artwork of the table.
  mesh(grip,new RoundedBoxGeometry(.966,1.35,.544,4,.104),lit(0xfff7df),0,0,.098)
  mesh(grip,new RoundedBoxGeometry(.969,1.353,.285,4,.086),lit(0x137568),0,0,-.219)
  mesh(grip,new RoundedBoxGeometry(.968,1.351,.10,3,.047),lit(0xf0c459),0,0,-.097)
  const print = lit(0xffffff, {transparent:true, depthWrite:false, specular:0x080707})
  mesh(grip,new T.PlaneGeometry(.985,1.36),print,0,0,.372).castShadow = false
  const thumb = makeGrip(grip)
  const shine = goldLight(grip)
  let code
  return {
    clear() { renderer.clear() },
    prepare(tile) {
      if (code !== tile) {
        print.map?.dispose()
        print.map = face(tile)
        code = tile
      }
      const dpr = Math.min(2,window.devicePixelRatio)
      const w = Math.max(1,Math.round(canvas.clientWidth*dpr))
      const h = Math.max(1,Math.round(canvas.clientHeight*dpr))
      if (w!==canvas.width || h!==canvas.height) renderer.setSize(w,h,false)
      camera.aspect = w/h
      camera.updateProjectionMatrix()
    },
    draw(t) {
      const lift = smooth(t,0,.15), lower = smooth(t,.86,1)
      const motion = 1-lift+lower
      // The thumb holds just over a third of the way down. Tighten the grip
      // instead of moving the face, then reveal on the sound cue at 66%.
      const drag = .38*smooth(t,.15,.44) + .62*smooth(t,.53,.66)
      const pressure = smooth(t,.405,.53)*(1-smooth(t,.53,.625))
      const flick = smooth(t,.53,.66)*(1-smooth(t,.66,.805))
      const arc = Math.sin(Math.PI*drag)
      grip.position.set(-.114+.45*motion,.12-2.28*motion-.043*pressure+.041*flick,
        -.92*motion+.09*arc+.28*flick)
      grip.rotation.set(.255-.36*drag+.69*motion,-.66+.74*drag+.15*arc-.065*pressure,
        -.16+.22*drag-.28*motion-.035*pressure+.04*flick)
      thumb.position.set(-.028+.487*drag-.07*arc,.644-.895*drag-.074*arc+.021*pressure,.372)
      thumb.rotation.z = .35+.406*drag-.132*arc
      thumb.scale.z = 1-.085*arc-.058*pressure
      shine(t)
      renderer.render(scene,camera)
    }
  }
}

export function createReveal(canvas) {
  let view, frame, start, end, length, progress = 0, active = false, held = false
  function hide() {
    if (!active) return
    cancelAnimationFrame(frame)
    active = held = false
    view.clear()
  }
  function tick(now) {
    progress = Math.max(0,(now-start)/length)
    if (progress>=1) return hide()
    view.draw(progress)
    frame = requestAnimationFrame(tick)
  }
  function show(tile, duration = 1200) {
    hide()
    if (!Number.isFinite(duration) || duration<=0 || document.hidden) return
    view ??= closeup(canvas)
    view.prepare(tile)
    length = duration
    active = true
    progress = 0
    // Compile the new context before starting the clock used by the sound cue.
    view.draw(0)
    start = performance.now()
    end = start + length
    frame = requestAnimationFrame(tick)
  }
  function scrub(fraction) {
    if (!active) return
    cancelAnimationFrame(frame)
    held = true
    // Skip the automatic pause when the player is moving the thumb by hand.
    const f = T.MathUtils.clamp(fraction,0,1)
    progress = f<=.38 ? .15+.29*f/.38 : .53+.13*(f-.38)/.62
    view.draw(progress)
  }
  function release() {
    if (!held) return
    held = false
    // Finish in the original time slot, with a short tail after a long press.
    const now = performance.now()
    length = Math.max(345,end-now)/(1-progress)
    start = now - progress*length
    frame = requestAnimationFrame(tick)
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) hide() })
  return { show, hide, scrub, release }
}

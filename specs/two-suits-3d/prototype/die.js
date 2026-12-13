import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

const halfTurn = Math.PI, quarter = halfTurn / 2
const corners = [[-1,1],[1,1],[-1,-1],[1,-1]]
const faces = [
  [0,0, [[0,0]]],
  [-quarter,0, [[-1,-1],[1,1]]],
  [0,quarter, [[-1,-1],[0,0],[1,1]]],
  [0,-quarter, corners],
  [quarter,0, [...corners,[0,0]]],
  [0,halfTurn, [...corners,[-1,0],[1,0]]],
].map(([x,y,dots]) => ({
  rotation: new THREE.Quaternion().setFromEuler(new THREE.Euler(x,y,0)), dots,
}))

// Keep the rounded shell, replacing the six flat centre quads with perforated
// faces. The lip and bowl of each pip use the very same ring as the hole.
function carveDie(bodyColor = null) {
  const radius = .15, flat = .5 - radius, segments = 5, steps = 24
  const shell = new RoundedBoxGeometry(1,1,1,segments,radius)
  const ivory = new THREE.Color(bodyColor ?? 0xfff4dc)
  const positions = [], normals = [], colors = [], indices = []
  const v = new THREE.Vector3()
  const { position, normal } = shell.attributes
  const grid = 2*segments + 1
  for (let i=0; i<position.count; i++) {
    if (Math.floor(i/6) % (grid*grid) === Math.floor(grid*grid/2)) continue
    indices.push(positions.length/3)
    v.fromBufferAttribute(position,i).toArray(positions,positions.length)
    v.fromBufferAttribute(normal,i).toArray(normals,normals.length)
    ivory.toArray(colors,colors.length)
  }
  shell.dispose()
  const square = [[-1,-1],[1,-1],[1,1],[-1,1]].map(([x,y]) => new THREE.Vector2(x*flat,y*flat))
  faces.forEach(({rotation,dots}, index) => {
    const red = index===0 || index===3
    const paint = new THREE.Color(bodyColor ? 0xfffbe9 : red ? 0xe32126 : 0x122b58)
    const edge = (bodyColor ? ivory : paint).clone().multiplyScalar(.53)
    const r = index===0 ? .186 : .101
    const points = Array.from({length:steps},(_,i) => {
      const theta = i*2*Math.PI/steps
      return new THREE.Vector2(Math.cos(theta),Math.sin(theta))
    })
    const holes = dots.map(([x,y]) => points.map(p =>
      new THREE.Vector2(.221*x + r*p.x, .221*y + r*p.y)))
    function vertex(x,y,z,color,nx=0,ny=0) {
      v.set(x,y,.5+z).applyQuaternion(rotation).toArray(positions,positions.length)
      v.set(nx,ny,1).normalize().applyQuaternion(rotation).toArray(normals,normals.length)
      color.toArray(colors,colors.length)
    }
    const start = positions.length/3
    for (const p of [...square,...holes.flat()]) vertex(p.x,p.y,0,ivory)
    for (const tri of THREE.ShapeUtils.triangulateShape(square,holes)) {
      for (const id of tri) indices.push(start+id)
    }
    dots.forEach(([x,y],pip) => {
      let outer = start + 4 + pip*steps
      for (const [width,depth,slope,color] of [
        [.92,.045,.7,ivory], [.86,.115,1,edge], [.72,.196,.38,paint], [.43,.275,.19,paint],
      ]) {
        const inner = positions.length/3
        points.forEach((p,i) => {
          vertex(.221*x+r*width*p.x,.221*y+r*width*p.y,-r*depth,color,-slope*p.x,-slope*p.y)
          const j = (i+1)%steps
          indices.push(outer+i,outer+j,inner+i, inner+i,outer+j,inner+j)
        })
        outer = inner
      }
      const center = positions.length/3
      vertex(.221*x,.221*y,-r*.31,paint)
      for (let i=0; i<steps; i++) indices.push(outer+i,outer+(i+1)%steps,center)
    })
  })
  const shape = new THREE.BufferGeometry()
  shape.setIndex(indices)
  shape.setAttribute('position',new THREE.Float32BufferAttribute(positions,3))
  shape.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3))
  shape.setAttribute('color',new THREE.Float32BufferAttribute(colors,3))
  return shape
}

const shapes = { white:carveDie(), red:carveDie(0xe62631), blue:carveDie(0x106dec) }
const glaze = new THREE.MeshPhongMaterial({vertexColors:true, specular:0x322722, shininess:42})
export function makeDie(color = 'white') {
  const die = new THREE.Group()
  die.add(new THREE.Mesh(shapes[color],glaze))
  die.userData.land = n => {
    if (!Number.isInteger(n) || n<1 || n>6) throw new RangeError('骰子点数应为 1 到 6')
    die.quaternion.copy(faces[n-1].rotation).invert()
  }
  return die
}

// The outer pivot tumbles independently of the chosen face. Only the seats
// that reroll get a new trajectory, so an earlier untied result stays put.
export function createDice(scene, makeShadow, reduced) {
  const pi=Math.PI
  function create(color) {
    const pivot=new THREE.Group(), die=makeDie(color), shadow=makeShadow()
    pivot.add(die); scene.add(pivot)
    pivot.visible=shadow.visible=false
    return {die,pivot,shadow,face:null}
  }
  const seats=Array.from({length:4},()=>create('white'))
  const pair=[create('red'),create('blue')]
  const all=seats.concat(pair)
  function hide(items=all) {
    for(const item of items) {
      item.pivot.visible=item.shadow.visible=false
      item.path=null
    }
  }
  function render(now) {
    for(const item of all) {
      const {path,pivot,shadow}=item
      if(!path) continue
      const {start,duration,x,z,fromX,fromZ,size,spin,isPair}=path
      const u=reduced?1:THREE.MathUtils.clamp((now-start)/duration,0,1)
      if(path.dock){
        const f=THREE.MathUtils.smootherstep(u,0,1)
        const width=THREE.MathUtils.lerp(1.025,.368,f), pitch=.147*f
        pivot.scale.setScalar(width)
        // Keep the bottom edge on the dial and turn the top faces slightly
        // towards the near player, leaving the upper half for the wall count.
        pivot.position.set(spin*THREE.MathUtils.lerp(.57,.214,f),
          .328+.5*width*(Math.sin(pitch)+Math.cos(pitch)),.356*f)
        pivot.rotation.set(-pi/2+pitch,spin*.086*(1-f),0,'YXZ')
        shadow.position.set(pivot.position.x,.326,pivot.position.z)
        shadow.scale.setScalar(1.65*width)
        if(u===1)item.path=null
        continue
      }
      const left=(1-u)**2
      const bounce=u<.6?1.52*Math.sin(pi*u/.6):
        u<.87?.44*Math.sin(pi*(u-.6)/.27):.11*Math.sin(pi*(u-.87)/.13)
      const y=isPair?.328:.14
      const arc=isPair?spin*.74*Math.sin(pi*u):0
      pivot.position.set(x+(fromX-x)*left,y+.5*size+bounce,z+(fromZ-z)*left+arc)
      pivot.rotation.set(-pi/2+spin*left*pi*4,spin*(left*pi*2+.086),left*pi*3,'YXZ')
      shadow.position.set(pivot.position.x,Math.hypot(pivot.position.x,pivot.position.z)<1.12?.326:.14,pivot.position.z)
      shadow.scale.setScalar(1.8*size+bounce*.26)
      if(u===1)item.path=null
    }
  }
  function toss(item,face,path) {
    item.face=face
    item.die.userData.land(face)
    item.pivot.visible=item.shadow.visible=true
    item.pivot.scale.setScalar(path.size)
    item.path=path
  }
  return {
    hide,render,
    get rolling(){return all.some(item=>item.path)},
    dockPair(){
      const start=performance.now()
      pair.forEach((item,i)=>{item.path={dock:true,spin:i?1:-1,start,duration:450}})
      render(start)
    },
    keepPair(red,blue){
      hide(seats)
      const keep=pair.every((item,i)=>item.pivot.visible&&item.face===(i?blue:red))
      if(!keep)hide(pair)
      return keep
    },
    seats(values) {
      hide(pair)
      const start=performance.now(),duration=900
      values.forEach((face,i)=>{
        if(face==null)return
        const x=[0,3.04,0,-3.04][i],z=[2.36,0,-2.36,0][i]
        toss(seats[i],face,{start,duration,x,z,fromX:x*1.78,fromZ:z*1.78,size:1.03,spin:i%2?1:-1})
      })
      render(start)
      return reduced?0:duration
    },
    pair(red,blue,seat) {
      hide(seats)
      const start=performance.now(),duration=1000
      pair.forEach((item,i)=>{
        const spin=i?1:-1
        const fromX=[0,4.8,0,-4.8][seat]+(seat%2?0:spin*.64)
        const fromZ=[3.65,0,-3.65,0][seat]+(seat%2?spin*.64:0)
        toss(item,i?blue:red,{start,duration,x:spin*.57,z:0,fromX,fromZ,size:1.025,spin,isPair:true})
      })
      render(start)
      return reduced?0:duration
    }
  }
}

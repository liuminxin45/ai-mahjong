import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { characterStage } from './character-stage.js'
import { chipShow } from './chips.js'
import { createVictory } from './victory.js'
import { createDice } from './die.js'
import { createWash } from './wash.js'
import { delivery, pose, yaw } from './delivery.js'
import { visibleTiles, exchangeSuits } from './deal.js'
import { canvas, texture, face, cloth, dial } from './paint.js'

const pi=Math.PI
const lit=(color,extra={})=>new T.MeshPhongMaterial({color,specular:0x221811,shininess:32,...extra})
const flat=(color,extra={})=>new T.MeshBasicMaterial({color,...extra})
const mesh=(parent,shape,material,x=0,y=0,z=0)=>{
  const m=new T.Mesh(shape,material)
  m.position.set(x,y,z)
  parent.add(m)
  return m
}
function blob(rgb,alpha,sharpen) {
  const c=canvas(128,128),g=c.createRadialGradient(64,64,0,64,64,64)
  g.addColorStop(0,'rgba('+rgb+','+alpha+')')
  g.addColorStop(sharpen,'rgba('+rgb+','+alpha*.64+')')
  g.addColorStop(1,'rgba('+rgb+',0)')
  c.fillStyle=g;c.fillRect(0,0,128,128)
  return flat('white',{map:texture(c),transparent:true,depthWrite:false})
}
const rect=new T.PlaneGeometry(1,1)
const soft=blob('1,10,26',.74,.53)
const gold=lit(0xf1ad52,{specular:0x895d38,shininess:12})
const dark=lit(0x362131)
const jade=lit(0x137571)
const flash=blob('255,179,72',.85,.26)
function decal(p,x,y,z,w,h,m=soft){
  const k=mesh(p,rect,m,x,y,z)
  k.scale.set(w,h,1);k.rotation.x=-pi/2
  return k
}
function roundShape(w,h,r) {
  const s=new T.Shape(),x=w/2,y=h/2
  s.moveTo(-x+r,-y)
  s.lineTo(x-r,-y);s.quadraticCurveTo(x,-y,x,-y+r)
  s.lineTo(x,y-r);s.quadraticCurveTo(x,y,x-r,y)
  s.lineTo(-x+r,y);s.quadraticCurveTo(-x,y,-x,y-r)
  s.lineTo(-x,-y+r);s.quadraticCurveTo(-x,-y,-x+r,-y)
  return s
}
function layer(p,w,d,y,h,r,m,b=.06) {
  const geo=new T.ExtrudeGeometry(roundShape(w,d,r),{depth:h,bevelSize:b,bevelThickness:b,bevelSegments:3,curveSegments:10})
  const obj=mesh(p,geo,m,0,y-h,0)
  obj.rotation.x=-pi/2
  return obj
}
function table(scene){
  layer(scene,14.7,10.92,-.48,.48,.99,dark)
  layer(scene,14.78,10.95,-.39,.09,1,gold,.02)
  layer(scene,14.75,10.91,-.22,.12,.95,lit(0x9b4735))
  layer(scene,14.79,10.98,-.13,.08,.99,dark)
  layer(scene,14.76,10.97,-.07,.04,.96,gold,.025)
  layer(scene,14.62,10.82,.01,.08,.96,lit(0x964127),.072)
  layer(scene,14.37,10.58,.072,.04,.85,lit(0xd87a42),.027)
  layer(scene,14.26,10.47,.084,.015,.81,lit(0xb55b33),.021)
  layer(scene,13.98,10.19,.103,.03,.78,gold,.02)
  layer(scene,13.85,10.06,.108,.02,.69,dark,.02)
  const w=13.68,d=9.9
  const felt=new T.ShapeGeometry(roundShape(w,d,.62))
  const p=felt.attributes.position
  for(let i=0;i<p.count;i++)felt.attributes.uv.setXY(i,p.getX(i)/w+.5,p.getY(i)/d+.5)
  const fabric=cloth()
  mesh(scene,felt,flat('white',{map:fabric.map}),0,.134,0).rotation.x=-pi/2
  const pin=new T.CylinderGeometry(.098,.12,.034,12)
  for(const s of [-1,1])for(const t of [-1,1]){
    for(let i=0;i<3;i++){
      mesh(scene,pin,gold,s*(6.79+i*.16),.125,t*(5.11-i*.16))
      mesh(scene,pin,jade,s*(6.79+i*.16),.152,t*(5.11-i*.16)).scale.set(.67,.8,.67)
    }
  }
  const center=dial(), dialGroup=new T.Group()
  scene.add(dialGroup)
  center.lower=down=>{dialGroup.position.y=down?-.186:0}
  decal(dialGroup,.05,.137,.09,3.22,3.22)
  for(const [r,y,h,m] of [[1.23,.19,.1,dark],[1.21,.24,.035,gold],[1.16,.27,.05,jade],[1.11,.306,.027,gold]]){
    mesh(dialGroup,new T.CylinderGeometry(r,r+.014,h,80),m,0,y,0)
  }
  mesh(dialGroup,new T.CircleGeometry(1.085,96),flat('white',{map:center.map,transparent:true}),0,.323,0).rotation.x=-pi/2
  return {
    lower:center.lower,
    set(n,turn,winds,withDice){
      fabric.setWinds(winds)
      center.set(n,turn,withDice)
    }
  }
}

// Three lotus lanterns on the left rim count the seats that have gone out.
function lotusCounter(scene) {
  const shape=new T.SphereGeometry(1,10,8)
  const unlit=lit(0x1d7472),coral=lit(0xff8656,{emissive:0x9b3717})
  const light=lit(0xffe28b,{emissive:0xc46a13})
  const ring=new T.TorusGeometry(.385,.019,6,36)
  const glow=blob('255,152,57',.82,.28)
  const indicators=Array.from({length:3},(_,i)=>{
    const x=-4.31,z=(1-i)*1.06
    const g=new T.Group()
    g.position.set(x,.15,z);scene.add(g)
    const base=mesh(g,ring,gold,0,.025,0)
    base.rotation.x=-pi/2
    const halo=decal(g,0,.016,0,1.55,1.55,glow)
    const bud=mesh(g,shape,unlit,0,.16,0)
    bud.scale.set(.13,.17,.13)
    const leaves=Array.from({length:7},(_,j)=>{
      const a=2*pi*j/7
      const m=mesh(g,shape,unlit,.205*Math.sin(a),.116,.205*Math.cos(a))
      m.scale.set(.095,.172,.07)
      m.rotation.order='YXZ'
      m.rotation.set(1,a,0)
      return m
    })
    return {leaves,bud,halo}
  })
  return n=>indicators.forEach(({leaves,bud,halo},i)=>{
    halo.visible=i<n
    bud.material=i<n?light:gold
    leaves.forEach(p=>p.material=i<n?coral:unlit)
  })
}

function pond(scene) {
  // Floating lanterns and lotus leaves make the table a little island.
  const c=canvas(1024,1024)
  c.fillStyle='#0a2236';c.fillRect(0,0,1024,1024)
  let seed=93
  const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
  for(let i=0;i<350;i++) {
    const x=rand()*1024,y=rand()*1024
    c.strokeStyle=i%2?'#3abfc32a':'#14a6b619';c.lineWidth=rand()*3+.6
    c.beginPath();c.ellipse(x,y,rand()*67+8,rand()*8+2,0,0,pi*1.75);c.stroke()
  }
  mesh(scene,new T.PlaneGeometry(44,34),flat(0xffffff,{map:texture(c)}),0,-1.45,0).rotation.x=-pi/2
  const ring=new T.RingGeometry(.99,1,54)
  const glow=blob('255,151,51',.7,.12)
  const leaf=new T.CylinderGeometry(1,1,.08,28,1,.27,pi*1.86)
  const greens=[lit(0x14666b),lit(0x24817c),lit(0x155355)]
  const petal=new T.SphereGeometry(1,12,10)
  const satin=lit(0xff9294,{emissive:0x671c33}),peach=lit(0xffd096)
  const red=lit(0xff793a,{emissive:0xd5390a}),cream=lit(0xffdd86,{emissive:0xf77d1e})
  const ripples=flat(0x7ae6d3,{transparent:true,opacity:.32})
  function lamp(x,z,s){
    const g=new T.Group();scene.add(g);g.position.set(x,-1.43,z);g.scale.setScalar(s)
    decal(g,0,.02,0,5.3,5.3,glow)
    for(const [r,h,y,m] of [[.58,.14,.07,dark],[.5,.05,.17,gold],[.44,1.07,.71,cream],[.45,.09,.26,red],[.45,.09,1.18,red],[.52,.13,1.28,dark],[.34,.1,1.37,gold],[.16,.12,1.48,red]]){
      mesh(g,new T.CylinderGeometry(r,r,h,8),m,0,y,0)
    }
    for(let i=0;i<8;i++)mesh(g,new T.CylinderGeometry(.022,.022,1,6),red,.44*Math.cos(i*pi/4),.7,.44*Math.sin(i*pi/4))
    for(const r of [.8,1.13])mesh(g,ring,ripples,0,.04,0).scale.setScalar(r)
    for(const k of g.children)if(k.geometry===ring)k.rotation.x=-pi/2
  }
  function lotus(x,z,r){
    for(let i=0;i<7;i++){
      const a=rand()*pi*2,b=rand()*1.4+.43
      const m=mesh(scene,leaf,greens[i%3],x+Math.cos(a)*b*r,-1.37+i*.017,z+Math.sin(a)*b*r)
      m.rotation.y=rand()*pi*2
      m.scale.set(.68*r,1,(.46+rand()*.36)*r)
    }
    for(let j=0;j<9;j++){
      const a=j/9*2*pi
      const v=mesh(scene,petal,j%2?peach:satin,x+.28*r*Math.sin(a),-1.12,z+.28*r*Math.cos(a))
      v.scale.set(.16*r,.48*r,.13*r);v.rotation.order='YXZ';v.rotation.set(.87,a,0)
    }
    mesh(scene,petal,cream,x,-.98,z).scale.setScalar(.19*r)
  }
  for(const s of [-1,1]){
    lamp(s*7.48,-5.98,.76);lamp(s*11.18,-6.41,.84)
    lamp(s*8.34,2.07,.76);lamp(s*4.68,-8.46,.60)
    lotus(s*9.62,-6.26,.98); lotus(s*7.82,.76,.75);lotus(s*6.2,-7.57,.78)
    lotus(s*10.7,-.64,1.22)
  }
  const glints=[]
  for(let i=0;i<128;i++){
    const x=(rand()>.5?-1:1)*(4+rand()*8),z=rand()*13-9
    if(Math.abs(x)>7.2 || z< -5.1)glints.push(x,rand()*2.6-.7,z)
  }
  const stars=new T.BufferGeometry()
  stars.setAttribute('position',new T.Float32BufferAttribute(glints,3))
  const sparks=new T.Points(stars,new T.PointsMaterial({size:.14,map:flash.map,transparent:true,opacity:.95,depthWrite:false,color:0xffda7d,blending:T.AdditiveBlending}))
  scene.add(sparks)
  return sparks
}

const bodyShape=new RoundedBoxGeometry(.966,1.35,.544,2,.104)
const backShape=new RoundedBoxGeometry(.969,1.353,.285,2,.086)
const trimShape=new RoundedBoxGeometry(.968,1.351,.10,2,.047)
const ivory=lit(0xfff7df,{specular:0x29211c,shininess:19})
const enamel=lit(0x137568,{specular:0x2e5050})
const honey=lit(0xf0c459)
const prints=new Map()
function print(code) {
  // Keep the ink ahead of the curved tile surface at shallow viewing angles.
  if(!prints.has(code))prints.set(code,flat(0xffffff,{map:face(code),transparent:true,depthWrite:false,
    polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1}))
  return prints.get(code)
}
function piece() {
  const root=new T.Group()
  root.userData.body=mesh(root,bodyShape,ivory,0,0,.098)
  mesh(root,backShape,enamel,0,0,-.219)
  mesh(root,trimShape,honey,0,0,-.097)
  const back=mesh(root,rect,print('back'),0,0,-.362)
  back.rotation.y=pi;back.scale.set(.91,1.28,1)
  const art=mesh(root,rect,print('back'),0,0,.371)
  art.scale.set(.985,1.36,1)
  root.userData.art=art
  return root
}
const ATT=.138
function targets(d,chosen,aspect) {
  const wide=T.MathUtils.clamp((aspect-1.78)/.39,0,1)
  const list=new Map()
  for(let seat=0;seat<4;seat++){
    const hand=d.hands[seat], won=d.winners.includes(seat)
    hand.forEach((t,i)=>{
      const winning=d.winTiles[seat]===t
      const covered=won&&!winning
      if(d.pendingKong?.tile===t){
        const angle=yaw(seat)
        list.set(t,pose(1.98*Math.sin(angle),.68,1.98*Math.cos(angle),.77,-pi/2,angle))
        return
      }
      if(d.feeling&&d.drawn===t){
        const angle=yaw(seat)
        const z=seat%2?5.19:3.17, x=seat===0?4.16:Math.min(3.05,(hand.length-6)*.49)
        list.set(t,pose(x*Math.cos(angle)+z*Math.sin(angle),.88,z*Math.cos(angle)-x*Math.sin(angle),seat?.54:.68,pi/2,angle))
        return
      }
      if(!seat){
        if(won){
          // The printed face points along local +Z. A positive quarter-turn
          // points it into the felt. A win stays face up in its own slot.
          const scale=.745+.084*wide
          const x=(i-6.5)*(scale+.016)+.04+(winning?.27:0)
          list.set(t,{...pose(x,ATT+scale*(winning?.362:.371),4.052,scale,winning?-pi/2:pi/2),fold:i})
          return
        }
        const span=.844+.108*wide, x=(i-6.5)*span-.119
        const lift=chosen.includes(t)
        list.set(t,pose(x+(d.drawn===t ? .29:0),.805+.065*wide+(lift ? .30:0),4.35-(lift ? .26:0),.827+.105*wide,-.59))
      }else{
        const offset=(i-6)*.485+(i===13 ? .16:0)
        const s=seat===1?1:-1
        const flip=covered ? pi/2 : won ? -pi/2 : 0
        const y=won ? .33:.49
        const sideZ=-(offset-(hand.length===14 ? .31:0))*s-.28
        // Turn only the winning face towards the viewer. Keep the remainder face down.
        if(winning)list.set(t,seat===2?pose(-offset-.08,.38,-3.56,.58,-pi/2):pose(5.64*s,.38,sideZ,.58,-pi/2,yaw(seat)))
        else list.set(t,seat===2?pose(-offset,y,-3.74,.481,flip,pi):pose(5.67*s,y,sideZ,.475,flip,yaw(seat)))
      }
    })
    const river=d.rivers[seat]
    river.forEach((t,i)=>{
      // Leave the wind seal open between the two halves of the first row.
      // All four short ends face the next river so the corners stay clear.
      const angle=yaw(seat),column=i%5,row=Math.floor(i/5)
      const dx=row?(column-2)*.584:(column-2)*.584+(column<2?-.30:.884)
      const dz=2.20+row*.788
      const px=dx*Math.cos(angle)+dz*Math.sin(angle),pz=dz*Math.cos(angle)-dx*Math.sin(angle)
      list.set(t,pose(px,.35,pz,.555,-pi/2,angle))
    })
  }
  d.wall.forEach((t,i)=>{
    const n=d.wall.length-1-i
    list.set(t,pose(4.33,.325+(n%2)*.363,2.25-Math.floor(n/2)*.526,.517,pi/2,pi/2))
  })
  for(const [seat,groups] of (d.meldsBySeat??[d.melds]).entries()){
    const angle=yaw(seat)
    groups.forEach((meld,k)=>meld.forEach((t,i)=>{
      const top=i===3, column=top?1:i, s=seat?.446:.48
      const x=seat?3.36+.28*(2-seat)-k*1.49-column*.466:5.35-k*1.63-column*.49+wide*.49
      const z=seat===0?4.08:seat===2?3.72:5.66
      const faceDown=meld.kind==='暗杠'&&(i===0||i===3)
      list.set(t,pose(x*Math.cos(angle)+z*Math.sin(angle),.326+(top?s*.754:0),
        z*Math.cos(angle)-x*Math.sin(angle),s,faceDown?pi/2:-pi/2,angle))
    }))
  }
  return list
}

// Move the four packets as units. They follow separate arcs even on a
// cross-table swap, so a received tile never appears in two places.
function packetPose(seat,index,sweep){
  const angle=yaw(seat)+sweep, dx=(index-1)*.55
  return pose(2.05*Math.sin(angle)+dx*Math.cos(angle),.68,2.05*Math.cos(angle)-dx*Math.sin(angle),.53,pi/2,angle)
}
function movePacket(item,track,k){
  const {seat,index,sweep}=track.packet
  const progress=T.MathUtils.smoothstep(k,.25,.72)
  const mid=packetPose(seat,index,sweep*progress)
  const depart=k<.25,arrive=k>.72
  const from=depart?track:mid,to=arrive?track.target:mid
  const a=depart?k/.25:arrive?(k-.72)/.28:0
  item.position.lerpVectors(from.pos,to.pos,a)
  item.position.y+=1.25*a*(1-a)
  item.quaternion.slerpQuaternions(from.rot,to.rot,a)
  item.scale.setScalar(from.s+(to.s-from.s)*a)
  item.userData.art.visible=track.shown&&arrive
}

export function createScene(el) {
  const renderer=new T.WebGLRenderer({canvas:el,antialias:true,alpha:false,powerPreference:'high-performance'})
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(29.5,16/9,.05,65)
  scene.background=new T.Color(0x092237)
  scene.add(new T.HemisphereLight(0xfff8ef,0x889fbd,1.83))
  const sun=new T.DirectionalLight(0xffefd6,1.65)
  sun.position.set(-6,11,5);scene.add(sun)
  const rim=new T.DirectionalLight(0xabefff,.84)
  rim.position.set(1,3,-7);scene.add(rim)
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches
  const lamps=new T.Group()
  scene.add(lamps)
  const world=table(scene), stars=pond(scene), lightLotus=lotusCounter(lamps)
  const dice=createDice(scene,()=>decal(scene,0,ATT,0,1.8,1.8),reduced)
  const seatShadows=[1,2,3].map(i=>decal(scene,(2-i)*6.74,ATT,i===2?-4.74:-.04,1.89,1.27))
  const actors=characterStage(scene,renderer,seatShadows)
  const chips=chipShow(scene)
  const victory=createVictory(renderer,code=>code?print(code):piece())
  function preview(index){
    lamps.visible=false
    world.lower(true)
    actors.preview(index)
    frame=-Infinity
  }
  let angle=51,goal=51,w=0,h=0,panStart=0,panFrom=51
  function view(){
    const a=angle*pi/180
    const dist=(19.9+(angle-51)*.25)*Math.max(1,1.68/(w/h))
    camera.position.set(0,Math.sin(a)*dist,Math.cos(a)*dist+.19)
    camera.lookAt(0,0,.19);camera.updateMatrixWorld()
    camera.aspect=w/h;camera.updateProjectionMatrix()
  }
  function resize(){
    w=el.clientWidth;h=el.clientHeight
    renderer.setPixelRatio(Math.min(2,devicePixelRatio,2080/w))
    renderer.setSize(w,h,false);view()
    if(dealing)dealing=delivery(game,targets,w/h,fromStack)
    else if(game)sync(game,last,mark,null,0)
    frame=-Infinity
  }
  const nodes=new Map()
  const halo=decal(scene,0,.139,0,1.48,1.45,flash)
  const selected=lit(0xffe299,{emissive:0x311802})
  const suggested=lit(0xffcd68,{emissive:0x452207})
  const arrow=document.getElementById('suggestion')
  const edge=new T.Vector3()
  let suggestion=null
  function suggest(tile){
    const previous=nodes.get(suggestion?.id)?.userData.body
    if(previous?.material===suggested)previous.material=ivory
    suggestion=tile
    arrow.hidden=!tile
    if(tile){
      nodes.get(tile.id).userData.body.material=suggested
      arrow.dataset.tile=tile.tile
      pointAtTile()
    }else delete arrow.dataset.tile
    frame=-Infinity
  }
  function pointAtTile(){
    const node=nodes.get(suggestion.id)
    const [x,y]=screen(node.localToWorld(edge.set(0,.67,.37)))
    arrow.style.left=x.toFixed(1)+'px'
    arrow.style.top=y.toFixed(1)+'px'
  }
  const unavailable=lit(0xc2c3b3)
  const pulse=mesh(scene,new T.OctahedronGeometry(.124),flat(0xffdf75))
  const ray=new T.Raycaster(), mouse=new T.Vector2()
  const inputTargets=[]
  let last,mark,animation,stamp=0,game,frame=0,onFrame,dealing,washing,fromStack=false
  function resetWash(){
    washing=null
    fromStack=false
    world.lower(false)
    lamps.visible=true
  }
  function clearTiles(winds=null,turn=-1) {
    chips.hide()
    victory.stop()
    resetWash()
    game=last=mark=dealing=null
    animation=0
    inputTargets.length=0
    for(const node of nodes.values())node.visible=node.userData.shadow.visible=false
    world.set(null,turn,winds)
    lightLotus(0)
    frame=-Infinity
  }
  function lobby(winds) {
    dice.hide()
    clearTiles(winds)
  }
  function seatRoll(values) {
    clearTiles()
    return dice.seats(values)
  }
  function rollPair(red,blue,seat,winds) {
    if(fromStack){
      if(washing)renderWash(Infinity)
      world.set(null,seat,winds)
    }else clearTiles(winds,seat)
    return dice.pair(red,blue,seat)
  }
  function pool(tiles) {
    const ids=new Set(tiles.map(t=>t.id))
    for(const [id,node] of nodes)if(!ids.has(id)){
      scene.remove(node,node.userData.shadow)
      nodes.delete(id)
    }
    for(const t of tiles)if(!nodes.has(t.id)){
      const node=piece()
      node.userData.shadow=decal(scene,0,ATT,0,1,1)
      nodes.set(t.id,node)
      scene.add(node)
    }
  }
  function placeShadow(item){
    const v=item.scale.x,shadow=item.userData.shadow
    shadow.position.set(item.position.x+.049,ATT,item.position.z+.09)
    shadow.visible=item.position.y>ATT
    shadow.scale.set(v*1.81,v*2.16,1)
  }
  function renderWash(now) {
    washing.tick(now)
    for(const b of washing.bodies){
      const item=nodes.get(b.tile.id)
      item.position.copy(b.position)
      item.rotation.set(pi/2,2*Math.atan2(b.quaternion.y,b.quaternion.w),0,'YXZ')
      placeShadow(item)
    }
    if(washing.finished){
      washing=null
      world.lower(false)
      lamps.visible=true
    }
  }
  function wash(tiles,onImpact,winds,options) {
    lobby(winds)
    pool(tiles)
    world.lower(true)
    lamps.visible=false
    for(const t of tiles){
      const item=nodes.get(t.id)
      item.visible=true
      item.scale.setScalar(.5)
      item.userData.body.material=ivory
      item.userData.body.userData.tile=t
      item.userData.art.visible=false
    }
    const now=performance.now()
    washing=createWash(tiles,onImpact,now,options)
    renderWash(now)
  }
  const washPlane=new T.Plane(new T.Vector3(0,1,0),-.51),touch=new T.Vector3()
  function rub(x,y,id){
    if(!washing||fromStack)return
    const b=el.getBoundingClientRect()
    // A captured pointer may leave the canvas. Start a new stroke on return.
    if(!b.width||!b.height||x<b.left||x>b.right||y<b.top||y>b.bottom)return washing.release(id)
    mouse.set((x-b.left)/b.width*2-1,1-(y-b.top)/b.height*2)
    ray.setFromCamera(mouse,camera)
    if(!ray.ray.intersectPlane(washPlane,touch))return washing.release(id)
    washing.rub(touch.x,touch.z,id)
    return [touch.x,touch.z]
  }
  function stack(order,instant=false){
    const result=washing.stack(performance.now(),order)
    fromStack=true
    if(instant)renderWash(Infinity)
    return result
  }
  function deal(d) {
    const stacked=fromStack
    sync(d,null,null,null,0)
    if(reduced)return 0
    inputTargets.length=0
    fromStack=stacked
    dealing=delivery(d,targets,w/h,fromStack)
    world.set(null,d.dealer,d.winds)
    stamp=performance.now()
    return dealing.duration
  }
  function sync(d,chosen,focus=null,flying=null,duration=220,packets=null){
    const withDice=dice.keepPair(d.red,d.blue)
    resetWash()
    dealing=null
    const fresh=game!==d
    last=chosen;mark=focus;game=d
    const selection=Array.isArray(chosen)?chosen:chosen?[chosen]:[]
    const shown=visibleTiles(d)
    if(d.feeling)shown.delete(d.drawn)
    const eligible=d.exchangePending?exchangeSuits(d.hands[0]):null
    world.set(d.exchangePending?null:d.wall.length,d.turn,d.winds,withDice)
    lightLotus(d.winners.length)
    const set=targets(d,selection,w/h)
    if(fresh)pool([...set.keys()])
    inputTargets.length=0
    for(const [t,target] of set) {
      const node=nodes.get(t.id)
      if(fresh) {
        node.position.copy(target.pos);node.quaternion.copy(target.rot);node.scale.setScalar(target.s)
      }
      node.visible=node.userData.shadow.visible=true
      const {body,art}=node.userData
      const inactive=eligible&&d.hands[0].includes(t)&&
        (!eligible.includes(t.tile[1])||(selection.length>0&&selection[0].tile[1]!==t.tile[1]))
      body.material=selection.includes(t)||focus===t||d.winTiles.includes(t)?selected:inactive?unavailable:t===suggestion?suggested:ivory
      body.userData.tile=t
      if(d.hands[0].includes(t)&&!d.winners.includes(0))inputTargets.push(body)
      art.visible=shown.has(t)
      if(art.visible)art.material=print(t.tile)
      node.userData.track={target,pos:node.position.clone(),rot:node.quaternion.clone(),s:node.scale.x,arc:flying===t?1.2:0,packet:packets?.get(t),shown:art.visible}
    }
    stamp=performance.now()
    frame=-Infinity
    animation=reduced?0:duration
    if(!animation)update(1)
  }
  function update(k) {
    const f=1-(1-k)**3
    for(const item of nodes.values()){
      const {track}=item.userData
      if(dealing)dealing.moveTile(item,k)
      else if(track.packet)movePacket(item,track,k)
      else{
        const {target,pos,rot,s,arc}=track
        const fold=target.fold!=null&&rot.angleTo(target.rot)>.15
        const a=fold?T.MathUtils.smoothstep(k,target.fold*.011,.85+target.fold*.011):arc?k*k*(3-2*k):f
        item.position.lerpVectors(pos,target.pos,a)
        item.position.y+=4*k*(1-k)*arc
        item.quaternion.slerpQuaternions(rot,target.rot,a)
        item.scale.setScalar(s+(target.s-s)*a)
        if(fold&&a>0&&a<1){
          // Let the rounded long edge touch the table as the face tips down.
          const theta=item.rotation.x
          const lift=.571*Math.abs(Math.cos(theta))+.267*Math.abs(Math.sin(theta))+.104
          item.position.y=Math.max(item.position.y,ATT+item.scale.x*lift)
        }
      }
      placeShadow(item)
    }
    if(!dealing&&k===1)animation=0
  }
  function screen(pt){
    const v=pt.clone().project(camera)
    return [(v.x*.5+.5)*w,(-v.y*.5+.5)*h]
  }
  function pick(x,y) {
    const b=el.getBoundingClientRect()
    mouse.set((x-b.left)/w*2-1,1-(y-b.top)/h*2)
    ray.setFromCamera(mouse,camera)
    const hit=ray.intersectObjects(inputTargets,false)[0]
    if(hit)return hit.object.userData.tile
    // Extend the tap area down to the rail, without changing which physical copy is selected.
    const v=inputTargets.map(o=>({tile:o.userData.tile,p:screen(o.parent.position)}))
    const near=v.sort((l,r)=>Math.abs(l.p[0]-x+b.left)-Math.abs(r.p[0]-x+b.left))[0]
    if(near && Math.abs(near.p[0]-x+b.left)<w*.031 && y-b.top>near.p[1]-h*.07&&y-b.top<near.p[1]+h*.11)return near.tile
  }
  function tick(now){
    requestAnimationFrame(tick)
    if(document.hidden)return
    const changing=Math.abs(angle-goal)>.05
    if(!washing&&!chips.active&&!victory.active&&!dealing&&!animation&&!changing&&!dice.rolling&&now-frame<(reduced?260:75))return
    if(washing)renderWash(now)
    if(dice.rolling)dice.render(now)
    frame=now
    if(changing){
      const k=reduced?1:T.MathUtils.clamp((now-panStart)/460,0,1)
      angle=panFrom+(goal-panFrom)*k*k*(3-2*k)
      view()
    }
    if(dealing && now-stamp>=dealing.duration)sync(game,null,null,null,0)
    if(dealing)update(Math.max(0,now-stamp))
    else if(animation)update(Math.min(1,Math.max(0,(now-stamp)/animation)))
    const t=reduced?0:now/1000
    if(suggestion)pointAtTile()
    const speaker=onFrame?.(t,screen)??-1
    actors.update(t,speaker,w,h,angle)
    chips.update(now)
    stars.position.y=.13*Math.sin(t);stars.position.x=Math.sin(t*.45)*.22
    const active=Array.isArray(last)?mark:last||mark
    halo.visible=!!active;pulse.visible=!!mark&&!last
    if(active){
      const p=nodes.get(active.id).position
      halo.position.set(p.x,.142,p.z)
      pulse.position.set(p.x,p.y+.59+.059*Math.cos(t*4),p.z)
      pulse.rotation.y=t*2.1
    }
    renderer.render(scene,camera)
    actors.render(w,h)
    victory.render(now,w,h)
  }
  resize()
  lobby()
  requestAnimationFrame(tick)
  window.addEventListener('resize',resize)
  function swap(d,sent,offset){
    const packets=new Map(),sweep=offset===3?-pi/2:offset*pi/2
    sent.forEach((group,seat)=>group.forEach((tile,index)=>packets.set(tile,{seat,index,sweep})))
    sync(d,null,null,null,1040,packets)
  }
  return {sync,suggest,pick,chips,victory,swap,reduced,lobby,seatRoll,rollPair,dockPair:dice.dockPair,deal,setPlayers:actors.sit,preview,rotate:actors.rotate,react:actors.react,wash,rub,stack,
    ready(seat){washing?.ready(seat)},release(id,seat){washing?.release(id,seat)},
    remote(seat,x,z,id){washing?.rub(x,z,id,seat)},
    correct(bytes,instant){if(!fromStack)washing?.correct(bytes,instant)},
    setFrame(fn){onFrame=fn},toggle(){
    panFrom=angle;panStart=performance.now();goal=goal===51?65:51
    return goal===65
  }}
}

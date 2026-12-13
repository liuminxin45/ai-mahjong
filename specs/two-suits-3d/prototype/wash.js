import { Body, Box, Plane, SAPBroadphase, Vec3, World } from 'cannon-es'
import { stack, yaw } from './delivery.js'

const pi=Math.PI, dt=1/60, gravity=28
const floor=.14, halfHeight=.1855, height=floor+halfHeight
const wallSlots=Array.from({length:72},(_,i)=>stack({wallStart:-1,breakAt:0},i))
const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x))
const angle=b=>(Math.atan2(-b.position.x,b.position.z)+2.25*pi)%(2*pi)
const spin=b=>2*Math.atan2(b.quaternion.y,b.quaternion.w)
// 32 bits per anonymous back, little-endian. X/Z cover the entire felt in
// 10 bits each, yaw wraps at 256, and 3 height units are one tile thick.
function pack(b){
  const x=clamp(Math.round(b.position.x*80)+512,0,1023)
  const z=clamp(Math.round(b.position.z*112)+512,0,1023)
  const turn=Math.round(spin(b)*128/pi)&255
  const lift=clamp(Math.round((b.position.y-height)*8),0,15)
  return (x|(z<<10)|(turn<<20)|(lift<<28))>>>0
}

// Read the actual settled positions clockwise from the near right corner.
// Pair consecutive tiles. The nearer tile reaches the bottom of the stack
// first. No tile value, deck index or random draw participates in sorting.
function collect(bodies) {
  const around=bodies.slice().sort((a,b)=>angle(a)-angle(b))
  const ordered=Array(72)
  for(let i=0;i<72;i+=2){
    const slot=[0,3,2,1][Math.floor(i/18)]*18+i%18
    const a=around[i],b=around[i+1],target=wallSlots[slot+1].pos
    const aFirst=a.position.distanceSquared(target)<=b.position.distanceSquared(target)
    ordered[slot+1]=aFirst?a:b
    ordered[slot]=aFirst?b:a
  }
  return ordered
}

export function createWash(tiles,onImpact,now=performance.now(),{bots=[1,2,3],local=0}={}) {
  if(tiles.length!==72||new Set(tiles.map(t=>t.id)).size!==72)throw Error('搓牌需要 72 张独立牌')
  const world=new World({gravity:new Vec3(0,-gravity,0)})
  world.broadphase=new SAPBroadphase(world)
  world.solver.iterations=8
  world.defaultContactMaterial.friction=.005
  world.defaultContactMaterial.restitution=.22
  const ground=new Body({shape:new Plane()})
  ground.position.y=floor
  ground.quaternion.setFromEuler(-pi/2,0,0)
  world.addBody(ground)
  for(const sign of [-1,1]){
    world.addBody(new Body({shape:new Box(new Vec3(.26,2,5)),position:new Vec3(6.4*sign,0,0)}))
    world.addBody(new Body({shape:new Box(new Vec3(7,2,.26)),position:new Vec3(0,0,4.48*sign)}))
  }
  let peak=0,lastImpact=-Infinity,settling=0
  const hit=event=>{
    if(settling&&!moved)return
    const speed=Math.abs(event.contact.getImpactVelocityAlongNormal())
    if(speed>.42)peak=Math.max(peak,speed)
  }
  const bodies=tiles.map((tile,i)=>{
    const x=(i%12-5.5)*.58,z=(Math.floor(i/12)-2.5)*.762
    const b=new Body({
      mass:1,collisionFilterGroup:2,shape:new Box(new Vec3(.242,halfHeight,.337)),
      position:new Vec3(x,height+.19+.12*Math.cos(i*13),z),
      velocity:new Vec3(x*.5+Math.sin(i*7),0,z*.61+Math.cos(i*3.2)),
      linearDamping:.79,angularDamping:.66,
    })
    // The table keeps tiles back up. Yaw, translation, lifting and landing
    // are dynamic, including spin caused by an off-centre hand contact.
    b.angularFactor.set(0,1,0)
    b.invInertia.set(0,b.invInertia.y,0)
    b.updateInertiaWorld(true)
    b.quaternion.setFromEuler(0,.086*Math.sin(i*3.7),0)
    b.angularVelocity.y=2.5*Math.sin(i*2.1)
    b.tile=tile
    b.addEventListener('collide',hit)
    world.addBody(b)
    return b
  })
  // A stroke has a separate origin for each contact, even on the same seat.
  const hands=Array.from({length:4},()=>new Map()), ready=new Set()
  const impulse=new Vec3(), contact=new Vec3()
  let last=now,time=0,remainder=0,ordered,started,steps=0,moved=false
  const networkOrder=bodies.map((b,i)=>({b,i})).sort((a,b)=>a.b.tile.id-b.b.tile.id)
  let display=null,offsets=[]
  function positions(){
    if(ordered)return null
    const bytes=new Uint8Array(networkOrder.length*4),view=new DataView(bytes.buffer)
    networkOrder.forEach(({b},i)=>view.setUint32(4*i,pack(b),true))
    return bytes
  }
  // Correct the client's collision world at once. Only the displayed pose
  // eases out the error, so correction never pushes a body through the pile
  // or generates an extra stroke. The server only calls positions().
  function correct(bytes,immediate=false){
    if(ordered||!(bytes instanceof Uint8Array)||bytes.length!==networkOrder.length*4)return false
    const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
    if(!immediate&&networkOrder.every(({b},i)=>pack(b)===view.getUint32(4*i,true)))return false
    offsets=[]
    if(immediate)display=null
    else display??=bodies.map(b=>({
      tile:b.tile,position:b.position.clone(),quaternion:b.quaternion.clone(),
      velocity:b.velocity,angularVelocity:b.angularVelocity
    }))
    networkOrder.forEach(({b,i},slot)=>{
      const word=view.getUint32(4*slot,true)
      const x=((word&1023)-512)/80,z=(((word>>>10)&1023)-512)/112
      const theta=((word>>>20)&255)*pi/128,y=height+(word>>>28)/8
      if(display){
        const pose=display[i],delta=spin(pose)-theta
        const yaw=Math.atan2(Math.sin(delta),Math.cos(delta))
        const dx=pose.position.x-x,dy=pose.position.y-y,dz=pose.position.z-z
        const duration=clamp(.11+.12*Math.hypot(dx,dy,dz)+.04*Math.abs(yaw),.12,.86)
        offsets.push({pose,b,dx,dy,dz,yaw,start:time,duration})
      }
      // Preserve inertia for small drifts only. On resume an old velocity
      // belongs to a different point on the table.
      if(immediate||Math.hypot(b.position.x-x,b.position.z-z)>.14){
        b.velocity.setZero()
        b.angularVelocity.setZero()
      }
      b.position.set(x,y,z)
      b.quaternion.setFromEuler(0,theta,0)
      b.aabbNeedsUpdate=true
    })
    world.broadphase.dirty=true
    settling=2
    return true
  }
  function moveDisplay(){
    let moving=false
    for(const {pose,b,dx,dy,dz,yaw,start,duration} of offsets){
      const t=Math.min(1,(time-start)/duration)
      const left=1-t*t*(3-2*t)
      const p=b.position
      pose.position.set(p.x+left*dx,p.y+left*dy,p.z+left*dz)
      pose.quaternion.setFromEuler(0,spin(b)+left*yaw,0)
      if(t<1)moving=true
    }
    if(!moving){display=null;offsets=[]}
  }
  // Sweep the contact patch along the whole sampled segment. Fast pointer
  // moves still reach tiles between two events, with a bounded impulse.
  function sweep(seat,x,z,id=0) {
    if(ordered||ready.has(seat))return
    const hand=hands[seat],prev=hand.get(id)
    if(!prev&&hand.size>=2)return
    hand.set(id,{x,z})
    if(!prev)return
    const vx=x-prev.x,vz=z-prev.z,len=Math.hypot(vx,vz)
    if(len<.001)return
    const gain=Math.min(bots.includes(seat)?15:22,5.4/len)
    for(const b of bodies){
      const a=clamp(((b.position.x-prev.x)*vx+(b.position.z-prev.z)*vz)/(len*len),0,1)
      const dx=prev.x+a*vx-b.position.x,dz=prev.z+a*vz-b.position.z
      const weight=1-(dx*dx+dz*dz)/.77
      if(weight<=0)continue
      contact.set(dx*.31,0,dz*.31)
      impulse.set(vx*gain*weight,0,vz*gain*weight)
      b.applyImpulse(impulse,contact)
      moved=true
    }
  }
  function automate() {
    for(const seat of bots){
      if(ready.has(seat))continue
      const a=yaw(seat),t=time*(2.6+.35*seat)+seat*1.46
      const x=2.52*Math.sin(t),z=1.49+1.59*Math.cos(t*1.31)
      sweep(seat,x*Math.cos(a)+z*Math.sin(a),z*Math.cos(a)-x*Math.sin(a))
    }
  }
  // Damped spring guides pull the lower and upper rows at separate heights.
  // Let go vertically in two waves, so gravity and contact with the table
  // or the lower tile, not a position tween, decide the actual landing.
  function gather(t) {
    ordered.forEach((b,i)=>{
      const p=b.position,v=b.velocity,target=wallSlots[i].pos
      const upper=i%2===0,delay=(Math.floor(i%18/2))*.012
      // Each guide carries its own tile until the rows line up. Tiles leave
      // those isolated lanes and collide again before either row drops.
      b.collisionFilterMask=t<.70?1:-1
      const y=upper?1.76:1.04
      const step=clamp((t-delay-.07)/.28,0,1)
      const rot=2*Math.atan2(b.quaternion.y,b.quaternion.w)
      const delta=yaw(Math.floor(i/18))-rot
      b.angularVelocity.y=clamp(Math.atan2(Math.sin(delta),Math.cos(delta))*15,-9,9)
      b.force.x=(target.x-p.x)*550*step-v.x*40
      b.force.z=(target.z-p.z)*550*step-v.z*40
      if(t<delay+(upper?.96:.74))b.force.y=gravity+(y-p.y)*360-v.y*34
    })
  }
  function advance() {
    if(ordered)gather(steps++*dt)
    else automate()
    for(const b of bodies){
      const speed=Math.hypot(b.velocity.x,b.velocity.z)
      if(speed>10){b.velocity.x*=10/speed;b.velocity.z*=10/speed}
      b.angularVelocity.y=clamp(b.angularVelocity.y,-13,13)
    }
    world.step(dt)
    time+=dt
    if(settling)settling--
    if(display)moveDisplay()
    moved=false
  }
  const duration=1480
  function tick(clock) {
    if(ordered){
      const until=Math.min(duration,clock-started)/1000
      while(steps*dt<until)advance()
    }else{
      remainder+=clamp((clock-last)/1000,0,.1)
      while(remainder>=dt){advance();remainder-=dt}
    }
    last=clock
    if(peak&&clock-lastImpact>=50){
      onImpact?.(Math.min(1,peak/6))
      peak=0;lastImpact=clock
    }
  }
  return {
    get bodies(){return display??bodies},
    tick,positions,correct,
    rub(x,z,id,seat=local){sweep(seat,clamp(x,-6,6),clamp(z,-4.1,4.1),id)},
    release(id,seat=local){
      if(id===undefined)hands[seat].clear()
      else hands[seat].delete(id)
    },
    ready(seat){ready.add(seat);hands[seat].clear()},
    stack(clock=performance.now(),order){
      if(!ordered){
        if(moved)advance()
        // Online seats guide their own simulation into the host's physical wall.
        const byId=new Map(bodies.map(b=>[b.tile.id,b]))
        ordered=order?order.map(id=>byId.get(id)):collect(bodies)
        started=clock
      }
      return {wall:ordered.map(b=>b.tile),duration}
    },
    get finished(){return !!ordered&&last-started>=duration}
  }
}

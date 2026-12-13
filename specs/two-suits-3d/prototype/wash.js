import { Body, Box, Plane, SAPBroadphase, Vec3, World } from 'cannon-es'
import { stack, yaw } from './delivery.js'

const pi=Math.PI, dt=1/60, gravity=28
const floor=.14, halfHeight=.1855, height=floor+halfHeight
const wallSlots=Array.from({length:72},(_,i)=>stack({wallStart:-1,breakAt:0},i))
const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x))
const angle=b=>(Math.atan2(-b.position.x,b.position.z)+2.25*pi)%(2*pi)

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

export function createWash(tiles,onImpact,now=performance.now()) {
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
  let peak=0,lastImpact=-Infinity
  const hit=event=>{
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
    const gain=Math.min(seat===0?22:15,5.4/len)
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
    for(let seat=1;seat<=3;seat++){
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
    bodies,tick,
    rub(x,z,id){sweep(0,clamp(x,-6,6),clamp(z,-4.1,4.1),id)},
    release(id){
      if(id===undefined)hands[0].clear()
      else hands[0].delete(id)
    },
    ready(seat){ready.add(seat);hands[seat].clear()},
    stack(clock=performance.now()){
      if(!ordered){
        if(moved)advance()
        ordered=collect(bodies)
        started=clock
      }
      return {wall:ordered.map(b=>b.tile),duration}
    },
    get finished(){return !!ordered&&last-started>=duration}
  }
}

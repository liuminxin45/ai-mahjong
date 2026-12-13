import * as T from 'three'
import {canvas,texture} from './paint.js'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'

const ease=T.MathUtils.smoothstep
const mix=T.MathUtils.lerp
// Four open trays on the clear corners inside the rails, in local seat order.
const ports=[[-3.44,2.06],[3.26,1.37],[2.91,-2.41],[-3.26,-1.66]]
const gold=0xfec754
// The same beats drive the animation and the sound. Each additional layer
// starts a little later, so the bottom coins land before the top ones.
function rhythm(count){
  const tier=count===1?0:count<8?1:count<32?2:3
  const beats=[1,Math.min(4,count),Math.min(7,4+Math.floor(count/8)),Math.min(12,8+Math.floor(count/48))][tier]
  return {tier,beats,spread:[0,.065,.092,.113][tier],ms:[2200,2300,2500,2800][tier]}
}
export const chipDuration=count=>rhythm(count).ms
function stack(n,total,cols,scale){
  const stacks=Math.min(total,cols*(total>cols*3?2:1))
  const i=n%stacks, row=Math.floor(i/cols)
  const width=Math.min(cols,stacks-row*cols)
  return [(i%cols-(width-1)/2)*.47*scale,Math.floor(n/stacks)*.079*scale,
    (row-(stacks>cols?.5:0))*.46*scale-(cols===3?.045:0)]
}
function coinFace(){
  const c=canvas(128,128)
  c.translate(64,64)
  const g=c.createLinearGradient(-40,-50,39,46)
  g.addColorStop(0,'#fffbd3');g.addColorStop(.45,'#ffcf45');g.addColorStop(1,'#db7421')
  c.fillStyle=g;c.fillRect(-64,-64,128,128)
  for(const [r,color,w] of [[61,'#97521e',4],[56,'#fff5a0',5],[48,'#b66122',3]]){
    c.beginPath();c.arc(0,0,r,0,Math.PI*2);c.strokeStyle=color;c.lineWidth=w;c.stroke()
  }
  c.textAlign='center';c.textBaseline='middle';c.font='900 91px Arial'
  c.fillStyle='#fff5a1';c.fillText('5',0,9)
  c.fillStyle='#873717';c.fillText('5',0,5)
  return texture(c)
}
function coinRim(){
  const c=canvas(256,32),g=c.createLinearGradient(0,0,0,32)
  for(const [at,color] of [[0,'#fff7b7'],[.24,'#ffca51'],[.69,'#e4881d'],[.8,'#ffd66c'],[1,'#993b09']])g.addColorStop(at,color)
  c.fillStyle=g;c.fillRect(0,0,256,32)
  c.fillStyle='#83320799'
  for(let x=0;x<256;x+=8)c.fillRect(x,7,2,19)
  return texture(c)
}
function tray(parent,seat){
  const g=new T.Group(),[x,z]=ports[seat]
  g.position.set(x,.20,z)
  parent.add(g)
  function wood(w,h,d,y,color,offset=0){
    const box=new T.Mesh(new RoundedBoxGeometry(w,h,d,2,.053),new T.MeshPhongMaterial({color}))
    box.position.set(0,y,offset);g.add(box)
  }
  wood(1.67,.17,.91,0,0x582330)
  wood(1.68,.058,.92,.081,gold)
  wood(1.55,.035,.79,.114,0x0e4141)
  wood(1.66,.14,.105,.137,0xb7572e,.417)
  wood(1.64,.039,.10,.215,gold,.417)
  return g
}

// Use one instanced cylinder per 5 points. More coins make taller stacks.
export function chipShow(scene){
  const group=new T.Group()
  scene.add(group);group.visible=false
  const trays=ports.map((_,seat)=>tray(group,seat))
  const top=new T.MeshBasicMaterial({map:coinFace()})
  const edge=new T.MeshPhongMaterial({map:coinRim(),specular:gold,shininess:30,emissive:0x844205})
  const geometry=new T.CylinderGeometry(.221,.221,.075,24)
  const dummy=new T.Object3D()
  let mesh,items,start,duration,occupied,scale
  function play(payments,ms){
    const out=[0,0,0,0],into=[0,0,0,0]
    for(const p of payments){
      out[p.from]+=p.points/5;into[p.to]+=p.points/5
    }
    const count=out.reduce((a,b)=>a+b,0)
    if(!count){group.visible=false;return}
    const {spread,ms:standard,tier}=rhythm(count)
    occupied=out.map((n,i)=>n+into[i]>0)
    const leaving=out.slice(),arriving=into.slice()
    scale=Math.min(1,Math.cbrt(84/count),Math.max(...out,...into)>9?.865:1)
    items=[]
    for(const {from,to,points} of payments)for(let j=0;j<points/5;j++){
      const i=items.length,delay=spread*i/Math.max(1,count-1)
      items.push({from,to,delay,back:spread-delay,
        mid:stack(i,count,tier+2,scale),
        a:stack(--leaving[from],out[from],3,scale),
        b:stack(--arriving[to],into[to],3,scale)})
    }
    if(!mesh||mesh.instanceMatrix.count<count){
      if(mesh){group.remove(mesh);mesh.dispose()}
      mesh=new T.InstancedMesh(geometry,[edge,top,top],Math.max(count,96))
      mesh.frustumCulled=false;group.add(mesh)
    }
    mesh.count=count
    start=performance.now()
    duration=ms??standard;group.visible=true
    update(start)
  }
  function update(now){
    if(!group.visible)return
    const t=(now-start)/duration
    if(t>=1){group.visible=false;return}
    const k=ease(t,0,.078)*(1-ease(t,.938,1))
    trays.forEach((tray,i)=>{
      tray.visible=occupied[i];tray.scale.setScalar(k)
    })
    const push=t<.52
    const land=push?.37:.775
    edge.emissiveIntensity=.18+.75*ease(t,land-.05,land)*(1-ease(t,land+.045,land+.13))
    for(const [i,{from,to,a,mid,b,delay,back}] of items.entries()){
      const time=t-(push?delay:back)
      const u=ease(time,push?.09:.52,land)
      const arc=4*u*(1-u)
      const bounce=Math.sin(Math.PI*T.MathUtils.clamp((time-land)/.036,0,1))
      const [x,z]=ports[push?from:to],slot=push?a:b
      const f=push?u:1-u
      const sway=Math.sin(i*2.4)*arc
      dummy.position.set(
        mix(x+slot[0],mid[0],f)+sway*.13,
        mix(.38+slot[1],1.04+mid[1],f)+arc*(.5+.12*Math.cos(i*7))+bounce*.045,
        mix(z+slot[2],mid[2],f)-.2*arc)
      dummy.rotation.set(.23*arc+.055*bounce,Math.sin(i*13)*.15+sway*1.34,.24*sway)
      dummy.scale.setScalar(k*scale)
      dummy.updateMatrix();mesh.setMatrixAt(i,dummy.matrix)
    }
    mesh.instanceMatrix.needsUpdate=true
  }
  return {play,update,hide(){group.visible=false},get active(){return group.visible}}
}

// A damped metal disc has several non-harmonic resonances. Synthesize one
// short mono buffer per batch instead of scheduling hundreds of oscillators.
const rate=24000
function strike(samples,at,hz,level,tail){
  const start=Math.round(at*rate)
  function mode(freq,strength,seconds){
    const length=Math.min(samples.length-start,Math.ceil(seconds*rate))
    const damping=Math.exp(-6/(seconds*rate)),step=2*Math.PI*freq/rate
    const a=2*damping*Math.cos(step),b=damping*damping
    let previous=0,current=level*strength*Math.sin(step)
    for(let j=0;j<length;j++){
      samples[start+j]+=current*Math.min(1,j/12)
      const next=a*current-b*previous
      previous=current;current=next
    }
  }
  mode(hz,.81,tail*.48)
  mode(hz*1.35,.43,tail*.36)
  mode(2100+hz*.55,.56,tail)
  mode(2150+hz*.55,.36,tail*.74)
  mode(3250+hz*.67,.24,tail*.39)
  mode(232+hz*.081,.51,.07)
  let seed=start,previous=0
  const attack=Math.min(380,samples.length-start)
  for(let j=0;j<attack;j++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0
    const noise=seed/2147483648-1
    samples[start+j]+=level*.53*(noise+previous)*(1-j/attack)**3
    previous=noise
  }
}

export function coinSound(ctx,ms,count){
  if(!count)return ()=>{}
  const {tier,beats,spread,ms:standard}=rhythm(count)
  const duration=(ms??standard)/1000
  const buffer=ctx.createBuffer(1,Math.round(duration*rate),rate)
  const samples=buffer.getChannelData(0)
  const pitch=[1760,1540,1340,1080][tier]
  const ring=[.205,.246,.296,.32][tier]
  const gain=[.056,.048,.039,.033][tier]
  for(const beat of [.09,.37,.775]){
    const lift=beat<.1,receive=beat>.7
    const n=lift?Math.ceil(beats/2):beats
    for(let i=0;i<n;i++){
      const at=duration*(beat+spread*i/Math.max(1,n-1))+(i&&i<n-1?.008*Math.cos(4*i+beat):0)
      const pitchShift=1+.08*Math.sin(13*beat+5*i)
      const hz=pitch*pitchShift*(lift?.73:receive?1.14:1)
      const level=gain*(lift?.48:receive?1:.78)
      const tail=ring*(lift?.48:receive?1:.75)
      strike(samples,at,hz,level,tail)
      if(!lift&&tier>0)strike(samples,at+.019+.012*Math.cos(7*i),hz*1.36,level*.62,tail*.58)
      if(receive&&tier===3)strike(samples,at+.036,hz*.86,level*.63,tail*.72)
    }
  }
  // Preserve headroom for simultaneous spoken calls, even on a large payout.
  let peak=0
  for(const sample of samples)peak=Math.max(peak,Math.abs(sample))
  if(peak>.13)for(let i=0;i<samples.length;i++)samples[i]*=.13/peak
  const source=ctx.createBufferSource()
  source.buffer=buffer
  source.connect(ctx.destination)
  let active=true
  source.onended=()=>{active=false;source.disconnect()}
  source.start()
  return ()=>{if(active){active=false;source.stop()}}
}

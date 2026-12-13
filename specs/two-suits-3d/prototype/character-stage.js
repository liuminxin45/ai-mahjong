import * as T from 'three'
import { cast, makePlayer } from './characters.js'
import { makeChair } from './outfits.js'

// One set of four meshes. Before dealing they sit together for selection. On
// the table the local player has a small inset so the near rail stays clear.
export function characterStage(table,renderer,shadows){
  const members=cast.map(makePlayer)
  const chair=makeChair()
  const seats=[null,...[1,2,3].map(i=>{
    const pivot=new T.Group()
    pivot.rotation.y=-(2-i)*1.354
    pivot.add(chair.clone())
    table.add(pivot)
    pivot.visible=false
    return pivot
  })]
  shadows.forEach((shadow,i)=>{
    const side=1-i
    shadow.position.set(side*7.076,.139,side?-.18:-5.104)
    shadow.scale.set(side?1.06:1.69,side?2.27:.824,1)
  })
  const portraits=new T.Scene()
  const lens=new T.OrthographicCamera(-4,4,3,-1,.1,50)
  lens.position.z=10
  portraits.add(new T.HemisphereLight(0xfff5ec,0xf0c9c4,1.24))
  const light=(color,intensity,x,y,z)=>{
    const lamp=new T.DirectionalLight(color,intensity)
    lamp.position.set(x,y,z)
    portraits.add(lamp)
  }
  light(0xffecd9,1.94,-3.6,4.6,6.4)
  light(0xffe8ef,.74,4,-2,5)
  light(0x95dfff,3.05,4,4,-4)
  const floor=new T.Group()
  portraits.add(floor)
  const badge=new T.Group()
  portraits.add(badge)
  for(const [r,z,color] of [[1.301,-1.3,0x082332],[1.245,-1.25,0xe8bc6a],
    [1.212,-1.2,0x124956],[1.08,-1.15,0x1e6769]]){
    const disc=new T.Mesh(new T.CircleGeometry(r,60),new T.MeshBasicMaterial({color}))
    disc.position.set(0,1.181,z)
    badge.add(disc)
  }
  const pads=cast.map((p,i)=>{
    const base=new T.Group()
    floor.add(base)
    const disc=(width,height,color,z)=>{
      const circle=new T.Mesh(new T.CircleGeometry(1,64),new T.MeshBasicMaterial({color}))
      circle.scale.set(width,height,1)
      circle.position.set(0,-.076,z)
      base.add(circle)
      return circle.material
    }
    disc(.904,.143,0x062830,-1.6)
    const trim=disc(.881,.130,0xb37f4c,-1.54)
    const top=disc(.864,.113,0x1e6b67,-1.48)
    disc(.708,.083,0x103539,-1.36)
    for(const sign of [-1,1]){
      const pin=new T.Mesh(new T.OctahedronGeometry(.042),new T.MeshBasicMaterial({color:0xffd175}))
      pin.position.set(sign*.785,-.075,-1.18)
      base.add(pin)
    }
    return {base,trim,top}
  })
  let roster=[],showcase=true,selected=0,dragging=-1,turn=0
  let reaction=null,lastTime=0,lastSpeaker=-1,lastAngle=51
  // Payment seats refer to the current roster, never to the cast index.
  function react(payments,ms){
    if(reaction){
      reaction=null
      roster.forEach((f,i)=>f.userData.update(lastTime,lastSpeaker===i,false,i,lastAngle))
    }
    if(showcase||!(ms>0))return
    const paid=payments.filter(p=>p.points>=40&&p.kind!=='及时雨'&&p.kind!=='转雨')
    if(!paid.length)return
    const roles=roster.map((_,i)=>paid.some(p=>p.to===i)?1:paid.some(p=>p.from===i)?-1:0)
    reaction={roles,start:performance.now(),ms}
  }
  function preview(active){
    react([],0)
    selected=active
    showcase=true
    floor.visible=true
    badge.visible=false
    for(const seat of seats)if(seat)seat.visible=false
    for(const [i,f] of members.entries()){
      portraits.add(f)
      f.rotation.set(0,0,0)
      pads[i].trim.color.set(i===selected?0xffdc85:0x568984)
      pads[i].top.color.set(i===selected?0x956038:0x174a4d)
    }
    shadows.forEach(n=>n.visible=false)
  }
  function sit(indices){
    if(new Set(indices).size!==4)throw Error('四个座位应当各有一位玩家')
    react([],0)
    showcase=false
    floor.visible=false
    badge.visible=true
    dragging=-1
    roster=indices.map(i=>members[i])
    shadows.forEach(n=>n.visible=true)
    for(const [i,f] of roster.entries()){
      if(i===0){
        portraits.add(f)
        f.position.set(0,.134,0);f.rotation.set(0,.09,0);f.scale.setScalar(.916)
        continue
      }
      seats[i].visible=true
      seats[i].add(f)
      f.position.set(0,0,0)
      f.rotation.set(0,0,0)
      f.scale.setScalar(1)
    }
  }
  function update(t,speaker,w,h,angle){
    if(showcase){
      const spacing=Math.min(.216*w,.47*h)
      const scale=spacing/2.05
      const min=-.354*h/scale
      Object.assign(lens,{top:min+h/scale,bottom:min,left:-.5*w/scale,right:.5*w/scale})
      for(const [i,f] of members.entries()){
        pads[i].base.position.x=f.position.x=(i-1.5)*2.05
        f.position.y=0;f.position.z=0
        f.scale.setScalar(i===selected?1.025:.968)
        f.rotation.y=dragging===i?turn:(1.5-i)*.086
        f.userData.update(t,i===selected&&speaker===0,i===selected)
      }
    }else{
      Object.assign(lens,{top:2.51,bottom:-.16,left:-1.335,right:1.335})
      lastTime=t;lastSpeaker=speaker;lastAngle=angle
      const phase=reaction?(performance.now()-reaction.start)/reaction.ms:0
      if(phase>=1)reaction=null
      for(const [i,f] of roster.entries()){
        if(i){
          const side=2-i
          const size=side?T.MathUtils.clamp(.86+(w/h-1.69)*1.27,.785,1.075):.648
          const narrow=Math.max(0,1.78-w/h)
          seats[i].position.set(side*(7.409+.543*size),.115,side?-.254-4.7*narrow:-5.807)
          seats[i].scale.setScalar(size)
        }
        f.userData.update(t,speaker===i,false,i,angle,reaction?.roles[i],phase)
      }
    }
    lens.updateProjectionMatrix()
  }
  function render(w,h){
    renderer.autoClear=false
    renderer.clearDepth()
    if(!showcase){
      // On squarer displays leave the full silhouette of the first tile free.
      const wide=T.MathUtils.smoothstep(w/h,1.68,1.8)
      const side=Math.round(Math.min((.072+.019*wide)*w,.2*h))
      const left=Math.round((.041+.01*wide)*w-side*.5)
      renderer.setViewport(left,Math.round((.313-.021*wide)*h-side*.5),side,side)
    }
    renderer.render(portraits,lens)
    renderer.setViewport(0,0,w,h)
    renderer.autoClear=true
  }
  return {preview,sit,react,update,render,rotate(index,radians=0){dragging=index;turn=radians}}
}

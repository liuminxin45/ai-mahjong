import * as T from 'three'
import { addHair } from './hair.js'
import { addOutfit } from './outfits.js'

// Stable character keys are independent of the seats and of the four player IDs.
export const cast=[
  {id:'yao',name:'瑶瑶',skin:0xffd9c4,width:.995,chin:.158,round:.046,eye:.167,open:.112,tilt:.009,gap:.266,lip:.125,smile:.040,angle:-.043},
  {id:'qian',name:'倩倩',skin:0xffcbb0,width:1.015,chin:.102,round:.086,eye:.165,open:.092,tilt:.018,gap:.282,lip:.164,smile:.124,angle:.077},
  {id:'jie',name:'杰哥',skin:0xffcdb3,width:.995,chin:.209,round:.033,eye:.148,open:.091,tilt:.012,gap:.265,lip:.164,smile:.096,angle:-.027},
  {id:'min',name:'民心',skin:0xf2b28e,width:1.002,chin:.077,round:.018,eye:.145,open:.078,tilt:.003,gap:.272,lip:.171,smile:.078,angle:.045}
]
const pi=Math.PI, materials=new Map()
const rgb=n=>new T.Color(n)
const clay=(color,shine=0x100b0b)=>{
  const key=color+'-'+shine
  if(!materials.has(key))materials.set(key,new T.MeshPhongMaterial({color,specular:shine,shininess:32}))
  return materials.get(key)
}
const velvet=new T.MeshPhongMaterial({vertexColors:true,specular:0x180d0b,shininess:20})
function mesh(parent,geo,material){
  const node=new T.Mesh(geo,material)
  parent.add(node)
  return node
}
const sphere=new T.SphereGeometry(1,20,15)
function ball(p,m,x,y,z,a,b,c){
  const n=mesh(p,sphere,m)
  n.position.set(x,y,z);n.scale.set(a,b,c)
  return n
}
function patch(parent,material,w,h,sample){
  const points=[],colors=[],uv=[],idx=[]
  for(let j=0;j<=h;j++)for(let i=0;i<=w;i++){
    const u=i/w,v=j/h
    const [x,y,z,tint]=sample(u,v)
    points.push(x,y,z);uv.push(u,v)
    if(tint)colors.push(tint.r,tint.g,tint.b)
    if(i<w&&j<h){
      const a=j*(w+1)+i,b=a+w+1
      idx.push(a,a+1,b,b,a+1,b+1)
    }
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(points,3))
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  if(colors.length)g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  g.setIndex(idx);g.computeVertexNormals()
  return mesh(parent,g,material)
}
const bell=(x,y)=>Math.exp(-x*x-y*y)
function sculpt(head,p){
  const radius=y=>Math.sqrt(Math.max(0,1-(y/.735)**2))
  const width=y=>.685*p.width*radius(y)*(1-p.chin*Math.max(0,-y/.735)**1.8+
    p.round*bell((y+.26)/.175,0))
  const nose=p.id==='min'?.85:p.id==='jie'?.74:p.id==='yao'?.62:.57
  const bridge=p.id==='min'?1.20:p.id==='qian'?1.04:.94
  // A single surface for the bridge, tip, cheeks, jaw and forehead. Accessories
  // sample this same surface so they follow the profile even in a side view.
  function relief(x,y){
    const a=Math.abs(x)
    const nx=x/bridge
    return (p.id==='qian'?.056:.034)*bell((a-.34)/.204,(y+.211)/.138)
      + .064*bell(x/.353,(y+.424)/.236)
      + nose*(.067*bell(nx/.077,(y+.083)/.178)+.092*bell(nx/.085,(y+.170)/.062)
          +.03*bell((a-.073*bridge)/.042,(y+.186)/.043))
      +.018*bell((a-.029)/.023,(y+.267)/.06)
      -.016*bell((a-p.lip-.014)/.037,(y+.319)/.043)
      -.009*bell((a-p.gap)/.18,(y+.04)/.12)
  }
  const front=(x,y)=>.635*radius(y)*Math.sqrt(Math.max(0,1-(x/width(y))**2))+relief(x,y)
  const skin=rgb(p.skin), warm=rgb(0xf07668), blush=rgb(0xff636e),shade=rgb(0xb05751)
  patch(head,velvet,144,92,(u,v)=>{
    const angle=(u-.5)*pi*2,y=.735*Math.sin((v-.5)*pi),x=width(y)*Math.sin(angle)
    const c=Math.cos(angle),a=Math.abs(x)
    const z=c*.635*radius(y)+relief(x,y)*T.MathUtils.smoothstep(c,.04,.38)
    const tint=skin.clone()
    if(c>0){
      const smiling=p.id!=='yao'
      if(smiling)tint.lerp(warm,.2*bell((a-p.lip-.018)/.031,(y+.317)/.038))
      tint.lerp(shade,.27*bell((a-.42)/.142,(y-.297)/.13))
      tint.lerp(blush,(p.id==='min'?.30:.53)*bell((a-.396)/.158,(y+.239)/.098))
      tint.lerp(rgb(0xfff8e2),.21*bell((a-.318)/.070,(y+.202)/.024))
      tint.lerp(shade,.4*bell((a-.56)/.068,(y-.095)/.31))
      tint.lerp(shade,.27*bell(x/.17,(y+.422)/.053))
      tint.lerp(warm,.36*bell(x/.102,(y+.176)/.069))
      tint.lerp(rgb(0xffefd1),.24*bell((x+.017)/.045,(y+.15)/.028))
      tint.lerp(shade,.22*bell(x/.238,(y+.53)/.063))
      tint.lerp(shade,.23*bell((a-p.gap)/.176,(y-.004)/.131))
      tint.lerp(warm,.20*bell(x/.18,(y+.39)/.091))
      tint.lerp(shade,.18*bell(x/.117,(y+.222)/.035))
    }
    tint.multiplyScalar(1-.27*T.MathUtils.smoothstep(y,.215,.51)-.27*T.MathUtils.smoothstep(-y,.4,.73))
    return [x,y,z,tint]
  })
  for(const side of [-1,1]){
    const ear=new T.Group()
    head.add(ear)
    ear.position.set(.657*side,-.102,.019)
    ear.rotation.y=.69*side
    ball(ear,clay(p.skin),0,0,0,.119,.167,.079)
    ball(ear,clay(0xd7775a),.009*side,.005,.045,.078,.105,.043)
    ball(ear,clay(p.skin),-.032*side,-.036,.075,.053,.063,.028)
    const fold=new T.CatmullRomCurve3([[.042,-.046,.088],[.048,.021,.086],[.022,.054,.091],[-.016,.047,.092]].map(([x,y,z])=>new T.Vector3(side*x,y,z)))
    mesh(ear,new T.TubeGeometry(fold,10,.012,6),clay(p.skin))
    if(p.id==='yao')ball(ear,clay(0xffefc6,0xc3883e),0,-.136,.064,.033,.036,.032)
    const nx=.048*side*bridge
    ball(head,clay(0xc37659),nx,-.207,front(nx,-.207)+.0005,.010,.004,.002)
      .rotation.y=side*.51
  }
  if(p.id==='min')ball(head,clay(0x9b5c43),-.064,-.298,front(-.064,-.298)+.001,.009,.007,.003)
  return front
}

// A curved eye with a painted iris. The lid and eyebrow are separate raised strips.
function eyeMap(p,side){
  const canvas=document.createElement('canvas')
  canvas.width=256;canvas.height=192
  const ctx=canvas.getContext('2d')
  const w=256,h=192
  const white=ctx.createLinearGradient(0,0,0,h)
  white.addColorStop(0,'#b88a7c');white.addColorStop(.32,'#fff5ed');white.addColorStop(1,'#fff9e8')
  ctx.fillStyle=white;ctx.fillRect(0,0,w,h)
  ctx.translate(w/2-side*6+(p.id==='min'?7:0),h*.46)
  ctx.scale(1,(h/w)*p.eye/p.open)
  const r=p.id==='min'?85:p.id==='jie'?89:96
  function circle(x,y,r,fill){
    ctx.beginPath();ctx.arc(x,y,r,0,2*pi);ctx.fillStyle=fill;ctx.fill()
  }
  const brown=ctx.createLinearGradient(0,-r*.58,0,r)
  brown.addColorStop(0,'#1e1527')
  brown.addColorStop(.48,p.id==='yao'?'#4b2533':'#58302d')
  brown.addColorStop(.83,p.id==='min'?'#bb7538':'#cd864a')
  brown.addColorStop(1,'#67332d')
  circle(0,0,r,'#261725');circle(0,0,r-7,brown)
  for(let i=0;i<48;i++){
    const t=i/48*pi*2
    const x=Math.cos(t),y=Math.sin(t)
    ctx.strokeStyle='rgba(255,188,111,'+(.09+.08*Math.cos(i*5))+')'
    ctx.lineWidth=1.8;ctx.beginPath()
    ctx.moveTo(x*r*.59,y*r*.59)
    ctx.lineTo(x*r*.88,y*r*.88);ctx.stroke()
  }
  circle(0,-8,r*.63,'#190f1d')
  const light=ctx.createRadialGradient(-19,-44,1,-24,-47,59)
  light.addColorStop(0,'#a5caff80');light.addColorStop(1,'#65538600')
  circle(-20,-39,56,light)
  ctx.beginPath();ctx.ellipse(-r*.04,r*.68,r*.29,r*.065,0,0,pi*2)
  ctx.fillStyle='#ffd991a8';ctx.fill()
  circle(-31,-30,19,'#fffdf2');circle(35,26,9,'#fff1cb')
  circle(-5,-41,6,'#fff7eb')
  const tex=new T.CanvasTexture(canvas)
  tex.colorSpace=T.SRGBColorSpace
  return new T.MeshBasicMaterial({map:tex,side:T.DoubleSide})
}
function eye(head,p,side,z){
  const female=p.id==='yao'||p.id==='qian', high=p.id==='qian'
  const x0=p.gap*side,y0=high?-.094:p.id==='jie'?-.064:-.080
  const group=new T.Group()
  group.position.y=y0
  head.add(group)
  const arch=t=>Math.max(0,1-t*t)**.62
  const eyePoint=(t,v)=>{
    const x=x0+p.eye*t
    const y=p.tilt*t*side+arch(t)*(p.open*(v*2-1)+(high?.025:.010))
    return [x,y,z(x,y+y0)+.012+.039*(1-t*t)*4*v*(1-v)]
  }
  const eye=patch(group,eyeMap(p,side),36,12,(u,v)=>eyePoint(u*2-1,v))
  const uv=eye.geometry.attributes.uv
  for(let i=0;i<uv.count;i++){
    const t=uv.getX(i)*2-1
    uv.setY(i,(uv.getY(i)-.5)*arch(t)+.5+(high?.11:.045)*arch(t))
  }
  const black=clay(0x251523,0x040404)
  patch(group,black,38,3,(u,v)=>{
    const t=2*u-1
    const [x,y,d]=eyePoint(t,1)
    return [x,y+(v-.22)*(.004+(female?.033:.025)*arch(t)*(1+side*t*.36)),d+.006]
  })
  if(female){
    const lash=patch(group,black,10,1,(u,v)=>{
      const t=side*(.70+.52*u)
      const x=x0+p.eye*t
      const y=p.tilt+(high?.078:.086)*(1-u)**2+.024*u**2+.020*v*(1-u)
      return [x,y,z(x,y+y0)+.017]
    })
    lash.material.side=T.DoubleSide
  }
  const lidTint=rgb(p.skin).lerp(rgb(0xad4541),.32)
  const under=clay(lidTint.getHex(),0x040303)
  patch(head,under,28,2,(u,v)=>{
    const t=(u-.5)*1.62
    const [x,y]=eyePoint(t,0)
    const py=y+y0-.022+(v-.5)*Math.sin(u*pi)*.009
    return [x,py,z(x,py)+.004]
  })
  patch(head,under,28,2,(u,v)=>{
    const t=(u-.5)*1.75
    const [x,y]=eyePoint(t,1)
    const py=y+y0+.043+(v-.5)*.008*Math.sin(u*pi)
    return [x,py,z(x,py)+.004]
  })
  const browY=p.id==='jie'?.146:p.id==='min'?.093+side*.012:high?.119:.131
  patch(head,clay(p.id==='qian'?0x492728:0x2d1b24),34,3,(u,v)=>{
    const t=2*u-1,a=side*t
    const x=x0+t*(female?.153:.161)
    const y=browY+(high?.043:p.id==='yao'?.024:.035)*(1-t*t)+a*(p.id==='min'?-.018:p.id==='jie'?.006:-.003)
      +(v-.5)*(female?.03:p.id==='jie'?.058:.044)*(1-.4*a)*Math.max(.04,1-t*t)**.34
    return [x,y,z(x,y)+.012+.008*Math.sin(pi*v)]
  })
  return group
}
function smile(head,p,z,laughing=false){
  const mouth=new T.Group()
  head.add(mouth)
  const y0=p.id==='min'?-.329:p.id==='yao'?-.336:p.id==='qian'?-.314:-.327
  mouth.position.y=y0
  const gum=p.id==='yao'&&!laughing
  const lipstick=clay(gum?0xdb6f66:0xcc7059)
  const rim=t=>(p.id==='min'?.017*t:p.id==='jie'?-.004*t:0)+(gum?.044:p.id==='qian'?.052:.042)*t*t
    +.008*bell((Math.abs(t)-.27)/.23,0)
  function section(material,bottom,top,depth,bulge=0){
    return patch(mouth,material,38,6,(u,v)=>{
      const t=u*2-1,edge=Math.max(0,1-t*t)**.63,x=t*p.lip
      const y=rim(t)-p.smile*edge*(top+(bottom-top)*(1-v))
      return [x,y,z(x,y+y0)+depth+bulge*edge*Math.sin(pi*v)]
    })
  }
  section(lipstick,1+.012/p.smile,-.008/p.smile,.009,.003)
  section(clay(0x601e2a),1,0,.018)
  if(!gum){
    const teeth=section(clay(0xfff7e8),p.id==='jie'?.51:.462,.018,.023,.006)
    const color=[]
    for(let i=0;i<teeth.geometry.attributes.uv.count;i++){
      const {x:u,y:v}=new T.Vector2().fromBufferAttribute(teeth.geometry.attributes.uv,i)
      const tone=rgb(0xfff8ec).lerp(rgb(0xc68a79),.31*(2*u-1)**2+.16*v**3+.12*(1-v)**2*Math.cos(pi*u*12)**10)
      color.push(tone.r,tone.g,tone.b)
    }
    teeth.geometry.setAttribute('color',new T.Float32BufferAttribute(color,3))
    teeth.material=velvet
  }
  section(clay(0xf77b7c),.98,gum?.53:.644,.022,.004)
  if(gum||p.id==='qian')section(clay(0xffb3a2),1.10,1.042,.019)
  return mouth
}

// The alternate expressions use the same sculpted cheek and lip surfaces.
// Build them only for a player who actually receives a payout reaction.
function expressions(head,p,front){
  const laugh=smile(head,{...p,lip:.196,smile:.155},front,true)
  const eyes=new T.Group()
  head.add(eyes)
  for(const sign of [-1,1]){
    patch(eyes,clay(0x321c24),20,2,(u,v)=>{
      const t=u*2-1,x=p.gap*sign+t*p.eye
      const y=-.113+.074*(1-t*t)+.036*(v-.5)*Math.sin(pi*u)
      return [x,y,front(x,y)+.014]
    })
  }
  const pout=patch(head,clay(0x712132),24,3,(u,v)=>{
    const t=u*2-1,x=.137*t
    const y=-.336-.073*t*t+.042*(v-.5)*Math.sin(pi*u)
    return [x,y,front(x,y)+.015]
  })
  const tear=new T.Group()
  head.add(tear)
  const drop=new T.SphereGeometry(1,12,10)
  const positions=drop.attributes.position
  for(let i=0;i<positions.count;i++){
    const y=positions.getY(i)
    const taper=1-y*.56
    positions.setXYZ(i,positions.getX(i)*.058*taper,y*.097,positions.getZ(i)*.047*taper)
  }
  drop.computeVertexNormals()
  mesh(tear,drop,clay(0x51d5ff,0xffffff))
  ball(tear,clay(0xf4ffff),-.019,.005,.046,.015,.024,.009)
  return {laugh,eyes,pout,tear}
}

function glasses(head){
  const metal=clay(0x9993a2,0xffffff)
  const edge=clay(0x554c63,0x999999)
  const line=(mat,path,r,closed=false)=>{
    const curve=new T.CatmullRomCurve3(path.map(pt=>new T.Vector3(...pt)),closed)
    mesh(head,new T.TubeGeometry(curve,closed?56:12,r,7,closed),mat)
  }
  for(const s of [-1,1]){
    const rim=[]
    for(let i=0;i<48;i++){
      const t=i/48*2*pi
      const squircle=a=>Math.sign(a)*Math.abs(a)**.57
      const u=squircle(Math.cos(t)),v=squircle(Math.sin(t))
      rim.push([s*(.28+.225*u*(1+.062*v)),-.048+.145*v+.017*u,.684-.053*u-.007*u*u])
    }
    line(edge,rim,.013,true)
    line(metal,rim.map(([x,y,z])=>[x,y+.004,z+.007]),.009,true)
    const glass=new T.MeshPhongMaterial({color:0xbedfff,transparent:true,opacity:.069,depthWrite:false,side:T.DoubleSide,specular:0x9abfe6,shininess:28})
    patch(head,glass,24,8,(u,v)=>{
      const a=u*2-1
      return [s*(.28+.223*a),-.048+.143*(v*2-1)*(1-a**4)**.3+.017*a,.686-.053*a-.007*a*a]
    })
    ball(head,metal,s*.512,-.006,.615,.035,.023,.019)
    line(edge,[[s*.516,-.004,.612],[s*.593,.024,.434],[s*.672,.052,.187],[s*.672,.037,-.029]],.019)
    line(metal,[[s*.521,.003,.622],[s*.591,.029,.442],[s*.673,.057,.184]],.012)
    line(clay(0xfff5dd,0xffffff),[[s*.414,.085,.673],[s*.437,.077,.663],[s*.453,.068,.655]],.008)
  }
  line(metal,[[-.063,-.034,.73],[0,-.011,.749],[.063,-.034,.73]],.018)
}
export function makePlayer(p){
  const figure=new T.Group(),head=new T.Group(),body=new T.Group()
  figure.name=p.name
  figure.add(head,body)
  head.position.z=.083
  head.scale.set(1.032,.962,1.015)
  if(p.id==='yao')head.scale.set(.974,.983,1)
  if(p.id==='jie')head.scale.set(.963,1.004,1)
  if(p.id==='min')head.scale.set(.997,.995,1)
  const front=sculpt(head,p)
  const lids=[-1,1].map(s=>eye(head,p,s,front))
  const mouth=smile(head,p,front)
  if(p.id==='jie')glasses(head)
  addHair(head,p.id)
  const hands=addOutfit(body,p.id,p.skin)
  const offset=['yao','qian','jie','min'].indexOf(p.id)*1.317
  let faces
  figure.userData.update=(time,speaking=false,active=false,seat=0,angle=51,role=0,phase=0)=>{
    const t=time+offset,talk=speaking?.5+.5*Math.sin(22*t):0
    const cycle=(t+1.35)%(3.92+offset*.16)
    const blink=T.MathUtils.smoothstep(Math.abs(cycle-2.104),.012,.108)
    const ease=T.MathUtils.smoothstep
    const amount=role?ease(phase,.06,.27)*(1-ease(phase,.78,.98)):0
    const joy=role>0?amount:0, sad=role<0?amount:0
    // Two gentle lifts as the coins gather, then slide back into the tray.
    const beat=joy*(1-ease(Math.min(Math.abs(phase-.375),Math.abs(phase-.697)),0,.155))
    for(const eye of lids){
      eye.visible=joy<=.56
      eye.scale.y=.05+.95*blink*(1-.77*joy-.22*sad)
    }
    // The shoulders face the rail. Only the neck moves to acknowledge a
    // neighbour, independently of the camera and the planted forearms.
    const seated=seat!==0,far=seat===2
    body.scale.y=far?1.14:seated?1.21:1
    head.position.y=(far?1.328:seated?1.443:1.323)+.017*Math.sin(2.6*t)+talk*.026+.026*beat-.023*sad
    head.position.z=far?.414:seated?.108:.083
    const lift=seated?(far?.352:.451)+(angle-51)*.01:.044
    const turn=seated?(2-seat)*.518:0
    head.rotation.set(-lift+.024*Math.sin(1.78*t)-talk*.065-.052*joy-.104*beat+.073*sad,
      turn+.044*Math.sin(t*1.36+1)+.035*Math.sin(.68*t),
      turn*.201+p.angle*(seated?.51:1)+.023*Math.sin(1.63*t),'YXZ')
    mouth.scale.y=1+talk*(p.id==='yao'?.92:.28)
    mouth.position.z=talk*.013
    mouth.visible=amount<=.38
    if(role&&!faces)faces=expressions(head,p,front)
    if(faces){
      const {laugh,eyes,pout,tear}=faces
      eyes.visible=joy>.56
      laugh.visible=joy>.38
      pout.visible=sad>.38
      tear.visible=sad>0
      if(laugh.visible){
        laugh.scale.y=.93+.23*beat
        laugh.position.z=.004+.01*beat
      }
      if(tear.visible){
        // Use the camera-facing cheek. Keep the tip below the glasses.
        const side=seat===1?1:-1
        const x=side*.353,y=-.279-.116*ease(phase,.27,.86)
        tear.position.set(x,y,front(x,y)+.037)
        tear.rotation.set(-.25,side*.51,-side*.09)
        tear.scale.setScalar(sad)
      }
    }
    hands(t,seated)
    if(active)head.rotation.x-=.018
  }
  figure.userData.update(0)
  return figure
}

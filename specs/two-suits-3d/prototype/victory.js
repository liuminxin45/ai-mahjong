import * as T from 'three'
import {canvas,texture} from './paint.js'

// This is presentation only. No changes to score, dealer, payments or the
// single physical winning tile. Never disclose the rest of a concealed hand.
export function celebration(d,seats,extra,payouts){
  const first=payouts.find(p=>p.kind!=='转雨')
  if(!first)return null
  const kind=first.kind
  const items=payouts.flatMap(p=>p.items)
  const special=['天胡','地胡','抢杠胡'].includes(kind)
  const last=!d.wall.length&&!special
  let name=kind
  if(last)name=extra?'海底炮':'海底捞'
  else if(!special&&kind!=='杠开'){
    if(seats.length>1)name='一炮多响'
    else if(extra===d.kongDiscard&&extra)name='杠上炮'
    else if(items.includes('七对'))name=items.includes('清一色')?'清七对':items.includes('根')?'龙七对':'七对'
    else if(items.includes('金钩钓'))name='金钩钓'
    else if(items.includes('清一色'))name='清一色'
    else if(items.includes('碰碰胡'))name='碰碰胡'
    else if(extra)name='胡'
  }
  const tier=['天胡','地胡','海底捞','一炮多响','清七对','龙七对'].includes(name)?3:
    ['自摸','胡'].includes(name)?1:2
  return {name,tier,code:(extra||d.winTiles[seats[0]]).tile}
}

const pi=Math.PI, ease=T.MathUtils.smoothstep, tau=2*pi
const plane=new T.PlaneGeometry(1,1)
const materials=opts=>new T.MeshBasicMaterial({transparent:true,depthWrite:false,...opts})
export const victoryDuration=tier=>tier===3?1510:tier===2?1210:800
function mesh(root,g,m,x=0,y=0,z=0){
  const n=new T.Mesh(g,m)
  n.position.set(x,y,z)
  root.add(n)
  return n
}
function label(name,ink,accent){
  const c=canvas(896,276),g=c.createLinearGradient(0,45,0,225)
  g.addColorStop(0,'#fffdec');g.addColorStop(.48,'#fff1bd');g.addColorStop(1,accent)
  c.textAlign='center';c.textBaseline='middle';c.font='900 193px KaiTi,STKaiti,"Microsoft YaHei",serif'
  c.translate(448,145);c.transform(1,-.04,-.083,1,0,0)
  c.strokeStyle='#271222';c.lineWidth=22;c.strokeText(name,0,6)
  c.strokeStyle=ink;c.lineWidth=13;c.strokeText(name,0,0)
  c.fillStyle=g;c.fillText(name,0,0)
  return texture(c)
}
function glow(){
  const c=canvas(128,128),g=c.createRadialGradient(64,64,0,64,64,64)
  g.addColorStop(0,'white');g.addColorStop(.45,'#ffffff96');g.addColorStop(1,'#ffffff00')
  c.fillStyle=g;c.fillRect(0,0,128,128);return texture(c)
}
function shape(points,depth){
  const path=new T.Shape(points.map(p=>new T.Vector2(...p)))
  path.closePath()
  return new T.ExtrudeGeometry(path,{depth,bevelSize:.023,bevelThickness:.035,bevelSegments:3})
}
function regalia(root,gold,ruby){
  const crown=new T.Group();root.add(crown)
  const metal=new T.MeshPhongMaterial({color:gold,specular:0xffda7a,shininess:18})
  const red=new T.MeshPhongMaterial({color:ruby,specular:0xffdfad,shininess:30})
  const gem=new T.OctahedronGeometry(.156,0)
  mesh(crown,shape([[-1,-.26],[-1.24,.49],[-.7,.102],[-.57,.62],[-.21,.23],[0,.83],[.21,.23],[.57,.62],[.7,.102],[1.24,.49],[1,-.26]],.15),metal)
  mesh(crown,new T.BoxGeometry(2.1,.17,.25),red,0,-.14,.074)
  mesh(crown,new T.BoxGeometry(2.13,.048,.26),metal,0,-.21,.084)
  mesh(crown,gem,red,0,.13,.26).scale.set(1,1.66,.65)
  for(const s of [-1,1])for(let i=0;i<3;i++){
    const x=s*(.66+i*.18)
    mesh(crown,new T.CylinderGeometry(.009,.009,.43+i*.096,6),metal,x,-.43-i*.046,.17)
    mesh(crown,new T.SphereGeometry(.061,10,8),i===1?red:metal,x,-.64-i*.093,.19)
  }
  return crown
}
function waveLayer(root){
  const uniforms={t:{value:0},strength:{value:0}}
  const surface=new T.ShaderMaterial({uniforms,transparent:true,depthWrite:false,
    vertexShader:'varying vec2 v; void main(){ v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:`varying vec2 v;uniform float t,strength;
    void main(){
      vec2 p=v*vec2(1.5,1.);
      float y=p.y+sin(p.x*16.+t*13.)*.022+sin(p.x*26.-t*18.)*.013;
      float top=.86*strength;
      float w=sin(p.x*31.+p.y*6.+t*8.)+sin(p.y*28.-p.x*12.-t*12.)+sin(p.x*14.+t*6.);
      float caustic=pow(1.-abs(sin(w)),9.);
      float ray=pow(abs(sin((p.x-.5)*24.+p.y*6.+t*2.)),6.);
      vec3 rgb=mix(vec3(.012,.09,.32),vec3(.008,.74,.84),p.y)+vec3(.20,.54,.48)*(caustic+ray*.52);
      rgb+=vec3(.63,.85,.84)*(1.-smoothstep(.0,.012,abs(y-top)));
      gl_FragColor=vec4(rgb,(.6+caustic*.2)*strength*(1.-smoothstep(top,top+.01,y)));
    }`})
  const n=mesh(root,plane,surface,0,0,-3)
  return (t,aspect,strength)=>{n.scale.set(10*aspect,10,1);uniforms.t.value=t;uniforms.strength.value=strength}
}
export function createVictory(renderer,makeTile){
  const camera=new T.OrthographicCamera(-10,10,5,-5,.1,45)
  camera.position.z=10
  const world=new T.Scene(),show=new T.Group()
  world.add(show)
  world.add(new T.HemisphereLight(0xfffbeb,0xc8702c,1.9))
  const key=new T.DirectionalLight(0xffebd2,2.2)
  key.position.set(-3,6,5);world.add(key)
  const water=waveLayer(world)
  const tile=makeTile()
  show.add(tile)
  const crown=regalia(show,0xffbf3b,0xb51d19)
  const cloud=glow()
  const aura=mesh(show,plane,materials({map:cloud}),0,0,-1.2)
  const dark=mesh(show,plane,materials({map:cloud,color:0x061323}),0,0,.1)
  const title=mesh(show,plane,materials({}),0,0,.8)
  title.renderOrder=5
  const hoops=[1,2,3].map(()=>mesh(show,new T.TorusGeometry(1,.025,6,64),materials({}),0,0,-.4))
  const stamp=new T.Group();show.add(stamp)
  const jade=new T.MeshPhongMaterial({color:0x008d7e,specular:0x89ffe1})
  mesh(stamp,new T.CylinderGeometry(1.29,1.34,.29,8),jade).rotation.x=pi/2
  mesh(stamp,new T.TorusGeometry(1.21,.046,6,8),materials({color:0xffdc94}),0,0,.172)
  const rays=new T.InstancedMesh(new T.OctahedronGeometry(1),materials({blending:T.AdditiveBlending}),36)
  const particles=new T.InstancedMesh(new T.SphereGeometry(1,8,5),materials({}),30)
  const bubble=new T.InstancedMesh(new T.TorusGeometry(1,.09,6,14),materials({color:0x9fffff}),28)
  for(const n of [rays,particles,bubble]){n.frustumCulled=false;show.add(n)}
  const obj=new T.Object3D(),cache=new Map()
  let active=null
  const stop=()=>{active=null}
  function play(event){
    const {name,tier,code}=event
    const sea=name==='海底捞', sky=name==='天胡', earth=name==='地胡'
    const blast=['海底炮','杠上炮','一炮多响'].includes(name)
    const jadeTone=earth||name==='清一色'
    const pink=['七对','清七对','龙七对','杠开'].includes(name)
    const tint=sea?0x37ebff:jadeTone?0x3afbba:pink?0xff92cb:blast?0xff7522:0xffc236
    if(!cache.has(name))cache.set(name,label(name,sea?'#005274':jadeTone?'#045046':pink?'#961141':'#8d2f13',sea?'#59fff9':jadeTone?'#49f4bd':pink?'#ffa6c2':'#ffae24'))
    title.material.map=cache.get(name);title.material.needsUpdate=true
    crown.visible=sky;stamp.visible=earth;bubble.visible=sea;tile.visible=sea
    if(sea)tile.userData.art.material=makeTile(code)
    aura.material.color.set(tint)
    rays.material.color.set(tint)
    particles.material.color.set(sea?0x9bffff:0xffefa0)
    for(const ring of hoops)ring.material.color.set(sea||jadeTone?0x8affdf:0xffdd72)
    active={...event,sea,sky,earth,blast,pink,started:performance.now(),
      ms:victoryDuration(tier)}
  }
  function render(now,w,h){
    if(!active)return
    const {tier,sea,sky,earth,blast,pink,started,ms,name}=active
    const t=Math.max(0,(now-started)/ms)
    if(t>=1){stop();return}
    const aspect=w/h
    camera.left=-5*aspect;camera.right=5*aspect;camera.updateProjectionMatrix()
    const arrive=ease(t,0,.22),leave=1-ease(t,.76,1)
    const travel=sea?ease(t,.08,.5):arrive
    const alpha=ease(t,0,.12)*leave
    water(t,aspect,sea?ease(t,0,.24)*(1-ease(t,.47,.88)):0)
    show.position.y=tier===1?1.66:1.55
    const pop=blast?1+.31*Math.sin(16*t)*Math.exp(-5*t):1
    const wide=tier===3?1.14:tier===1?.66:.94
    show.scale.setScalar(wide*pop*(.86+.14*arrive)*(.01+.99*leave))
    const rise=name==='自摸'?.7*(1-t):earth?1.65*(1-arrive):0
    title.position.set(sea?.58:0,-rise-(sky?.3:0),.8)
    title.scale.set(4.9,1.51,1)
    title.rotation.z=blast?Math.cos(t*31)*.08*(1-t):earth?-.12*arrive:0
    title.material.opacity=alpha*(sea?ease(t,.16,.45):1)
    dark.position.copy(title.position);dark.position.z=.02
    dark.scale.set(6.7,2.6,1);dark.material.opacity=title.material.opacity
    aura.scale.set(10,sky?5.6:3.8,1);aura.material.opacity=alpha*.84
    if(sky){
      crown.position.set(0,.76+1.6*(1-arrive),.34);crown.rotation.set(.16*Math.sin(5*t),.36*(1-arrive),0)
      crown.scale.setScalar(.96)
    }
    if(earth){
      stamp.position.set(0,-rise,-.18)
      stamp.rotation.set(-1.3*(1-arrive),0,-.18+(1-arrive)*1.1)
    }
    if(sea){
      tile.position.set(-1.65+.33*Math.sin(4*t),-4.5+4.76*travel,.45)
      tile.rotation.set(-1.8*(1-travel)-.12,-.45+travel*.74,.35-.17*travel)
      tile.scale.setScalar(1.12)
      bubble.material.opacity=alpha*.69
      for(let i=0;i<28;i++){
        obj.position.set(7*Math.sin(i*8.77)+.24*Math.cos(i+t*8),-6.5+(i*1.6+t*9)%9,1.15)
        obj.rotation.set(0,0,0);obj.scale.setScalar(.029+.104*(i%6)/5)
        obj.updateMatrix();bubble.setMatrixAt(i,obj.matrix)
      }
      bubble.instanceMatrix.needsUpdate=true
    }
    hoops.forEach((n,i)=>{
      const k=ease(t,i*.092,.78+i*.08)
      const r=.44+(earth?3.65:2.81)*k
      n.scale.set(r,r*(earth?.32:sea?.24:.73),1)
      n.position.y=earth?-1.1:sea?-.63:0
      n.rotation.z=earth||sea?0:i*.6
      n.material.opacity=(1-k)*alpha*.83
    })
    rays.material.opacity=alpha*(blast?.97:sky?.43:.23)
    for(let i=0;i<36;i++){
      const angle=tau*i/36+(sky?t*.18:t*.73)
      const reach=blast?ease(t,.01,.52)*4:1.6+1.04*arrive
      obj.position.set(reach*Math.sin(angle),reach*Math.cos(angle)*.67,-.91)
      obj.scale.set(.015+(sky?.076:.032)*(i%3),(.36+.22*(i%5))*(blast?1-t:arrive),.04)
      obj.rotation.set(0,0,-angle)
      obj.updateMatrix();rays.setMatrixAt(i,obj.matrix)
    }
    rays.instanceMatrix.needsUpdate=true
    particles.material.opacity=alpha
    for(let i=0;i<30;i++){
      const a=tau*i/30+(pink?t*1.84:0),r=1.28+(i%5)*.54+(blast?t*3:t*.53)
      const y=.73*r*Math.sin(a)-(blast?4*t*t:0)
      obj.position.set(Math.cos(a)*r,y,-.26)
      obj.rotation.set(t*5,i*.31,a)
      obj.scale.setScalar(.016+.043*Math.abs(Math.sin(t*17+i)))
      if(pink)obj.scale.y*=3.5
      obj.updateMatrix();particles.setMatrixAt(i,obj.matrix)
    }
    particles.instanceMatrix.needsUpdate=true
    renderer.autoClear=false;renderer.clearDepth()
    renderer.render(world,camera)
    renderer.autoClear=true
  }
  return {play,stop,render,get active(){return !!active}}
}

export function victorySound(ctx,event){
  const bus=ctx.createGain()
  bus.connect(ctx.destination)
  function tone(at,f,end,duration,vol,wave='sine'){
    const t=ctx.currentTime+at,osc=ctx.createOscillator(),amp=ctx.createGain()
    osc.type=wave;osc.frequency.setValueAtTime(f,t);osc.frequency.exponentialRampToValueAtTime(end,t+duration)
    amp.gain.setValueAtTime(.0001,t);amp.gain.exponentialRampToValueAtTime(vol,t+.009)
    amp.gain.exponentialRampToValueAtTime(.0001,t+duration)
    osc.connect(amp);amp.connect(bus);osc.start(t);osc.stop(t+duration+.01)
  }
  const name=event.name
  if(name==='海底捞'){
    tone(0,270,48,.78,.24)
    for(let i=0;i<10;i++)tone(.2+.075*i,245+i*44,470+i*69,.12,.042)
  }else if(name==='海底炮'||name==='杠上炮'||name==='一炮多响'){
    tone(0,365,47,.43,.25,'triangle')
    for(const i of [0,1,2,3,4])tone(.12+i*.05,1270+i*312,1270+i*320,.32,.04)
  }else if(name==='天胡'){
    for(const i of [0,1,2])tone(.18*i,183,58,.59,.16,'triangle')
    for(const f of [196,294,392,494])tone(.45,f,f*1.007,1,.054,'triangle')
  }else if(name==='地胡'){
    tone(0,120,443,.39,.086)
    tone(.32,238,78,.41,.198,'triangle')
    tone(.41,1046,1035,.79,.052)
  }else{
    const notes=name==='杠开'?[392,622,784,1175,1568]:name==='抢杠胡'?[1046,698,1397]:
      name==='自摸'?[659,784,1319]:[587,880,1175]
    notes.forEach((f,i)=>tone(.068*i,f,f*1.004,.44,.058))
  }
  const stop=()=>bus.disconnect()
  setTimeout(stop,2000)
  return stop
}

import * as T from 'three'

const {PI, sin, cos, exp, abs}=Math
const tau=2*PI
const smooth=T.MathUtils.smoothstep
const bell=(x,w)=>exp(-x*x/(w*w))
const styles={
  yao:  {tone:0x211a21, crown:.826, line:.427, part:.036},
  qian: {tone:0x392722, crown:.805, line:.412, part:-.071},
  jie:  {tone:0x211d20, crown:.779, line:.478, part:0},
  min:  {tone:0x221d20, crown:.806, line:.394, part:-.119},
}

// The same small fibre pattern follows the UVs of every curved lock. Mipmaps
// keep individual filaments from sparkling at the scale of a phone table.
function fibres(){
  const w=256,h=128,bytes=new Uint8Array(w*h*4)
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const t=y/h*tau, u=x/w*tau+.048*sin(t+sin(x/w*tau*3))+.015*sin(2*t)
    const strand=sin(29*u+.63*sin(7*u+t))+.79*sin(61*u+sin(t))+.72*cos(39*u-1.7)
    const ribbon=cos(9*u+.73*cos(t))+cos(5*u+.7*sin(3*t+7*u))
    const brightness=171+22*strand+16*ribbon
    const k=(y*w+x)*4
    bytes[k]=bytes[k+1]=bytes[k+2]=T.MathUtils.clamp(brightness,0,255)
    bytes[k+3]=255
  }
  const tex=new T.DataTexture(bytes,w,h)
  tex.wrapS=tex.wrapT=T.RepeatWrapping
  tex.generateMipmaps=true
  tex.minFilter=T.LinearMipmapLinearFilter
  tex.magFilter=T.LinearFilter
  tex.needsUpdate=true
  return tex
}
const sheen=fibres()
const hairMaterial=new T.MeshPhongMaterial({
  vertexColors:true,map:sheen,specularMap:sheen,specular:0x292229,shininess:23,
})
const cache=new Map()

function sculpt(id) {
  const {tone,crown,line,part}=styles[id]
  const long=id==='yao'||id==='qian'
  const color=new T.Color(tone)
  const vertices=[],indices=[],colors=[],uv=[]

  // A closed row of vertices per section. All locks share one indexed mesh.
  function row(count,join,point) {
    const start=vertices.length/3
    for(let i=0;i<count;i++){
      const [p,tint,base=color,u=0,v=0]=point(tau*i/count)
      vertices.push(p.x,p.y,p.z)
      colors.push(1.51*tint*base.r,1.51*tint*base.g,1.51*tint*base.b)
      uv.push(u,v)
      if(!join)continue
      const a=start+i,b=start+(i+1)%count
      indices.push(a-count,b-count,a,b-count,b,a)
    }
  }
  function scalp(theta,u) {
    const a=abs(Math.atan2(sin(theta),cos(theta)))
    const temple=.105*smooth(a,.27,.97)+(.218+(id==='jie'?.075:0))*smooth(a,.79,1.25)
    const hairline=line-temple-.164*bell(a-1.32,.104)
      -(long?.658:.568)*smooth(a,1.56,2.64)
      +.013*Math.sin(11*theta)+.012*cos(7*theta)
    const lat=Math.acos(hairline/crown)*(1-u)
    const r=sin(lat)*(1-.091*exp(-u*47))*(1+.007*cos(19*theta)*sin(lat))
    const x=(long?.752:.717)*sin(theta)*r
    const split=long?.022*bell(x-part,.049)*smooth(cos(theta),-.6,.37):0
    return new T.Vector3(x,crown*cos(lat)-split,(long?.721:.679)*cos(theta)*r-.037*u)
  }
  for(let j=0;j<=15;j++){
    const u=j/15
    row(64,j,a=>[scalp(a,u),.63+.32*sin(2.3*u)+.07*cos(23*a)*sin(PI*u),color,a*.77,u])
  }

  // Sweep a flattened oval along a spline. Its narrow axis follows the local
  // scalp normal, so partings and highlights turn around the head naturally.
  function lock(path,w,h,shade=1,axis=null,paint=color) {
    const curve=new T.CatmullRomCurve3(path.map(([x,y,z])=>new T.Vector3(x,y,z)))
    const thin=w<.035,n=Math.max(path.length-1,w<.016?8:thin?10:14),count=w<.016?4:thin?6:10
    const seed=sin(71*path[0][0]+59*path[1][1]+w)
    const tangent=new T.Vector3(),out=new T.Vector3(),side=new T.Vector3()
    let previous
    for(let j=0;j<=n;j++){
      const t=j/n,p=curve.getPoint(t)
      curve.getTangent(t,tangent)
      if(axis)out.fromArray(axis)
      else out.set(p.x,p.y*.92,p.z*1.12).normalize()
      side.crossVectors(out,tangent).normalize()
      if(previous && previous.dot(side)<0)side.negate()
      previous=side.clone()
      out.crossVectors(tangent,side).normalize()
      const section=.005+Math.pow(sin(PI*Math.pow(t,.79)),thin?.86:.63)
      row(count,j,a=>{
        const v=p.clone().addScaledVector(side,w*section*cos(a)).addScaledVector(out,h*section*sin(a))
        // A soft ribbon of light follows the bend of the individual fibres.
        const glint=bell(t-.394-.116*seed-.051*cos(a),.173)
        const tint=shade*(.58+.44*section+.18*sin(a)+glint*(.62+.28*cos(3*a+seed)))
        return [v,tint,paint,seed+w*(1.96*cos(a)+.12*sin(8*t+seed)),t+.25*seed]
      })
    }
  }
  const mirror=(sign,points)=>points.map(([x,y,z])=>[x*sign,y,z])
  const front=(x,y,z=.017)=>[x,y,z+.64*Math.sqrt(Math.max(0,1-(x/.687)**2-(y/.741)**2))]

  // Tapered sideburns and a short transition over each ear.
  for(const s of [-1,1]){
    if(!long)lock(mirror(s,[[.46,.47,.34],[.6,.321,.305],[.666,.122,.211],[.663,-.089,.169]]),.076,.04,.78)
    lock(mirror(s,[[.54,.433,.186],[.68,.271,.094],[.697,.134,.054],[.683,.043,.042]]),.09,.036,.89)
  }

  if(long) {
    // Loft a continuous surface from the hairline over the part. Fine grooves
    // follow the same guides as the loose strands at the cheeks and the bun.
    const root=a=>[part+.042*cos(a*2)+.012*sin(11*a)+.004*cos(28*a),crown*sin(a)-.009,.717*cos(a)-.01*a]
    lock(Array.from({length:17},(_,i)=>root(.56+i*.066)),.005,.006,.58,null,new T.Color(0x583932))
    for(const s of [-1,1]){
      function guide(f){
        const a=.513+1.47*f+s*.014*sin(f*PI),[x,y,z]=root(a)
        const t=sin(f*PI)
        return new T.CatmullRomCurve3([
          [x+s*(.001+.003*cos(29*f)),y-.006,z-.004],
          [x+s*.055,y+.019+.007*sin(39*f+s),z+.018],
          [x+s*.143,y+.046+.006*sin(32*f+s),z+.026],
          [part*.61+s*(.291+.027*f),.45+.25*f+.22*t,.548-.87*f+.19*t],
          [s*(.512+.071*f),.325+.203*f+.198*t,.453-.821*f+.127*t],
          [s*(.648+.033*f),.126+.078*f+.244*t,.314-.717*f],
          [s*(.712-.086*f),.027+.027*f+.169*t,.073-.596*f],
          [s*(.533-.106*f),-.212+.133*f,-.324-.159*f],
        ].map(([x,y,z])=>new T.Vector3(x,y,z)))
      }
      const stride=29
      for(let j=0;j<=36;j++){
        const f=j/36,curve=guide(f)
        for(let i=0;i<stride;i++){
          const u=i/(stride-1),p=curve.getPoint(u)
          const v=f+.012*sin(8*f+5*u+s)
          const groove=(.004*sin(v*32)+.002*sin(v*61+.3))*sin(PI*u)
          const edge=.087*(1-smooth(f,0,.068))+.117*smooth(f,.75,1)
          p.multiplyScalar(1+groove-edge)
          const tint=.72+.17*sin(7*u+.37)+.12*sin(32*v)+.57*bell(u-.345-.028*sin(14*v+s),.143)
          const a=vertices.length/3
          vertices.push(p.x,p.y,p.z)
          colors.push(1.67*tint*color.r,1.67*tint*color.g,1.67*tint*color.b)
          uv.push(v*1.82,u)
          if(i&&j){
            const b=a-stride
            if(s>0)indices.push(b-1,b,a-1,b,a,a-1)
            else indices.push(b,b-1,a-1,a,b,a-1)
          }
        }
      }
      // Stagger neighbouring wisps so the part and temples do not form a seam.
      for(const f of [.101,.154,.226,.34,.424,.529]){
        const phase=27*f+s
        const curve=guide(f+s*.014)
        const line=curve.getPoints(15).map((p,i)=>{
          p.x-=s*.035*bell(i,.89)
          p.y+=.004*sin(.56*i+phase)
          return p.multiplyScalar(1+.005*sin(.52*i+phase)).toArray()
        })
        lock(line,.011+.004*cos(phase),.006,1.26+.26*cos(53*f+s))
      }
      const cheek=id==='qian'?.612:.577
      lock([[part,.495,.535],[s*.326,.441,.525],[s*.532,.229,.43],
        [s*cheek,-.04,.387],[s*(cheek+.015),-.268,.354],[s*(cheek-.056),-.484,.337]],
        id==='qian'?.022:.031,.018,1.17,[0,0,1])
      lock(mirror(s,[[.43,.358,.478],[.556,.212,.432],[.619,-.039,.368],
        [.636,-.237,.328],[.571,-.424,.344]]),.008,.006,1.56,[0,0,1])
      lock([[s*.506,.307,.431],[s*.611,.192,.372],[s*.624,.003,.348],
        [s*.607,-.146,.335],[s*.582,-.319,.354]],.011,.009,.94,[0,0,1])
      lock([[s*.483,.33,.445],[s*.543,.187,.454],[s*.552,.044,.443],
        [s*.561,-.073,.427],[s*.544,-.238,.384]],.007,.005,1.27,[0,0,1])
    }
    if(id==='yao'){
      // Low tie and a soft bend towards one shoulder.
      lock([[.03,.056,-.54],[.146,-.275,-.647],[.337,-.494,-.67],
        [.429,-.74,-.588],[.576,-.872,-.487]],.224,.158,.91,[0,0,-1])
      lock([[.188,-.23,-.628],[.378,-.441,-.652],[.467,-.702,-.541],
        [.594,-.781,-.401],[.636,-.756,-.316]],.117,.101,1.16,[0,0,-1])
      lock([[.013,.467,.537],[-.212,.475,.547],[-.395,.381,.506],[-.516,.218,.425]],.014,.011,1.31)
      lock([[.026,.433,.588],[-.165,.421,.575],[-.341,.389,.48],[-.47,.262,.431]],.009,.006,1.28)
    }else{
      // A high asymmetric twist with crossing locks and a loose end.
      for(let i=0;i<4;i++){
        const a=i*PI/2+.32
        const path=Array.from({length:7},(_,j)=>{
          const t=j/6,r=.205*sin(PI*t),b=a+2.08*t
          return [-.127+r*cos(b)-.026*t,.681+.348*t,-.246+r*sin(b)-.075*t]
        })
        lock(path,.169,.134,1.1+i*.062,[cos(a+1),0,sin(a+1)])
      }
      lock([[-.295,.832,-.14],[-.38,.958,-.175],[-.237,1.044,-.237],
        [-.017,1.024,-.196],[.132,.906,-.213]],.081,.061,1.34,[0,0,1])
      for(const [s,x,y] of [[-1,.181,.317],[-1,.291,.236],[-1,.391,.213],[-1,.524,.157],
        [1,.174,.227],[1,.218,.265],[1,.332,.314],[1,.42,.209],[1,.541,.187]]){
        const fringe=(x,y)=>[s*x,y,.67*Math.sqrt(1-(x/.709)**2-(y/.784)**2)]
        lock([[part,.536,.504],[part+s*.089,.47,.559],
          fringe(x*.63,.392),fringe(x*.88,(.392+y)*.5),fringe(x,y)],.009+.005*cos(x*39),.008,1.31,[0,0,1])
      }
    }
  }else if(id==='jie'){
    // Short brushed-up crop. The roots leave the temples open; the tips
    // break towards the right, above the top of the head, not the eyebrows.
    for(let i=-5;i<=5;i++){
      const f=i/5,k=f*f,jitter=sin(7.93*i+.31)
      const x=.508*f+.018*jitter,y=.473-.137*k+.017*cos(2.57*i)
      lock([front(x,y,-.003),front(x-.032,y+.085,.092),
        [.474*f-.025,.667-.181*k,.41-.125*k],
        [.478*f+.038,.765-.217*k+.026*jitter,.256-.072*k],
        [.419*f+.115+.033*jitter,.823-.243*k+.039*jitter,.125+.069*jitter]],
        .093-.021*k,.051+.007*jitter,1.08+.12*jitter)
    }
    for(let i=-4;i<=4;i++){
      const f=i/4,k=f*f,v=.03*cos(i*3.21)
      lock([[.38*f-.112,.597-.122*k,-.205],[.43*f-.067,.733-.197*k,-.131],
        [.484*f+.012,.782-.228*k+v,.054],[.491*f+.077,.748-.213*k+v,.175]],
        .113,.047,1.11+.14*sin(i*4))
    }
    for(let i=-12;i<=12;i++){
      const f=i/12,k=f*f,fray=sin(i*4.782)
      const x=.503*f,y=.486-.15*k+.018*fray
      lock([front(x,y-.011,-.003),front(x-.023,y+.067,.079),
        [.49*f+.012*fray,.637-.179*k,.483-.126*k],
        [.441*f+.089+.043*fray,.726-.207*k+.046*fray,.335-.111*k]],
        .009+.006*cos(i*2.73),.006,1.17+.33*fray)
    }
    for(const s of [-1,1]){
      lock(mirror(s,[[.633,.187,.194],[.618,.349,.234],[.548,.498,.246],
        [.441,.622,.211],[.336,.72,.121]]),.093,.052,1.18)
      lock(mirror(s,[[.672,.143,.163],[.652,.356,.098],[.586,.468,.082],
        [.488,.61,.061]]),.066,.039,1.24)
    }
    for(let i=0;i<10;i++){
      const x=-.418+.082*i,j=.037*sin(i*5.21)
      lock([[x-.136,.681-.691*x*x,.19],[x-.051,.781-.819*x*x,.189],
        [x+.046,.826-.931*x*x+j,.169],[x+.111+j,.826-.984*x*x+j,.113]],
        .018+.012*cos(i*2.74),.013,1.49)
    }
    lock([[-.319,.591,.418],[-.188,.742,.365],[.014,.797,.314],
      [.193,.799,.224],[.278,.747,.144]],.05,.029,1.48)
    lock([[-.202,.666,.402],[-.056,.777,.363],[.161,.771,.319],
      [.286,.694,.321]],.017,.014,1.31)
    lock([[-.095,.768,.208],[.009,.84,.185],[.12,.858,.157],[.212,.842,.124]],.043,.029,1.22)
  }else{
    // Off-centre part, raised forelock and the shorter return on its left.
    for(let j=0;j<6;j++){
      const f=j/5
      lock([[-.171+.068*f,.39+.326*f,.551-.506*f],
        [-.072+.014*f,.506+.297*f,.586-.479*f],
        [.156,.609+.215*f,.531-.481*f],
        [.385,.52+.184*f,.446-.503*f],
        [.601,.365+.138*f,.295-.383*f],
        [.707+.01*sin(j),.134+.056*f,.068-.147*f]],.093+.023*f,.058,1+.21*f)
    }
    for(let i=0;i<4;i++){
      lock([[-.144,.395+.087*i,.56-.103*i],[-.317,.474+.072*i,.502-.129*i],
        [-.529,.401+.057*i,.345-.129*i],[-.684,.257,.176-.087*i],[-.68,.084,.124]],
        .107,.051,1.08+i*.064)
    }
    for(const [x,y,w] of [[-.529,.276,.036],[-.433,.303,.023],[-.295,.367,.014],
      [-.178,.354,.028],[-.095,.332,.033],[-.057,.38,.019],[.086,.394,.021],
      [.222,.37,.019],[.284,.338,.015],[.421,.315,.023],[.514,.227,.029]]){
      const s=x<-.165?-1:1
      lock([[-.136,.483,.541],front(x*.52-.054,.5,.124),
        front(x-.046*s,y+.075,.075),front(x,y,.022)],w,w*.52,1.31,[0,0,1])
    }
    lock([[-.171,.472,.552],[-.233,.61,.491],[-.308,.722,.291],[-.355,.769,.21]],
      .043,.029,1.22)
    lock([[-.143,.525,.568],[-.187,.698,.421],[-.243,.792,.261],[-.197,.873,.182]],
      .044,.026,1.35)
    lock([[-.159,.547,.541],[-.102,.73,.419],[.085,.844,.218],[.264,.817,.051]],
      .068,.049,1.26)
    for(let j=0;j<5;j++){
      const f=j/4
      lock([[-.216+.17*f,.548+.11*f,.487-.101*f],[-.262+.178*f,.704,.355],
        [-.226+.271*f,.814+.021*cos(j*2.92),.222],
        [-.255+.374*f,.836+.048*sin(j*3.51),.132+.076*sin(j)]],
        .015+.008*sin(j*2.73),.012,1.39)
    }
    lock([[-.074,.509,.562],[.065,.61,.564],[.332,.578,.49],[.537,.41,.38]],
      .026,.019,1.43)
  }

  const geometry=new T.BufferGeometry()
  geometry.setIndex(indices)
  geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3))
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  geometry.computeVertexNormals()
  return geometry
}

export function addHair(head,id) {
  if(!cache.has(id))cache.set(id,sculpt(id))
  const hair=new T.Mesh(cache.get(id),hairMaterial)
  hair.name='hair-'+id
  head.add(hair)
  return hair
}

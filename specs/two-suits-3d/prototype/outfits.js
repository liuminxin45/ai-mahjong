import * as T from 'three'

const fabric = new T.MeshPhongMaterial({ vertexColors: true, specular: 0x171423, shininess: 22 })
const sphere = new T.SphereGeometry(1, 18, 12)
const bead = new T.SphereGeometry(1, 12, 8)
const up = new T.Vector3(0,1,0)
const vec = p => new T.Vector3(...p)

// Batch all the different colours together. Only the waving hand needs its own transform.
function pieces(parent) {
  const positions = [], normals = [], colors = [], indices = []
  function add(geometry, color, at = [0,0,0], scale = [1,1,1], turn = new T.Quaternion()) {
    const matrix = new T.Matrix4().compose(vec(at),turn,vec(scale))
    const normal = new T.Matrix3().getNormalMatrix(matrix)
    const offset = positions.length/3, rgb = new T.Color(color)
    const p = new T.Vector3(), {position, normal: n} = geometry.attributes
    for (let i=0; i<position.count; i++) {
      p.fromBufferAttribute(position,i).applyMatrix4(matrix).toArray(positions, positions.length)
      p.fromBufferAttribute(n,i).applyNormalMatrix(normal).toArray(normals, normals.length)
      colors.push(rgb.r,rgb.g,rgb.b)
    }
    for (const i of geometry.index.array) indices.push(offset+i)
  }
  function oval(c,x,y,z,w,h,d,angle=0) {
    add(w>.135 ? sphere : bead,c,[x,y,z],[w,h,d],new T.Quaternion().setFromAxisAngle(new T.Vector3(0,0,1),angle))
  }
  function band(c,a,b,r,end=r) {
    const axis = vec(b).sub(vec(a))
    add(new T.CylinderGeometry(end,r,axis.length(),20),c,vec(a).lerp(vec(b),.5).toArray(),
      [1,1,1],new T.Quaternion().setFromUnitVectors(up,axis.normalize()))
  }
  // Keep the volume at the elbow and gather the cloth just before the cuff.
  function sweep(c,path,radii,sides=16) {
    const line = new T.CatmullRomCurve3(path.map(vec))
    const steps = 2*(radii.length-1)
    const tube = new T.TubeGeometry(line,steps,1,sides)
    const p = tube.attributes.position, v = new T.Vector3()
    for (let i=0; i<=steps; i++) {
      const center = line.getPointAt(i/steps)
      const radius = (radii[Math.floor(i/2)] + radii[Math.ceil(i/2)])*.5
      for (let j=0; j<=sides; j++) {
        const k = i*(sides+1)+j
        v.fromBufferAttribute(p,k).sub(center).multiplyScalar(radius).add(center)
        p.setXYZ(k,v.x,v.y,v.z)
      }
    }
    tube.computeVertexNormals()
    const n = tube.attributes.normal, end = new T.Vector3()
    for (let i=0; i<=steps; i++) {
      const k = i*(sides+1)
      v.fromBufferAttribute(n,k).add(end.fromBufferAttribute(n,k+sides)).normalize()
      n.setXYZ(k,v.x,v.y,v.z)
      n.setXYZ(k+sides,v.x,v.y,v.z)
    }
    add(tube,c)
  }
  function seam(c,path,r) {
    add(new T.TubeGeometry(new T.CatmullRomCurve3(path.map(vec)),10,r,6),c)
  }
  function finish() {
    const geometry = new T.BufferGeometry()
    geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3))
    geometry.setAttribute('normal',new T.Float32BufferAttribute(normals,3))
    geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3))
    geometry.setIndex(indices)
    parent.add(new T.Mesh(geometry,fabric))
  }
  return {add,oval,band,sweep,seam,finish}
}

const styles = {
  yao:  {coat:0x9eaec4, cuff:0x778ba7, trim:0xdce9ee},
  qian: {coat:0xfffcf5, cuff:0xd6ebe6, trim:0x53c6b2},
  jie:  {coat:0x8456b5, cuff:0x593779, trim:0xbd91e1},
  min:  {coat:0xee632d, cuff:0xb93819, trim:0xffad5a}
}
const gold = 0xffbf39

function restingArm(parts, style, side, skin, short, reach=0) {
  const {sweep,oval,band} = parts, {coat,cuff,trim} = style
  // Arms reach past the seat and down onto the rail during a hand. The
  // shoulders stay in place; the bend at the elbow supplies the extra reach.
  const point = (x,y,z) => {
    const f=T.MathUtils.smoothstep(z,0,.443)
    return [(x-.24*reach*f)*side,y+reach*(.031+.119*(1-f)),z+reach*Math.min(1,Math.max(0,z)/.438)]
  }
  const top = point(.355,.465,-.024), elbow = point(.597,.17,.128)
  if (short) {
    sweep(coat,[top,point(.514,.382,.006),elbow],[.087,.164,.189,.184,.18,.17,.16])
    band(cuff,point(.583,.218,.10),elbow,.188,.175)
    band(trim,point(.583,.218,.10),point(.587,.204,.108),.19,.188)
    oval(skin,...elbow,.138,.133,.137)
    band(skin,elbow,point(.551,.105,.457),.133,.105)
  } else {
    sweep(coat,[top,point(.524,.396,.002),elbow,point(.559,.143,.331)],
      [.096,.155,.18,.185,.175,.183,.165,.148,.153,.129,.097])
    band(cuff,point(.578,.147,.259),point(.548,.126,.395),.141,.11)
    band(trim,point(.558,.133,.349),point(.554,.13,.368),.124,.12)
  }
  // The palm rests flat. The fingertips curl down over the front of the rail.
  oval(skin,...point(.54,.117,.461),.157,.108,.162)
  const nail = new T.Color(skin).lerp(new T.Color(0xffd2ba),.35)
  for (let i=0; i<4; i++) {
    const x = .43+.071*i, z = [.571,.587,.576,.551][i]
    const tilt = new T.Quaternion().setFromEuler(new T.Euler(.69,.087*side*(i-1.5),0))
    parts.add(bead,skin,point(x,.098,z),[i===3 ? .042 : .047,.062,.107],tilt)
    parts.add(bead,nail,point(x,.088,z+.079),[.021,.008,.024],tilt)
  }
  oval(skin,...point(.406,.12,.469),.063,.066,.103,.28*side)
}

function victory(body,parts,style,skin) {
  const elbow = [-.617,.173,.183]
  parts.sweep(style.coat,[[-.37,.486,-.005],[-.543,.35,.006],elbow,[-.631,.322,.37],[-.601,.535,.47]],
    [.084,.161,.176,.164,.168,.16,.155,.154,.155,.134,.15,.124,.112])
  parts.band(style.cuff,[-.621,.439,.439],[-.566,.546,.477],.135,.118)
  parts.band(style.trim,[-.60,.48,.454],[-.589,.502,.462],.134,.128)
  const hand = new T.Group()
  hand.position.set(-.555,.519,.473)
  body.add(hand)
  const {oval,band,finish} = pieces(hand)
  oval(skin,0,.132,.014,.141,.158,.09)
  for (const side of [-1,1]) {
    const tip = [side*.142-.033, side<0 ? .48 : .451, .048]
    band(skin,[side*.045-.028,.211,.015],tip,.053,.045)
    oval(skin,...tip,.045,.047,.045)
  }
  oval(skin,.092,.201,.078,.052,.075,.053,-.21)
  oval(skin,.027,.189,.104,.054,.082,.05,-.19)
  oval(skin,-.053,.126,.109,.098,.052,.055,-.39)
  finish()
  return seconds => { hand.rotation.z = -.007 + .046*Math.sin(seconds*2.47) }
}

function flower({oval}) {
  for (const s of [-1,1]) oval(0x2f916d,s*.103,.139,.407,.044,.087,.023,-s*.92)
  for (let i=0; i<6; i++) {
    const a = i*Math.PI/3
    oval(i%2 ? 0xf23c51 : 0xff5360,.084*Math.sin(a),.271+.084*Math.cos(a),.418,.061,.083,.031,-a)
  }
  oval(gold,0,.27,.447,.059,.059,.029)
}

function catPin({oval,add}) {
  const ink = 0x211c33
  oval(ink,0,.257,.425,.171,.125,.035)
  for (const s of [-1,1]) {
    add(new T.ConeGeometry(.076,.134,10),ink,[s*.114,.358,.424],[1,1,.47],
      new T.Quaternion().setFromAxisAngle(new T.Vector3(0,0,1),-s*.32))
    oval(0xffdb56,s*.068,.264,.459,.03,.032,.012)
    oval(ink,s*.068,.264,.47,.009,.02,.006)
  }
  oval(0xf89c99,0,.221,.462,.018,.013,.008)
  oval(gold,0,.131,.437,.03,.031,.019)
}

// Sculpt the front placket and each folded collar leaf over the curved chest.
function jacket({add,band,oval,seam}, mint, style) {
  function panel(color,points,peak) {
    const geometry = new T.BufferGeometry()
    const indices = []
    for (let i=0;i<points.length;i++) indices.push(0,i+1,(i+1)%points.length+1)
    geometry.setIndex(indices)
    geometry.setAttribute('position',new T.Float32BufferAttribute([peak,...points].flat(),3))
    geometry.computeVertexNormals()
    add(geometry,color)
  }
  const opening = mint ? .021 : .081
  panel(mint ? style.trim : 0xfff3dd,[
    [-opening,-.065,.402],[opening,-.065,.402],[opening,.221,.421],[.183,.537,.355],
    [0,.582,.336],[-.183,.537,.355],[-opening,.221,.421]
  ],[0,.36,.45])
  seam(mint ? 0x3ea892 : 0xe6d3bc,
    [[-.149,.536,.362],[-.084,.503,.388],[0,.495,.395],[.084,.503,.388],[.149,.536,.362]],.012)
  for (const s of [-1,1]) {
    const leaf = [[s*.078,.347,.442],[s*.271,.246,.451],[s*.354,.474,.36],
      [s*.23,.591,.29],[s*.148,.535,.374]]
    if (s<0) leaf.reverse()
    panel(mint ? 0xf2fffb : 0xff7e39,leaf,[s*.239,.47,.467])
    seam(mint ? 0x89d8ce : 0xbc3816,
      [[s*opening,-.066,.415],[s*opening,.23,.427],[s*.096,.344,.444],[s*.168,.535,.36]],.014)
    seam(mint ? 0xb5d5d2 : 0xca481c,s<0 ? leaf.slice(2) : leaf.slice(0,3),.013)
    if (!mint) oval(gold,s*.277,.348,.449,.023,.024,.015)
  }
  if (mint) {
    band(0xe5b04a,[0,.188,.435],[0,.276,.433],.019)
    add(new T.TorusGeometry(.033,.012,6,14),gold,[0,.178,.455])
  } else {
    for (const y of [.086,.222]) oval(0xffcf78,.127,y,.411,.026,.026,.015)
    panel(0xf87539,[[.188,.152,.399],[.26,.132,.376],[.327,.154,.345],
      [.327,.204,.345],[.188,.204,.399]],[.259,.179,.388])
    oval(0xffcb75,.255,.161,.388,.015,.015,.012)
  }
}

// A curved back and a padded seat share the same centre as the seated actor.
// Its front edge stops short of the table, leaving room for the forearms.
export function makeChair() {
  const chair=new T.Group(),p=pieces(chair)
  const wood=0x793626,shade=0x3a2130,inlay=0xe6ab56,teal=0x0b585a
  p.band(shade,[0,-2.5,-.168],[0,-.28,-.168],.36,.448)
  p.oval(shade,0,-.351,-.175,.808,.172,.622)
  p.oval(inlay,0,-.278,-.175,.823,.102,.632)
  p.oval(wood,0,-.242,-.175,.829,.099,.637)
  p.oval(teal,0,-.201,-.161,.763,.118,.584)
  const back=[[-.79,.31,-.033],[-.757,.581,-.334],[-.55,.714,-.603],
    [0,.778,-.747],[.55,.714,-.603],[.757,.581,-.334],[.79,.31,-.033]]
  p.sweep(wood,back,[.068,.104,.112,.118,.112,.104,.068])
  p.seam(inlay,back.map(([x,y,z])=>[x*1.028,y+.095,z-.033]),.022)
  p.oval(teal,0,.307,-.565,.764,.457,.173)
  for(const s of [-1,1]){
    p.band(wood,[.728*s,-.219,-.079],[.785*s,.313,-.033],.073,.067)
    p.oval(inlay,s*.788,.305,-.027,.074,.074,.078)
    p.band(wood,[.685*s,-.217,-.409],[.705*s,.596,-.399],.089)
    p.oval(inlay,s*.745,.636,-.347,.063,.055,.069)
  }
  p.finish()
  return chair
}

export function addOutfit(body,id,skin) {
  const style = styles[id], parts = pieces(body)
  const profile = [[0,-.095],[.411,-.095],[.479,-.072],[.528,.028],[.545,.169],
    [.544,.303],[.518,.408],[.47,.501],[.347,.571],[.21,.621],[0,.634]]
  parts.add(new T.LatheGeometry(profile.map(([x,y])=>new T.Vector2(x,y)),26),
    style.coat,[0,0,0],[1,1,.75])
  parts.oval(skin,0,.591,.097,.226,.147,.206)
  if (id==='yao'||id==='jie') {
    parts.seam(style.cuff,[[-.265,.556,.177],[-.158,.504,.331],[0,.476,.382],
      [.158,.504,.331],[.265,.556,.177]],.041)
    if (id==='yao') {
      for (const s of [-1,1]) parts.seam(0x879dbd,[[s*.208,.509,.272],[s*.297,.433,.313],
        [s*.351,.354,.31],[s*.375,.25,.286]],.011)
      flower(parts)
    } else catPin(parts)
  } else jacket(parts,id==='qian',style)
  parts.finish()
  const posing=new T.Group(),atTable=new T.Group()
  body.add(posing,atTable)
  const poseArms=pieces(posing),playArms=pieces(atTable)
  restingArm(poseArms,style,1,skin,id==='jie')
  let update = () => {}
  if (id==='qian') update = victory(posing,poseArms,style,skin)
  else restingArm(poseArms,style,-1,skin,id==='jie')
  for(const side of [-1,1])restingArm(playArms,style,side,skin,id==='jie',.432)
  poseArms.finish()
  playArms.finish()
  return (time,seated)=>{
    atTable.visible=seated
    posing.visible=!seated
    if(!seated)update(time)
  }
}

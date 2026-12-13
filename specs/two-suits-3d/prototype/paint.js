import * as T from 'three'

export function canvas(w,h) {
  const el=document.createElement('canvas')
  el.width=w; el.height=h
  const ctx=el.getContext('2d')
  ctx.lineJoin='round'; ctx.lineCap='round'
  return ctx
}
export function texture(ctx) {
  const map=new T.CanvasTexture(ctx.canvas)
  map.colorSpace=T.SRGBColorSpace
  map.anisotropy=4
  return map
}
const tau=Math.PI*2
function circle(c,x,y,r,fill,line,width=1) {
  c.beginPath(); c.arc(x,y,r,0,tau)
  if(fill){c.fillStyle=fill; c.fill()}
  if(line){c.strokeStyle=line;c.lineWidth=width;c.stroke()}
}
function line(c,d,color,width=1,fill) {
  const p=new Path2D(d)
  if(fill){c.fillStyle=fill;c.fill(p)}
  if(color){c.strokeStyle=color;c.lineWidth=width;c.stroke(p)}
}
function flower(c,x,y,r,color,heart) {
  c.save(); c.translate(x,y); c.fillStyle=color
  for(let i=0;i<5;i++){
    c.rotate(tau/5)
    c.beginPath();c.ellipse(0,-.52*r,.36*r,.51*r,0,0,tau);c.fill()
  }
  circle(c,0,0,r*.24,heart)
  c.restore()
}

const blue='#183f88', red='#c72420', green='#005439', ivory='#fff9df'
const spots = [
  [],[[0,0]],[[0,-.51],[0,.51]],[[-.33,-.75],[0,0],[.33,.75]],
  ...[false,true].map(m=>[[-.4,-.64],[.4,-.64],...(m?[[0,0]]:[]),[-.4,.64],[.4,.64]]),
  [-.8,0,.8].flatMap(y=>[[-.39,y],[.39,y]]),
  [[-.44,-1],[0,-.65],[.44,-.3],[-.4,.34],[.4,.34],[-.4,.96],[.4,.96]],
  [-.99,-.33,.33,.99].flatMap(y=>[[-.35,y],[.35,y]]),
  [-.8,0,.8].flatMap(y=>[[-.55,y],[0,y],[.55,y]])
]
function dot(c,x,y,r,color){
  circle(c,x,y,r,color); circle(c,x,y,r*.78,null,ivory,r*.086)
  circle(c,x,y,r*.4,null,ivory,r*.12)
  circle(c,x,y,r*.12,ivory)
}
function bird(c) {
  line(c,'M-52 -68 Q-38 -122 15 -98 Q30 -96 25 -78 L59 -68 L27 -59 Q30 -28 50 -8 Q66 24 22 45 L-67 109 L-55 69 L-89 79 L-41 29 Q-81 -2 -38 -53 L-49 -41 L-38 -64Z',null,0,green)
  line(c,'M-52 -70 Q-22 -118 17 -94 Q6 -51 -52 -70Z',null,0,red)
  line(c,'M-59 19 Q-34 -48 15 -9 Q-7 36 -59 19Z M5 -36 Q43 -16 38 12 M-15 46 L-49 70',ivory,7)
  circle(c,6,-61,9,ivory);circle(c,7,-61,5,blue)
  line(c,'M7 60 L24 81 L50 81 M34 54 L50 69 L65 69',green,8)
}
function bamboo(c,x,y,w,h,color) {
  c.save()
  c.translate(x,y)
  c.scale(w/40,h/100)
  // One continuous silhouette per stem. The collars never cut through it.
  line(c,'M-14 -49 Q-20 -49 -20 -42 L-16 -35 L-16 35 L-20 42 Q-20 49 -14 49 L14 49 Q20 49 20 42 L16 35 L16 -35 L20 -42 Q20 -49 14 -49 Z',null,0,color)
  line(c,'M-7 -34 L-7 34', '#fffce1',3)
  line(c,'M-16 -32 L-19 -28 L-16 -24 M16 -32 L19 -28 L16 -24 M-16 24 L-19 28 L-16 32 M16 24 L19 28 L16 32',color,3)
  c.restore()
}
export function face(code) {
  const c=canvas(256,352), n=Number(code[0])
  c.translate(128,176)
  if(code==='back'){
    c.strokeStyle='#fff3ad96';c.lineWidth=4;c.beginPath();c.roundRect(-104,-152,208,304,28);c.stroke()
    circle(c,0,0,66,null,'#fff2afbd',4)
    flower(c,0,0,53,'#fff2afce','#167b71')
    for(const k of [-1,1])line(c,'M-35 '+k*112+' l35 '+k*13+' l35 '+k*-13,'#fff3adad',6)
  }else if(code.endsWith('p')){
    if(n===1){
      circle(c,0,0,93,null,blue,12);circle(c,0,0,77,null,green,6)
      for(let i=0;i<12;i++){c.rotate(tau/12);circle(c,0,-60,11,green)}
      dot(c,0,0,43,red)
    }else{
      const hues=['','','gg','bgr','gbbg','bbrbb','ggrrrr','rrrgggg','bbbbbbbb','gggrrrbbb'][n]
      spots[n].forEach(([x,y],i)=>dot(c,x*120,y*119,[0,0,55,43,44,41,41,35,35,30][n],{r:red,b:blue,g:green}[hues[i]]))
    }
  }else if(n===1)bird(c)
  else if(n===8){
    for(const s of [-1,1])for(const d of [-1,1]){
      c.save();c.translate(s*48,d*64)
      for(const k of [-1,1]){c.save();c.translate(k*22,0);c.rotate(-d*k*.33);bamboo(c,0,0,38,116,green);c.restore()}
      c.restore()
    }
  }else{
    const rows=[[],[],[2],[1,2],[2,2],[2,1,2],[3,3],[1,3,3],[],[3,3,3]][n]
    rows.forEach((count,row)=>{
      for(let k=0;k<count;k++)bamboo(c,(k-(count-1)*.5)*(count===3?65:90),(row-(rows.length-1)*.5)*(rows.length===2?143:92),n===2?60:48,rows.length===1?233:rows.length===2?112:80,(count===1 && n!==3||n===9&&row===1)?red:green)
    })
  }
  return texture(c)
}

// Gold-thread carp woven into the felt.
function carp(c,x,y,angle,scale){
  c.save();c.translate(x,y);c.rotate(angle);c.scale(scale,scale)
  const gold='#ebdda1'
  const stroke=(p,w=2)=>line(c,p,gold,w)
  stroke('M-4 -125 C-95 -118 -75 28 23 94 Q58 116 45 149 Q73 113 30 63 C-14 17 64 -101 -4 -125Z',3)
  stroke('M48 139 Q34 190 -41 193 Q8 219 40 198 Q69 186 73 231 Q100 175 55 124 M45 154 Q33 182 -16 193 M55 147 Q84 178 75 208')
  stroke('M-53 -57 Q-138 -21 -103 31 Q-88 3 -45 -5 M18 -48 Q87 -27 66 29 Q49 4 20 0')
  stroke('M-53 -55 Q-18 -28 26 -56 M-26 -35 Q-52 29 28 87 Q-19 29 -18 -24 M-52 -84 Q-80 -133 -28 -162 M10 -107 Q18 -154 44 -147')
  circle(c,-39,-95,4,gold);circle(c,6,-95,4,gold)
  for(let i=0;i<5;i++)stroke('M-53 -45 Q-86 -31 -91 '+(i*8-15))
  c.globalAlpha*=.48
  line(c,'M-4 -125 Q-63 -127 -58 -61 Q-22 -6 22 -67 Q21 -118 -4 -125 M-11 -12 Q46 -44 22 31 Q-1 43 -11 -12 M3 66 Q20 46 40 85 L46 101Z',null,0,gold)
  c.restore()
}
function wave(c,x,y,w){
  c.save();c.translate(x,y);c.scale(w,w)
  for(let i=0;i<5;i++){
    c.beginPath(); c.arc(0,0,50+i*10,Math.PI*1.04,Math.PI*1.96);c.stroke()
  }
  c.restore()
}
// Printed in the felt's UV space. The narrow double outline and petals use
// the same ink as the corner borders. Keep all four glyphs readable locally.
function windPrint(c,wind){
  c.save()
  const gold='#ffde8a',ink='#093e45'
  c.globalAlpha=.52
  for(let i=0;i<4;i++){
    c.rotate(tau/4)
    line(c,'M-39 -58 Q-22 -74 -13 -71 Q-3 -75 0 -86 Q3 -75 13 -71 Q22 -74 39 -58',gold,2.5)
    line(c,'M-7 -74 L0 -84 L7 -74 L0 -68Z',null,0,gold)
  }
  c.globalAlpha=.68
  circle(c,0,0,66,ink,gold,3)
  circle(c,0,0,59,null,gold,1.6)
  c.globalAlpha=.95
  c.font='bold 94px KaiTi, STKaiti, "Microsoft YaHei", sans-serif'
  c.textAlign='center'
  c.textBaseline='middle'
  c.fillStyle='#ffe2a1'
  const metrics=c.measureText(wind)
  c.fillText(wind,0,(metrics.actualBoundingBoxAscent-metrics.actualBoundingBoxDescent)/2)
  c.restore()
}
export function cloth() {
  const c=canvas(2048,1536)
  const g=c.createRadialGradient(1000,640,50,1024,724,1160)
  ;['#299e8f','#16857d','#116768','#104451','#0b2e40'].forEach((color,i)=>g.addColorStop(i/4,color))
  c.fillStyle=g;c.fillRect(0,0,2048,1536)
  c.lineWidth=1.6;c.strokeStyle='#d3fbd9';c.globalAlpha=.049
  for(let i=-1;i<16;i++)for(let j=0;j<10;j++){
    const x=j*270+(i%2)*135,y=i*123
    if(Math.abs(x-1024)>560||Math.abs(768-y)>460)wave(c,x,y,1.43)
  }
  c.globalAlpha=.16;c.strokeStyle='#efdd89';c.lineWidth=2
  for(let r=410;r<455;r+=14)circle(c,1024,768,r,null,'#d3df9d',r===438?4:1)
  for(let k=0;k<2;k++){
    c.save();c.translate(1024,768);c.rotate(Math.PI*k)
    carp(c,-458,0,.29,1.1)
    for(let i=0;i<12;i++)circle(c,-460+Math.cos(i*3.2)*36,-180-i*15,4+i*.7,null,'#ffeda0',1.8)
    c.restore()
  }
  c.globalAlpha=.64
  for(const inset of [30,40,50]){
    c.beginPath(); c.roundRect(inset,inset,2048-inset*2,1536-inset*2,107-inset)
    c.strokeStyle='#eec777';c.lineWidth=inset===40?4:1.4;c.stroke()
  }
  for(const x of [0,2048])for(const y of [0,1536]){
    c.save();c.translate(x,y);c.scale(x?-1:1,y?-1:1)
    line(c,'M44 344 L60 312 L60 148 L86 148 Q148 148 148 86 L148 60 L312 60 L344 44 M60 265 L73 241 L73 171 Q171 171 171 73 L241 73 L265 60','#f4da8d',3)
    flower(c,94,94,32,'#eed98d','#096b62')
    for(let i=0;i<3;i++)line(c,'M'+(170+i*26)+' 90 l9 -9 l9 9 l-9 9 Z',null,0,'#fff4b6')
    c.restore()
  }
  c.globalAlpha=1
  const pixels=c.getImageData(0,0,2048,1536)
  let seed=1578
  for(let i=0;i<pixels.data.length;i+=4){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0
    const q=(seed/4294967296-.5)*10
    for(let j=0;j<3;j++) pixels.data[i+j]+=q
  }
  c.putImageData(pixels,0,0)
  const map=texture(c)
  // Only the four small print areas change when a new table sets its seats.
  // Keep an unprinted copy of each area so successive games never overprint.
  const slots=[[0,1.83],[1.95,-.21],[0,-1.89],[-1.95,-.21]].map(([x,z])=>{
    const u=Math.round(1024+x*2048/13.68),v=Math.round(768+z*1536/9.9)
    return {u,v,felt:c.getImageData(u-92,v-92,184,184)}
  })
  let previous=''
  function setWinds(winds){
    const key=winds?.length===4?Array.from(winds).join(''):''
    if(key===previous)return
    previous=key
    slots.forEach(({u,v,felt},i)=>{
      c.putImageData(felt,u-92,v-92)
      if(!key)return
      c.save()
      c.translate(u,v)
      windPrint(c,key[i])
      c.restore()
    })
    map.needsUpdate=true
  }
  return {map,setWinds}
}

export function dial() {
  const c=canvas(512,512),map=texture(c)
  c.translate(256,256)
  return {map, set(n,turn,withDice=false) {
    c.clearRect(-256,-256,512,512)
    circle(c,0,0,255,'#102635','#ffe199',7)
    circle(c,0,0,237,'#163e4a','#b58d4e',3)
    circle(c,0,0,159,'#0b2231','#e4bd72',4)
    circle(c,0,0,146,null,'#5c6a5d',2)
    c.textAlign='center';c.textBaseline='middle'
    for(let i=0;i<4;i++) {
      c.save();c.rotate(-i*Math.PI/2)
      c.beginPath();c.arc(0,0,224,Math.PI*.28,Math.PI*.72)
      c.strokeStyle=i===turn?'#ffc860':'#0b2c35';c.lineWidth=12;c.stroke()
      if(i===turn)line(c,'M-26 216 H26 L0 247Z',null,0,'#ffe596')
      const gold=i===turn?'#ffe99b':'#81b7a2'
      line(c,'M-94 165 Q-63 183 -24 188 M24 188 Q63 183 94 165',gold,2.7)
      line(c,'M0 171 L13 190 L0 207 L-13 190Z',null,0,gold)
      c.restore()
    }
    if(n!==null && withDice){
      c.fillStyle='#bce4d1'; c.font='bold 44px "Microsoft YaHei",sans-serif';c.fillText('余',-83,-66)
      c.fillStyle='#ffe5ab'; c.font='bold 105px Arial';c.fillText(n,23,-69)
    }else if(n!==null){
      c.fillStyle='#ffe5ab'; c.font='bold 142px Arial';c.fillText(n,0,-22)
      c.fillStyle='#bce4d1'; c.font='bold 40px "Microsoft YaHei",sans-serif';c.fillText('余 牌',0,73)
    }
    map.needsUpdate=true
  }}
}

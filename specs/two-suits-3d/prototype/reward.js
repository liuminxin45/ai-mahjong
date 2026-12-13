// This layer is for a completed hand. Call with one payer's liability for
// one winner, before animating their chips. It never touches the ledger.
export function rewardTier(points) {
  return points >= 160 ? 160 : points >= 80 ? 80 : points >= 40 ? 40 : 0
}

// A rising chime for the small plaques. The red seal lands 14% into
// its 1.2-second animation, with a drum and a slowly beating bronze tone.
export function rewardSound(ctx,points) {
  const tier=rewardTier(points)
  if(!ctx || !tier) return ()=>{}
  const rate=24000, tau=2*Math.PI
  const buffer=ctx.createBuffer(1,Math.round(rate*1.16),rate)
  const samples=buffer.getChannelData(0)
  function voice(start,length,sound) {
    const offset=Math.round(start*rate)
    const n=Math.min(samples.length-offset,Math.round(length*rate))
    for(let i=0;i<n;i++){
      samples[offset+i]+=sound(i/rate)*Math.min(1,i/48,(n-i)/576)
    }
  }
  function bell(at,hz,level,tail) {
    voice(at,tail,t=>{
      const phase=t*tau*hz
      return level*Math.exp(-5*t/tail)*(
        Math.sin(phase)+.38*Math.sin(phase*1.005)
        +Math.exp(-13*t)*(.47*Math.sin(phase*2.71)+.22*Math.sin(phase*4.18)))
    })
  }
  if(tier===160){
    let seed=17, low=0
    voice(0,.34,t=>{
      seed=(Math.imul(seed,1664525)+1013904223)>>>0
      low=low*.65+(seed/2147483648-1)*.35
      return low*(t<.168?.27*(t/.168)**2:1.7*Math.exp(-33*(t-.168)))
    })
    voice(.168,.72,t=>{
      const phase=tau*(69*t+4.2*(1-Math.exp(-39*t)))
      return Math.exp(-7.5*t)*(Math.sin(phase)+.53*Math.sin(phase*2.05))
    })
    bell(.168,196,.62,.98)
    bell(.18,294,.43,.94)
    bell(.235,587,.23,.82)
    bell(.42,1175,.19,.7)
  }else{
    const notes=tier===40?[659,880,1319]:[587,880,1175,1480,1760]
    notes.forEach((hz,i)=>bell(.086+i*(tier===40?.139:.101),hz,.42,.65))
    if(tier===80)bell(.49,880,.26,.66)
  }
  let peak=0
  for(const v of samples)peak=Math.max(peak,Math.abs(v))
  const gain=(tier===160?.2:tier===80?.13:.1)/peak
  for(let i=0;i<samples.length;i++)samples[i]*=gain
  const source=ctx.createBufferSource()
  source.buffer=buffer
  source.connect(ctx.destination)
  let active=true
  source.onended=()=>{active=false;source.disconnect()}
  source.start()
  return ()=>{if(active){active=false;source.stop()}}
}

let serial = 0
const burst = 'M0 -23 Q2 -3 16 0 Q2 2 0 23 Q-2 2 -16 0 Q-2 -3 0 -23'
const scroll = 'M0 10 C65 0 61 -42 111 -44 Q94 -24 114 -19 C130 -16 135 -35 125 -44 C168 -31 181 -71 207 -83 C189 -46 189 -7 141 1 Q170 9 187 -5 Q168 24 126 21 C69 18 52 54 0 37Z'

function ornament(id,tier) {
  const full=tier===160, mid=tier===80
  const name=full?'满牌':mid?'大丰收':'丰收'
  const width=full?186:mid?185:136, height=full?92:mid?72:58
  const color=full?['#ff5423','#bf1019','#6c060b']:mid?['#10a5a2','#004d65','#0b2440']:['#228571','#155441','#052f34']
  const metal='url(#'+id+'-gold)', ink='url(#'+id+'-ink)'
  const w=width, h=height
  const plaque=`M0 ${-h-12} L23 ${-h} H${w-28} Q${w-25} ${-h+24} ${w} ${-h+26}
    V-16 L${w+11} 0 L${w} 16 V${h-26} Q${w-25} ${h-24} ${w-28} ${h}
    H23 L0 ${h+12} L-23 ${h} H${28-w} Q${25-w} ${h-24} ${-w} ${h-26}
    V16 L${-w-11} 0 L${-w} -16 V${26-h} Q${25-w} ${24-h} ${28-w} ${-h} H-23Z`
  const sides=[-1,1].map(sign=>`<g transform="scale(${sign} 1) translate(${width-13} 0)">
    <g class="reward-fan" transform="scale(${full?1:mid ? .75:.5})">
      <path d="${scroll}" fill="${metal}" stroke="#683110" stroke-width="3"/>
      <path d="M22 23 C69 27 78 -13 131 -10 Q162 -8 178 -40 Q160 -19 135 -24 C129 -4 103 -8 99 -22 Q76 6 22 23" fill="${color[1]}"/>
      <path d="M30 24 Q85 28 111 42 Q141 59 164 33 Q145 74 85 56 Q53 42 30 42" fill="${metal}"/>
      <path d="M48 -14 Q53 -60 87 -72 Q69 -52 79 -46 Z" fill="#ffe28a"/>
      ${full?`<path d="M66 -46 Q103 -97 164 -90 Q137 -69 107 -72 Q89 -72 66 -46 M66 61 Q91 107 146 102 Q112 77 66 61" fill="${metal}"/>
      <path d="M66 43 Q109 88 179 66 M139 25 Q185 30 202 -14" fill="none" stroke="#ffdf82" stroke-width="3"/>`:''}
    </g></g>`).join('')
  const crest=[-1,1].map(y=>`<g transform="translate(0 ${y*(h-2)}) scale(${full?1:.75} ${-y*(full?1:.75)})">
    ${[-62,-32,0,32,62].map(a=>`<path transform="rotate(${a})" d="M0 0 Q-22 -21 0 -48 Q22 -21 0 0" fill="${metal}" stroke="#85400b" stroke-width="2.5"/>`).join('')}
    <path d="M0 -22 L12 -5 L0 9 L-12 -5Z" fill="${color[1]}" stroke="#fff3b1" stroke-width="3"/>
  </g>`).join('')
  const font=full?152:mid?103:93
  const label=(y,fill,stroke,outline)=>`<text x="0" y="${font*.30+y}" font-size="${font}" font-weight="900"
      font-family="STKaiti,KaiTi,Songti SC,SimSun,serif" letter-spacing="4" text-anchor="middle"
      fill="${fill}" stroke="${stroke}" stroke-linejoin="round" stroke-width="${outline}" paint-order="stroke">${name}</text>`
  const beams=Array.from({length:32},(_,i)=>`<path transform="rotate(${11.25*i})" d="M-4 -70 L-${i%2?15:26} -${i%2?246:320} L10 -290 Z"/>`).join('')
  return `<svg viewBox="-500 -250 1000 500" style="display:block;overflow:visible;width:100%;height:100%;stroke:none">
    <defs>
      <linearGradient id="${id}-gold" x2="0" y2="1">
        <stop stop-color="#fff8b4"/><stop offset=".23" stop-color="#ffbf3e"/>
        <stop offset=".51" stop-color="#fffcc7"/><stop offset=".75" stop-color="#f7a720"/>
        <stop offset="1" stop-color="#ffea85"/>
      </linearGradient>
      <linearGradient id="${id}-ink" x2="0" y2="1">
        <stop stop-color="${color[0]}"/><stop offset=".54" stop-color="${color[1]}"/><stop offset="1" stop-color="${color[2]}"/>
      </linearGradient>
      <radialGradient id="${id}-light">
        <stop stop-color="#fff5a1"/><stop offset=".55" stop-color="${full?'#ff7133':'#ffc02c'}" stop-opacity=".75"/>
        <stop offset="1" stop-color="#ffbc21" stop-opacity="0"/>
      </radialGradient>
      <linearGradient id="${id}-rays" x2="0" y2="1">
        <stop stop-color="#fff38d" stop-opacity="0"/><stop offset="1" stop-color="#fff79b" stop-opacity=".6"/>
      </linearGradient>
    </defs>
    <g transform="scale(${full?1:mid ? .85:.64})">
      <ellipse rx="435" ry="238" fill="url(#${id}-light)"/>
      <g class="reward-rays" fill="url(#${id}-rays)">${beams}</g>
      <circle class="reward-ring" r="170" fill="none" stroke="#ffeda2" stroke-width="5" opacity="0"/>
    </g>
    <g class="reward-stamp">
      ${sides}
      <path d="${plaque}" fill="#5a240a" stroke="#3e180f" stroke-width="14" transform="translate(0 8)"/>
      <path d="${plaque}" fill="${ink}" stroke="${metal}" stroke-width="11"/>
      <path d="${plaque}" fill="none" stroke="#ffe79f" stroke-width="2" transform="scale(.952 .896)"/>
      ${crest}
      ${label(6,'#63220c','#521502',10)}${label(0,metal,'#802d07',7)}${label(-1,metal,'#fff2a2',2)}
    </g>
    ${[-1,1].map(x=>`<g transform="translate(${x*(width-24)} ${-x*(height-24)})"><path class="reward-spark" fill="#fff9bb" d="${burst}"/></g>`).join('')}
    <g class="reward-dust"></g>
  </svg>`
}

export function createReward(parent) {
  const id='harvest-'+ ++serial
  let layer, timeout
  function stop() {
    clearTimeout(timeout)
    if(!layer) return
    layer.getAnimations({subtree:true}).forEach(a=>a.cancel())
    layer.remove()
    layer=null
  }
  function play(points,ms=1200) {
    stop()
    const tier=rewardTier(points)
    if(!tier || ms<=0) return
    layer=document.createElement('div')
    layer.dataset.reward=String(tier)
    layer.setAttribute('aria-hidden','true')
    layer.style.cssText='position:absolute;inset:0;overflow:hidden;pointer-events:none;z-index:8;background:radial-gradient(ellipse at center,#130a03a0,transparent 75%)'
    layer.innerHTML=ornament(id,tier)
    parent.append(layer)
    timeout=setTimeout(stop,ms)
    if(matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const at=s=>layer.querySelector(s)
    const animate=(el,keys)=>el.animate(keys,{duration:ms,fill:'both'})
    animate(layer,[{opacity:0},{opacity:1,offset:.09},{opacity:1,offset:.81},{opacity:0}])
    animate(at('.reward-stamp'),[
      {transform:tier===160?'scale(2.1) rotate(-10deg)':'translateY(44px) scale(.4)',easing:'cubic-bezier(.25,.8,.2,1)'},
      {transform:'scale(.91)',offset:.14},{transform:'scale(1.06)',offset:.21},
      {transform:'scale(1)',offset:.31},{transform:'scale(1.02)',offset:.83},{transform:'scale(.92)'}
    ])
    animate(at('.reward-rays'),[{transform:'rotate(-14deg)'},{transform:'rotate(18deg)'}])
    animate(at('.reward-ring'),[
      {transform:'scale(.55)',opacity:0},{opacity:.9,offset:.15},
      {transform:'scale(1.77)',opacity:0,offset:.5},{opacity:0}
    ])
    for(const star of layer.querySelectorAll('.reward-spark'))animate(star,[
      {transform:'scale(0)'},{transform:'scale(0)',offset:.16},
      {transform:'scale(1.6) rotate(60deg)',offset:.48},{transform:'scale(0) rotate(110deg)'}
    ])
    const count=tier===160?48:tier===80?28:14
    const dust=at('.reward-dust')
    for(let i=0;i<count;i++) {
      const a=i*2.4, x=Math.cos(a), y=Math.sin(a)
      const radius=150+((i*47)%180)
      const particle=document.createElementNS(dust.namespaceURI,'path')
      particle.setAttribute('d',i%5?'M0 -8 L5 0 L0 8 L-5 0Z':burst)
      particle.setAttribute('fill',i%3?'#ffcc3b':'#fffcbd')
      dust.append(particle)
      const pose=(r,s)=>`translate(${x*r*1.27}px,${y*r*.8}px) scale(${s}) rotate(${r*1.7}deg)`
      animate(particle,[
        {opacity:0,transform:pose(52,.25),offset:.1,easing:'ease-out'},
        {opacity:1,transform:pose(radius*.77,.84),offset:.33+i%6*.04},
        {opacity:0,transform:pose(radius,.06),offset:.79+i%5*.05}
      ])
    }
  }
  return {play,stop}
}

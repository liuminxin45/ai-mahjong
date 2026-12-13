import { Vector3 } from 'three'
import { createScene } from './scene.js'
import { cast } from './characters.js'
import { deal, seaLesson, opening, exchangeOffset, exchangeSuits, exchange, draw, discard, canPong, pong, score, win, winKind, tileName } from './deal.js'
import { botClaim, botTurn, botExchange } from './strategy.js'
import { connectTable,hydrate } from './online-client.js'
import { responseWindow } from './responses.js'
import { TILES } from '../../../src/engine/index.ts'
import { kongOptions, canKong, kong, finishKong, drawSupplement, kongLesson } from './deal.js'
import { createWashAudio } from './wash-audio.js'
import { createReveal } from './reveal.js'
import { createMusic } from './music.js'
import { createCaller, suspense } from './callouts.js'
import { coinSound, chipDuration } from './chips.js'
import { celebration, victorySound, victoryDuration } from './victory.js'
import { createReward, rewardTier, rewardSound } from './reward.js'

import { newMatch, rollSeats, canRedeal, beginHand, finishHand } from './match.js'

const $=id=>document.getElementById(id)
let roles=[0,1,2,3], players=cast.map(p=>p.name)
let names=players,m=null,pending
let online,onlineTiles,onlineOrder
let humans=0,connected=[]

let confirmed=new Set(),washAudio,finger,reveal,revealUntil=0
const points=n=>n>0?'+'+n:String(n)
const label=t=>tileName(t.tile)
if(!$('table').getContext('webgl2',{antialias:true,powerPreference:'high-performance'})){
  $('stage').innerHTML='<div style="text-align:center;padding:25vh 1em">这个浏览器没能开启 WebGL 2。请开启硬件加速，或换用支持 WebGL 2 的浏览器。</div>'
  throw Error('WebGL 2 unavailable')
}
const scene=createScene($('table'))
const reward=createReward($('hud'))
const tags=names.map((_,i)=>{
  if(!i)return
  const tag=document.createElement('div')
  tag.className='name'
  $('seats').append(tag)
  return tag
})
const music=createMusic()
let sound=true,context,voicePreview=false,tension,quietChips
function audioContext(){
  if(!window.AudioContext)return
  context??=new AudioContext()
  if(context.state==='suspended')context.resume().catch(()=>{})
  return context
}
const caller=createCaller(audioContext,()=>notify('报牌音频暂时无法播放'))
function call(seat,key){
  const id=roles[m?.players[seat]??seat]
  caller.say(cast[id].id,seat,key)
}
function chime(type,options) {
  if(!sound||document.hidden||$('sheet').open||!audioContext())return
  washAudio??=createWashAudio(context)
  washAudio.play(type,options)
}
function silenceTiles(){
  washAudio?.stop()
  washAudio=null
}

let d,selected,mode,version=0,notice,touched
let example='',face=0,choice=[],cursor=-1
const direction=['','右家','对家','左家']
const lotusAnchor=new Vector3(-4.31,.20,0)
const suitName=t=>t.tile[1]==='p'?'筒':'条'
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms))
function notify(s){
  clearTimeout(notice);$('toast').textContent=s
  notice=setTimeout(()=>$('toast').textContent='',2100)
}
function modal(content,action='回到牌桌',fn=()=>{}) {
  releaseWashPointers()
  silenceTiles()
  $('examples').hidden=true;$('previews').hidden=true;$('back').hidden=true
  $('sheet').classList.remove('scores')
  $('content').innerHTML=content
  $('ok').textContent=action
  $('ok').onclick=()=>{$('sheet').close();fn()}
  $('sheet').showModal()
  $('sheet').scrollTop=0
}
const allSeats=[0,1,2,3]
const stamps=allSeats.map(seat=>{
  const mark=document.createElement('div')
  mark.className='stamp';mark.textContent='胡';mark.hidden=true
  mark.dataset.seat=seat
  $('stamps').append(mark)
  return mark
})
// Only completed hands are public, including on the local player's nameplate.
const total=i=>m?.totals[i]??0
function status(text='',tip=''){
  $('tip').textContent=tip
  $('say').textContent=text
  $('say').classList.toggle('crowded',(d?.rivers[0].length??0)>5)
  const seated=m?.dealer!=null, dealer=d?.dealer??m?.dealer
  $('lotus').setAttribute('aria-label','已胡 '+(d?.winners.length??0)+'/3，查看胡牌灯说明')
  $('score').hidden=!seated||mode==='payout'
  if(seated)$('round').textContent=Math.min(m.history.length+Number(mode!=='over'),m.rounds)+' / '+m.rounds+' 局'
  $('restart').hidden=mode==='payout'||!m||!canRedeal(m)
  $('bottom').hidden=!seated
  $('player').textContent=names[0]+'  '+points(total(0))
  $('player').classList.toggle('dealer',dealer===0)
  for(const i of allSeats){
    const won=d?.winners.includes(i)??false
    stamps[i].hidden=!won
    if(!i)continue
    const feeling=d?.feeling&&d.turn===i
    const player=onlineOrder?.[i]
    const absent=player<humans&&!connected.includes(player)
    const state=absent?(m?.bots?.includes(i)?'托管':'重连中'):
      feeling?'愣牌':mode==='washing'&&confirmed.has(i)?'OK':''
    tags[i].classList.toggle('thinking',!!feeling)
    tags[i].classList.toggle('win',won)
    tags[i].innerHTML=names[i]+
      (dealer===i?'<span>庄</span>':'')+(seated?'<b>'+points(total(i))+'</b>':'')+
      (state?'<span class="state">'+state+'</span>':'')+
      '<div class="wave" hidden><i></i><i></i><i></i></div>'
  }
}
const stampsAt=[new Vector3(0,.94,4.3),new Vector3(5.64,.7,-.3),new Vector3(0,.75,-3.68),new Vector3(-5.64,.7,-.3)]
const anchors=[null,new Vector3(7.60,.45,1.52),new Vector3(2.17,.57,-5.26),new Vector3(-7.60,.45,1.52)]
scene.setFrame((t,screen)=>{
  const [lx,ly]=screen(lotusAnchor)
  $('lotus').style.left=lx.toFixed(1)+'px'
  $('lotus').style.top=ly.toFixed(1)+'px'
  for(const i of allSeats){
    if(stamps[i].hidden)continue
    if(!i){
      const count=d.hands[0].length-Number(d.hands[0].includes(d.winTiles[0]))
      const wide=Math.min(1,Math.max(0,($('table').clientWidth/$('table').clientHeight-1.78)/.39))
      stampsAt[0].set(((count-1)/2-6.5)*(.761+.084*wide)+.04,.454,4.052)
    }
    const [x,y]=screen(stampsAt[i])
    stamps[i].style.left=x+'px'
    stamps[i].style.top=y+'px'
  }
  const say=caller.speaker()
  const speaker=say!==-1?say:voicePreview?1+Math.floor(t/2.5)%3:-1
  for(const i of [1,2,3]){
    const tag=tags[i],[x,y]=screen(anchors[i])
    const margin=tag.offsetWidth/2+3
    const pos=Math.max(margin,Math.min(x,$('table').clientWidth-margin)).toFixed(1)+'px',top=y.toFixed(1)+'px'
    if(tag.style.left!==pos)tag.style.left=pos
    if(tag.style.top!==top)tag.style.top=top
    tag.classList.toggle('speaking',i===speaker)
    tag.lastElementChild.hidden=speaker!==i
  }
  return speaker
})
let turnGuide=null
function waitingAfter(discard){
  // Keep the discarded copy visible and count a shared winning tile only once.
  const known=new Set([...d.hands[0],...d.rivers.flat(),...d.winTiles.filter(Boolean),...d.meldsBySeat.flat(2)])
  const hands=[d.hands[0].filter(t=>t!==discard),...d.hands.slice(1)]
  const trial={...d,hands,drawn:null}
  const waits=TILES.filter(tile=>[...known].filter(t=>t.tile===tile).length<4&&score(trial,{tile}))
  return waits.length?'听 '+waits.map(tileName).join('、'):''
}
function showTurnGuide(){
  scene.suggest(turnGuide?.tile)
  status(turnGuide?.text??'轮到你出牌',turnGuide?.tip)
}
function select(t) {
  if(mode!=='turn')return
  scene.suggest(null)
  selected=t;scene.sync(d,t,null,null,134)
  if(!t)return showTurnGuide()
  chime('pick')
  status('打'+label(t)+'？',waitingAfter(t))
}
function action(text,cls,fn){
  const b=document.createElement('button')
  b.textContent=text;b.className=cls
  b.onclick=()=>{
    if(b.parentNode!==$('choices'))return
    $('choices').replaceChildren()
    if(text==='过')call(0,'pass')
    fn()
  }
  $('choices').append(b)
}
function myTurn(){
  phase('turn')
  selected=null
  const advice=botTurn(d,0)
  const earth=example==='earth'&&!d.rivers[0].length&&d.hands[0].find(t=>t.tile==='7p')
  if(advice.kind==='胡'){
    const kind=winKind(d,0)
    turnGuide={text:'建议'+kind+' · '+label(d.drawn)}
    action(kind,'hu long',()=>settle([0],null))
  }
  const choices=kongOptions(d)
  const kong=advice.kind==='杠'?advice.option:example==='open'?choices[0]:null
  if(!turnGuide&&kong)turnGuide={text:'建议'+kong.kind+' · '+label(kong.tile)}
  if(!turnGuide){
    const tile=earth||advice.tile
    turnGuide={tile,text:'轮到你出牌 · 建议打'+label(tile),tip:earth?'地胡牌例 · 打出七筒':waitingAfter(tile)}
  }
  showTurnGuide()
  for(const option of choices){
    const name=option.kind+(choices.length>1?' '+label(option.tile):'')
    action(name,'kong long',()=>declareKong(0,option))
  }
}

function phase(next){
  turnGuide=null
  scene.suggest(null)
  mode=next
  $('stage').dataset.phase=next
  $('room').hidden=next!=='lobby'
  $('skip').hidden=next!=='payout'
  $('info').hidden=next==='payout'
  $('washBar').hidden=next!=='washing'
  $('roll').hidden=next!=='roll'&&next!=='seating'
  $('swapBar').hidden=next!=='exchange'
  $('direction').hidden=next!=='exchange'
}
let quietWin,quietReward,previewing=false
const shows=[]
function stopShow(){
  quietWin?.();quietWin=null
  quietChips?.();quietChips=null
  quietReward?.();quietReward=null
  reward.stop()
  scene.react([],0)
  scene.chips.hide()
  scene.victory.stop()
  delete $('stage').dataset.victory
  delete $('stage').dataset.coins
}
function clearHand(){
  shows.length=0
  previewing=false
  stopShow()
  releaseWashPointers()
  caller.stop()
  tension?.stop();tension=null
  silenceTiles()
  reveal?.hide();$('reveal').hidden=true;finger=null;revealUntil=0
  version++;d=null;touched=null;selected=null;choice=[];face=0;cursor=-1
  $('toast').textContent=''
  $('choices').replaceChildren()
}
let rotating=null
function selectCharacter(index){
  if(mode!=='lobby')return
  roles=[index,...allSeats.filter(i=>i!==index)]
  players=roles.map(i=>cast[i].name)
  names=players
  choose('cast',$('cast').children[index])
  scene.preview(index)
  status()
}
cast.forEach((p,index)=>{
  const button=document.createElement('button')
  button.dataset.actor=p.id
  button.title='选择'+p.name+'，左右拖动旋转'
  button.innerHTML='<span>'+p.name+'</span>'
  button.onclick=()=>{
    if(online)online.act('role',index)
    else selectCharacter(index)
    caller.stop()
    caller.say(cast[index].id,0,'7p')
  }
  button.onpointerdown=e=>{
    if(e.button||!e.isPrimary)return
    button.setPointerCapture(e.pointerId)
    rotating={id:e.pointerId,x:e.clientX}
  }
  button.onpointermove=e=>{
    if(rotating?.id!==e.pointerId)return
    scene.rotate(index,Math.max(-1.42,Math.min(1.42,(e.clientX-rotating.x)*2.8/button.offsetWidth)))
  }
  button.onlostpointercapture=()=>{rotating=null;scene.rotate(-1)}
  $('cast').append(button)
})
function lobby(){
  clearHand()
  m=null;names=players;example=''
  scene.lobby()
  phase('lobby')
  selectCharacter(roles[0])
}
function choose(group,button){
  for(const b of $(group).children)b.setAttribute('aria-pressed',String(b===button))
}
const selectedIn=id=>$(id).querySelector('[aria-pressed=true]')
const wantsExchange=()=>$('exchange').getAttribute('aria-checked')==='true'

$('exchange').onclick=()=>$('exchange').setAttribute('aria-checked',String(!wantsExchange()))
$('rounds').onclick=e=>{if(e.target.matches('button'))choose('rounds',e.target)}
$('modes').onclick=e=>{
  if(!e.target.matches('button'))return
  if(e.target.dataset.mode==='online')return enterCode()
  choose('modes',e.target)
  const solo=e.target.dataset.mode==='solo'
  $('length').hidden=solo
  $('start').textContent=solo?'开始练习':'掷骰定座'
  $('opponents').textContent=solo?'坐庄 · 可重新发牌':'三位电脑补位'
}
$('start').onclick=()=>{
  if(mode!=='lobby')return
  audioContext()
  caller.stop()
  chime('pick');$('toast').textContent=''
  if(online)return online.act('start',[Number(selectedIn('rounds').textContent),wantsExchange()])
  if(selectedIn('modes').dataset.mode==='solo')return practice()
  m=newMatch({exchangeEnabled:wantsExchange(),rounds:Number(selectedIn('rounds').textContent)})
  scene.setPlayers(roles)
  pending=allSeats
  rankSeats()
}
function practice(key=''){
  if(m&&!m.solo)return
  example=key
  m=newMatch({solo:true,rounds:1,exchangeEnabled:key?['earth','heaven'].includes(key):wantsExchange()})
  rollSeats(m,[6,5,4,3])
  readyHand()
}
const die=()=>1+Math.floor(Math.random()*6)
async function rankSeats(){
  phase('ranking')
  const values=allSeats.map(i=>pending.includes(i)?die():null)
  status(pending.length===4?'':'同点重掷')
  const rolling=scene.seatRoll(values)
  chime('dice',{duration:rolling,count:pending.length})
  if(!await wait(rolling))return
  pending=rollSeats(m,values)
  if(pending.length){
    const mine=pending.includes(0)
    status(mine?'':pending.map(i=>names[i]).join('、')+' 同点重掷')
    if(!await wait(2500))return
    if(!mine)return rankSeats()
    $('roll').textContent='同点，再掷一次'
    phase('seating')
    return
  }
  if(!await wait(2500))return
  readyHand()
}
function readyHand(){
  clearHand()
  names=m.players.map(i=>players[i])
  scene.setPlayers(m.players.map(i=>roles[i]))
  scene.lobby(m.winds)
  if(['mid','open','rob','last','ocean'].includes(example)){
    const lesson=example==='mid'?deal():
      ['last','ocean'].includes(example)?seaLesson(example):kongLesson(example)
    d=beginHand(m,lesson);d.winds=m.winds
    scene.sync(d,null,null,null,0)
    return myTurn()
  }
  if(example)inviteDealer()
  else startWash()
}
function startWash(){
  phase('washing')
  confirmed=new Set()
  $('washOK').disabled=false
  $('washOK').textContent='OK'
  $('washed').textContent='搓牌　0 / 4'
  // A stable physical identity for each copy. The positions alone determine the wall.
  const tiles=m.tableTiles??TILES.flatMap((tile,k)=>Array.from({length:4},(_,i)=>({tile,id:k*4+i+1})))
  scene.wash(tiles,energy=>{
    if(!sound||!context||$('sheet').open||document.hidden)return
    washAudio??=createWashAudio(context)
    washAudio.impact(energy)
  },m.winds)
  status()
  for(const seat of [1,2,3])wait(1500+seat*800).then(valid=>{if(valid)readySeat(seat)})
}
async function readySeat(seat){
  if(mode!=='washing'||confirmed.has(seat))return
  if(online){releaseWashPointers();return online.act('ok')}
  if(!seat){
    releaseWashPointers()
    $('washOK').disabled=true
    $('washOK').textContent='已确认'
    chime('pick')
  }
  scene.ready(seat)
  confirmed.add(seat)
  $('washed').textContent=(confirmed.has(0)?'等待':'搓牌')+'　'+confirmed.size+' / 4'
  status()
  if(confirmed.size<4)return
  phase('stacking')
  status()
  const {wall,duration}=scene.stack()
  chime('stack')
  m.tableTiles=wall
  if(!await wait(duration))return
  silenceTiles()
  inviteDealer()
}
$('washOK').onclick=()=>readySeat(0)
function inviteDealer(){
  const mine=m.dealer===0
  $('roll').textContent='掷骰开牌'
  phase(mine?'roll':'waiting')
  status((mine?'你':names[m.dealer])+'坐庄',example?({heaven:'天胡',earth:'地胡'}[example]+'牌例 · 固定红六蓝三'):'')
  if(!mine)wait(scene.reduced?200:1150).then(valid=>{if(valid)rollPair()})
}
function roll(){
  if(online)return online.act(mode==='seating'?'seat':'roll')
  if(mode==='seating')rankSeats()
  else if(mode==='roll')rollPair()
}
async function rollPair(){
  phase('rolling')
  face=example?6:die()
  const blue=example?3:die()
  let x=example==='heaven'?749:340
  const random=example?()=> (x=(Math.imul(1664525,x)+1013904223)>>>0)/2**32:null
  d=beginHand(m,opening(random,{dealer:m.dealer,exchangeEnabled:m.exchangeEnabled,red:face,blue,
    lesson:!!example,physicalWall:m.tableTiles}))
  d.winds=m.winds
  status()
  const rolling=scene.rollPair(face,blue,m.dealer,m.winds)
  chime('dice',{duration:rolling,seat:m.dealer})
  if(!await wait(rolling))return
  const side=[d.dealer===0?'庄家':'本家','右家','对家','左家'][d.wallStart]
  status('红 '+face+'　蓝 '+blue+'　·　'+(face+blue)+' 点，'+side+'第 '+(blue+1)+' 墩')
  if(!await wait(scene.reduced?460:1230))return
  scene.dockPair()
  phase('dealing')
  status()
  const duration=scene.deal(d)
  if(duration)chime('deal',{steps:d.dealSteps,duration,seat:d.wallStart})
  else chime('drop')
  if(!await wait(duration))return
  scene.sync(d,null,null,null,0)
  if(!d.exchangePending)return takeTurn()
  const offset=exchangeOffset(face)
  $('direction').textContent='红 '+face+' 点 · 给'+direction[offset]+' '+names[offset]
  phase('exchange')
  updateChoice()
}
function updateChoice(){
  const suits=exchangeSuits(d.hands[0])
  const only=suits.length===1?(suits[0]==='p'?'筒':'条'):null
  const tip=example?'教学牌例 · 选择最左边三张':only?'另一门不足三张 · 只能换'+only+'子':''
  status('',tip)
  $('swapCount').textContent=(choice.length?'已选'+suitName(choice[0])+'子':'同花色')+'　'+choice.length+' / 3'
  $('clear').disabled=!choice.length
  $('swap').disabled=choice.length!==3
  scene.sync(d,choice,null,null,130)
}
function toggleChoice(t){
  if(mode!=='exchange'||!t)return
  if(choice.includes(t))choice=choice.filter(x=>x!==t)
  else{
    const suit=suitName(t)
    if(!exchangeSuits(d.hands[0]).includes(t.tile[1]))return notify(suit+'子不足三张，请选'+(suit==='筒'?'条':'筒')+'子')
    if(choice.length&&suitName(choice[0])!==suit)return notify('三张牌必须同花色，点重选可以换一门')
    if(choice.length===3)return notify('已选满三张，再点选中的牌可取消')
    choice=[...choice,t]
  }
  $('toast').textContent=''
  chime('pick');updateChoice()
}
async function confirmSwap(){
  if(mode!=='exchange'||choice.length!==3)return
  if(online)return online.act('swap',choice.map(t=>t.id))
  const offset=exchangeOffset(face)
  const {sent,received}=exchange(d,face,choice,example?undefined:botExchange)
  phase('swapping')
  choice=[];cursor=-1
  $('toast').textContent=''
  status('','送给'+direction[offset]+' · 收到'+direction[4-offset]+'的三张牌')
  scene.swap(d,sent,offset)
  if(scene.reduced)chime('drop')
  else chime('swap',{duration:1040})
  if(!await wait(scene.reduced?50:1060))return
  const mine=received[0]
  scene.sync(d,mine,null,null,126)
  status('换入 '+mine.map(label).join('、'),'来自'+names[4-offset])
  chime('pick')
  if(!await wait(1230))return
  scene.sync(d,null,null,null,150)
  takeTurn()
}
async function wait(ms){
  const v=version
  await delay(ms)
  while(v===version&&$('sheet').open)await delay(100)
  return v===version
}
function scoreboard(){
  if(m?.dealer==null||mode==='payout')return
  const ended=mode==='over', last=ended&&m.history.length===m.rounds
  const title=last?'总成绩':ended?'第 '+m.history.length+' 局结算':'比分'
  const hands=m.history
  const row=(title,values,tag='td')=>'<tr><th>'+title+'</th>'+values.map(n=>'<'+tag+'>'+points(n)+'</'+tag+'>').join('')+'</tr>'
  const rows=hands.map((record,i)=>row((i+1)+' 局',record.points))
  const logs=hands.map(({transfers},i)=>{
    const list=transfers.map(t=>{
      const rain=t.kind==='及时雨'||t.kind==='转雨'
      const items=t.items.filter(item=>item!==t.kind)
      const item=rain?'':items.length?' · '+items.join('、'):t.fan?'':' · 平胡'
      const fan=rain?'':t.fan+' 番　'
      return '<div class="record"><span>'+names[t.from]+' → '+names[t.to]+'　'+t.kind+' '+t.tile+(t.special?' · '+t.special:'')+item+'</span><b>'+fan+t.points+' 分</b></div>'
    })
    return '<details'+(i===hands.length-1&&ended?' open':'')+'><summary>第 '+(i+1)+' 局明细</summary>'+
      (list.join('')||'无人胡牌')+'</details>'
  }).reverse()
  const reason=ended?(d.winners.length===3?'三家已胡':'牌墙已空')+(last?'':' · 下局'+names[m.dealer]+'坐庄'):'本局结束后公布分数'
  const table='<h2>'+title+'</h2><table><thead><tr><th>局次</th>'+names.map(n=>'<th>'+n+'</th>').join('')+'</tr></thead>'+
    '<tbody>'+rows.join('')+'</tbody><tfoot>'+row('合计',allSeats.map(total),'th')+'</tfoot></table>'
  const replay=()=>practice(example)
  const paid=ended?hands.at(-1).transfers.filter(isWin):[]
  const high=Math.max(0,...paid.map(p=>p.points))
  const leaders=[...new Set(paid.filter(p=>p.points===high).map(p=>names[p.to]))]
  const titleForTier={40:'丰收',80:'大丰收',160:'满牌'}[rewardTier(high)]
  const prize=titleForTier?'<div class="harvest">✦　'+leaders.join('、')+'　'+titleForTier+' · 单家 '+high+' 分　✦</div>':''
  modal(table+prize+(reason?'<p>'+reason+'</p>':'')+logs.join(''),
    !ended?'回到牌桌':!last?'下一局':m.solo?(example?'重玩这手':'再练一局'):'回到开桌',
    !ended?undefined:online?()=>{
      online.act(last?'done':'next')
      status(last?'等待朋友返回开桌':'等待朋友准备下一局')
    }:!last?readyHand:m.solo?replay:lobby)
  $('sheet').classList.add('scores')
  $('back').hidden=!ended||!m.solo
}
const isWin=p=>p.kind!=='及时雨'&&p.kind!=='转雨'
// Preserve the instant of the win. Later draws can empty the wall or change
// who is still playing, so the end-of-hand show must not reclassify it.
function queueResult(payments,event=null){
  // Each winner has a separate unit price, even on a shared discard.
  for(const i of new Set(payments.map(p=>p.to))){
    const group=payments.filter(p=>p.to===i)
    const price=group.find(isWin)?.points??0
    shows.push({seat:i,event,payments:group,price})
    event=null
  }
}
function closeHand(){
  if(mode!=='payout')return
  if(previewing){lobby();return}
  version++ // abort the current wait, including on a skipped final batch
  stopShow()
  shows.length=0
  if(!online)finishHand(m,d)
  phase('over')
  status()
  scoreboard()
}
async function finish(){
  phase('payout')
  $('skip').textContent=previewing?'退出预览':'跳过演出'
  for(const {seat,event,payments,price} of shows){
    const who=previewing?'演出预览':names[seat]
    if(event){
      $('stage').dataset.victory=event.name
      status(scene.reduced?event.name:'',who+' · '+payments.find(isWin).tile)
      if(!scene.reduced)scene.victory.play(event)
      if(sound&&audioContext())quietWin=victorySound(context,event)
      if(!await wait(scene.reduced?680:victoryDuration(event.tier)))return
      delete $('stage').dataset.victory
    }
    if(rewardTier(price)){
      status('',who+' · 单家 '+price+' 分')
      reward.play(price,1200)
      if(sound&&audioContext())quietReward=rewardSound(context,price)
      if(!await wait(1200))return
      reward.stop()
    }
    const count=payments.reduce((sum,p)=>sum+p.points/5,0)
    const ms=chipDuration(count)
    $('stage').dataset.coins=String(count)
    const rain=payments.find(p=>p.kind==='转雨')
    const detail=rain?'转雨 '+rain.points/5+' 枚 + 抢杠胡 '+price/5+' 枚':
      payments[0].kind+'　收 '+count+' 枚 · 每枚 5 分'
    status('',who+' · '+detail)
    if(!scene.reduced){
      scene.chips.play(payments,ms)
      if(rewardTier(price))scene.react(payments,ms)
    }
    if(sound&&audioContext())quietChips=coinSound(context,ms,count)
    if(!await wait(ms))return
    delete $('stage').dataset.coins
    scene.chips.hide()
  }
  closeHand()
}
// A separate lobby-only preview. Never attach sample payments to a game.
function previewReward(price){
  if(mode!=='lobby'||m)return
  $('sheet').close()
  audioContext()
  practice('mid')
  $('choices').replaceChildren()
  previewing=true
  queueResult([1,2,3].map(from=>({from,to:0,points:price,kind:'自摸'})))
  finish()
}
$('previews').onclick=e=>{
  const price=Number(e.target.dataset.price)
  if([40,80,160].includes(price))previewReward(price)
}
$('skip').onclick=closeHand
async function settle(seats,t){
  phase('anim');selected=null
  const cursor=d.transfers.length
  for(const i of seats){
    win(d,i,t)
    call(i,t?'hu':'self')
  }
  scene.sync(d,null,t||d.winTiles[seats[0]],null,seats.includes(0)?420:320)
  const fresh=d.transfers.slice(cursor)
  const event=celebration(d,seats,t,fresh)
  if(['海底炮','海底捞','杠上炮'].includes(event.name)){
    for(const p of fresh)if(p.kind!=='转雨')p.special=event.name
  }
  queueResult(fresh,event)
  status()
  if(await wait(scene.reduced?350:980))next()
}
function takeTurn(){
  if(!d.turn)return myTurn()
  const seat=d.turn
  const decision=example
    ? score(d,null,seat)?{kind:'胡'}:{kind:'打',tile:d.drawn??d.hands[seat].at(-1)}
    : botTurn(d,seat)
  if(decision.kind==='胡')return settle([seat],null)
  if(decision.kind==='杠')return declareKong(seat,decision.option)
  phase('bot')
  play(decision.tile)
}

// Wait for the player's choice whenever a legal claim exists. Resolve all
// seats together so a bot cannot take a draw or beat a simultaneous win.
function respond(tile,proceed,rob=false){
  const onlyWin=rob||!d.wall.length
  const claimsWindow=responseWindow({from:d.turn,winners:d.winners,onlyWin})
  const legal=(i,kind)=>kind==='胡'?!!score(d,tile,i):!onlyWin&&
    (kind==='杠'?canKong(d,tile,i):kind==='碰'&&canPong(d,tile,i))
  for(const seat of claimsWindow.seats){
    if(seat===0)continue
    const kind=example?(legal(seat,'胡')?'胡':'过'):botClaim(d,seat,tile)
    claimsWindow.submit(seat,kind)
  }
  function resolve(){
    const result=claimsWindow.resolve(legal)
    if(!result)return
    phase('anim')
    if(result.wins.length)return settle(result.wins,tile)
    if(result.meld){
      const {seat,kind}=result.meld
      return kind==='碰'?takePong(seat):declareKong(seat,{kind:'明杠',tile})
    }
    proceed()
  }
  if(!claimsWindow.seats.includes(0))return resolve()
  const claims=claimsWindow.actions.filter(k=>k!=='过'&&legal(0,k))
  const submit=k=>{if(claimsWindow.submit(0,k))resolve()}
  if(!claims.length)return submit('过')
  phase('claim')
  status(rob?'可抢杠 · '+label(tile):names[d.turn]+'打出'+label(tile))
  action('过','pass',()=>submit('过'))
  if(claims.includes('碰'))action('碰','pong',()=>submit('碰'))
  if(claims.includes('杠'))action('杠','kong',()=>submit('杠'))
  if(claims.includes('胡'))action(rob?'抢杠胡':'胡',rob?'hu long':'hu',()=>submit('胡'))
}
async function declareKong(seat,option){
  phase('anim')
  selected=null
  $('choices').replaceChildren()
  const cursor=d.transfers.length
  kong(d,seat,option)
  call(seat,option.kind==='暗杠'?'concealed':'kong')
  scene.sync(d,null,option.tile,option.tile,315)
  if(d.pendingKong)chime('draw',{seat})
  else chime('kong',{seat,duration:scene.reduced?105:315})
  queueResult(d.transfers.slice(cursor))
  status(option.kind+(seat&&option.kind==='暗杠'?'':' · '+label(option.tile)))
  if(!await wait(620))return
  if(!d.pendingKong)return next(true)
  const tile=d.pendingKong.tile
  respond(tile,async()=>{
    phase('anim')
    finishKong(d)
    scene.sync(d,null,tile,tile,240)
    chime('drop',{seat})
    if(await wait(300))next(true)
  },true)
}
async function takePong(seat){
  phase('anim')
  pong(d,seat);call(seat,'pong')
  scene.sync(d,null);chime('pong',{seat,duration:scene.reduced?80:220})
  status('碰')
  if(await wait(310))takeTurn()
}
async function play(t) {
  if(mode!=='turn'&&mode!=='bot')return
  if(online)return online.act('discard',t.id)
  phase('anim');selected=null
  $('choices').replaceChildren()
  discard(d,t)
  call(d.turn,t.tile)
  scene.sync(d,null,t,t,336)
  status(names[d.turn]+'打出'+label(t))
  if(!await wait(290))return
  chime('drop',{seat:d.turn})
  if(!await wait(300))return
  respond(t,()=>next())
}
async function next(supplement=false){
  phase('anim')
  const t=supplement?drawSupplement(d):draw(d)
  if(!t)return finish()
  phase('feeling')
  d.feeling=true
  scene.sync(d,null,null,t,240)
  status(supplement?'墙尾补牌':'')
  if(!await wait(scene.reduced?40:230))return
  chime('draw',{seat:d.turn})
  if(!d.turn&&!scene.reduced){
    $('reveal').hidden=false
    reveal??=createReveal($('reveal'))
    const duration=1200
    reveal.show(t.tile,duration)
    if(sound&&audioContext())tension=suspense(context,duration/1000)
    const start=performance.now()
    if(!await wait(duration))return
    while(finger&&performance.now()-start<2300)if(!await wait(55))return
    if(finger)releaseTouch()
    const remaining=revealUntil-performance.now()
    if(remaining>0&&!await wait(remaining))return
    tension?.stop();tension=null
    reveal.hide()
    $('reveal').hidden=true
  }else if(!await wait(scene.reduced?95:570))return
  d.feeling=false
  scene.sync(d,null,null,null,155)
  takeTurn()
}
function releaseTouch(){
  if(mode==='feeling'&&finger){
    reveal?.release()
    tension?.glint()
    revealUntil=performance.now()+360
  }
  finger=null
}

const el=$('table')
const washPointers=new Set()
function endWashPointer(id){
  if(!washPointers.delete(id))return false
  scene.release(id)
  online?.rub(id,null)
  if(el.hasPointerCapture(id))el.releasePointerCapture(id)
  return true
}
function releaseWashPointers(){
  for(const id of washPointers)endWashPointer(id)
}
window.addEventListener('blur',releaseWashPointers)
window.addEventListener('resize',releaseWashPointers)
document.addEventListener('visibilitychange',()=>{if(document.hidden){releaseWashPointers();silenceTiles()}})
$('view').addEventListener('click',releaseWashPointers)
el.onpointerdown=e=>{
  if(e.button!==0)return
  if(mode==='washing'){
    if(confirmed.has(0)||$('sheet').open)return
    endWashPointer(e.pointerId)
    if(washPointers.size>=2)return
    el.setPointerCapture(e.pointerId)
    washPointers.add(e.pointerId)
    rubAt(e)
    return
  }
  if(!e.isPrimary)return
  if(mode==='feeling'&&!$('reveal').hidden){
    finger={id:e.pointerId,x:e.clientX,y:e.clientY}
    el.setPointerCapture(e.pointerId)
    tension?.hold();reveal.scrub(0)
    return
  }
  if(mode==='roll'){
    const r=el.getBoundingClientRect()
    if(Math.abs(e.clientX-r.left-r.width/2)<r.height*.095&&Math.abs(e.clientY-r.top-r.height*.46)<r.height*.105)roll()
    return
  }
  if(mode==='exchange'){
    toggleChoice(scene.pick(e.clientX,e.clientY))
    return
  }
  if(mode!=='turn')return
  el.setPointerCapture(e.pointerId)
  const t=scene.pick(e.clientX,e.clientY)
  touched={t,x:e.clientX,y:e.clientY,repeat:t&&selected===t,id:e.pointerId}
  if(!touched.repeat)select(t)
}
function rubAt(e){
  const xy=scene.rub(e.clientX,e.clientY,e.pointerId)
  online?.rub(e.pointerId,xy)
}
el.onpointermove=e=>{
  if(mode==='washing'){
    if(washPointers.has(e.pointerId))rubAt(e)
    return
  }
  if(!finger||finger.id!==e.pointerId)return
  if(mode==='feeling'){
    const fraction=Math.min(1,Math.hypot(e.clientX-finger.x,e.clientY-finger.y)/(el.clientHeight*.21))
    reveal.scrub(fraction)
    if(fraction>.95)tension?.glint()
  }
}
el.onpointerup=e=>{
  if(endWashPointer(e.pointerId))return
  if(e.pointerId===finger?.id){releaseTouch();return}
  if(!touched||e.pointerId!==touched.id||mode!=='turn')return
  const {t,x,y,repeat}=touched;touched=null
  if(t&&((repeat&&Math.hypot(e.clientX-x,e.clientY-y)<20)||(y-e.clientY>Math.max(24,el.clientHeight*.068)&&Math.abs(e.clientX-x)<el.clientWidth*.13)))play(t)
}
el.onlostpointercapture=e=>endWashPointer(e.pointerId)
el.onpointercancel=e=>{
  if(endWashPointer(e.pointerId))return
  if(e.pointerId===touched?.id)touched=null
  if(e.pointerId===finger?.id)releaseTouch()
}
document.addEventListener('keydown',e=>{
  if($('sheet').open||e.target.closest('button')&&!e.key.startsWith('Arrow'))return
  if(mode==='exchange'){
    const hand=d.hands[0]
    if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
      e.preventDefault()
      cursor=cursor<0?(e.key==='ArrowLeft'?hand.length-1:0):(cursor+hand.length+(e.key==='ArrowLeft'?-1:1))%hand.length
      scene.sync(d,choice,hand[cursor],null,100)
      $('tip').textContent=label(hand[cursor])+' · 空格选牌 · 回车确认换牌'
    }
    if(e.key===' '&&!e.repeat&&cursor>=0){e.preventDefault();toggleChoice(hand[cursor])}
    if(e.key==='Escape'){choice=[];updateChoice()}
    if(e.key==='Enter'&&!e.repeat)confirmSwap()
    return
  }
  if(e.key==='Enter'&&!e.repeat){
    if(mode==='roll'||mode==='seating'){roll();return}
    if(mode==='washing'){readySeat(0);return}
  }
  if(mode!=='turn')return
  const hand=d.hands[0],n=hand.indexOf(selected)
  if(e.key==='Escape')select(null)
  if(e.key==='ArrowLeft'||e.key==='ArrowRight')select(hand[n<0?(e.key==='ArrowRight'?0:hand.length-1):(n+(e.key==='ArrowRight'?1:-1)+hand.length)%hand.length])
  if(e.key==='Enter'&&selected&&!e.repeat)play(selected)
})
$('roll').onclick=roll
$('clear').onclick=()=>{choice=[];updateChoice()}
$('swap').onclick=confirmSwap
$('lotus').onclick=()=>notify('每胡一家亮一盏灯，三家胡或牌摸完收局')
$('music').onclick=async()=>{
  const want=!music.enabled
  const on=await music.setEnabled(want)
  $('music').setAttribute('aria-pressed',String(on))
  $('music').classList.toggle('on',on)
  $('music').title=on?'关闭背景音乐':'开启背景音乐'
  notify(on?'正在播放《溪灯》':want?'无法开启音乐，请检查浏览器音频权限':'背景音乐已关闭')
}
$('calls').onclick=()=>{
  const on=caller.toggle()
  $('calls').setAttribute('aria-pressed',String(on))
  $('calls').title=on?'关闭报牌':'开启报牌'
  notify(on?'已开启报牌':'已关闭报牌')
}
$('audio').onclick=()=>{
  sound=!sound
  if(!sound){quietWin?.();quietReward?.();quietChips?.();silenceTiles();tension?.stop();tension=null}
  $('sound').setAttribute('d',sound?'M16 8q4 4 0 8m3-11q7 7 0 14':'M16 9l6 6m-6 0 6-6')
  chime('pick');notify(sound?'音效已开启':'音效已关闭')
}
$('view').onclick=()=>$('view').classList.toggle('on',scene.toggle())
$('restart').onclick=()=>{if(mode!=='payout'&&m&&canRedeal(m))practice()}
$('mic').onclick=()=>{
  if(online)return online.toggleMic()
  voicePreview=!voicePreview
  $('mic').classList.toggle('on',voicePreview)
  $('slash').style.display=voicePreview?'none':''
  notify(voicePreview?'模拟三家说话 · 没有使用麦克风':'已关闭语音演示')
}
$('score').onclick=scoreboard
$('back').onclick=()=>{
  if(!m?.solo)return
  $('sheet').close();lobby()
}
$('sheet').oncancel=e=>{if(mode==='over')e.preventDefault()}
$('info').onclick=()=>{
  if(mode==='payout')return
  modal('<h2>牌桌规则</h2>'+
    '<p><b>定座</b>　四人各掷一骰，点数从高到低坐东南西北，仅同点者重掷。东首庄，之后首胡坐庄，首胡多响由放炮者坐庄，无人胡则留庄。</p>'+
    '<p><b>搓牌</b>　手指或鼠标划过牌背可推牌。四家都点 OK 后，按桌面位置顺时针收墩。摸牌时可以按住滑动，自己揭开牌面。</p>'+
    '<p><b>开墙</b>　庄家掷红蓝双骰。自己算 1，向右数总点。该家右起跳过蓝骰点数的墩，顺时针取牌。庄家先拿，每人每次四张，逆时针三轮，庄家跳牌，闲家各补一张。</p>'+
    '<p><b>换三张</b>　开启时按红骰换同门三张。1、2 给左家，3、4 给对家，5、6 给右家。不开也掷双骰开墙。</p>'+
    '<p><b>血战</b>　上滑或点两次出牌。庄家起手胡为天胡，闲家胡庄家首打或无人碰杠时首摸自摸为地胡。每胡一家亮一盏，三家胡或牌摸完收局。</p>'+
    '<p><b>杠牌</b>　杠成从墙尾补牌。碰后刚摸到第四张立刻贴杠，每位未胡对手付 5 分。延后贴不收雨。贴杠可以抢胡，抢胡后原碰保留，整笔雨钱转给抢胡者，多响暂由贴杠者之后第一位抢胡者收取。</p>'+
    '<p><b>计分</b>　平胡 5 分，每番翻倍，不封顶。杠、根、碰碰胡、金钩钓、自摸、杠开各加一番，杠不再计根。清一色、七对各加两番。基础杠开三番每家 40 分。天胡、地胡本身不加番。</p>'+
    '<p><b>出牌建议</b>　金色箭头标出建议打出的牌，点选其他牌可查看听口。可以碰、杠、胡时显示对应操作，等你选择后再继续。</p>'+
    '<p><b>收局</b>　收局后才公布当局账目、演示牌型和交接筹码，每枚 5 分。单家应付达到 40、80、160 分分别触发丰收、大丰收和满牌。海底捞、海底炮、杠上炮暂不加番。</p>'+
    (online?'<p><b>好友桌</b>　未坐满由电脑补位。对局断线后在原页面重连，离线超过 90 秒由电脑暂代。语音需双方开启。</p>':
      '<p><b>离线样局</b>　电脑补位，麦克风模拟说话。固定牌例跳过搓牌。暂未加入过手胡和查叫。</p>'))
  $('examples').hidden=!!online||!!m&&!m.solo
  $('previews').hidden=!!online||!!m
  $('back').hidden=!m?.solo
}
$('examples').onclick=e=>{
  const key=e.target.dataset.case
  if(key&&(!m||m.solo)){audioContext();$('sheet').close();practice(key)}
}
// The browser owns animation, selection and sound. Only the host advances
// a network hand. All seats use the same 0-is-me scene as the offline game.
const webVersion=document.querySelector('meta[name="table-version"]')?.content
function enterCode(){
  modal('<h2>加入好友桌</h2><p>输入房主邀请页上的桌号，或者直接扫描二维码。</p><input id="roomCode" aria-label="桌号" maxlength="120" autocapitalize="off" autocomplete="off">','入桌',()=>{
    const code=$('roomCode').value.trim().split('#').at(-1)
    if(!/^[\w-]{12}$/.test(code))return notify('请检查桌号')
    location.hash=code
    joinOnline(code)
  })
  $('roomCode').focus()
}
function joinOnline(invite){
  voicePreview=false
  $('stage').dataset.online='true'
  $('mic').title='好友语音'
  $('mic').setAttribute('aria-label','好友语音')
  $('connection').querySelector('button').onclick=()=>{
    online.stop()
    location.replace(location.pathname)
    location.reload()
  }
  online=connectTable({
    invite,role:roles[0],version:webVersion,notify,render:renderOnline,
    presence(ids){
      connected=ids
      if(m&&onlineOrder)status($('say').textContent,$('tip').textContent)
    },
    enabled(on){
      $('mic').classList.toggle('on',on)
      $('mic').setAttribute('aria-pressed',String(on))
      $('slash').style.display=on?'none':''
    },
    remote(op,seat,value){
      if(mode!=='washing')return
      if(op==='positions')return scene.correct(seat,value)
      if(op==='rub')scene.remote(seat,...value)
      else scene.release(value,seat)
    },
    status(text){
      $('connection').hidden=!text
      $('connection').querySelector('b').textContent=text
      if(text){releaseWashPointers();$('sheet').close()}
    }
  })
}
function renderLobby(v){
  onlineOrder=null
  humans=v.roles.length
  if(mode!=='lobby')lobby()
  $('modes').hidden=true
  $('pickTitle').querySelector('b').textContent='好友桌'
  $('opponents').textContent=v.online.length+' 人在桌 · '+(v.me?'房主 '+cast[v.roles[0]].name:'我是房主')
  $('length').hidden=$('exchange').parentElement.hidden=!!v.me
  $('start').disabled=!!v.me||v.online.length!==v.roles.length
  $('start').textContent=v.me?'等待房主开局':v.online.length!==v.roles.length?'等朋友重连':
    v.roles.length<4?'开局 · 补 '+(4-v.roles.length)+' 位电脑':'掷骰定座'
  selectCharacter(v.roles[v.me])
  for(const i of allSeats){
    const button=$('cast').children[i],owner=v.roles.indexOf(i)
    button.disabled=owner>=0&&owner!==v.me
    button.querySelector('span').textContent=cast[i].name+(button.disabled?(v.online.includes(owner)?' · 已选':' · 离线'):'')
  }
}
function onlineTurn(v){
  if(!v.can.includes('discard')){phase('bot');status();return}
  phase('turn')
  if(v.winKind){
    turnGuide={text:'建议'+v.winKind+' · '+label(d.drawn)}
    action(v.winKind,'hu long',()=>online.act('win'))
  }
  for(const id of v.kongs){
    const t=onlineTiles[id-1]
    const kind=d.melds.some(group=>group[0].tile===t.tile)?'贴杠':'暗杠'
    if(!turnGuide&&!v.suggested)turnGuide={text:'建议'+kind+' · '+label(t)}
    action(kind+(v.kongs.length>1?' '+label(t):''),'kong long',()=>online.act('kong',id))
  }
  const tile=onlineTiles[v.suggested-1]
  if(!turnGuide&&tile)turnGuide={tile,text:'轮到你出牌 · 建议打'+label(tile),tip:waitingAfter(tile)}
  showTurnGuide()
}
function onlineClaim(v){
  const tile=d.pendingKong?.tile??d.rivers[d.turn].at(-1)
  scene.sync(d,null,tile)
  status(v.claims.length&&d.pendingKong?'可抢杠 · '+label(tile):'')
  for(const k of v.claims){
    const rob=k==='胡'&&d.pendingKong
    action(rob?'抢杠胡':k,rob?'hu long':({'过':'pass','碰':'pong','杠':'kong','胡':'hu'})[k],()=>online.act('claim',k))
  }
}
function onlineMotion(v,prev){
  const [op,seat,id]=v.event??[]
  const t=onlineTiles[id-1],isDraw=v.phase==='feeling',won=op==='hu'||op==='self'
  scene.sync(d,null,isDraw?null:t,t,prev?(won?420:300):0)
  status(op==='discard'?names[seat]+'打出'+label(t):op==='补牌'?'墙尾补牌':'')
  if(!prev)return
  if(isDraw){
    chime('draw',{seat})
    if(!seat&&!scene.reduced){
      $('reveal').hidden=false
      reveal??=createReveal($('reveal'))
      reveal.show(t.tile,1300)
      if(sound&&audioContext())tension=suspense(context,1.3)
    }
  }else if(won){
    for(const i of d.winners)if(!prev.d?.winners.includes(i))call(i,op)
  }else if(op==='discard'){
    call(seat,t.tile)
    wait(270).then(ok=>{if(ok)chime('drop',{seat})})
  }else if(op==='贴杠')chime('drop',{seat})
  else if(op){
    call(seat,op==='暗杠'?'concealed':op)
    chime(op==='pong'?'pong':'kong',{seat,duration:280})
  }
}
function renderOnline(v,prev){
  if(v.phase==='lobby')return renderLobby(v)
  const newHand=!prev||prev.phase==='lobby'||prev.round!==v.round
  if(newHand){
    clearHand()
    $('sheet').close()
    onlineTiles=Array.from({length:72},(_,i)=>({id:i+1}))
    scene.lobby(v.winds)
  }
  if(!prev||prev.phase==='lobby'||v.roles.some((r,i)=>roles[i]!==r)){
    roles=v.roles.slice()
    names=roles.map(id=>cast[id].name)
    scene.setPlayers(roles)
  }
  onlineOrder=v.order
  humans=v.humans
  m={players:allSeats,dealer:v.dealer,winds:v.winds,rounds:v.rounds,history:v.history,bots:v.bots,
    totals:v.history.at(-1)?.totals??[0,0,0,0],solo:false}
  // Acknowledging someone else's ready button must not restart local motion,
  // erase an exchange selection, or trigger a second payment.
  const same=!newHand&&prev.phase===v.phase
  if(same&&['anim','feeling','ranking','rolling','stacking','dealing','swapping','over'].includes(v.phase)&&
    JSON.stringify(prev.event)===JSON.stringify(v.event))return
  if(same&&v.phase==='exchange'&&v.can.includes('swap'))return
  if(same&&v.phase==='turn'&&prev.can.includes('discard')&&v.can.includes('discard'))return
  if(prev?.phase==='feeling'){
    releaseTouch()
    reveal?.hide();$('reveal').hidden=true
    tension?.stop();tension=null
  }
  if(!prev&&v.wall&&['roll','rolling'].includes(v.phase)){
    scene.wash(onlineTiles,null,v.winds,{bots:[]})
    scene.stack(v.wall,true)
  }
  const hadHand=d
  if(v.d){
    d=Object.assign(d??{},hydrate(v,onlineTiles))
    face=d.red
    if(!hadHand&&v.phase!=='dealing'){
      scene.rollPair(d.red,d.blue,d.dealer,m.winds)
      scene.dockPair()
      scene.sync(d,null,null,null,0)
    }
  }
  touched=selected=null
  $('choices').replaceChildren()
  phase(v.phase)
  status()
  const can=op=>v.can.includes(op)
  switch(v.phase){
    case 'seating':
      if(can('seat'))$('roll').textContent=prev?.phase==='ranking'?'同点，再掷一次':'掷骰定座'
      else{phase('waiting');status('等大家掷骰')}
      return
    case 'ranking':{
      const duration=scene.seatRoll(v.dice)
      chime('dice',{duration,count:v.dice.filter(Boolean).length})
      return
    }
    case 'washing':
      if(!same)scene.wash(onlineTiles,energy=>{
        if(!sound||!context||$('sheet').open||document.hidden)return
        washAudio??=createWashAudio(context)
        washAudio.impact(energy)
      },v.winds,{bots:v.bots.map(i=>(i+v.origin)%4),local:v.origin})
      confirmed=new Set(v.ready)
      for(const seat of confirmed)scene.ready((seat+v.origin)%4)
      $('washed').textContent=(can('ok')?'搓牌':'等待')+'　'+confirmed.size+' / 4'
      $('washOK').disabled=!can('ok')
      $('washOK').textContent=can('ok')?'OK':'已确认'
      status()
      return
    case 'stacking':
      releaseWashPointers()
      if(!prev)scene.wash(onlineTiles,null,v.winds,{bots:[]})
      scene.stack(v.wall)
      chime('stack')
      return
    case 'roll':
      silenceTiles()
      if(!can('roll'))phase('waiting')
      $('roll').textContent='掷骰开牌'
      status(names[v.dealer]+'坐庄')
      return
    case 'rolling':{
      const duration=scene.rollPair(...v.dice,v.dealer,v.winds)
      chime('dice',{duration,seat:v.dealer})
      status('红 '+v.dice[0]+'　蓝 '+v.dice[1]+'　·　第 '+(v.dice[1]+1)+' 墩')
      return
    }
    case 'dealing':{
      if(!prev)scene.rollPair(d.red,d.blue,d.dealer,m.winds)
      scene.dockPair()
      const duration=scene.deal(d)
      if(duration)chime('deal',{steps:d.dealSteps,duration,seat:d.wallStart})
      return
    }
    case 'exchange':{
      if(!can('swap')){
        phase('waiting');scene.sync(d,choice)
        status('等大家换牌',v.ready.length+' / 4')
        return
      }
      const offset=exchangeOffset(face)
      $('direction').textContent='红 '+face+' 点 · 给'+direction[offset]+' '+names[offset]
      updateChoice()
      return
    }
    case 'swapping':{
      const offset=exchangeOffset(face)
      const packets=allSeats.map(i=>(prev?.d?.hands[i]??[]).filter(id=>!v.d.hands[i].includes(id)).map(id=>onlineTiles[id-1]))
      scene.swap(d,packets,offset)
      chime('swap',{duration:1040})
      choice=[];cursor=-1
      wait(1060).then(ok=>{
        if(!ok||mode!=='swapping')return
        const received=v.received.map(id=>onlineTiles[id-1])
        scene.sync(d,received,null,null,126)
        status('换入 '+received.map(label).join('、'),'来自'+names[4-offset])
      })
      return
    }
    case 'turn':
      scene.sync(d,null,null,null,150)
      return onlineTurn(v)
    case 'claim':return onlineClaim(v)
    case 'anim':case 'feeling':return onlineMotion(v,prev)
    case 'over':
      $('sheet').close()
      scene.sync(d,null)
      if(v.round<v.rounds&&!can('next'))return status('等待朋友准备下一局')
      if(!prev)return scoreboard()
      shows.push(...v.shows)
      return finish()
  }
}
lobby()
if(webVersion){
  document.querySelector('[data-mode=online]').hidden=false
  if(location.hash.length>1)joinOnline(location.hash.slice(1))
  else if(location.hostname==='majiang.local')enterCode()
}

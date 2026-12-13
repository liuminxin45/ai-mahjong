import {randomInt} from 'node:crypto'
import {TILES} from '../../../src/engine/index.ts'
import {
  opening, checkExchange, exchange, discard, draw, score, win, winKind,
  canPong, canKong, kongOptions, pong, kong, finishKong, drawSupplement, visibleTiles
} from './deal.js'
import {newMatch, rollSeats, beginHand, finishHand} from './match.js'
import {responseWindow} from './responses.js'
import {botTurn, botClaim, botExchange} from './strategy.js'
import {createWash} from './wash.js'
import {deliveryTiming} from './delivery.js'
import {celebration} from './victory.js'

const seats=[0,1,2,3]
const id=t=>t?.id??null
const ids=tiles=>tiles.map(id)
const rotate=(a,offset)=>a.slice(offset).concat(a.slice(0,offset))
const isWin=p=>p.kind!=='及时雨'&&p.kind!=='转雨'

// Assign faces privately BEFORE anyone touches a tile. Positions, never a
// second shuffle, decide the wall. Old public back IDs have no meaning here.
function newTiles(random){
  const faces=TILES.flatMap(tile=>Array(4).fill(tile))
  return Array.from({length:72},(_,i)=>({id:i+1,tile:faces.splice(random(faces.length),1)[0]}))
}

// A single server table. Player indices never change when the seating dice
// reorder the table. The transport binds the index, not the action payload.
export function createGame({players,rounds=4,exchangeEnabled=true,change=()=>{},random=randomInt}){
  if(!Array.isArray(players)||players.length<1||players.length>4||
    ![...players].every(role=>seats.includes(role))||new Set(players).size!==players.length)
    throw Error('请为一到四位玩家选择不同角色')
  const humanCount=players.length
  const roles=players.concat(seats.filter(role=>!players.includes(role)))
  const m=newMatch({rounds,exchangeEnabled})
  const away=new Set()
  const isBot=seat=>m.players[seat]>=humanCount||away.has(m.players[seat])
  const die=()=>1+random(6)
  let phase='seating',ready=new Set(),dice=[],event=null
  let timer,physics,stopped=false,required=seats,rolls
  let d=null,wash,wall,packets,swap,claims,advice,shows=[]

  function stop(){
    stopped=true
    clearTimeout(timer)
    clearInterval(physics)
    wash=null
  }
  function enter(next,action=null,ms=0,advance=null){
    clearTimeout(timer)
    phase=next
    event=action
    if(advance)timer=setTimeout(advance,ms)
    change()
  }
  function seatFor(index){
    if(!Number.isInteger(index)||index<0||index>=humanCount)throw Error('玩家不在本桌')
    return m.players.indexOf(index)
  }
  function resetRolls(){
    rolls=seats.map(i=>required.includes(i)&&isBot(i)?die():null)
    ready=new Set(seats.filter(i=>!required.includes(i)||rolls[i]))
    dice=rolls.slice()
  }
  function checkRolls(){
    if(ready.size<4)return enter('seating')
    // Preserve the pre-roll order until everyone has seen the result.
    enter('ranking',null,900+2500,()=>{
      required=rollSeats(m,rolls)
      if(!required.length)return startWash()
      resetRolls()
      checkRolls()
    })
  }
  function startWash(){
    d=null;dice=[];shows=[];packets=null;swap=null;wall=null
    ready=new Set()
    const bots=seats.filter(isBot)
    wash=createWash(newTiles(random),null,Date.now(),{bots})
    physics=setInterval(()=>wash.tick(Date.now()),50)
    enter('washing',null,2800,bots.length?()=>{
      for(const bot of bots.filter(isBot)){ready.add(bot);wash.ready(bot)}
      checkWash()
    }:null)
  }
  function checkWash(){
    if(ready.size<4)return change()
    clearInterval(physics)
    const now=Date.now()
    wash.tick(now)
    const result=wash.stack(now)
    wall=result.wall
    wash=null
    ready.clear()
    enter('stacking',null,result.duration,askDealer)
  }
  function askDealer(){
    enter('roll',null,900,isBot(m.dealer)?openWall:null)
  }
  function openWall(){
    dice=[die(),die()]
    enter('rolling',['roll',m.dealer],2230,()=>{
      d=beginHand(m,opening(undefined,{dealer:m.dealer,exchangeEnabled,red:dice[0],blue:dice[1],physicalWall:wall}))
      const {start,interval,flight,settle}=deliveryTiming
      enter('dealing',null,start+(d.dealSteps.length-1)*interval+flight+60+settle,()=>{
        if(!exchangeEnabled)return turn()
        packets=seats.map(seat=>isBot(seat)?botExchange(d.hands[seat]):null)
        ready=new Set(seats.filter(isBot))
        enter('exchange')
      })
    })
  }
  function exchangeFor(seat,selection){
    if(!Array.isArray(selection)||selection.length!==3)throw Error('请选择三张牌')
    packets[seat]=checkExchange(d.hands[seat],selection.map(i=>d.hands[seat].find(t=>t.id===i)))
    ready.add(seat)
    if(ready.size<4)return change()
    swap=exchange(d,d.red,packets)
    ready.clear()
    enter('swapping',null,2200,turn)
  }
  function turn(){
    const seat=d.turn
    advice=botTurn(d,seat)
    enter('turn',null,800,isBot(seat)?()=>{
      if(advice.kind==='胡')return settle([seat])
      if(advice.kind==='杠')return declare(seat,advice.option)
      play(advice.tile)
    }:null)
  }
  function next(supplement=false){
    const tile=supplement?drawSupplement(d):draw(d)
    if(!tile){
      finishHand(m,d)
      ready=new Set(seats.filter(isBot))
      return enter('over')
    }
    enter('feeling',[supplement?'补牌':'draw',d.turn,tile.id],1450,turn)
  }
  function play(tile){
    discard(d,tile)
    enter('anim',['discard',d.turn,tile.id],350,()=>respond(tile))
  }
  function respond(tile,rob=false){
    const onlyWin=rob||!d.wall.length
    const window=responseWindow({from:d.turn,winners:d.winners,onlyWin})
    const legal=(seat,kind)=>kind==='胡'?!!score(d,tile,seat):
      !onlyWin&&(kind==='碰'?canPong(d,tile,seat):kind==='杠'&&canKong(d,tile,seat))
    const options=new Map()
    for(const seat of window.seats){
      const choices=window.actions.filter(kind=>kind==='过'||legal(seat,kind))
      if(choices.length===1)window.submit(seat,'过')
      else if(isBot(seat))window.submit(seat,botClaim(d,seat,tile))
      else options.set(seat,choices)
    }
    function resolve(){
      const result=window.resolve(legal)
      if(!result)return change()
      claims=null
      if(result.wins.length)return settle(result.wins,tile)
      if(result.meld){
        const {kind,seat}=result.meld
        if(kind==='杠')return declare(seat,{kind:'明杠',tile})
        pong(d,seat)
        return enter('anim',['pong',seat,tile.id],310,turn)
      }
      if(rob){
        finishKong(d)
        return enter('anim',['贴杠',d.turn,tile.id],300,()=>next(true))
      }
      next()
    }
    if(!options.size)return resolve()
    claims={options,submit(seat,kind){
      if(!options.get(seat)?.includes(kind)||!window.submit(seat,kind))throw Error('当前不能这样应牌')
      options.delete(seat)
      resolve()
    }}
    enter('claim')
  }
  function declare(seat,option){
    const cursor=d.transfers.length
    kong(d,seat,option)
    if(d.transfers.length>cursor)queue(d.transfers.slice(cursor))
    const name=option.kind==='暗杠'?'暗杠':'kong'
    enter('anim',[name,seat,option.tile.id],620,()=>{
      if(d.pendingKong)return respond(option.tile,true)
      next(true)
    })
  }
  // Hold the entire private ledger, including the type of win, until over.
  function queue(payments,event=null){
    for(const seat of new Set(payments.map(p=>p.to))){
      const group=payments.filter(p=>p.to===seat)
      const price=group.find(isWin)?.points??0
      shows.push({seat,event,payments:group,price})
      event=null
    }
  }
  function settle(winners,tile=null){
    const cursor=d.transfers.length
    for(const seat of winners)win(d,seat,tile)
    const payments=d.transfers.slice(cursor)
    const effect=celebration(d,winners,tile,payments)
    if(['海底炮','海底捞','杠上炮'].includes(effect.name)){
      for(const p of payments)if(isWin(p))p.special=effect.name
    }
    queue(payments,effect)
    enter('anim',[tile?'hu':'self',winners[0],d.winTiles[winners[0]].id],980,()=>next())
  }

  function choices(seat){
    const can=[],kongs=[],actions=claims?.options.get(seat)??[]
    if(!ready.has(seat)){
      if(phase==='seating')can.push('seat')
      if(phase==='washing')can.push('rub','release','ok')
      if(phase==='exchange')can.push('swap')
      if(phase==='over'&&m.history.length<rounds)can.push('next')
    }
    if(phase==='roll'&&seat===m.dealer)can.push('roll')
    if(phase==='turn'&&seat===d.turn){
      can.push('discard')
      if(score(d,null,seat))can.push('win')
      for(const option of kongOptions(d,seat))kongs.push(option.tile.id)
      if(kongs.length)can.push('kong')
    }
    if(actions.length)can.push('claim')
    return {
      can,kongs,claims:actions.slice(),
      winKind:can.includes('win')?winKind(d,seat):null,
      suggested:can.includes('discard')?id(advice.tile):null
    }
  }
  function act(index,action){
    if(stopped)throw Error('牌桌已关闭')
    const seat=seatFor(index)
    if(away.has(index))throw Error('请先回到牌桌')
    if(!Array.isArray(action)||!action.length||action.length>2)throw Error('操作格式不正确')
    const [op,arg]=action
    if(!choices(seat).can.includes(op))throw Error('当前不能执行该操作')
    return perform(seat,op,arg)
  }
  function perform(seat,op,arg){
    switch(op){
      case 'seat':
        rolls[seat]=dice[seat]=die()
        ready.add(seat)
        return checkRolls()
      case 'rub':
        if(!Array.isArray(arg)||arg.length!==3||!Number.isFinite(arg[0])||!Number.isFinite(arg[1])||
          ![0,1].includes(arg[2]))throw Error('搓牌坐标或触点错误')
        return wash.rub(...arg,seat)
      case 'release':
        if(![0,1].includes(arg))throw Error('触点错误')
        return wash.release(arg,seat)
      case 'ok':
        wash.ready(seat)
        ready.add(seat)
        return checkWash()
      case 'roll':return openWall()
      case 'swap':return exchangeFor(seat,arg)
      case 'discard':{
        const tile=d.hands[seat].find(t=>t.id===arg)
        if(!tile)throw Error('请选择自己手里的牌')
        return play(tile)
      }
      case 'claim':return claims.submit(seat,arg)
      case 'win':return settle([seat])
      case 'kong':{
        const option=kongOptions(d,seat).find(o=>o.tile.id===arg)
        if(!option)throw Error('当前不能杠该牌')
        return declare(seat,option)
      }
      case 'next':
        ready.add(seat)
        if(ready.size===4)return startWash()
        change()
    }
  }
  // The room decides when a connection has been absent long enough. Changing
  // controller never changes seat identity, restarts a hand or reopens a vote.
  function setAway(index,absent){
    const seat=seatFor(index)
    if(stopped||away.has(index)===absent)return
    if(absent)away.add(index)
    else away.delete(index)
    // Cancel a delayed computer action when the owner returns in time.
    if(phase==='turn'&&seat===d.turn)return turn()
    if(phase==='roll'&&seat===m.dealer)return askDealer()
    if(absent){
      const {can}=choices(seat)
      if(can.includes('claim')){
        const tile=d.pendingKong?.tile??d.rivers[d.turn].at(-1)
        return claims.submit(seat,botClaim(d,seat,tile))
      }
      if(can.includes('swap'))return exchangeFor(seat,ids(botExchange(d.hands[seat])))
      for(const op of ['seat','ok','next'])if(can.includes(op))return perform(seat,op)
    }
    change()
  }
  function view(index){
    const origin=seatFor(index)
    const rel=s=>s==null?null:(s-origin+4)%4
    const local=a=>rotate(a,origin)
    const order=local(m.players)
    const payment=p=>({...p,from:rel(p.from),to:rel(p.to),items:p.items.slice()})
    const history=m.history.map(h=>({
      dealer:rel(h.dealer),nextDealer:rel(h.nextDealer),winners:h.winners.map(rel),
      points:local(h.points),totals:local(h.totals),transfers:h.transfers.map(payment)
    }))
    const snapshot={
      phase,origin,order,humans:humanCount,roles:order.map(i=>roles[i]),winds:local(m.winds),
      dealer:rel(m.dealer),round:history.length+Number(phase!=='over'),rounds,history,
      ready:[...ready].map(rel),bots:seats.filter(isBot).map(rel),...choices(origin),
      event:event?[event[0],rel(event[1]),...event.slice(2)]:null,
      dice:['seating','ranking'].includes(phase)?local(dice):dice.slice(),d:null
    }
    if(!d){
      if(wall)snapshot.wall=ids(rotate(wall,origin*18))
      return snapshot
    }
    const shown=visibleTiles(d,origin)
    const hand=(tiles,i)=>{
      if(i===0&&!d.winners.includes(origin))return ids(tiles)
      // Never expose the face-sorted positions of concealed tiles.
      const ordered=ids(tiles).sort((a,b)=>a-b)
      if(tiles.includes(d.drawn))ordered.push(...ordered.splice(ordered.indexOf(d.drawn.id),1))
      return ordered
    }
    snapshot.d={
      hands:local(d.hands).map(hand),rivers:local(d.rivers).map(ids),wall:ids(d.wall),
      meldsBySeat:local(d.meldsBySeat).map(groups=>groups.map(group=>({
        kind:group.kind,from:rel(group.from),tiles:ids(group)
      }))),
      faces:Object.fromEntries([...shown].map(t=>[t.id,t.tile])),
      drawn:id(d.drawn),turn:rel(d.turn),dealer:rel(d.dealer),
      supplement:d.turn===origin?id(d.supplement):null,
      winners:d.winners.map(rel),winTiles:local(d.winTiles).map(id),
      exchangePending:d.exchangePending,pendingKong:d.pendingKong?{tile:id(d.pendingKong.tile)}:null,
      wallStart:rel(d.wallStart),breakAt:d.breakAt,red:d.red,blue:d.blue
    }
    if(phase==='dealing'){
      snapshot.d.physicalWall=ids(rotate(wall,origin*18))
      snapshot.d.dealSteps=d.dealSteps.map(({seat,tiles})=>({seat:rel(seat),tiles:ids(tiles)}))
    }
    if(phase==='swapping'){
      snapshot.sent=ids(swap.sent[origin])
      snapshot.received=ids(swap.received[origin])
    }
    if(phase==='over')snapshot.shows=shows.map(s=>({
      seat:rel(s.seat),event:s.event?{...s.event}:null,price:s.price,payments:s.payments.map(payment)
    }))
    return snapshot
  }
  resetRolls()
  return {view,act,setAway,stop,positions:()=>wash?.positions()??null}
}

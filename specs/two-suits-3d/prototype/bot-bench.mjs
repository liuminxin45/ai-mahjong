// node --import tsx specs/two-suits-3d/prototype/bot-bench.mjs [layouts] [reference-module] [--exchange] [--start=0]
// See bots.md for the fixed reference and paired comparison protocol.
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import * as candidate from './strategy.js'
import { opening, exchange, exchangeSuits, botDiscard, canKong, canPong, discard, draw, drawSupplement,
  finishKong, kong, pong, score, win } from './deal.js'
import { responseWindow } from './responses.js'

const baseline = {
  botTurn(d,seat){
    return score(d,null,seat)?{kind:'胡'}:{kind:'打',tile:botDiscard(d.hands[seat])}
  },
  botClaim(d,seat,tile){
    if(score(d,tile,seat))return '胡'
    if(canKong(d,tile,seat))return '杠'
    return canPong(d,tile,seat)?'碰':'过'
  }
}

function seeded(seed){
  return ()=> (seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32
}

function play(initial,players,timings,useNewExchange=false){
  const d=structuredClone(initial)
  const dealtIn=new Set()
  function decide(method,seat,tile){
    const t=performance.now()
    const result=players[seat][method](d,seat,tile)
    if(players[seat]===candidate)timings[method].push(performance.now()-t)
    return result
  }
  if(d.exchangePending){
    // The old local packet follows autoSelect too. The other three packets
    // come from deal.js itself. A probe preserves the original hand references.
    const first=exchangeSuits(d.hands[0]).map(suit=>d.hands[0].filter(t=>t.tile[1]===suit))
      .sort((a,b)=>a.length-b.length)[0].slice(0,3)
    const {sent}=exchange({...d},d.red,first)
    if(useNewExchange){
      const seat=players.indexOf(candidate)
      const t=performance.now()
      sent[seat]=candidate.botExchange(d.hands[seat])
      timings.botExchange.push(performance.now()-t)
    }
    exchange(d,d.red,sent)
  }
  for(let turn=0;turn<80;turn++){
    const seat=d.turn
    const move=decide('botTurn',seat)
    if(move.kind==='胡'){
      win(d,seat)
    }else{
      if(move.kind==='杠'){
        kong(d,seat,move.option)
        if(!d.pendingKong){drawSupplement(d);continue}
      }else{
        assert.equal(move.kind,'打')
        discard(d,move.tile)
      }
      const tile=d.pendingKong?.tile??move.tile
      const w=responseWindow({from:seat,winners:d.winners,onlyWin:!!d.pendingKong||!d.wall.length})
      for(const s of w.seats)assert.ok(w.submit(s,decide('botClaim',s,tile)))
      const {wins,meld}=w.resolve((s,k)=>{
        const legal=k==='胡'?score(d,tile,s):k==='杠'?canKong(d,tile,s):canPong(d,tile,s)
        assert.ok(legal,'非法应牌')
        return true
      })
      if(wins.length){
        dealtIn.add(seat)
        for(const s of wins)win(d,s,tile)
      }else if(d.pendingKong){
        finishKong(d);drawSupplement(d);continue
      }else if(meld){
        if(meld.kind==='碰')pong(d,meld.seat)
        else{kong(d,meld.seat,{kind:'明杠',tile});drawSupplement(d)}
        continue
      }
    }
    if(!draw(d)){
      assert.equal(d.points.reduce((a,b)=>a+b),0)
      return {points:d.points,winners:d.winners,dealtIn}
    }
  }
  throw Error('牌局未按规则收束')
}

function measures(){
  const result={net:0,wins:0,dealIns:0}
  return {
    add(hand,seat){
      result.net+=hand.points[seat]
      result.wins+=Number(hand.winners.includes(seat))
      result.dealIns+=Number(hand.dealtIn.has(seat))
    },
    summary(n){
      return {...result,meanPoints:result.net/n,winRate:result.wins/n,dealInRate:result.dealIns/n}
    }
  }
}

const args=process.argv.slice(2).filter(s=>!s.startsWith('--'))
const exchangeEnabled=process.argv.includes('--exchange')
const start=Number(process.argv.find(s=>s.startsWith('--start='))?.slice(8)??0)
assert.ok(Number.isInteger(start)&&start>=0)
const layouts=Number(args[0]??24)
assert.ok(Number.isInteger(layouts)&&layouts>0)
const reference=args[1]?await import(pathToFileURL(args[1]).href):baseline
const control=measures(),trial=measures(),swapped=measures()
const timings={botTurn:[],botClaim:[],botExchange:[]}
for(let i=start;i<start+layouts;i++){
  const random=seeded(0x721d+i)
  const initial=opening(random,{red:i%6+1,blue:Math.floor(i/6)%6+1,dealer:i%4,exchangeEnabled})
  const opponents=Array(4).fill(reference)
  const base=play(initial,opponents,timings)
  for(let seat=0;seat<4;seat++){
    const players=opponents.slice()
    players[seat]=candidate
    control.add(base,seat)
    trial.add(play(initial,players,timings),seat)
    if(exchangeEnabled)swapped.add(play(initial,players,timings,true),seat)
  }
}
for(const [key,times] of Object.entries(timings)){
  if(!times.length){delete timings[key];continue}
  times.sort((a,b)=>a-b)
  timings[key]={n:times.length,p50:times[Math.floor(times.length*.5)],p95:times[Math.floor(times.length*.95)],max:times.at(-1)}
}
const n=layouts*4
console.log(JSON.stringify({start,layouts,n,exchangeEnabled,baseline:args[1]??'botDiscard',control:control.summary(n),
  trial:trial.summary(n),swapped:exchangeEnabled?swapped.summary(n):undefined,milliseconds:timings},null,2))

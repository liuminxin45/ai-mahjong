import { TILES, countsOf, tileIndex } from '../../../src/engine/index.ts'
import { scoreCounts } from '../../../src/decision/score.ts'
import { kongOptions, score } from './deal.js'

// For one suit, a state records two ranks owed by unfinished sequences,
// the number of sets already started and whether the pair is taken.
// Reserving future ranks here avoids enumerating thousands of complete hands.
const state = (now,next,sets,pair) => ((now*5+next)*5+sets)*2+pair
const moves = Array.from({length:state(4,4,4,1)+1},()=>[])
for(let now=0;now<=4;now++)for(let next=0;next<=now;next++){
  for(let sets=now;sets<=4;sets++)for(let pair=0;pair<=1;pair++){
    const choices=moves[state(now,next,sets,pair)]
    for(let eye=0;eye<=1-pair;eye++)for(let triple=0;triple<=1;triple++){
      for(let seq=0;seq+triple+sets<=4;seq++){
        const use=now+2*eye+3*triple+seq
        if(use>4)break
        choices.push({use,to:state(next+seq,seq,sets+seq+triple,pair+eye)})
      }
    }
  }
}

// Minimum missing copies for each (sets, pair) target. On tied paths keep
// the union of missing ranks: drawing any of them saves exactly one step.
function suitPlans(c,left,start){
  let cost=new Uint8Array(moves.length).fill(15),mask=new Uint32Array(moves.length)
  let nextCost=cost.slice(),nextMask=mask.slice()
  cost[0]=0
  for(let i=start;i<start+9;i++){
    nextCost.fill(15)
    for(let j=0;j<moves.length;j++){
      if(cost[j]===15)continue
      for(const {use,to} of moves[j]){
        const missing=Math.max(0,use-c[i])
        if(missing>left[i])continue
        const need=cost[j]+missing
        const ranks=mask[j]|(missing?1<<i:0)
        if(need<nextCost[to]){
          nextCost[to]=need
          nextMask[to]=ranks
        }else if(need===nextCost[to])nextMask[to]|=ranks
      }
    }
    ;[cost,nextCost]=[nextCost,cost]
    ;[mask,nextMask]=[nextMask,mask]
  }
  // Only states without pending sequences are complete at the suit boundary.
  return {cost:cost.slice(0,10),mask:mask.slice(0,10)}
}

function planner(left){
  // A decision may compare many discards of the same suit. The other suit
  // is unchanged. Never reuse a cache across different public observations.
  const cache=[new Map(),new Map()]
  function suit(c,start){
    let key=0
    for(let i=start;i<start+9;i++)key=key*5+c[i]
    const plans=cache[start/9]
    if(!plans.has(key))plans.set(key,suitPlans(c,left,start))
    return plans.get(key)
  }
  return (c,fixed)=>{
    const a=suit(c,0),b=suit(c,9)
    let need=15,mask=0
    function consider(n,ranks){
      if(n>=15)return
      if(n<need){need=n;mask=ranks}
      else if(n===need)mask|=ranks
    }
    const last=(4-fixed)*2+1
    for(let i=0;i<=last;i++){
      consider(a.cost[i]+b.cost[last-i],a.mask[i]|b.mask[last-i])
    }
    if(!fixed){
      // Seven pairs may use a quad twice. Fill singletons before empty pairs.
      let pairs=0,singles=0,empty=0,one=0,two=0
      for(let i=0;i<c.length;i++){
        pairs+=c[i]>>1
        const odd=c[i]%2
        if(odd&&left[i]){singles++;one|=1<<i}
        if(left[i]-odd>=2){empty+=Math.floor((left[i]-odd)/2);two|=1<<i}
      }
      const short=7-pairs
      if(singles>=short)consider(short,short?one:0)
      else if(singles+empty>=short)consider(2*short-singles,one|two)
    }
    let outs=0
    for(let i=0;i<c.length;i++)if(mask&(1<<i))outs+=left[i]
    return {steps:need-1,mask,outs}
  }
}

function perspective(d,seat){
  const hand=d.hands[seat],own=d.meldsBySeat[seat]
  const visible=new Set([...hand,...d.rivers.flat(),...d.winTiles.filter(Boolean)])
  if(d.pendingKong)visible.add(d.pendingKong.tile)
  const known=countsOf([...visible].map(t=>t.tile))
  for(const meld of d.meldsBySeat.flat()){
    // Even a concealed kong exposes the two middle faces.
    known[tileIndex(meld[1].tile)]+=meld.length
  }
  const left=known.map(n=>4-n)
  const opponents=[0,1,2,3].filter(s=>s!==seat&&!d.winners.includes(s))
  const wall=d.wall.length,late=wall<=opponents.length+1
  const risk=TILES.map((tile,i)=>{
    // Which pairs, triplets and sequences could still be completed with this discard?
    let paths=0
    for(let x=i-2;x<=i;x++){
      if(x<0||x%9>6||x+2>=left.length)continue
      const a=x===i?x+1:x,b=x+2===i?x+1:x+2
      paths+=Math.min(left[a],left[b])
    }
    const exposure=.18*left[i]+.12*paths
    let danger=0
    for(const other of opponents){
      const groups=d.meldsBySeat[other]
      const flush=groups.length>=2&&groups.every(m=>m[1].tile[1]===tile[1])
      const repeat=d.rivers[other].some(t=>t.tile===tile)
      // Repeats are not safe by rule. Only someone still playing can claim.
      danger+=exposure*(1+groups.length*.24+(flush?1.6:0))*(repeat?.4:1)
    }
    return danger/Math.max(1,opponents.length)
  })
  return {hand,own,left,plan:planner(left),risk,wall,late,players:opponents.length,
    unknown:left.reduce((a,b)=>a+b,0)}
}

function potential(c,groups){
  let pairs=0,p=0,s=0
  for(let i=0;i<c.length;i++){
    if(i<9)p+=c[i]
    else s+=c[i]
    pairs+=c[i]>>1
  }
  for(const group of groups){
    if(group[1].tile[1]==='p')p=Infinity
    else s=Infinity
  }
  return Math.max(0,3-Math.min(p,s))*1.5+(groups.length?0:Math.max(0,pairs-3)*1.6)
}

function evaluate(view,tiles,groups){
  const c=countsOf(tiles.map(t=>t.tile))
  const {steps,outs,mask}=view.plan(c,groups.length)
  let premium=0,units=0
  if(steps===0){
    const fixed=groups.map(g=>({kind:g.length===4?'quad':'triplet',tile:g[1].tile}))
    for(let i=0;i<c.length;i++)if(mask&(1<<i)){
      c[i]++
      const result=scoreCounts(c,fixed)
      c[i]--
      if(!result)continue
      // This table doubles per fan without the training engine's score cap.
      units+=view.left[i]*2**result.fan
      if(result.fan>=2)premium+=view.left[i]
    }
  }
  // Expected value per unseen draw, not a claim about the actual wall.
  const points=5*units/Math.max(1,view.unknown)
  const draws=Math.floor(view.wall/(view.players+1))
  const ready=outs*1.35+points*(1+2*view.players)*Math.min(2,draws+.5)
  const progress=steps===0?ready:outs*.43+(view.late?0:potential(c,groups))
  return {steps,outs,premium,points,value:progress-steps*34}
}

function discardChoice(view,hand,groups){
  let best
  const seen=new Set()
  for(const tile of hand){
    if(seen.has(tile.tile))continue
    seen.add(tile.tile)
    const line=evaluate(view,hand.filter(t=>t!==tile),groups)
    // With no wall and no further claims, a discard can only lose points.
    const penalty=view.late?(line.steps?15:5):view.wall<=9?2.5:.75
    const danger=view.risk[tileIndex(tile.tile)]
    const value=view.wall?line.value-danger*penalty:-danger
    if(!best||value>best.value)best={...line,tile,value}
  }
  return best
}

function kongLine(view,option){
  const {tile,kind}=option
  const added=kind==='贴杠'
  const same=view.hand.filter(t=>t.tile===tile.tile)
  const hand=view.hand.filter(t=>t.tile!==tile.tile)
  const groups=added?view.own.map(m=>m[0].tile===tile.tile?[...m,tile]:m)
    :[...view.own,kind==='明杠'?[...same,tile]:same]
  const line=evaluate(view,hand,groups)
  const danger=added?view.risk[tileIndex(tile.tile)]:0
  // A supplementary draw is immediate. A ready hand already includes the
  // value of a normal draw, so only credit the extra fan for winning here.
  const supplement=line.steps?18*line.outs/Math.max(1,view.unknown):line.points*2*view.players
  const rain=option.timely?5*view.players:0
  const robCost=danger*((view.late?8:3)+rain*.5)
  return {...line,value:line.value+2+supplement+rain-robCost}
}

export function botTurn(d,seat) {
  if (score(d,null,seat)) return {kind:'胡'}
  const view = perspective(d,seat)
  const best = discardChoice(view,view.hand,view.own)
  let action = {kind:'打',tile:best.tile}, value = best.value
  for (const option of kongOptions(d,seat)) {
    const line = kongLine(view,option)
    if (line.steps > best.steps || (view.late && line.steps)) continue
    if (line.value > value) {
      action = {kind:'杠',option}
      value = line.value
    }
  }
  return action
}

export function botClaim(d,seat,tile) {
  if (!tile || seat === d.turn || d.winners.length >= 3 || d.winners.includes(seat) ||
      d.winners.includes(d.turn) || d.exchangePending || d.needsSupplement) return '过'
  if (d.pendingKong && tile !== d.pendingKong.tile) return '过'
  if (!d.pendingKong && tile !== d.rivers[d.turn].at(-1)) return '过'
  const won = score(d,tile,seat)
  if (d.pendingKong || tile === d.robbedTile) return won ? '胡' : '过'
  if (won) {
    // Only decline a plain discard win early, with a live alternative already
    // worth at least four times as much. Never pass a rob, self-draw or last tile.
    const opening = d.turn === d.dealer && d.rivers[d.turn].length === 1
    if (opening || won.fan || d.wall.length < 12 || d.winners.length >= 2) return '胡'
    const exposed = d.meldsBySeat.some((groups,i)=>i!==seat&&!d.winners.includes(i)&&groups.length>=2)
    if (exposed) return '胡'
    const view = perspective(d,seat)
    const line = evaluate(view,view.hand,view.own)
    const draws = Math.floor(view.wall/(view.players+1))
    const upside = line.points*2*view.players*draws
    return line.premium>=2 && upside>=2*won.points ? '过' : '胡'
  }
  const same = d.hands[seat].filter(t=>t.tile === tile.tile)
  if (same.length < 2 || !d.wall.length || d.winTiles.includes(tile)) return '过'
  const view = perspective(d,seat)
  const stay = evaluate(view,view.hand,view.own)
  let action = '过', value = stay.value
  if (same.length === 3) {
    const line = kongLine(view,{kind:'明杠',tile})
    if (line.steps <= stay.steps && !(view.late && line.steps) && line.value > value) {
      action = '杠'
      value = line.value
    }
  }
  const pair = same.slice(0,2)
  const after = discardChoice(view,view.hand.filter(t=>!pair.includes(t)),[...view.own,[...pair,tile]])
  if (view.late && after.steps) return action
  return after.steps <= stay.steps && after.value > value + 1 ? '碰' : action
}

// Consider each distinct same-suit triple. All sent copies stay unavailable
// for the incoming packet. No opponent's choice or hand is needed.
export function botExchange(hand){
  const c=countsOf(hand.map(t=>t.tile))
  const plan=planner(c.map(n=>4-n))
  const ordered=hand.slice().sort((a,b)=>tileIndex(a.tile)-tileIndex(b.tile))
  let best,highest=-Infinity
  for(let i=0;i<ordered.length-2;i++){
    if(i&&ordered[i-1].tile===ordered[i].tile)continue
    // The incoming packet is also single-suited. Clearing a suit now can
    // preserve a flush even if it costs one step in the incomplete hand.
    const remain=ordered.filter(t=>t.tile[1]===ordered[i].tile[1]).length-3
    const flushBonus=[56,30,12,4][remain]??0
    for(let j=i+1;j<ordered.length-1;j++){
      if(j>i+1&&ordered[j-1].tile===ordered[j].tile)continue
      for(let k=j+1;k<ordered.length;k++){
        if(ordered[k].tile[1]!==ordered[i].tile[1])break
        if(k>j+1&&ordered[k-1].tile===ordered[k].tile)continue
        const group=[ordered[i],ordered[j],ordered[k]]
        const indices=group.map(t=>tileIndex(t.tile))
        for(const n of indices)c[n]--
        const {steps,outs}=plan(c,0)
        const [a,b,z]=indices
        const gift=a===z||b===a+1&&z===b+1?4:a===b||b===z?2:0
        const value=outs*.45-steps*24+potential(c,[])+flushBonus-2*gift
        if(value>highest){best=group;highest=value}
        for(const n of indices)c[n]++
      }
    }
  }
  return best
}

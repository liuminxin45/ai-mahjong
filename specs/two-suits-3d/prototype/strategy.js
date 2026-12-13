import { TILES, countsOf, shanten, tileIndex } from '../../../src/engine/index.ts'
import { scoreCounts } from '../../../src/decision/score.ts'
import { kongOptions, score } from './deal.js'

// All copies known to this seat remain known after a hypothetical discard or meld.
// The rest may be in other hands, so these counts never predict the actual wall.
function perspective(d, seat) {
  const hand = d.hands[seat]
  const own = d.meldsBySeat[seat]
  const publicTiles = new Set([...hand, ...d.rivers.flat(), ...d.winTiles.filter(Boolean)])
  if (d.pendingKong) publicTiles.add(d.pendingKong.tile)
  const known = countsOf([...publicTiles].map(t => t.tile))
  for (const meld of d.meldsBySeat.flat()) {
    // An exposed middle face also identifies all four copies of a concealed kong.
    known[tileIndex(meld[1].tile)] += meld.length
  }
  const unseen = known.map(n => 4-n)
  const opponents = [0,1,2,3].filter(i => i !== seat && !d.winners.includes(i))
  const wall = d.wall.length
  const late = wall <= opponents.length + 1
  const risk = TILES.map((tile,i) => {
    const rank = i%9
    const adjacent = (rank ? unseen[i-1] : 0) + (rank < 8 ? unseen[i+1] : 0)
    const exposure = .3 + unseen[i]*.16 + adjacent*.08
    let danger = 0
    for (const other of opponents) {
      const groups = d.meldsBySeat[other]
      const sameSuit = groups.length >= 2 && groups.every(m => m[1].tile[1] === tile[1])
      const repeats = d.rivers[other].some(t => t.tile === tile)
      // A repeat is a weaker signal, never a guarantee that a discard is safe.
      danger += exposure * (1 + groups.length*.23 + (sameSuit ? 1.6 : 0)) * (repeats ? .42 : 1)
    }
    return danger / Math.max(1,opponents.length)
  })
  return {hand, own, unseen, risk, wall, late}
}

// Estimate useful copies for unfinished shapes from pairs and nearby ranks.
// Once ready, count exact legal completions and their fan, including seven pairs.
function evaluate(view, tiles, groups) {
  const c = countsOf(tiles.map(t => t.tile))
  const fixed = groups.map(m => ({kind:m.length === 4 ? 'quad' : 'triplet',tile:m[0].tile}))
  const distance = shanten(c, fixed.length)
  let outs = 0, fanSum = 0, premium = 0
  const pairs = fixed.length ? 0 : c.reduce((n,x) => n + Math.floor(x/2),0)
  for (let i=0; i<c.length; i++) {
    const left = view.unseen[i]
    if (left <= 0) continue
    if (distance === 0) {
      c[i]++
      const win = scoreCounts(c,fixed)
      c[i]--
      if (win) {
        outs += left
        fanSum += win.fan*left
        if (win.fan >= 2) premium += left
      }
    } else {
      const near = k => i%9+k >= 0 && i%9+k <= 8 && c[i+k] > 0
      const run = (near(-1) && near(1)) || (near(-2) && near(-1)) || (near(1) && near(2))
      const pair = c[i] === 2 || (pairs >= 4 && c[i] === 1)
      outs += left * (run || pair ? 1 : c[i] === 1 || near(-1) || near(1) ? .35 : 0)
    }
  }
  const suitSize = suit => tiles.filter(t=>t.tile[1] === suit).length
  const minority = Math.min(...['p','s'].map(suit =>
    fixed.some(m=>m.tile[1] === suit) ? Infinity : suitSize(suit)))
  const shape = Math.max(0,3-minority)*1.9 + Math.max(0,pairs-3)*1.6
  const ready = distance === 0 && outs > 0
  // A dead wait should not beat a one-away hand with usable improvements.
  const steps = distance === 0 && !ready ? 1 : distance
  const progress = ready ? outs*1.5 + 3*fanSum/outs : outs*.28 + (view.late ? 0 : shape)
  return {steps, outs, premium, value:progress-steps*36}
}

function discardChoice(view, hand, groups) {
  let best
  const seen = new Set()
  for (const tile of hand) {
    if (seen.has(tile.tile)) continue
    seen.add(tile.tile)
    const line = evaluate(view, hand.filter(t=>t!==tile), groups)
    const risk = view.risk[tileIndex(tile.tile)]
    // Near the end there may be no more natural draws for this player.
    const penalty = view.late ? (line.steps ? 14 : 4) : view.wall <= 9 ? 2.5 : .7
    const value = line.value - risk*penalty
    if (!best || value > best.value) best = {...line,tile,value}
  }
  return best
}

function kongLine(view, option) {
  const {tile,kind} = option
  const added = kind === '贴杠'
  const same = view.hand.filter(t=>t.tile===tile.tile)
  const hand = view.hand.filter(t=>t.tile!==tile.tile)
  const groups = added
    ? view.own.map(m=>m[0].tile===tile.tile ? [...m,tile] : m)
    : [...view.own,kind === '明杠' ? [...same,tile] : same]
  const line = evaluate(view,hand,groups)
  const risk = added ? view.risk[tileIndex(tile.tile)] * (view.late ? 7 : 2) : 0
  const bonus = option.timely ? 5 : 2
  return {...line, value:line.value + bonus - risk}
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
    const view = perspective(d,seat)
    return evaluate(view,view.hand,view.own).premium >= 2 ? '过' : '胡'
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

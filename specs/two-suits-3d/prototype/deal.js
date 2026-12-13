import { TILES, parseHand, countsOf, shanten, tileName, tileIndex } from '../../../src/engine/index.ts'
import { scoreHand } from '../../../src/decision/score.ts'

export { tileName }
const byTile = (a,b) => tileIndex(a.tile) - tileIndex(b.tile)
const BASE = 5
const seats = [0,1,2,3]

function table(hands, rivers, wall, {dealer, exchangeEnabled, drawn, drawCounts}) {
  const all = [...hands.flat(), ...rivers.flat(), ...wall]
  if (all.length !== 72 || new Set(all.map(t => t.id)).size !== 72 ||
      countsOf(all.map(t => t.tile)).some(n => n !== 4)) throw Error('牌数不符')
  const meldsBySeat = seats.map(() => [])
  return {
    hands, rivers, wall, meldsBySeat, melds: meldsBySeat[0], dealer, turn: dealer, drawn, drawCounts,
    pendingKong: null, needsSupplement: false, supplement: null, robbedTile: null,
    exchangeEnabled, exchangePending: exchangeEnabled,
    winners: [], points: [0,0,0,0], winTiles: [null,null,null,null], transfers: []
  }
}

// One reproducible mid-hand. Local study only. Never send this fixture's full state to a multiplayer client.
export function deal() {
  let id = 0
  const tiles = code => parseHand(code).map(tile => ({ id: ++id, tile }))
  const hands = ['12345678p234559s','124559p1344678s','3377899p112288s','123456678p3599s'].map(tiles)
  const rivers = ['18s','9s1p','2p6s','7s4p'].map(tiles)
  // Discard 9s to win on 9p. If passed, the next discard offers a pong on 5s.
  const wall = tiles('9p54s86p236677s')
  return table(hands, rivers, wall, {
    dealer: 0, exchangeEnabled: false, drawn: hands[0].at(-1), drawCounts: [2,2,2,2]
  })
}

// Keep the nine of dots as the only draw. Leave seats 0 and 1 room for
// their final discards so no river exceeds five physical tiles.
export function seaLesson(key) {
  if (key !== 'ocean' && key !== 'last') throw Error('未知海底牌例')
  const d = deal()
  d.wall.splice(1).forEach((tile, i) => {
    const seat = (i + 2) % 4
    d.rivers[seat].push(tile)
    d.drawCounts[seat]++
  })
  if (key === 'ocean') {
    discard(d, d.drawn)
    d.turn = 3
    draw(d)
  }
  return d
}

// The same 72 entities in two different mid-hands. Seat 1 waits on 1p in both.
export function kongLesson(mode) {
  if (mode !== 'open' && mode !== 'rob') throw Error('未知杠牌示例')
  let id = 0
  const tiles = code => parseHand(code).map(tile => ({id:++id, tile}))
  const hands = ['1111234567p3459s','23456789p45688s','357888p1245669s','669p2223347778s'].map(tiles)
  const rivers = ['18s','9s2p','2p6s','7s4p'].map(tiles)
  const wall = tiles('9p1s59p31s7p5s43p9s')
  const drawn = hands[0].splice(3,1)[0]
  hands[0].push(drawn)
  const d = table(hands, rivers, wall, {
    dealer: 0, exchangeEnabled: false, drawn, drawCounts: [2,2,2,2]
  })
  if (mode === 'rob') d.melds.push(Object.assign(hands[0].splice(0,3), {kind:'碰',from:3}))
  return d
}

// Offsets in draw order, upper then lower. The dealer takes A-upper and C-upper.
// The three other seats take A-lower and both tiles of B. C-lower stays in the wall.
const packets = Array.from({length:12}, (_, i) => [4*i, 4*i+1, 4*i+2, 4*i+3])
packets.push([48,52], [49], [50], [51])

function checkFace(face) {
  if (!Number.isInteger(face) || face < 1 || face > 6) throw Error('骰子点数应为 1 至 6')
}

function wallPositions(wallStart, breakAt) {
  // Each side is indexed from its owner's right. At the left corner continue on
  // that owner's left neighbour, opposite the direction in which seats are dealt.
  return Array.from({length:72}, (_, i) => {
    const offset = breakAt * 2 + i
    const side = (wallStart + 4 - Math.floor(offset / 18)) % 4
    return side * 18 + offset % 18
  })
}

// The original lessons used consecutive hands from a seeded shuffle. Place those
// exact entities into the stepped wall so the same seeds still teach the same hands.
function lessonWall(shuffled, positions) {
  const pool = shuffled.slice()
  const queues = [14,13,13,13].map(n => pool.splice(0,n))
  const wall = Array(72)
  packets.forEach((packet, step) => {
    for (const index of packet) wall[positions[index]] = queues[step % 4].shift()
  })
  pool.forEach((t, i) => { wall[positions[53 + i]] = t })
  return wall
}

function shuffle(random) {
  const deck = TILES.flatMap(tile => Array(4).fill(tile))
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[deck[i],deck[j]] = [deck[j],deck[i]]
  }
  return deck.map((tile, i) => ({id: i + 1, tile}))
}

// Local prototype shuffle. Tests can replay a hand by injecting a seeded generator.
export function opening(random = Math.random, options = {}) {
  const {dealer = 0, exchangeEnabled = true, red, blue, lesson = false} = options
  if (!Number.isInteger(dealer) || dealer < 0 || dealer > 3) throw Error('庄家座位应为 0 至 3')
  if (typeof exchangeEnabled !== 'boolean') throw Error('请选择是否换三张')
  const rolled = red !== undefined || blue !== undefined
  if (rolled) {
    checkFace(red)
    checkFace(blue)
  }
  const wallStart = rolled ? (dealer + red + blue - 1) % 4 : dealer
  const breakAt = rolled ? blue : 0
  const positions = wallPositions(wallStart, breakAt)
  let physicalWall = options.physicalWall
  if (physicalWall === undefined) {
    const shuffled = shuffle(random)
    physicalWall = !rolled || lesson ? lessonWall(shuffled, positions) : shuffled
  } else {
    if (!Array.isArray(physicalWall) || physicalWall.length !== 72 ||
        ![...physicalWall].every(t => Number.isInteger(t?.id) && t.id >= 1 && t.id <= 72 && TILES.includes(t.tile))) {
      throw Error('牌墙必须提供 72 张合法实体')
    }
    // table() checks uniqueness and the four-copy limit across the resulting deal.
  }
  const ordered = positions.map(i => physicalWall[i])
  const hands = [[],[],[],[]]
  const dealSteps = packets.map((packet, step) => {
    const seat = (dealer + step) % 4
    const tiles = packet.map(i => ordered[i])
    hands[seat].push(...tiles)
    return {seat, tiles}
  })
  const drawn = exchangeEnabled ? null : hands[dealer].pop()
  for (const hand of hands) hand.sort(byTile)
  if (drawn) hands[dealer].push(drawn)
  const d = table(hands, [[],[],[],[]], ordered.slice(53), {
    dealer, exchangeEnabled, drawn, drawCounts: [0,0,0,0]
  })
  return {...d, red, blue, wallStart, breakAt, physicalWall, dealSteps}
}

export function exchangeOffset(face) {
  checkFace(face)
  return face <= 2 ? 3 : face <= 4 ? 2 : 1
}

// A claimed discard stays in its river. A self-drawn tile stays in its
// owner's hand, so visibility must be decided by physical identity.
export function visibleTiles(d,viewer=0) {
  const shown=new Set(d.rivers.flat())
  for (const group of d.meldsBySeat.flat()) {
    for (const t of group.kind === '暗杠' ? group.slice(1,3) : group) shown.add(t)
  }
  if (d.pendingKong) shown.add(d.pendingKong.tile)
  for(const [seat,hand] of d.hands.entries()){
    const winning=d.winTiles[seat]
    if(winning) shown.add(winning)
    else if(seat===viewer) for(const tile of hand)shown.add(tile)
  }
  return shown
}

export function exchangeSuits(hand) {
  return ['p','s'].filter(suit=>hand.filter(t=>t.tile[1]===suit).length>=3)
}
function autoSelect(hand) {
  return exchangeSuits(hand).map(suit=>hand.filter(t=>t.tile[1]===suit))
    .sort((a,b)=>a.length-b.length)[0].slice(0,3)
}

export function checkExchange(hand, selected) {
  if (!Array.isArray(selected) || selected.length !== 3 || new Set(selected).size !== 3 ||
      ![...selected].every(t => hand.includes(t))) throw Error('请选择自己手中的三张牌')
  if (!selected.every(t => t.tile[1] === selected[0].tile[1])) throw Error('三张牌必须同花色')
  return selected.slice()
}

export function exchange(d, face, selected, chooseHand = autoSelect) {
  if (!d.exchangePending) throw Error('已完成换三张')
  if (d.red !== undefined && face !== d.red) throw Error('换牌方向由本局红骰点数决定')
  const offset = exchangeOffset(face)
  // Offline games supply the local packet. Network games collect all four
  // privately before making a single, atomic exchange.
  const all = Array.isArray(selected) && selected.length === 4 && selected.every(Array.isArray)
  const sent = d.hands.map((hand,seat) => {
    const packet = all ? selected[seat] : seat ? chooseHand(hand.slice()) : selected
    return checkExchange(hand,packet)
  })
  const received = sent.map((_, seat) => sent[(seat + 4 - offset) % 4])
  // Assemble all four new hands from the original references before replacing any hand.
  const drawn = received[d.dealer][2]
  const hands = d.hands.map((hand, seat) => {
    const kept = hand.filter(t => !sent[seat].includes(t))
    const incoming = received[seat].filter(t => t !== drawn)
    return kept.concat(incoming).sort(byTile)
  })
  hands[d.dealer].push(drawn)
  Object.assign(d, {hands, drawn, exchangePending: false})
  return {sent, received}
}

function requireExchange(d) {
  if (d.exchangePending) throw Error('请先完成换三张')
}

// Classify a legal win before applying it. Other players' wins do not cancel a first draw.
export function winKind(d, seat, extra = null) {
  requireExchange(d)
  if (extra && (extra === d.pendingKong?.tile || extra === d.robbedTile)) return '抢杠胡'
  if (!extra && d.turn === seat && d.drawn && d.drawn === d.supplement) return '杠开'
  if (!d.meldsBySeat.some(groups => groups.length)) {
    if (extra && seat !== d.dealer && d.turn === d.dealer && d.rivers[d.dealer].length === 1 &&
        d.rivers[d.dealer][0] === extra) return '地胡'
    if (!extra && d.turn === seat && d.drawn) {
      if (seat === d.dealer && d.drawCounts[seat] === 0) return '天胡'
      if (seat !== d.dealer && d.drawCounts[seat] === 1) return '地胡'
    }
  }
  return extra ? '接炮' : '自摸'
}

export function score(d, extra, seat = 0) {
  if (d.exchangePending || d.needsSupplement || d.winners.includes(seat)) return null
  if (d.pendingKong && (extra !== d.pendingKong.tile || seat === d.turn)) return null
  if (!extra && (d.turn !== seat || !d.drawn)) return null
  const hand = d.hands[seat].map(t => t.tile)
  if (extra) hand.push(extra.tile)
  const fixedSets = d.meldsBySeat[seat].map(m=>({kind:m.length === 4 ? 'quad' : 'triplet', tile:m[0].tile}))
  const base = scoreHand({ hand, fixedSets })
  if (!base) return null
  // The training engine already counts four equal tiles as a root. Relabel the
  // declared quads instead of adding their fan a second time. This table has no cap.
  const quads = fixedSets.filter(s=>s.kind === 'quad').length
  const items = base.items.filter(item => item.id !== 'root')
  const otherRoots = (base.items.find(item => item.id === 'root')?.fan ?? 0) - quads
  if (otherRoots > 0) items.push({id:'root',label:'根',fan:otherRoots})
  if (quads) items.push({id:'kong',label:'杠',fan:quads})
  if (!extra) items.push({id:'self',label:'自摸',fan:1})
  if (!extra && d.drawn === d.supplement) items.push({id:'afterKong',label:'杠开',fan:1})
  const fan = items.reduce((n,item) => n + item.fan, 0)
  return {...base, items, fan, capped:fan, points:BASE * 2**fan}
}

function transfer(d, from, to, points, kind, tile, result = null, selfDraw = false) {
  d.points[from] -= points
  d.points[to] += points
  d.transfers.push({
    from, to, points, fan:result?.fan ?? 0, items:result?.items.map(item => item.label) ?? [],
    kind, tile:tileName(tile.tile), selfDraw
  })
}
export function win(d, seat, extra = null) {
  requireExchange(d)
  if (d.winners.length >= 3 || d.winners.includes(seat)) throw Error('该席已结束')
  if (extra) {
    const candidate = d.pendingKong?.tile ?? d.rivers[d.turn].at(-1)
    if (seat === d.turn || d.drawn || candidate !== extra) throw Error('只能胡刚打出或正在贴杠的牌')
  } else if (seat !== d.turn || !d.drawn) {
    throw Error('尚未自摸')
  }
  const result = score(d, extra, seat)
  if (!result) throw Error('未成牌')
  const kind = winKind(d, seat, extra)
  const winning = extra ?? d.drawn
  // Resolve winners in turn order. Only the first takes the entire rain payment.
  if (d.pendingKong) {
    const {tile,rain} = d.pendingKong
    d.hands[d.turn] = d.hands[d.turn].filter(t => t !== tile).sort(byTile)
    d.rivers[d.turn].push(tile)
    d.robbedTile = tile
    d.pendingKong = null
    if (rain) transfer(d, d.turn, seat, rain, '转雨', tile)
  }
  const payers = extra ? [d.turn] : seats.filter(s => s !== seat && !d.winners.includes(s))
  for (const payer of payers) transfer(d,payer,seat,result.points,kind,winning,result,!extra)
  // A win references the tile in its river or hand. Never duplicate a physical tile.
  d.winners.push(seat)
  d.winTiles[seat] = winning
  d.drawn = null
  d.supplement = null
  return result
}
// Computers receive their own concealed hand only. Prefer fewer steps to a win,
// then discard the least connected tile. Avoid exhaustive draw lookahead on mobile.
export function botDiscard(hand) {
  const counts = countsOf(hand.map(t => t.tile))
  let best = Infinity, chosen
  for (let i = 0; i < counts.length; i++) {
    if (!counts[i]) continue
    counts[i]--
    const rank = i % 9
    const near = offset => rank + offset < 0 || rank + offset > 8 ? 0 : Number(counts[i + offset] > 0)
    const links = 4 * Number(counts[i] > 0) + 2 * (near(-1) + near(1)) + near(-2) + near(2)
    const value = shanten(counts, (14 - hand.length) / 3) * 100 + links * 5 + Math.min(rank, 8 - rank)
    counts[i]++
    if (value < best) {
      best = value
      chosen = TILES[i]
    }
  }
  return hand.find(t => t.tile === chosen)
}

export function discard(d, t) {
  requirePlay(d)
  if (d.winners.includes(d.turn) || d.winners.length >= 3) throw Error('该席已结束')
  const hand = d.hands[d.turn]
  if (hand.length % 3 !== 2) throw Error('本轮已经出牌')
  if (!hand.includes(t)) throw Error('手牌中没有该牌')
  hand.splice(hand.indexOf(t),1)
  hand.sort(byTile)
  d.rivers[d.turn].push(t)
  d.kongDiscard = d.supplement ? t : null
  d.drawn = null
  d.supplement = null
}

function requirePlay(d) {
  requireExchange(d)
  if (d.pendingKong) throw Error('请先处理抢杠胡')
  if (d.needsSupplement) throw Error('请先从牌墙末尾补摸')
}

function canMeld(d,seat) {
  return !d.exchangePending && !d.pendingKong && !d.needsSupplement && d.wall.length > 0
    && d.winners.length < 3 && !d.winners.includes(seat) && seats.includes(seat)
}

export function canPong(d, t, seat = 0) {
  return canMeld(d,seat) && d.turn !== seat && !d.drawn && !d.winners.includes(d.turn)
    && d.hands[d.turn].length % 3 === 1 && !!t && t === d.rivers[d.turn].at(-1)
    && !d.winTiles.includes(t) && d.hands[seat].filter(x => x.tile===t.tile).length>=2
}
export function canKong(d,t,seat = 0) {
  return canPong(d,t,seat) && d.hands[seat].filter(x => x.tile===t.tile).length===3
}

function claim(d,seat,kind,tile) {
  const from = d.turn
  const same = d.hands[seat].filter(t => t.tile === tile.tile)
  const group = kind === '碰' ? same.slice(0,2) : same
  d.hands[seat] = d.hands[seat].filter(t => !group.includes(t)).sort(byTile)
  if (kind !== '暗杠') group.push(d.rivers[from].pop())
  d.meldsBySeat[seat].push(Object.assign(group,{kind,from}))
  d.turn = seat
  d.drawn = d.supplement = null
  d.needsSupplement = kind !== '碰'
  return group
}

export function pong(d, seat = 0) {
  const picked = d.rivers[d.turn].at(-1)
  if (!canPong(d, picked, seat)) throw Error('当前不能碰')
  return claim(d,seat,'碰',picked)
}

export function kongOptions(d, seat = d.turn) {
  if (!canMeld(d,seat) || seat !== d.turn || !d.drawn) return []
  const hand = d.hands[seat]
  const options = []
  for (const tile of new Set(hand.map(t => t.tile))) {
    const same = hand.filter(t => t.tile === tile)
    const entity = same.at(-1)
    if (same.length === 4) options.push({kind:'暗杠',tile:entity})
    if (d.meldsBySeat[seat].some(m => m.length === 3 && m[0].tile === tile)) {
      options.push({kind:'贴杠',tile:entity,timely:entity === d.drawn})
    }
  }
  return options
}

export function kong(d,seat,{kind,tile}) {
  if (kind === '明杠') {
    if (!canKong(d,tile,seat)) throw Error('当前不能明杠')
    return claim(d,seat,kind,tile)
  }
  const option = kongOptions(d,seat).find(o => o.kind === kind && o.tile === tile)
  if (!option) throw Error('当前不能杠该牌')
  if (kind === '暗杠') return claim(d,seat,kind,tile)
  // The fourth tile stays in the hand until every other player has responded.
  let rain = 0
  if (option.timely) {
    for (const from of seats) {
      if (from === seat || d.winners.includes(from)) continue
      transfer(d,from,seat,BASE,'及时雨',tile)
      rain += BASE
    }
  }
  d.drawn = d.supplement = null
  d.pendingKong = {...option,seat,rain}
  return d.pendingKong
}

export function finishKong(d) {
  if (!d.pendingKong) throw Error('没有待确认的贴杠')
  const {seat,tile} = d.pendingKong
  const group = d.meldsBySeat[seat].find(m => m.length === 3 && m[0].tile === tile.tile)
  d.hands[seat] = d.hands[seat].filter(t => t !== tile).sort(byTile)
  group.push(tile)
  group.kind = '贴杠'
  d.pendingKong = null
  d.needsSupplement = true
  return group
}

export function drawSupplement(d) {
  if (!d.needsSupplement || !d.wall.length) throw Error('当前不能补摸')
  d.needsSupplement = false
  d.drawn = d.supplement = d.wall.pop()
  d.drawCounts[d.turn]++
  d.hands[d.turn].push(d.drawn)
  return d.drawn
}

export function draw(d) {
  requirePlay(d)
  if (!d.wall.length || d.winners.length >= 3) return null
  if (!d.winners.includes(d.turn) && d.hands[d.turn].length % 3 === 2) throw Error('请先出牌')
  do { d.turn = (d.turn + 1) % 4 } while (d.winners.includes(d.turn))
  d.robbedTile = null
  d.drawn = d.wall.shift()
  d.drawCounts[d.turn]++
  d.hands[d.turn].push(d.drawn)
  return d.drawn
}

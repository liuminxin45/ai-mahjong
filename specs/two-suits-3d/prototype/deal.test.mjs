// From the project root: node --import tsx --test specs/two-suits-3d/prototype/deal.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { countsOf, tileIndex, parseHand } from '../../../src/engine/index.ts'
import { scoreHand } from '../../../src/decision/score.ts'
import { deal, opening, botDiscard, exchangeOffset, exchangeSuits, exchange, draw, discard, canPong, pong, score, win, winKind, visibleTiles, kongLesson, kongOptions, canKong, kong, finishKong, drawSupplement } from './deal.js'

test('电脑仅用自己的牌选择弃牌，留下能让手牌听牌的摸张', () => {
  const hand = ['1p','2p','3p','4p','5p','6p','7p','8p','9p','1s','1s','3s','9s','4s']
    .map((tile,id)=>({tile,id}))
  const snapshot = structuredClone(hand)
  assert.equal(botDiscard(hand), hand[12])
  assert.deepEqual(hand,snapshot)
})

function verify(d) {
  assert.equal(d.melds,d.meldsBySeat[0])
  const all = [...d.hands.flat(), ...d.rivers.flat(), ...d.meldsBySeat.flat(2), ...d.wall]
  assert.equal(all.length, 72)
  assert.equal(new Set(all.map(t => t.id)).size, 72)
  assert.deepEqual(countsOf(all.map(t => t.tile)), Array(18).fill(4))
  assert.equal(d.points.reduce((a,b) => a + b), 0)
  const ledger = [0,0,0,0]
  for (const {from,to,points} of d.transfers) {
    ledger[from] -= points
    ledger[to] += points
  }
  assert.deepEqual(ledger, d.points)
  for (const seat of d.winners) assert.ok(all.includes(d.winTiles[seat]))
}

function open() {
  const d = deal()
  verify(d)
  assert.equal(d.drawn.tile, '9s')
  discard(d, d.drawn)
  const first = draw(d)
  assert.equal(first.tile, '9p')
  assert.equal(score(d, null, 1), null)
  discard(d, first)
  assert.ok(score(d, first))
  verify(d)
  return d
}

test('接炮后退出，自摸只收在局两家的分，末家七对接炮结束', () => {
  const d = open()
  const first = d.rivers[1].at(-1)
  assert.throws(() => win(d, 0, {...first}))
  assert.equal(winKind(d, 0, first), '接炮')
  assert.equal(win(d, 0, first).points, 5)
  assert.equal(d.winTiles[0], first)
  assert.equal(d.turn, 1)
  assert.deepEqual(d.points, [5,-5,0,0])
  assert.throws(() => win(d, 0, first))
  verify(d)

  const second = draw(d)
  assert.equal(second.tile, '5s')
  assert.equal(score(d, null, 2), null)
  discard(d, second)
  assert.equal(canPong(d, second), false)
  assert.equal(score(d, second), null)
  const third = draw(d)
  assert.equal(third.tile, '4s')
  assert.equal(winKind(d, 3), '自摸')
  assert.equal(win(d, 3).points, 10)
  assert.equal(d.winTiles[3], third)
  assert.equal(d.turn, 3)
  assert.deepEqual(d.points, [5,-15,-10,20])
  verify(d)

  const last = draw(d)
  assert.equal(d.turn, 1)
  assert.equal(last.tile, '8p')
  discard(d, last)
  assert.equal(win(d, 2, last).route, 'seven')
  assert.deepEqual(d.points, [5,-35,10,20])
  assert.deepEqual(d.transfers, [
    {from:1, to:0, points:5, fan:0, items:[], kind:'接炮', tile:'九筒', selfDraw:false},
    {from:1, to:3, points:10, fan:1, items:['自摸'], kind:'自摸', tile:'四条', selfDraw:true},
    {from:2, to:3, points:10, fan:1, items:['自摸'], kind:'自摸', tile:'四条', selfDraw:true},
    {from:1, to:2, points:20, fan:2, items:['七对'], kind:'接炮', tile:'八筒', selfDraw:false}
  ])
  assert.deepEqual(d.winners, [0,3,2])
  assert.equal(draw(d), null)
  assert.equal(d.wall.length, 7)
  verify(d)
})

test('过胡后碰五条，副露只参与自己的计分', () => {
  const d = open()
  const five = draw(d)
  discard(d, five)
  assert.ok(canPong(d, five))
  pong(d)
  assert.equal(d.turn, 0)
  assert.equal(d.melds[0][2], five)
  assert.equal(d.hands[0].length, 11)
  assert.equal(score(d), null)
  verify(d)
  const eight = d.hands[0].find(t => t.tile === '8p')
  discard(d, eight)
  assert.equal(win(d, 2, eight).points, 20)
  assert.deepEqual(d.points, [-20,0,20,0])
  verify(d)
})

test('牌墙耗尽仍可响应最后一张弃牌', () => {
  const d = open()
  d.wall.push(d.wall.splice(d.wall.findIndex(t => t.tile === '8p'), 1)[0])
  while (d.wall.length) discard(d, draw(d))
  assert.equal(d.turn, 3)
  const last = d.rivers[3].at(-1)
  assert.equal(win(d, 2, last).points, 20)
  assert.equal(draw(d), null)
  verify(d)
})

// Reproducible shuffles exercise real deals, with no hand or wall replacement.
function seeded(seed, options) {
  return opening(() => (seed = (Math.imul(1664525,seed) + 1013904223) >>> 0) / 2**32, options)
}

function start(seed) {
  const d = seeded(seed)
  exchange(d, 5, d.hands[0].slice(0,3))
  return d
}

test('随机完整开局，四席按六个骰点同向换牌，摸入牌留在最右', () => {
  assert.notDeepEqual(seeded(1).wall, seeded(2).wall)
  for (const face of [1,2,3,4,5,6]) {
    const d = seeded(1)
    assert.deepEqual(d.hands.map(h => h.length), [14,13,13,13])
    assert.equal(d.wall.length, 19)
    assert.equal(d.drawn, null)
    assert.equal(d.turn, 0)
    assert.deepEqual(d.rivers, [[],[],[],[]])
    verify(d)
    const old = d.hands
    const selection = old[0].slice(0,3)
    const {sent,received} = exchange(d, face, selection)
    const offset = [3,3,2,2,1,1][face-1]
    assert.equal(exchangeOffset(face), offset)
    assert.equal(d.exchangePending, false)
    assert.deepEqual(sent[0], selection)
    assert.deepEqual(d.hands.map(h => h.length), [14,13,13,13])
    for (let i = 0; i < 4; i++) {
      const dest = (i + offset) % 4
      assert.equal(sent[i].length, 3)
      assert.equal(new Set(sent[i].map(t => t.tile[1])).size, 1)
      assert.deepEqual(received[dest], sent[i])
      for (const t of sent[i]) {
        assert.ok(old[i].includes(t))
        assert.ok(d.hands[dest].includes(t))
      }
      const indexes = d.hands[i].filter(t => t !== d.drawn).map(t => tileIndex(t.tile))
      assert.deepEqual(indexes, [...indexes].sort((a,b) => a-b))
    }
    assert.equal(d.drawn, received[0][2])
    assert.equal(d.hands[0].at(-1), d.drawn)
    assert.equal(d.wall.length, 19)
    verify(d)
  }
})

test('筒或条只有两张时，四家都只能从足数的花色里选',()=>{
  for(const [seed,suit] of [[114,'s'],[212,'p']]) {
    const d=seeded(seed), hand=d.hands[0]
    const short=hand.filter(t=>t.tile[1]!==suit), rest=hand.filter(t=>t.tile[1]===suit)
    assert.equal(short.length,2)
    assert.deepEqual(exchangeSuits(hand),[suit])
    assert.throws(()=>exchange(d,3,[...short,rest[0]]),/同花色/)
    const {sent}=exchange(d,3,rest.slice(0,3))
    assert.ok(sent.every(group=>new Set(group.map(t=>t.tile[1])).size===1))
    verify(d)
  }
})

test('自摸和接炮后四席都只能看见胡张，重名的暗牌保持遮盖',()=>{
  const d=open()
  win(d,0,d.rivers[1].at(-1))
  discard(d,draw(d))
  const tile=draw(d)
  assert.equal(winKind(d,3),'自摸')
  win(d,3)
  for(const viewer of [0,1,2,3]) {
    const shown=visibleTiles(d,viewer)
    assert.deepEqual(d.hands[3].filter(t=>shown.has(t)),[tile])
    assert.ok(!d.wall.some(t=>shown.has(t)))
    assert.ok(shown.has(d.winTiles[0]))
    assert.ok(d.hands[0].every(t=>!shown.has(t)))
    for (const seat of [1,2]) assert.ok(d.hands[seat].every(t=>shown.has(t)===(seat===viewer)))
  }
  const heaven=start(749)
  const drawn=heaven.drawn
  win(heaven,0)
  assert.deepEqual(heaven.hands[0].filter(t=>visibleTiles(heaven).has(t)),[drawn])
  verify(heaven)
})

test('换前不能结算、摸打或碰，非法及重复交换均不改变原局', () => {
  const d = seeded(142)
  const hand = d.hands[0]
  assert.ok(scoreHand({hand: hand.map(t => t.tile)}))
  const before = structuredClone(d)
  assert.equal(score(d), null)
  assert.equal(canPong(d, hand.at(-1)), false)
  for (const fn of [() => win(d, 0), () => discard(d, hand[0]), () => draw(d), () => pong(d)]) {
    assert.throws(fn)
  }
  const [a,b,c,fourth] = hand
  for (const invalid of [null, [a,b], [a,b,c,fourth], [a,b,b], [a,b,fourth],
                        [a,b,{...c}], [a,b,d.hands[1][0]], [a,b,,]]) {
    assert.throws(() => exchange(d, 1, invalid))
  }
  for (const face of [0,7,1.5,'3',NaN]) assert.throws(() => exchange(d, face, [a,b,c]))
  assert.deepEqual(d, before)
  exchange(d, 1, [a,b,c])
  const after = structuredClone(d)
  assert.throws(() => exchange(d, 6, d.hands[0].slice(0,3)), /已完成/)
  assert.throws(() => draw(d))
  assert.deepEqual(d, after)
})

test('换完即天胡，退出后闲家首摸仍为地胡，均按牌型分结算', () => {
  const d = start(749)
  assert.equal(winKind(d, 0), '天胡')
  assert.equal(win(d, 0).points, 10)
  assert.deepEqual(d.points, [30,-10,-10,-10])
  discard(d, draw(d))
  assert.equal(draw(d).tile, '7s')
  assert.equal(winKind(d, 2), '地胡')
  assert.equal(win(d, 2).points, 10)
  assert.deepEqual(d.points, [30,-20,10,-20])
  verify(d)
})

test('一局中闲家接庄家首打、另一闲家首次自摸，均为地胡', () => {
  const d = start(340)
  const first = d.hands[0].find(t => t.tile === '7p')
  discard(d, first)
  assert.equal(winKind(d, 1, first), '地胡')
  win(d, 1, first)
  discard(d, draw(d))
  assert.equal(draw(d).tile, '9s')
  assert.equal(winKind(d, 3), '地胡')
  win(d, 3)
  assert.deepEqual(d.points, [-15,5,-10,20])
  verify(d)
})

test('庄家第一打一炮双响，两家共享胡张并同记地胡', () => {
  const d = start(2893)
  const first = d.hands[0].find(t => t.tile === '3s')
  discard(d, first)
  for (const seat of [1,2]) {
    assert.equal(winKind(d, seat, first), '地胡')
    win(d, seat, first)
  }
  assert.equal(d.winTiles[1], d.winTiles[2])
  assert.deepEqual(d.points, [-10,5,5,0])
  verify(d)
})

test('有人碰牌后，即使是闲家本人第一次摸牌也只算自摸', () => {
  const d = start(1860)
  discard(d, d.drawn)
  discard(d, draw(d))
  pong(d)
  discard(d, d.hands[0].at(-1))
  discard(d, draw(d))
  discard(d, draw(d))
  assert.equal(draw(d).tile, '7p')
  assert.equal(d.drawCounts[3], 1)
  assert.equal(winKind(d, 3), '自摸')
  assert.equal(win(d, 3).points, 40)
  verify(d)
})

function chooseThree(d) {
  const suit = exchangeSuits(d.hands[0])[0]
  return d.hands[0].filter(t => t.tile[1] === suit).slice(0,3)
}

test('红一蓝五与红五蓝一同门开墙，蓝骰跳墩，红骰定换牌方向', () => {
  const a = seeded(31, {dealer:0, red:1, blue:5})
  const b = seeded(31, {dealer:0, red:5, blue:1})
  assert.deepEqual(a.physicalWall, b.physicalWall)
  assert.equal(a.wallStart, 1)
  assert.equal(b.wallStart, 1)
  assert.equal(a.breakAt, 5)
  assert.equal(b.breakAt, 1)
  // Start on the right wall. After its last four stacks, continue at seat 0's right.
  assert.deepEqual(a.dealSteps.slice(0,3), [
    {seat:0, tiles:a.physicalWall.slice(28,32)},
    {seat:1, tiles:a.physicalWall.slice(32,36)},
    {seat:2, tiles:a.physicalWall.slice(0,4)}
  ])
  assert.deepEqual(b.dealSteps[0].tiles, b.physicalWall.slice(20,24))
  assert.throws(() => exchange(a, 5, chooseThree(a)), /红骰/)
  const left = exchange(a, 1, chooseThree(a))
  const right = exchange(b, 5, chooseThree(b))
  assert.equal(left.received[3], left.sent[0])
  assert.equal(right.received[1], right.sent[0])
  verify(a)
  verify(b)
})

test('红六蓝三教学牌例按真实开墙位置发牌，手牌与后续摸序延续原牌例', () => {
  for (const seed of [749,340]) {
    const original = seeded(seed)
    const d = seeded(seed, {red:6, blue:3, lesson:true})
    assert.equal(d.wallStart, 0)
    assert.equal(d.breakAt, 3)
    assert.deepEqual(d.dealSteps[0].tiles, d.physicalWall.slice(6,10))
    assert.deepEqual(d.dealSteps, original.dealSteps)
    assert.deepEqual(d.hands, original.hands)
    assert.deepEqual(d.wall, original.wall)
    exchange(d, 6, d.hands[0].slice(0,3))
    if (seed === 749) {
      assert.equal(win(d,0).points, 10)
      assert.equal(d.transfers[0].kind, '天胡')
    } else {
      const first = d.hands[0].find(t => t.tile === '7p')
      discard(d, first)
      win(d,1,first)
      discard(d,draw(d))
      draw(d)
      win(d,3)
      assert.deepEqual(d.winners, [1,3])
      assert.ok(d.transfers.every(t => t.kind === '地胡'))
    }
    verify(d)
  }
})

test('四庄 × 双骰 36 种 × 换牌开关，开墙顺时针、发牌逆时针，庄家跳拿两墩上张', () => {
  const faces = [1,2,3,4,5,6]
  for (const dealer of [0,1,2,3]) for (const red of faces) for (const blue of faces) {
    const start = [dealer, (dealer+1)%4, (dealer+2)%4, (dealer+3)%4][(red+blue-1)%4]
    const skip = blue
    for (const exchangeEnabled of [true,false]) {
      const d = seeded(31, {dealer, red, blue, exchangeEnabled})
      assert.equal(d.dealer, dealer)
      assert.equal(d.turn, dealer)
      assert.equal(d.wallStart, start)
      assert.equal(d.breakAt, skip)
      assert.equal(d.physicalWall.length, 72)
      assert.equal(new Set(d.physicalWall).size, 72)
      assert.equal(d.dealSteps.length, 16)
      // Build a reference by traversing whole sides and rotating past the break.
      const sides = [start,(start+3)%4,(start+2)%4,(start+1)%4]
      const order = sides.flatMap(s => d.physicalWall.slice(s*18, (s+1)*18))
      order.push(...order.splice(0, skip*2))
      for (const [i,step] of d.dealSteps.entries()) {
        assert.equal(step.seat, (dealer+i)%4)
        const expected = i < 12 ? order.slice(i*4,i*4+4)
          : i === 12 ? [order[48],order[52]] : [order[49+i-13]]
        assert.equal(step.tiles.length, expected.length)
        for (const [n,tile] of step.tiles.entries()) {
          assert.equal(tile, expected[n])
          assert.ok(d.hands[step.seat].includes(tile))
        }
      }
      assert.equal(d.wall.length, 19)
      for (const [i,tile] of d.wall.entries()) assert.equal(tile, order[53+i])
      for (const [seat,hand] of d.hands.entries()) assert.equal(hand.length, seat === dealer ? 14 : 13)
      assert.equal(d.exchangeEnabled, exchangeEnabled)
      assert.equal(d.exchangePending, exchangeEnabled)
      if (exchangeEnabled) {
        assert.equal(d.drawn, null)
        const {sent,received} = exchange(d, red, chooseThree(d))
        assert.equal(d.drawn, received[dealer][2])
        for (let s = 0; s < 4; s++) assert.equal(received[(s+exchangeOffset(red))%4], sent[s])
        assert.equal(d.exchangeEnabled, true)
      } else {
        assert.equal(d.drawn, order[52])
        assert.throws(() => exchange(d, red, chooseThree(d)))
      }
      assert.equal(d.exchangePending, false)
      assert.equal(d.hands[dealer].at(-1), d.drawn)
      discard(d, d.drawn)
      assert.equal(draw(d), order[53])
      assert.equal(d.turn, (dealer+1)%4)
      verify(d)
    }
  }
})

test('拒绝非法庄家、单骰、越界骰点与非布尔换牌开关', () => {
  for (const options of [{dealer:-1},{dealer:4},{dealer:1.5},{red:3},{blue:6},
                         {red:0,blue:2},{red:4,blue:7},{exchangeEnabled:'false'}]) {
    assert.throws(() => seeded(1, options))
  }
})

function leftDealer(seed, exchangeEnabled) {
  const d = seeded(seed, {dealer:3, red:6, blue:2, exchangeEnabled})
  if (exchangeEnabled) exchange(d, 6, chooseThree(d))
  return d
}

test('左家坐庄，换牌开关两种情况下均可天胡，三家各付一次', () => {
  for (const [seed,enabled] of [[1860,false],[209,true]]) {
    const d = leftDealer(seed,enabled)
    assert.equal(winKind(d,3), '天胡')
    assert.equal(win(d,3).points, 10)
    assert.deepEqual(d.points, [-10,-10,-10,30])
    assert.deepEqual(d.transfers.map(t=>t.from), [0,1,2])
    assert.ok(d.transfers.every(t=>t.kind==='天胡' && t.selfDraw && t.to===3))
    draw(d)
    assert.equal(d.turn, 0)
    verify(d)
  }
})

test('本人坐闲，接左家首打与自己首摸都可地胡，分账区分付款人', () => {
  for (const [seed,enabled] of [[955,false],[427,true]]) {
    const d = leftDealer(seed,enabled)
    const t = d.drawn
    discard(d,t)
    const result = win(d,0,t)
    assert.equal(d.transfers.length, 1)
    assert.equal(d.transfers[0].kind, '地胡')
    assert.equal(d.transfers[0].selfDraw, false)
    assert.deepEqual(d.points, [result.points,0,0,-result.points])
    verify(d)
  }
  for (const [seed,enabled] of [[863,false],[220,true]]) {
    const d = leftDealer(seed,enabled)
    discard(d,d.drawn)
    draw(d)
    const result = win(d,0)
    assert.equal(d.transfers.length, 3)
    assert.ok(d.transfers.every(t=>t.kind==='地胡' && t.selfDraw && t.fan===result.capped))
    assert.deepEqual(d.points, [3*result.points,-result.points,-result.points,-result.points])
    verify(d)
  }
})

test('本人坐闲也能碰庄家第一打，碰牌不改变庄位', () => {
  const d = leftDealer(20,false)
  const t = d.drawn
  discard(d,t)
  assert.ok(canPong(d,t))
  pong(d)
  assert.equal(d.turn,0)
  assert.equal(d.dealer,3)
  assert.equal(d.melds[0][2], t)
  verify(d)
})

test('物理墙直接发牌，不洗牌、不替换实体，拒绝重复或越界编号和不守恒的牌墙', () => {
  const original = seeded(321, {red:1,blue:5})
  const tiles = original.physicalWall
  const noRandom = () => assert.fail('不应重新洗牌')
  const replay = physicalWall => opening(noRandom, {red:1,blue:5,physicalWall})
  const d = replay(tiles)
  assert.equal(d.physicalWall,tiles)
  assert.deepEqual(d.dealSteps,original.dealSteps)
  assert.ok([...d.hands.flat(),...d.wall].every(t => tiles.includes(t)))
  const other = tiles.find(t => t.tile !== tiles[0].tile)
  for (const bad of [null, tiles.slice(1), [...tiles,tiles[0]], [tiles[1],...tiles.slice(1)],
                     ...[{id:0},{id:73},{id:1.5},{tile:'1m'},{tile:other.tile}]
                       .map(change => [{...tiles[0],...change},...tiles.slice(1)])]) {
    assert.throws(() => replay(bad), /牌墙|牌数/)
  }
  verify(d)
})

// Reserve entities in the physical wall before dealing. No hands or draws are
// replaced after the opening, including the supplement from the far end.
function scripted(hands, front = '', back = '') {
  const options = {red:1, blue:5, exchangeEnabled:false}
  const template = seeded(33,options)
  const pool = template.physicalWall.slice()
  const placed = new Map()
  function reserve(slots, code) {
    const names = parseHand(code)
    assert.equal(slots.length,names.length)
    names.forEach((name,i) => {
      const at = pool.findIndex(t => t.tile === name)
      assert.ok(at >= 0, '超过四张 ' + name)
      placed.set(slots[i],pool.splice(at,1)[0])
    })
  }
  hands.forEach((code,s) => reserve(template.dealSteps.filter(step => step.seat === s).flatMap(step=>step.tiles),code))
  reserve(template.wall.slice(0,parseHand(front).length),front)
  reserve(template.wall.slice().reverse().slice(0,parseHand(back).length),back)
  const physicalWall = template.physicalWall.map(slot => placed.get(slot) ?? pool.shift())
  return opening(undefined,{...options, physicalWall})
}

test('暗杠后仅可补摸，尾牌杠开三番 40 分，杠根不重复加番', () => {
  const d = kongLesson('open')
  const [option] = kongOptions(d)
  assert.equal(option.kind,'暗杠')
  const tail = d.wall.at(-1)
  kong(d,0,option)
  assert.equal(d.transfers.length,0)
  assert.equal(d.melds[0].kind,'暗杠')
  assert.equal(d.melds[0].length,4)
  assert.deepEqual(d.melds[0].filter(t => visibleTiles(d,1).has(t)),d.melds[0].slice(1,3))
  assert.throws(() => draw(d))
  assert.throws(() => discard(d,d.hands[0][0]))
  assert.throws(() => kong(d,0,option))
  assert.equal(drawSupplement(d),tail)
  assert.throws(() => drawSupplement(d))
  assert.equal(tail.tile,'9s')
  assert.equal(winKind(d,0),'杠开')
  const result = win(d,0)
  assert.equal(result.fan,3)
  assert.equal(result.points,40)
  assert.deepEqual(result.items.map(item => item.label),['杠','自摸','杠开'])
  assert.deepEqual(d.points,[120,-40,-40,-40])
  verify(d)
})

test('清一色杠开可叠至五番 160 分', () => {
  const d = scripted(['11112345673459p'],'','9p')
  kong(d,0,kongOptions(d)[0])
  drawSupplement(d)
  const result = win(d,0)
  assert.equal(result.fan,5)
  assert.equal(result.points,160)
  assert.deepEqual(d.points,[480,-160,-160,-160])
  verify(d)
})

test('对手接明杠，移走原弃牌，由杠家补摸，明杠不收及时雨', () => {
  const d = scripted(['23456789p45688s1p','111234567p3459s'],'','9s')
  const t = d.drawn
  discard(d,t)
  assert.ok(canKong(d,t,1))
  assert.ok(!canKong(d,{...t},1))
  kong(d,1,{kind:'明杠',tile:t})
  assert.equal(d.turn,1)
  assert.equal(d.rivers[0].length,0)
  const group = d.meldsBySeat[1][0]
  assert.equal(group.kind,'明杠')
  assert.equal(group.from,0)
  assert.equal(group[3],t)
  assert.equal(d.transfers.length,0)
  assert.equal(drawSupplement(d).tile,'9s')
  assert.equal(win(d,1).points,40)
  verify(d)
})

test('及时雨被抢，贴杠未成，退回碰牌，雨钱整笔转给抢胡者', () => {
  const d = kongLesson('rob')
  const [option] = kongOptions(d)
  assert.equal(option.kind,'贴杠')
  assert.equal(option.timely,true)
  kong(d,0,option)
  assert.equal(d.pendingKong.rain,15)
  assert.deepEqual(d.points,[15,-5,-5,-5])
  assert.ok(d.hands[0].includes(option.tile))
  assert.ok(visibleTiles(d,1).has(option.tile))
  assert.throws(() => draw(d))
  assert.throws(() => drawSupplement(d))
  assert.throws(() => discard(d,option.tile))
  assert.throws(() => win(d,2,option.tile))
  verify(d)
  assert.equal(winKind(d,1,option.tile),'抢杠胡')
  assert.equal(win(d,1,option.tile).points,5)
  assert.equal(d.pendingKong,null)
  assert.equal(d.melds[0].length,3)
  assert.equal(d.winTiles[1],d.rivers[0].at(-1))
  assert.deepEqual(d.points,[-5,15,-5,-5])
  assert.deepEqual(d.transfers.map(t=>t.kind),['及时雨','及时雨','及时雨','转雨','抢杠胡'])
  assert.equal(d.transfers[3].points,15)
  assert.throws(() => finishKong(d))
  assert.throws(() => drawSupplement(d))
  draw(d)
  assert.equal(d.turn,2)
  verify(d)
})

test('第四张留到以后再贴不收雨，仍可抢杠胡', () => {
  const d = kongLesson('rob')
  discard(d,d.hands[0][0])
  for (let i=0;i<3;i++) discard(d,draw(d))
  draw(d)
  const [option] = kongOptions(d)
  assert.equal(option.timely,false)
  kong(d,0,{...option,timely:true})
  assert.equal(d.pendingKong.rain,0)
  win(d,1,option.tile)
  assert.deepEqual(d.points,[-5,5,0,0])
  assert.deepEqual(d.transfers.map(t => t.kind),['抢杠胡'])
  verify(d)
})

test('对手碰后第二摸才摸到第四张，立刻贴仍收及时雨，已胡者不付，随后可杠开', () => {
  const d = scripted(['23456789p45688s1p','11234567p34599s','34577p12345678s'],'98989p1p','9s')
  discard(d,d.drawn)
  pong(d,1)
  const nine = d.hands[1].find(t=>t.tile==='9s')
  discard(d,nine)
  win(d,2,nine)
  for (let i=0;i<5;i++) discard(d,draw(d))
  draw(d)
  assert.equal(d.turn,1)
  assert.equal(d.drawCounts[1],2)
  const [option] = kongOptions(d)
  assert.equal(option.timely,true)
  kong(d,1,option)
  assert.equal(d.pendingKong.rain,10)
  assert.deepEqual(d.transfers.filter(t=>t.kind==='及时雨').map(t=>t.from),[0,3])
  const group = finishKong(d)
  assert.equal(group.kind,'贴杠')
  assert.equal(group[3],option.tile)
  assert.throws(() => finishKong(d))
  drawSupplement(d)
  assert.equal(winKind(d,1),'杠开')
  assert.equal(win(d,1).points,40)
  verify(d)
})

test('抢杠多响，按贴杠者后首位抢胡者转一次雨，两个赢家共享一张实体', () => {
  const d = scripted(['23456789p45688s1p','11234567p34599s','23456789p45677s'],'9891p')
  discard(d,d.drawn)
  pong(d,1)
  discard(d,d.hands[1].find(t=>t.tile==='9s'))
  for (let i=0;i<3;i++) discard(d,draw(d))
  const t = draw(d)
  kong(d,1,kongOptions(d)[0])
  for (const seat of [2,0]) {
    assert.equal(winKind(d,seat,t),'抢杠胡')
    win(d,seat,t)
  }
  assert.equal(d.winTiles[0],d.winTiles[2])
  assert.deepEqual(d.transfers.filter(t=>t.kind==='转雨').map(t=>[t.to,t.points]),[[2,15]])
  assert.deepEqual(d.points,[0,-10,15,-5])
  verify(d)
})

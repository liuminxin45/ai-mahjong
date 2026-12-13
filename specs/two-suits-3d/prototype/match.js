const ids = [0, 1, 2, 3]
const winds = ['东', '南', '西', '北']

export function newMatch({solo = false, rounds = 4, exchangeEnabled = true} = {}) {
  if (!Number.isSafeInteger(rounds) || rounds < 1) throw Error('局数须为正整数')
  if (typeof solo !== 'boolean' || typeof exchangeEnabled !== 'boolean') throw Error('开桌设置有误')
  return {
    solo, rounds, exchangeEnabled, players: ids.slice(), winds: [], dealer: null,
    totals: [0, 0, 0, 0], history: [], groups: [ids.slice()], active: null,
    // Keep retries idempotent without retaining closed or abandoned hands.
    outcomes: new WeakMap()
  }
}

// Rolls are indexed by player ID. A new roll only splits an existing tied group.
export function rollSeats(m, rolls) {
  if (m.dealer !== null) throw Error('本桌已经定座')
  if (!Array.isArray(rolls) || rolls.length !== 4) throw Error('请按四位玩家的顺序提供点数')
  const groups = m.groups.flatMap(group => {
    if (group.length === 1) {
      if (rolls[group[0]] !== null) throw Error('只有同点玩家可以重掷')
      return [group]
    }
    const ranks = Array.from({length: 6}, () => [])
    for (const id of group) {
      const face = rolls[id]
      if (!Number.isInteger(face) || face < 1 || face > 6) throw Error('骰子点数应为 1 至 6')
      ranks[6 - face].push(id)
    }
    return ranks.filter(rank => rank.length)
  })
  m.groups = groups
  const tied = groups.filter(group => group.length > 1).flat()
  if (tied.length) return tied.sort((a,b) => a-b)

  // Rotate once so seat 0 is always the local player. All scores use seat indices.
  const order = groups.flat()
  const here = order.indexOf(0)
  m.players = order.slice(here).concat(order.slice(0, here))
  m.winds = winds.slice(here).concat(winds.slice(0, here))
  m.dealer = m.winds.indexOf('东')
  return []
}

export function canRedeal(m) {
  return m.solo && m.active !== null
}

function checkSettings(m, d) {
  if (m.dealer !== d.dealer) throw Error('本局庄家与桌上约定不符')
  if (!m.solo && m.exchangeEnabled !== d.exchangeEnabled) throw Error('中途不能更改换三张规则')
}

export function beginHand(m, d) {
  if (m.dealer === null) throw Error('请先掷骰定座')
  if (m.history.length >= m.rounds) throw Error('本桌已结束')
  if (m.active && !canRedeal(m)) throw Error('四人局不能中途重新发牌')
  if (m.outcomes.has(d)) throw Error('不能重复开同一局')
  checkSettings(m, d)
  m.outcomes.set(d, null)
  m.active = d
  return d
}

function nextDealer(d) {
  const [first, second] = d.winners
  if (first === undefined) return d.dealer
  const tile = d.winTiles[first]
  if (second === undefined || d.winTiles[second] !== tile) return first
  const payer = d.rivers.findIndex(river => river.includes(tile))
  if (payer < 0) throw Error('找不到首胡多响的放炮者')
  return payer
}

// The caller closes the final discard's response window before settling a dry wall.
export function finishHand(m, d) {
  const previous = m.outcomes.get(d)
  if (previous) return previous
  if (m.active !== d) throw Error('只能结算当前牌局')
  checkSettings(m, d)
  if (d.exchangePending || d.drawn || (d.winners.length < 3 && d.wall.length)) {
    throw Error('本局尚未结束')
  }
  if (d.points.length !== 4 || !ids.every(i => Number.isSafeInteger(d.points[i])) ||
      d.points.reduce((a,b) => a+b, 0) !== 0) throw Error('本局分数不平')
  const totals = m.totals.map((total, seat) => total + d.points[seat])
  const record = structuredClone({
    dealer: d.dealer, nextDealer: nextDealer(d), winners: d.winners,
    points: d.points, transfers: d.transfers, totals
  })
  m.history.push(record)
  m.outcomes.set(d, record)
  m.totals = totals
  m.dealer = record.nextDealer
  m.active = null
  return record
}

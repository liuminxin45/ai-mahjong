export function roomSeats(people){
  if(!Array.isArray(people)||people.length<1||people.length>4||
     new Set(people).size!==people.length||people.some(p=>!p)){
    throw Error('需要一至四名不同的玩家')
  }
  return Array.from({length:4},(_,i)=>i<people.length?{person:people[i]}:{bot:true})
}

// One public discard or added kong. Claims are resolved in seat order,
// regardless of which player answered first.
export function responseWindow({from,winners=[],onlyWin=false}){
  const seats=[1,2,3].map(i=>(from+i)%4).filter(s=>!winners.includes(s))
  const actions=onlyWin?['过','胡']:['过','碰','杠','胡']
  const answers=new Map()
  let closed=false
  return {
    seats,actions,
    submit(seat,kind){
      if(closed||!seats.includes(seat)||answers.has(seat)||!actions.includes(kind))return false
      answers.set(seat,kind)
      return true
    },
    resolve(legal){
      if(closed||answers.size!==seats.length)return null
      closed=true
      const wins=[]
      let meld=null
      for(const seat of seats){
        const kind=answers.get(seat)
        if(kind==='过'||!legal(seat,kind))continue
        if(kind==='胡')wins.push(seat)
        else if(!meld||kind==='杠'&&meld.kind==='碰')meld={seat,kind}
      }
      return {wins,meld:wins.length?null:meld}
    }
  }
}

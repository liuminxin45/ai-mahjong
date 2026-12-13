// node --import tsx specs/two-suits-3d/prototype/check-online.mjs
// Real WebGL pages and room server with an IPC transport for CI hosts that
// cannot loop back over TCP. Interactive time and in-game timers are real.
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { connect } from 'node:net'
import { get } from 'node:http'
import { WebSocket } from 'ws'
import { createHost } from './host.js'
import { createGame } from './online-game.js'
import { buildWeb } from './web-build.mjs'
import { applyDelta } from './wire.js'

const {out}=await buildWeb()
const pipe=join(process.platform==='win32'?'\\\\.\\pipe\\':tmpdir(),'table-'+randomUUID())
const host=await createHost({root:out,makeGame(options){
  const dice=[3,2,5,4]
  let seed=180
  return createGame({...options,random:n=>dice.shift()??Math.floor(((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)*n)})
}})
const pages=[],errors=[]
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']})
const delay=ms=>new Promise(r=>setTimeout(r,ms))
const output=name=>join(out,'..',name+'.png')
async function joinSeat(i){
  const page=await browser.newPage({viewport:{width:844,height:390},hasTouch:true,serviceWorkers:'block',reducedMotion:i?'reduce':'no-preference'})
  const user={page}
  page.setDefaultTimeout(30000)
  // Keep the two software WebGL contexts responsive on small CI hosts.
  await page.addInitScript(()=>{
    let pending=[]
    window.requestAnimationFrame=cb=>pending.push(cb)
    window.drawFrame=()=>{const queue=pending;pending=[];for(const fn of queue)fn(performance.now())}
  })
  pages.push(user)
  page.on('pageerror',e=>{errors.push(e);console.error(i,e.stack)})
  await page.route('**/*',async route=>{
    const path=new URL(route.request().url()).pathname
    const response=await new Promise((resolve,reject)=>{
      get({path,socketPath:pipe,agent:false},res=>{
        const chunks=[]
        res.on('data',b=>chunks.push(b))
        res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,body:Buffer.concat(chunks)}))
      }).on('error',reject)
    })
    await route.fulfill(response)
  })
  await page.routeWebSocket('**/room',route=>{
    const socket=new WebSocket('ws://localhost/room',{createConnection:()=>connect(pipe)})
    user.socket=socket
    route.onMessage(data=>socket.readyState===1?socket.send(data):socket.once('open',()=>socket.send(data)))
    socket.on('message',data=>{
      const [kind,,payload]=JSON.parse(data)
      if(kind==='state')user.view=payload
      if(kind==='patch')user.view=applyDelta(user.view,payload)
      if(kind==='error'||kind==='deny')errors.push(Error(String(JSON.parse(data)[1])))
      route.send(data.toString())
    })
    route.onClose(()=>socket.close())
    socket.on('close',()=>route.close().catch(()=>{}))
  })
  await page.goto('http://localhost/#'+host.invite)
  await page.locator(i?'#start:text("等待房主")':'#start:text("开局")').waitFor()
}
async function act(user){
  const {page,view:v}=user
  const mode=await page.locator('#stage').getAttribute('data-phase')
  if(errors.length)throw errors[0]
  if(mode==='payout'){await page.locator('#skip').evaluate(b=>b.click());return}
  if(mode==='over'){
    await page.locator('#sheet.scores[open]').waitFor()
    user.over=true
    return
  }
  if(mode!==v.phase||user.acted===v)return
  if(v.phase==='seating'||v.phase==='roll')await page.locator('#roll').evaluate(b=>b.click())
  else if(v.phase==='washing'&&v.can.includes('ok')){
    await page.mouse.move(286,202)
    await page.mouse.down()
    await page.mouse.move(547,170,{steps:6})
    await page.mouse.up()
    await page.locator('#washOK').evaluate(b=>b.click())
  }else if(v.phase==='exchange'&&v.can.includes('swap')){
    const {faces,hands:[hand]}=v.d
    const suit=hand.filter(id=>faces[id].endsWith('p')).length>=3?'p':'s'
    let selected=0
    for(const id of hand){
      await page.keyboard.press('ArrowRight')
      if(faces[id].endsWith(suit)){
        await page.keyboard.press('Space')
        if(++selected===3)break
      }
    }
    await page.locator('#swap').evaluate(b=>b.click())
  }else if(mode==='turn'){
    if(!user.seen){
      user.seen=true
      await page.evaluate(()=>window.drawFrame())
      await page.screenshot({path:output('online-turn-'+v.origin)})
    }
    if(v.winKind||!v.suggested)await page.locator('#choices button').first().evaluate(b=>b.click())
    else{
      for(let n=0;n<=v.d.hands[0].indexOf(v.suggested);n++)await page.keyboard.press('ArrowRight')
      await page.keyboard.press('Enter')
    }
  }else if(mode==='claim'&&v.can.includes('claim')){
    await page.locator(v.claims.includes('胡')?'#choices .hu':'#choices .pass').evaluate(b=>b.click())
  }else return
  user.acted=v
}

try{
  host.server.listen(pipe)
  await once(host.server,'listening')
  await joinSeat(0)
  await joinSeat(1)
  const [a,b]=pages
  await b.page.locator('#cast button').last().evaluate(b=>b.click())
  await a.page.locator('#cast button:disabled:has-text("民心")').waitFor()
  await a.page.locator('#rounds button').first().evaluate(b=>b.click())
  await a.page.evaluate(()=>window.drawFrame())
  await a.page.screenshot({path:output('online-lobby')})
  await a.page.locator('#start').evaluate(b=>b.click())
  await a.page.locator('[data-phase=seating]').waitFor()
  await act(a)
  await b.page.locator('[data-phase=seating]').waitFor()
  await act(b)
  await a.page.locator('[data-phase=washing]').waitFor()
  let resumed=false
  for(let count=0;count<1300&&pages.some(p=>!p.over);count++){
    if(!resumed&&a.view.phase==='exchange'){
      const before=b.view.d.hands[0]
      await b.page.reload()
      await b.page.locator('[data-phase=exchange]').waitFor()
      assert.deepEqual(b.view.d.hands[0],before)
      resumed=true
    }
    await Promise.all(pages.filter(p=>!p.over).map(act))
    if(count%70===0)console.log(pages.map(p=>[p.view.phase,p.view.can,p.view.d?.wall.length]))
    await delay(140)
  }
  assert.ok(resumed)
  assert.ok(pages.every(p=>p.over&&p.seen))
  assert.equal(a.view.history[0].totals.reduce((x,y)=>x+y),0)
  await Promise.all(pages.map(p=>p.page.locator('#ok').evaluate(b=>b.click())))
  await a.page.locator('[data-phase=lobby]').waitFor()
  assert.deepEqual(errors,[])
  console.log('2 browser seats + 2 CPUs, exchanged, resumed, played and settled')
}finally{
  for(const [i,p] of pages.entries())await p.page.screenshot({path:output('online-last-'+i)}).catch(()=>{})
  await browser.close()
  host.stop()
}

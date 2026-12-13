// Run from the repository root with node specs/two-suits-3d/prototype/check-web.mjs
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { once } from 'node:events'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { buildWeb } from './web-build.mjs'

const scratch=fileURLToPath(new URL('../../../artifacts/two-suits-3d/',import.meta.url))
await mkdir(scratch,{recursive:true})
const work=await mkdtemp(join(scratch,'web-test-'))
const requests=[],errors=[]
let site,broken=false,browser
async function release(label,entry){
  const info=await buildWeb(join(work,label),entry)
  const bytes=new Map()
  for(const key of [...Object.keys(info.files),'sw.js']){
    const data=await readFile(join(info.out,key))
    const hash=createHash('sha256').update(data).digest('hex')
    if(key!=='sw.js')assert.equal(info.files[key],hash)
    bytes.set(key,{data,tag:'"'+hash+'"'})
  }
  return {...info,bytes}
}

const routed=process.argv.includes('--route')
let offline=false
function response(url,tag){
  const path=new URL(url,'http://table.test').pathname.slice(1)||'index.html'
  const file=site.bytes.get(path)
  const asset=path.startsWith('assets/')
  const corrupt=broken&&path.startsWith('assets/game.')
  const status=!file?404:!corrupt&&tag===file.tag?304:200
  requests.push({path,status,corrupt})
  if(!file)return {status}
  return {status,headers:{
    'Content-Type':path==='index.html'?'text/html; charset=utf-8':'text/javascript; charset=utf-8',
    'Cache-Control':corrupt?'no-store':asset?'public, max-age=31536000, immutable':'no-cache',
    ETag:file.tag
  },body:status===304?undefined:corrupt?'/* truncated */':file.data}
}
const server=createServer((req,res)=>{
  const {status,headers,body}=response(req.url,req.headers['if-none-match'])
  res.writeHead(status,headers)
  res.end(body)
})
// On machines where loopback TCP is unavailable, route through Chromium's
// request interception. SW and Cache Storage stay real, HTTP caching is off.
async function setup(context){
  if(routed)await context.route('**/*',route=>offline?route.abort('internetdisconnected'):
    route.fulfill(response(route.request().url(),route.request().headers()['if-none-match'])))
}
const assets=()=>requests.filter(r=>r.path.startsWith('assets/')).map(r=>r.path).sort()
const reset=()=>{requests.length=0}
const options={viewport:{width:667,height:375},reducedMotion:'reduce'}
const watch=p=>{
  p.on('pageerror',e=>errors.push(e.message))
  p.on('request',r=>{
    if(/^https?:/.test(r.url())&&!['127.0.0.1','table.test'].includes(new URL(r.url()).hostname))errors.push(r.url())
  })
  return p
}
async function open(p,url,version,controlled){
  const response=await p.goto(url,{waitUntil:'load'})
  assert.equal(response.fromServiceWorker(),controlled)
  await p.locator('#stage[data-phase=lobby]').waitFor({state:'attached'})
  assert.equal(await p.locator('meta[name=table-version]').getAttribute('content'),version)
}
async function practice(p){
  await p.locator('#info').evaluate(el=>el.click())
  await p.locator('[data-case=mid]').evaluate(el=>el.click())
  await p.locator('#stage[data-phase=turn]').waitFor({state:'attached'})
  assert.equal(await p.locator('#suggestion').getAttribute('data-tile'),'9s')
  await p.keyboard.press('ArrowLeft')
  assert.match(await p.locator('#say').textContent(),/九条/)
}
async function update(p){
  return p.evaluate(async routed=>{
    const reg=await navigator.serviceWorker.ready
    const done=new Promise(resolve=>reg.addEventListener('updatefound',()=>{
      const worker=reg.installing
      worker.addEventListener('statechange',()=>{
        if(['activated','redundant'].includes(worker.state))resolve(worker.state)
      })
    },{once:true}))
    // Playwright cannot route Chromium's own update probe. The routed test
    // registers the same script bytes at a new URL to trigger a real install.
    if(routed)await navigator.serviceWorker.register('sw.js?test='+Date.now(),{updateViaCache:'none'})
    else await reg.update()
    return Promise.race([done,new Promise(resolve=>setTimeout(()=>resolve('timeout'),15000))])
  },routed)
}
async function checkCache(p,expected){
  const stored=await p.evaluate(async()=>{
    const names=(await caches.keys()).filter(key=>key.startsWith('two-suits-3d:'))
    if(names.length!==1)throw Error('Unexpected releases: '+names.length)
    const c=await caches.open(names[0]),files={}
    for(const request of await c.keys()){
      const r=await c.match(request)
      const hash=await crypto.subtle.digest('SHA-256',await r.arrayBuffer())
      files[new URL(request.url).pathname.slice(1)]=Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('')
    }
    return files
  })
  assert.deepEqual(stored,expected.files)
}

try{
  const a=await release('a')
  const alternate=join(work,'change.mjs')
  const original=fileURLToPath(new URL('./table.js',import.meta.url))
  await writeFile(alternate,'import '+JSON.stringify(original)+';document.body.dataset.release="new"')
  const b=await release('b',alternate)
  const changed=[...b.bytes.keys()].filter(key=>!a.bytes.has(key))
  assert.equal(changed.length,1)
  assert.ok(changed[0].startsWith('assets/game.'))
  const first=[...a.bytes.keys()].filter(key=>key.startsWith('assets/')).sort()
  assert.equal(first.length,6)
  site=a
  if(!routed){
    server.listen(0,'127.0.0.1')
    await once(server,'listening')
  }
  const port=server.address()?.port||3001,root='http://127.0.0.1:'+port+'/'
  browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--no-proxy-server','--host-resolver-rules=MAP table.test 127.0.0.1']})
  const context=await browser.newContext(options)
  await setup(context)
  const p=watch(await context.newPage())
  await open(p,root,a.version,false)
  await p.waitForFunction(()=>!!navigator.serviceWorker.controller)
  await checkCache(p,a)
  assert.deepEqual(routed?[...new Set(assets())]:assets(),first)
  console.log('First visit:',assets().length,'module requests, all seven resources SHA-256 verified')
  reset()
  await open(p,root+'index.html?room=123456',a.version,true)
  await practice(p)
  assert.deepEqual(assets(),[])
  console.log('Second visit: no module traffic and a playable lesson')
  // Drop the entire HTTP cache: an increment must reuse Cache Storage itself.
  const cdp=await context.newCDPSession(p)
  await cdp.send('Network.clearBrowserCache')
  reset()
  site=b;broken=true
  assert.equal(await update(p),'redundant')
  assert.ok(requests.some(r=>r.corrupt))
  await checkCache(p,a)
  assert.equal(await p.locator('#stage').getAttribute('data-phase'),'turn')
  await context.setOffline(offline=true)
  await open(p,root+'?offline=1',a.version,true)
  await practice(p)
  console.log('Corrupt upgrade rejected; previous build playable offline after HTTP cache clear')
  await context.setOffline(offline=false)
  reset();broken=false
  assert.equal(await update(p),'activated')
  await checkCache(p,b)
  assert.deepEqual(assets(),changed)
  assert.equal(await p.locator('body').getAttribute('data-release'),null)
  assert.equal(await p.locator('#stage').getAttribute('data-phase'),'turn')
  assert.match(await p.locator('#say').textContent(),/九条/)
  await p.keyboard.press('Enter')
  await p.locator('#stage[data-phase=claim]').waitFor({state:'attached'})
  assert.match(await p.locator('#choices').textContent(),/胡/)
  console.log('Update transferred only',changed[0],b.bytes.get(changed[0]).data.length,'bytes; old hand continued')
  await context.setOffline(offline=true)
  await open(p,root,b.version,true)
  assert.equal(await p.locator('body').getAttribute('data-release'),'new')
  await practice(p)
  await context.close()
  console.log('Next visit starts the complete new build offline')

  const lan=watch(await browser.newPage(options))
  offline=false
  await setup(lan.context())
  const http='http://table.test:'+port+'/'
  site=a;reset()
  await open(lan,http,a.version,false)
  assert.equal(await lan.evaluate(()=>isSecureContext),false)
  assert.deepEqual(assets(),first)
  if(!routed){
    reset()
    await open(lan,http,a.version,false)
    assert.ok(requests.some(r=>r.path==='index.html'&&r.status===304))
    assert.deepEqual(assets(),[])
  }
  site=b;reset()
  await open(lan,http,b.version,false)
  if(!routed)assert.deepEqual(assets(),changed)
  await practice(lan)
  assert.deepEqual(errors,[])
  console.log(routed?'Plain HTTP playable (route mode skips browser HTTP caching)':
    'Plain HTTP: conditional entry 304, zero repeat modules, only changed code after upgrade')
}finally{
  await browser?.close()
  server.close()
  server.closeAllConnections()
  if(dirname(work)===resolve(scratch)&&basename(work).startsWith('web-test-'))
    await rm(work,{recursive:true,force:true})
}

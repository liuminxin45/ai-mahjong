// RELEASE and FILES are supplied by web-build.mjs. The active worker serves
// exactly one complete release, never a network mix of different generations.
const scope=self.registration.scope
const prefix='two-suits-3d:'+scope+'|'
const store=prefix+RELEASE
const address=file=>new URL(file,scope).href
const known=new Map(Object.entries(FILES).map(([file,hash])=>[address(file),hash]))
const entry=address('index.html')
const owned=async()=>(await caches.keys()).filter(key=>key.startsWith(prefix)&&key!==store)

async function valid(url,response,expected){
  const type=response.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase()
  if(response.status!==200||response.redirected)return false
  if(url===entry?type!=='text/html':!['text/javascript','application/javascript'].includes(type))return false
  const bytes=await crypto.subtle.digest('SHA-256',await response.clone().arrayBuffer())
  return Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('')===expected
}

async function prepare(){
  const old=await owned()
  const batch=await Promise.all([...known].map(async ([url,expected])=>{
    if(url!==entry){
      for(const cacheName of old){
        const hit=await caches.match(url,{cacheName})
        if(hit&&await valid(url,hit,expected))return [url,hit]
      }
    }
    let response=await fetch(url,{cache:url===entry?'no-cache':'force-cache'})
    // Recover from a malformed immutable file previously cached by a proxy.
    if(!await valid(url,response,expected)){
      if(!response.ok||url===entry)throw Error('Missing or stale table file: '+url)
      response=await fetch(url,{cache:'reload'})
      if(!await valid(url,response,expected))throw Error('Invalid table file: '+url)
    }
    return [url,response]
  }))
  const cache=await caches.open(store)
  try{
    for(const [url,response] of batch)await cache.put(url,response)
    await self.skipWaiting()
  }catch(error){
    await caches.delete(store)
    throw error
  }
}

self.addEventListener('install',event=>event.waitUntil(prepare()))
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  await self.clients.claim()
  for(const key of await owned())await caches.delete(key)
})()))

self.addEventListener('fetch',event=>{
  const request=event.request
  if(request.method!=='GET')return
  const url=new URL(request.url)
  url.hash=''
  if(request.mode==='navigate')url.search=''
  const key=url.href===scope?entry:url.href
  if(!known.has(key))return
  event.respondWith((async()=>{
    const hit=await caches.match(key,{cacheName:store})
    if(hit)return hit
    // A browser can evict Cache Storage under pressure. Allow online recovery.
    return fetch(request)
  })())
})

import { createServer } from 'node:http'
import { createHash,randomBytes } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { brotliCompressSync,gzipSync } from 'node:zlib'
import { attachRoom } from './room-server.js'

// Serve only the assets in this release. No source checkout or directory listing.
export async function createHost({root,invite=randomBytes(9).toString('base64url'),...options}){
  const html=await readFile(join(root,'index.html'),'utf8')
  const version=html.match(/name="table-version" content="([a-f0-9]+)"/)?.[1]
  if(!version)throw Error('请先构建联网版')
  const allowed=new Set(['index.html','sw.js',...Array.from(html.matchAll(/(assets\/[\w-]+\.[a-f0-9]{20}\.js)/g),m=>m[1])])
  const resources=new Map()
  for(const file of allowed){
    const raw=await readFile(join(root,file))
    const tag='W/"'+createHash('sha256').update(raw).digest('hex')+'"'
    resources.set('/'+file,{tag,raw,gzip:gzipSync(raw),br:brotliCompressSync(raw,{params:{1:5}})})
  }
  const server=createServer((req,res)=>{
    const path=req.url.split('?')[0]
    const file=resources.get(path==='/'?'/index.html':path)
    if(!file||!['GET','HEAD'].includes(req.method))return res.writeHead(404).end()
    res.setHeader('Cache-Control',path.startsWith('/assets/')?'public, max-age=31536000, immutable':'no-cache')
    res.setHeader('ETag',file.tag)
    res.setHeader('Vary','Accept-Encoding')
    res.setHeader('Referrer-Policy','no-referrer')
    res.setHeader('X-Content-Type-Options','nosniff')
    res.setHeader('Content-Type',(path.endsWith('.js')?'text/javascript':'text/html')+'; charset=utf-8')
    if(req.headers['if-none-match']===file.tag)return res.writeHead(304).end()
    const accepted=(req.headers['accept-encoding']||'').split(',').map(x=>x.trim())
    const encoding=['br','gzip'].find(k=>accepted.includes(k))
    if(encoding)res.setHeader('Content-Encoding',encoding)
    const content=file[encoding||'raw']
    res.setHeader('Content-Length',content.length)
    res.end(req.method==='HEAD'?undefined:content)
  })
  const closeRoom=attachRoom(server,{invite,version,...options})
  return {server,invite,version,stop(){
    closeRoom()
    server.close()
    server.closeAllConnections()
  }}
}

import { join,dirname } from 'node:path'
import { existsSync } from 'node:fs'
import { networkInterfaces } from 'node:os'
import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { randomUUID } from 'node:crypto'
import mdns from 'multicast-dns'
import QRCode from 'qrcode'
import { createHost } from './host.js'

// Browsers can resolve a name via the OS but cannot browse UDP services.
// Respond on the local subnet only. Never publish the invitation in DNS.
function announce(address,port){
  const name='majiang.local',service='_mahjong._tcp.local',instance='TwoSuits.'+service
  const answers=[
    {name,type:'A',data:address,ttl:30},
    {name:service,type:'PTR',data:instance,ttl:30},
    {name:instance,type:'SRV',data:{target:name,port},ttl:30},
    {name:instance,type:'TXT',data:['path=/'],ttl:30}
  ]
  const socket=mdns({interface:address})
  socket.on('error',()=>console.warn('此网络无法广播桌名，请用二维码'))
  socket.on('query',query=>{
    if(query.questions.some(q=>answers.some(a=>a.name===q.name.toLowerCase()&&(q.type==='ANY'||a.type===q.type))))socket.respond({answers})
  })
  socket.on('ready',()=>socket.respond({answers}))
  return socket
}
function temporaryTunnel(port,share){
  const portable=join(dirname(process.argv[1]),'cloudflared.exe')
  const command=process.env.CLOUDFLARED||(process.platform==='win32'&&existsSync(portable)?portable:'cloudflared')
  const tunnel=spawn(command,['tunnel','--no-autoupdate','--url','http://127.0.0.1:'+port],{windowsHide:true})
  let found=false
  tunnel.on('error',()=>{share(null);console.warn('未找到 cloudflared，请使用局域网入口或先下载公网工具。')})
  tunnel.stderr.on('data',data=>{
    const url=data.toString().match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com\b/)?.[0]
    if(!found&&url){found=true;share(url)}
  })
  tunnel.on('exit',()=>{console.warn('临时公网入口已关闭，局域网仍可使用。');share(null)})
  return tunnel
}
async function main(){
  const args=process.argv.slice(2)
  const check=args.includes('--check')
  const lan=!check&&args.includes('--lan'),remote=!check&&args.includes('--public')
  const host=await createHost({root:join(dirname(process.argv[1]),'web'),iceServers:
    JSON.parse(process.env.TABLE_ICE||'[{"urls":"stun:stun.l.google.com:19302"}]')})
  const port=Number(process.env.TABLE_PORT||39272)
  const local='http://127.0.0.1:'+port
  const link=base=>base+'/#'+host.invite
  const addresses=lan?Object.values(networkInterfaces()).flat().filter(a=>a.family==='IPv4'&&!a.internal&&
    /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a.address)).map(a=>a.address):[]
  const ip=addresses.includes(process.env.TABLE_IP)?process.env.TABLE_IP:addresses[0]
  const urls=ip?[ip,...addresses.filter(a=>a!==ip)].map(a=>'http://'+a+':'+port):[]
  host.server.on('error',err=>{host.stop();console.error(err.code==='EADDRINUSE'?'已经有牌桌在使用这个端口。':err.message);process.exitCode=1})
  host.server.listen(port,lan?'0.0.0.0':'127.0.0.1',()=>{
    if(check){
      console.log('本机牌桌进程已启动，检查网页入口')
      fetch(local,{signal:AbortSignal.timeout(5000)}).then(async res=>{
        if(!res.ok||!(await res.text()).includes(host.version))throw Error('页面版本不匹配')
        console.log('本机牌桌可用')
      }).catch(e=>{console.error(e.cause?.message||e.message);process.exitCode=1}).finally(()=>host.stop())
      return
    }
    console.log('房主打开',link(local))
    for(const url of urls)console.log('同一网络',link(url))
    if(ip)console.log('同网桌名 http://majiang.local:'+port+'　桌号 '+host.invite)
    console.log('保持此窗口打开，按 Ctrl+C 收桌。')
    const dns=ip?announce(ip,port):null
    let outside
    const share=url=>{outside=url;if(url)console.log('外地好友',link(url))}
    const tunnel=remote?temporaryTunnel(port,share):null
    if(process.env.TABLE_PUBLIC_URL)share(new URL(process.env.TABLE_PUBLIC_URL).origin)
    // Invitation page is on a separate random loopback socket, never proxied.
    const page='/'+randomUUID()
    const panel=createServer(async(req,res)=>{
      if(req.url!==page)return res.writeHead(404).end()
      res.setHeader('Cache-Control','no-store')
      res.setHeader('Content-Type','text/html; charset=utf-8')
      const cards=await Promise.all([...urls,...(outside?[outside]:[])].map(async url=>{
        const href=link(url)
        return '<article><b>'+(url===outside?'外地朋友 · 临时入口':'同一局域网')+'</b><br><img alt="扫码入桌" src="'+await QRCode.toDataURL(href,{width:204})+'"><br><a href="'+href+'">'+href+'</a></article>'
      }))
      res.end('<!doctype html><html lang="zh"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
        '<title>邀请朋友 · 两房麻将</title><style>body{color:#fbdda0;background:#092638;text-align:center;padding:4vh 3vw;font:17px/1.6 system-ui}article{display:inline-block;background:#123e4b;border-radius:1em;margin:1em;padding:1em;max-width:20em;overflow-wrap:anywhere}a{color:#99eace}img{margin:.8em}</style>'+
        '<h1>两房麻将</h1><p><a target="_blank" rel="noopener" href="'+link(local)+'">在电脑上入桌</a>　·　桌号 '+host.invite+'</p>'+
        '<p>先入桌的人设置局数。朋友横屏扫码，坐齐后再开局。只把邀请链接发给同桌朋友。</p>'+cards.join('')+
        (remote&&outside===undefined?'<p>正在申请公网入口。若一直没有地址，请检查开桌窗口。</p><script>setTimeout(()=>location.reload(),4500)</script>':'')+
        (remote&&outside===null?'<p>公网入口不可用。可继续同网打牌，或检查本机的 cloudflared 和网络后重新开桌。</p>':'')+
        (ip?'<p>同网备用地址 http://majiang.local:'+port+'　打开后填桌号</p>':'')+'</html>')
    })
    panel.listen(0,'127.0.0.1',()=>{
      const url='http://127.0.0.1:'+panel.address().port+page
      console.log('本机邀请页',url)
      if(process.platform==='win32'&&args.includes('--open'))spawn('explorer.exe',[url],{windowsHide:true})
    })
    const close=()=>{tunnel?.kill();dns?.destroy();panel.close();host.stop()}
    process.once('SIGINT',close)
    process.once('SIGTERM',close)
  })
}
main().catch(err=>{console.error(err);process.exitCode=1})

// One audio-only peer connection per consenting pair. The table relays
// signalling only. Seat changes do not change a player's room index.
const member=i=>Number.isInteger(i)&&i>=0&&i<4
const stop=stream=>stream?.getTracks().forEach(track=>track.stop())

export function createVoiceChat({send,notify,enabled}){
  let me=-1,online=new Set(),iceServers=[],stream,session,pending
  const links=new Map()

  function drop(i){
    const link=links.get(i)
    if(!link)return
    links.delete(i)
    const {pc,audio,retry}=link
    clearTimeout(link.deadline)
    document.removeEventListener('pointerdown',retry)
    audio.pause()
    audio.srcObject=null
    audio.remove()
    pc.close()
  }
  function mute(){
    pending=null
    const id=session
    session=null
    window.removeEventListener('pagehide',mute)
    for(const i of links.keys())drop(i)
    stop(stream)
    stream=null
    enabled(false)
    if(id)for(const i of online)send(i,{type:'off',id})
  }
  function close(){
    mute()
    online.clear()
    me=-1
    iceServers=[]
  }
  function peers(index,people,servers){
    if(index!==me&&me!==-1)close()
    me=index
    const next=new Set(people.filter(i=>member(i)&&i!==me))
    iceServers=Array.isArray(servers)?servers:[{urls:'stun:stun.l.google.com:19302'}]
    for(const i of links.keys())if(!next.has(i))drop(i)
    const previous=online
    online=next
    if(session)for(const i of online)if(!previous.has(i))send(i,{type:'on',id:session})
  }
  async function toggle(){
    if(stream||pending)return mute()
    if(!member(me))return notify('请先连上牌桌再开启语音')
    if(!window.isSecureContext)return notify('手机语音需要 HTTPS，请用安全邀请链接打开')
    if(!navigator.mediaDevices?.getUserMedia||!window.RTCPeerConnection)
      return notify('这个浏览器无法使用实时语音，仍可继续打牌')
    const request=pending={}
    window.addEventListener('pagehide',mute)
    let local
    try{
      local=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true},video:false})
    }catch(error){
      if(pending!==request)return
      mute()
      return notify(error.name==='NotAllowedError'?'请在浏览器里允许使用麦克风':'麦克风无法开启，请检查设备或权限')
    }
    // A permission prompt may outlive the socket or the user's second tap.
    if(pending!==request)return stop(local)
    pending=null
    stream=local
    session=crypto.getRandomValues(new Uint32Array(3)).join('-')
    for(const track of local.getAudioTracks())track.onended=()=>{
      if(stream===local)mute()
    }
    enabled(true)
    for(const i of online)send(i,{type:'on',id:session})
  }

  function connect(i,remote){
    const id=session
    const pc=new RTCPeerConnection({iceServers})
    const audio=document.createElement('audio')
    audio.hidden=true
    audio.autoplay=true
    audio.setAttribute('playsinline','')
    document.body.append(audio)
    const live=()=>links.get(i)===link
    const emit=data=>{if(live())send(i,{...data,id,remote})}
    const retry=()=>{if(live())audio.play().catch(()=>{})}
    const failed=()=>{
      if(!live())return
      drop(i)
      notify('有一位牌友的语音没连上，可以重新开麦，牌局照常')
    }
    const link={pc,remote,audio,retry,waiting:[],queue:Promise.resolve(),failed,live,emit}
    links.set(i,link)
    link.deadline=setTimeout(failed,18000)
    pc.onconnectionstatechange=()=>{
      if(pc.connectionState==='connected')clearTimeout(link.deadline)
      if(pc.connectionState==='failed')failed()
    }
    pc.onicecandidate=({candidate})=>{if(candidate)emit({type:'candidate',candidate:candidate.toJSON()})}
    pc.ontrack=({track})=>{
      if(!live()||track.kind!=='audio')return
      audio.srcObject=new MediaStream([track])
      audio.play().catch(()=>{
        if(!live())return
        notify('轻触桌面即可听到牌友说话')
        document.addEventListener('pointerdown',retry,{once:true})
      })
    }
    for(const track of stream.getAudioTracks())pc.addTrack(track,stream)
    // A fixed offerer prevents simultaneous offers on a shared button tap.
    if(me<i)link.queue=(async()=>{
      const offer=await pc.createOffer()
      await pc.setLocalDescription(offer)
      emit({type:'offer',sdp:offer.sdp})
    })().catch(failed)
  }

  function signal(i,data){
    if(!session||!online.has(i)||typeof data?.id!=='string'||!data.id||data.id.length>64)return
    const {type,id,remote}=data
    const link=links.get(i)
    if(type==='off'){
      if(link?.remote===id)drop(i)
      return
    }
    if(type!=='on'&&remote!==session)return
    if(type==='on'||type==='ack'){
      if(type==='on')send(i,{type:'ack',id:session,remote:id})
      if(link?.remote===id)return
      drop(i)
      try{connect(i,id)}catch{
        drop(i)
        notify('无法建立语音，请房主检查 ICE 配置')
      }
      return
    }
    if(!link||link.remote!==id)return
    const {pc,waiting,live,emit,failed}=link
    link.queue=link.queue.then(async()=>{
      if(!live())return
      if(type==='candidate'){
        if(pc.remoteDescription)await pc.addIceCandidate(data.candidate)
        else if(waiting.length<64)waiting.push(data.candidate)
        return
      }
      if(type!==(me<i?'answer':'offer')||pc.remoteDescription||typeof data.sdp!=='string')return
      await pc.setRemoteDescription({type,sdp:data.sdp})
      if(type==='offer'){
        const answer=await pc.createAnswer()
        await pc.setLocalDescription(answer)
        emit({type:'answer',sdp:answer.sdp})
      }
      for(const candidate of waiting)await pc.addIceCandidate(candidate)
      waiting.length=0
    }).catch(failed)
  }
  return {toggle,close,peers,signal}
}

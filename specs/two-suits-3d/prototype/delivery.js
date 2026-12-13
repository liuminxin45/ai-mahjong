import * as T from 'three'

const pi=Math.PI
export const yaw=i=>[0,pi/2,pi,-pi/2][i]
export const pose=(x,y,z,s,rx=0,ry=0,rz=0)=>({
  pos:new T.Vector3(x,y,z),rot:new T.Quaternion().setFromEuler(new T.Euler(rx,ry,rz,'YXZ')),s
})

// Nine stacks per side, counted from the right of the player behind that
// wall. The two tiles in a stack are indexed top first in physicalWall.
export function stack(d,i) {
  const side=Math.floor(i/18), column=Math.floor(i%18/2), a=yaw(side)
  const gap=side===d.wallStart && d.breakAt>0 ? (column<d.breakAt?.11:-.11) : 0
  const x=(4-column)*.51+gap, z=side%2?3.12:2.55
  return pose(x*Math.cos(a)+z*Math.sin(a),i%2?.326:.697,z*Math.cos(a)-x*Math.sin(a),.5,pi/2,a)
}

const start=660, interval=212, flight=355, settle=420, stagger=33
// The audio queue and the visual tracks use the same clock, in milliseconds.
export const deliveryTiming={start,interval,flight,settle,stagger}
function move(item,from,to,progress,lift) {
  const u=T.MathUtils.smoothstep(progress,0,1)
  item.position.lerpVectors(from.pos,to.pos,u)
  item.position.y+=lift*4*progress*(1-progress)
  item.quaternion.slerpQuaternions(from.rot,to.rot,u)
  item.scale.setScalar(T.MathUtils.lerp(from.s,to.s,u))
}

// Each entity has one continuous path: wall -> unsorted hand -> final slot.
// The dealer's two jump tiles need not be neighbours in physicalWall.
export function delivery(d,targets,aspect,fromStack=false) {
  const hands=[[],[],[],[]], departures=new Map()
  d.dealSteps.forEach(({seat,tiles},step)=>{
    hands[seat].push(...tiles)
    tiles.forEach((tile,index)=>departures.set(tile,{
      at:start+step*interval+index*stagger, seat, index,
    }))
  })
  const unsorted=targets({...d,hands},[],aspect)
  const final=targets(d,[],aspect)
  const tracks=new Map(d.physicalWall.map((t,i)=>[t.id,{
    stack:stack(d,i), original:fromStack?stack({wallStart:-1,breakAt:0},i):null,
    rise:Math.floor(i%18/2)*27,
    depart:departures.get(t), dealt:unsorted.get(t), final:final.get(t),
  }]))
  const sortAt=start+(d.dealSteps.length-1)*interval+flight+60
  return {
    duration:sortAt+settle,
    moveTile(item,time) {
      const {stack,original,rise,depart,dealt,final}=tracks.get(item.userData.body.userData.tile.id)
      item.userData.art.visible=depart?.seat===0 && time>depart.at+flight*.52
      if(time>=sortAt) {
        const lift=depart ? .07+Math.min(.62,Math.abs(final.pos.x-dealt.pos.x)*.12) : .92
        move(item,depart?dealt:stack,final,(time-sortAt)/settle,lift)
      } else if(depart && time>depart.at) {
        const u=Math.min((time-depart.at)/flight,1)
        move(item,stack,dealt,u,1.21+depart.index*.115)
      } else {
        if(original)return move(item,original,stack,time/400,0)
        const lift=T.MathUtils.smootherstep(time-rise,0,326)
        item.position.copy(stack.pos)
        item.position.y-=1.04*(1-lift)
        item.quaternion.copy(stack.rot)
        item.scale.setScalar(stack.s)
      }
    }
  }
}

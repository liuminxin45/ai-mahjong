// Patches only cross the wire AFTER the game has filtered a view for its seat.
// null removes a key, [value] replaces it, and objects descend to changed keys.
// A splice keeps appended history and shrinking walls small.
export function delta(before,after){
  if(before===after)return
  if(!before||!after||typeof before!=='object'||typeof after!=='object'||
    Array.isArray(before)!==Array.isArray(after))return [after]
  if(Array.isArray(after)&&before.length!==after.length){
    let start=0,end=0
    const min=Math.min(before.length,after.length)
    while(start<min&&delta(before[start],after[start])===undefined)start++
    while(end<min-start&&before.at(-1-end)===after.at(-1-end))end++
    return [start,before.length-start-end,...after.slice(start,after.length-end)]
  }
  const patch={}
  for(const key of Object.keys(before))if(!Object.hasOwn(after,key))patch[key]=null
  for(const key of Object.keys(after)){
    const change=delta(before[key],after[key])
    if(change!==undefined)patch[key]=change
  }
  if(Object.keys(patch).length)return patch
}

export function applyDelta(before,patch){
  if(Array.isArray(patch)){
    if(patch.length===1)return patch[0]
    const copy=before.slice()
    copy.splice(...patch)
    return copy
  }
  const copy=Array.isArray(before)?before.slice():{...before}
  for(const [key,change] of Object.entries(patch)){
    if(change===null)delete copy[key]
    else copy[key]=applyDelta(before[key],change)
  }
  return copy
}

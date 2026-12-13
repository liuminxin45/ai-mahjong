// 《溪灯》 · 75 BPM。每行一小节，低音、和声、五声旋律（八分音符）。0 留给余音。
const beat = 60 / 75
const score = [
  [48, 55, [64, 0, 67, 69, 72, 0, 0, 69]],
  [45, 52, [67, 0, 64, 0, 0, 62, 60]],
  [41, 48, [0, 0, 60, 62, 64, 0, 69]],
  [43, 50, [67, 0, 0, 0, 62, 0, 0, 60]],
  [48, 55, [64, 0, 67, 69, 72, 0, 74]],
  [45, 52, [76, 0, 0, 72, 69, 0, 67]],
  [38, 45, [64, 0, 62, 60, 62, 0, 0, 64]],
  [43, 50, [67, 0, 0, 0, 0, 0, 62]],
  [45, 52, [69, 0, 0, 67, 69, 0, 72, 74]],
  [40, 47, [76, 0, 74, 0, 72, 0, 67]],
  [41, 48, [69, 0, 72, 69, 64, 0, 0, 60]],
  [43, 50, [62, 0, 0, 64, 67, 0, 0, 0]],
  [45, 52, [0, 64, 67, 69, 72, 0, 0, 69]],
  [38, 45, [74, 0, 72, 0, 69, 0, 64]],
  [43, 50, [67, 0, 0, 64, 62, 0, 0, 60]],
  [48, 55, [60, 0, 0, 0, 0, 0, 0, 0]]
]

function playBar(bus, start, index) {
  const ctx = bus.context
  const [bass, harmony, melody] = score[index % score.length]
  const hz = note => 440 * 2 ** ((note - 69) / 12)
  function tone(t, pitch, gain, attack, length, bend = 1) {
    const osc = ctx.createOscillator(), amp = ctx.createGain()
    osc.frequency.setValueAtTime(pitch * bend, t)
    osc.frequency.exponentialRampToValueAtTime(pitch, t + .095)
    amp.gain.setValueAtTime(0, t)
    amp.gain.linearRampToValueAtTime(gain, t + attack)
    amp.gain.exponentialRampToValueAtTime(.00001, t + length)
    osc.connect(amp).connect(bus)
    osc.start(t)
    osc.stop(t + length)
  }
  // 低音和长音错开起伏，后半小节轻轻应答。
  tone(start, hz(bass), .026, .035, 3.4)
  tone(start, hz(harmony + 12), .009, .65, 4.2)
  tone(start + beat * 1.5, hz(harmony), .015, .022, 2.5)
  tone(start + beat * 2.5, hz(bass + 12), .011, .018, 2.1)
  melody.forEach((note, step) => {
    if (!note) return
    const t = start + step * beat / 2 + (step % 2 ? .018 : 0)
    const f = hz(note), level = step % 2 ? .024 : .034
    // 弦的高次泛音先衰减，长音偶尔从下方滑入。
    const bend = step === 4 && note >= 69 ? .952 : 1.004
    tone(t, f, level, .009, melody[step + 1] ? 1.38 : 2.7, bend)
    tone(t, f * 2.002, level * .38, .005, .93, bend)
    tone(t, f * 3.008, level * .18, .003, .38, bend)
  })
}

export function createMusic() {
  let ctx, bus, master, next, bar, timer, fade, enabled = false

  function schedule() {
    // 渲染阻塞过久时从下一小节继续，不把错过的音符叠在一起。
    if (next < ctx.currentTime + 1.2) {
      next = Math.max(next, ctx.currentTime + .035)
      playBar(bus, next, bar++)
      next += 4 * beat
    }
  }
  function close() {
    enabled = false
    clearInterval(timer)
    clearTimeout(fade)
    document.removeEventListener('visibilitychange', visibility)
    window.removeEventListener('pagehide', close)
    ctx?.close().catch(() => {})
    ctx = bus = master = null
  }
  function visibility() {
    if (!enabled) return close()
    if (!document.hidden) return void setEnabled(true)
    clearInterval(timer)
    ctx.suspend().catch(() => {})
  }
  async function setEnabled(on) {
    clearTimeout(fade)
    clearInterval(timer)
    enabled = on
    if (!on) {
      if (ctx?.state === 'running' && !document.hidden) {
        master.gain.setTargetAtTime(0, ctx.currentTime, .014)
        fade = setTimeout(close, 110)
      } else close()
      return false
    }
    let active = ctx
    try {
      if (!ctx) {
        active = ctx = new AudioContext()
        bus = ctx.createGain()
        master = ctx.createGain()
        master.gain.value = 0
        bus.connect(master).connect(ctx.destination)
        const delay = ctx.createDelay(), echo = ctx.createGain()
        delay.delayTime.value = beat * .75
        echo.gain.value = .14
        bus.connect(delay).connect(echo).connect(master)
        next = ctx.currentTime + .035
        bar = 0
        document.addEventListener('visibilitychange', visibility)
        window.addEventListener('pagehide', close)
      }
      master.gain.setTargetAtTime(1, ctx.currentTime, .06)
      if (!document.hidden) {
        schedule()
        timer = setInterval(schedule, 500)
        await ctx.resume()
      }
    } catch {
      if (active === ctx) close()
    }
    return enabled
  }
  return { setEnabled, get enabled() { return enabled } }
}

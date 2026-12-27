// WebXR animation timestamps only. Neither the compositor nor the Link
// encoder reports actual displayed frames or motion-to-photon latency here.
export function frameStats() {
  const samples = []
  let start, last, hz, missed
  function reset() {
    samples.length = 0
    start = last = hz = undefined
    missed = 0
  }
  function tick(ms, rate) {
    const next = Number.isFinite(rate) && rate > 0 ? rate : null
    if (!Number.isFinite(ms)) return reset()
    if (last == null || ms < last || next !== hz) {
      reset()
      start = last = ms
      hz = next
      return
    }
    if (ms === last) return
    const dt = ms - last
    last = ms
    samples.push(dt)
    if (hz) missed += Math.max(0, Math.round(dt*hz/1000)-1)
    const elapsed = ms - start
    if (elapsed < 1000) return
    samples.sort((a,b) => a-b)
    const percentile = p => samples[Math.ceil(p*samples.length)-1]
    const report = {
      fps: Math.round(samples.length*1000/elapsed), hz, p95: percentile(.95),
      p99: percentile(.99), missed: hz ? missed : null, elapsed,
    }
    start = ms
    missed = 0
    samples.length = 0
    return report
  }
  return {reset, tick}
}

export function displayReport(st, vr) {
  const profile = st.quality?.name === 'pc' ? 'PC 原精度' : st.quality?.name === 'fast' ? '流畅' : '均衡'
  const path = st.vista ? 'Vista' : '常规'
  const r = st.xrReport
  const title = profile + ' · ' + path
  if (!r) return title + (vr ? ' · 采样中' : st.supportsVR ? ' · 进入 VR 后采样' : ' · 未检测到 VR 会话支持')
  return [
    title + (vr ? '' : ' · 上次 VR'),
    r.mode + ' · 每眼 ' + r.size + (r.hz ? ' · ' + r.hz + ' Hz' : ' · 刷新率未知'),
    '回调 ' + r.fps + ' FPS · 估算漏帧 ' + (r.missed ?? '未知'),
    'P95 ' + r.p95.toFixed(1) + ' / P99 ' + r.p99.toFixed(1) + ' ms',
  ].join('\n')
}

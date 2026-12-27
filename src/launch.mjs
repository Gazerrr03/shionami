// Loading a map never starts the house renderer or its conversation session.
if (new URLSearchParams(location.search).get('town') === '1') {
  document.title = '潮间 · 風待町'
  const loading = document.getElementById('loading')
  loading.textContent = '正在打开風待町…'
  try {
    const { play } = await import('./town/player.mjs')
    await play()
  } catch (error) {
    console.error(error)
    const message = document.createElement('p')
    message.textContent = '風待町载入失败。' + (error.message || '请检查本机地图。')
    const back = document.createElement('a')
    back.href = '/'
    back.textContent = '打开海边小屋'
    document.body.replaceChildren(message, back)
    document.body.style.cssText = 'padding:10vh 12vw; color:#fff'
    back.style.color = '#94e9e3'
  }
} else {
  await import('./main.ts')
}

/** A nonce-authorized bootstrap can recover even if its imported entry is gone. */
export function installAssetRecovery(config) {
  let recovering = false
  const recover = () => {
    if (recovering) return
    recovering = true
    try {
      const key = 'videoq:asset-recovery'
      const previous = JSON.parse(sessionStorage.getItem(key) ?? 'null')
      const recent = previous && typeof previous === 'object' && 'version' in previous && previous.version === config.version &&
        'time' in previous && typeof previous.time === 'number' && Date.now() - previous.time < 60000 &&
        'attempts' in previous && typeof previous.attempts === 'number' ? previous.attempts : 0
      if (recent < 2) {
        sessionStorage.setItem(key, JSON.stringify({ version: config.version, time: Date.now(), attempts: recent + 1 }))
        location.reload()
        return
      }
    } catch { /* Disabled storage must not cause an unbounded reload loop. */ }
    if (document.getElementById('videoq-asset-recovery')) return
    const notice = document.createElement('aside')
    notice.id = 'videoq-asset-recovery'
    notice.setAttribute('role', 'alert')
    notice.textContent = config.locale === 'en' ? 'The application could not finish loading. ' : '画面の読み込みを完了できませんでした。'
    const retry = document.createElement('button')
    retry.type = 'button'
    retry.textContent = config.locale === 'en' ? 'Reload page' : '再読み込み'
    retry.addEventListener('click', () => location.reload())
    notice.append(retry)
    ;(document.body ?? document.documentElement).append(notice)
  }
  window.addEventListener('vite:preloadError', (event) => { event.preventDefault(); recover() })
  return recover
}


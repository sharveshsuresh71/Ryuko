// The editor assigns a new Vite port at launch. Read this project's settings
// before the first frame, so a muted project can't briefly start making sound.
function editorProfile() {
  const hot = import.meta.hot
  if (!hot) return
  const tag = document.querySelector<HTMLMetaElement>('meta[name="summer-sketch-profile"]')
  if (!tag) return
  let entries = new Map<string,string>()
  try { entries = new Map(JSON.parse(atob(tag.content))) } catch { /* Session only. */ }
  return {
    getItem(key:string) { return entries.get(key) ?? null },
    setItem(key:string, value:string) {
      if (entries.get(key) === value) return
      entries.set(key, value)
      hot.send('summer:preference', [key,value])
    }
  }
}

// Defer localStorage access until the caller's existing private-mode guard.
export const profile = editorProfile() ?? {
  getItem(key:string) { return localStorage.getItem(key) },
  setItem(key:string, value:string) { localStorage.setItem(key,value) }
}

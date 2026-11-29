import { inDeck } from './deck'
import { isStandalone } from './push-client'

/**
 * Statistika stihova — bez ijednog ličnog podatka: samo da je neki stih
 * otvoren, sačuvan ili podijeljen. Isti uređaj isti stih broji jednom dnevno
 * po radnji (oznaka u localStorage), pa ponovno otvaranje ne napuhuje broj.
 * Prezentacija se ne broji. Server: app/api/stats, admin → Statistika.
 */
export type StatKind = 'open' | 'save' | 'share'

const KEY = 'stihdana:stat'
const INSTALLED = 'stihdana:installed'

/** prvi put danas za ovu oznaku (oznake od ranije se brišu) */
function firstToday(k: string): boolean {
  const day = new Date().toISOString().slice(0, 10)
  try {
    const marks = JSON.parse(localStorage.getItem(KEY) || '{}') as Record<string, string>
    if (marks[k] === day) return false
    for (const [x, d] of Object.entries(marks)) if (d !== day) delete marks[x]
    marks[k] = day
    localStorage.setItem(KEY, JSON.stringify(marks))
  } catch {}
  return true
}

function post(b: object) {
  const body = JSON.stringify(b)
  try {
    // sendBeacon stigne i kad se stranica upravo zatvara (dijeljenje u drugu aplikaciju)
    if (navigator.sendBeacon?.('/api/stats', new Blob([body], { type: 'application/json' }))) return
  } catch {}
  void fetch('/api/stats', { method: 'POST', body, headers: { 'Content-Type': 'application/json' }, keepalive: true }).catch(() => {})
}

export function trackStat(id: string, kind: StatKind) {
  if (typeof window === 'undefined' || !id || inDeck()) return
  if (firstToday(`${kind}:${id}`)) post({ id, kind })
}

/**
 * Uređaj: prvo pokretanje instalirane aplikacije (instalacija — iOS i Android
 * aplikaciji daju svoj prostor, pa se broji jednom) i dnevni dolazak, u
 * aplikaciji ili na webu.
 */
export function trackVisit() {
  if (typeof window === 'undefined' || inDeck()) return
  const app = isStandalone()
  if (app) {
    let fresh = false
    try {
      fresh = !localStorage.getItem(INSTALLED)
      if (fresh) localStorage.setItem(INSTALLED, new Date().toISOString().slice(0, 10))
    } catch {}
    if (fresh) post({ kind: 'install' })
  }
  const kind = app ? 'app' : 'web'
  if (firstToday(`${kind}:`)) post({ kind })
}

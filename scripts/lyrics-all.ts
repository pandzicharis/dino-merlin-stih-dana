/**
 * Tekstovi svih pjesama sa dinomerlin.com, unaprijed — da stih iz bilo koje
 * pjesme ima tekst s vremenima čim se doda, bez čekanja GitHuba i YouTubea.
 * Računar (kućna adresa, YouTube ne traži prijavu): za svaku pjesmu sa sajta
 * tekst, njen video, trajanje i vremena redova (titl, pa preslušavanje —
 * lib/lyrics-store.ts), sve u data/lyrics.json. Zvuk se odmah obriše.
 *
 *   npm run lyrics:all              pjesme koje nemaju tekst s vremenima
 *   npm run lyrics:all -- Mjesečina samo ta pjesma (naziv sa sajta), iznova
 *   npm run lyrics:all -- --bad     iznova one koje je admin označio "Ne valja"
 *
 * Naziv pjesme je isti kao u adminu (lib/dino-site.ts `sitePicks`), pa stih
 * nađe svoj tekst. Pjesma koja je u katalogu zadrži vremena svog videa.
 * Poslije: commit data/lyrics.json i push.
 */
import { PUBLIC_URL } from '../lib/site'
import { youtubeId } from '../lib/text'
import { readAlias, readDurations } from '../lib/audio-files'
import { audioFile } from '../lib/audio-name'
import { albumSong, siteLyrics, siteSongs, sitePicks } from '../lib/dino-site'
import { fetchLyrics, mergeLyrics, readLyrics, updateLyrics } from '../lib/lyrics-store'
import { youtubeDuration } from '../lib/yt-duration'

/** video kad ga stranica pjesme nema, nedostupan je ili s njim tekst slabije legne */
const VIDEO: Record<string, string> = {
  'Ne daj me nikome': 'ltPS3NtFNJg',
  'Putnici (Les Voyageurs)': 'QQ1WdNNBOHA',
  'Umri prije smrti': 'DFTXMkAsbek',
  Verletzt: 'VZvIcwfBZFA',
  'Jedna si jedina': 'BVwoUUscSJo',
  'Kad sve ovo bude jučer': 'I9gN0tjZ8r0',
}

type V = { song: string; youtube?: string }

async function main() {
  const arg = process.argv.slice(2).join(' ').trim()
  const bad = arg === '--bad'
  const only = bad ? '' : arg
  const [list, alias, durations, cat] = await Promise.all([
    siteSongs(),
    readAlias(),
    readDurations(),
    fetch(`${PUBLIC_URL}/api/verses`, { cache: 'no-store' }).then((r) => (r.ok ? (r.json() as Promise<V[]>) : [])),
  ])
  // samo pjesme s albuma (lib/dino-site.ts `albumSong`), osim onih iz kataloga
  const inCat = new Set(cat.map((v) => audioFile(v.song, alias)))
  const picks = sitePicks(
    list,
    cat.map((v) => v.song),
    (s) => audioFile(s, alias) in durations,
  ).filter((p) => albumSong(p, inCat.has(audioFile(p.song, alias))) && (!only || p.title === only || p.song === only))
  // video stiha iz kataloga — vremena pjesme iz kataloga važe za njega
  const linked = new Map<string, string>()
  for (const v of cat) {
    const id = youtubeId(v.youtube)
    if (id && !linked.has(audioFile(v.song, alias))) linked.set(audioFile(v.song, alias), id)
  }

  const stored = await readLyrics()
  const todo = picks.filter((p) => (bad ? stored[audioFile(p.song, alias)]?.ok === false : only || !stored[audioFile(p.song, alias)]?.synced))
  console.log(`\n${picks.length} pjesama · ${todo.length} za tekst\n`)

  // pjesmama koje već imaju vremena samo link videa (za listu i prijedloge u adminu)
  await updateLyrics((d) => {
    for (const p of picks) {
      const k = audioFile(p.song, alias)
      if (d[k] && !d[k].youtube && linked.has(k)) d[k].youtube = linked.get(k)
    }
  })

  let n = 0
  let ok = 0
  for (const p of todo) {
    n++
    const k = audioFile(p.song, alias)
    const t = Date.now()
    try {
      const yt = linked.get(k) ?? (youtubeId(VIDEO[p.title] ?? (await siteLyrics(p.page)).youtube) || undefined)
      const duration = yt ? await youtubeDuration(yt) : 0
      const l = await fetchLyrics(p.song, duration, false, { youtube: yt, listen: true, lines: stored[k]?.lines })
      if (!l) throw new Error('izvor nije odgovorio')
      await updateLyrics((d) => {
        if (only || bad) delete d[k]?.synced
        mergeLyrics(d, k, { ...l, ...(yt ? { youtube: yt } : {}) })
      })
      if (l.synced) ok++
      const rows = l.lines.filter(Boolean).length
      console.log(`${String(n).padStart(3)}/${todo.length}  ${l.synced ? '✓' : '·'}  ${p.song}  ${l.synced ? `${l.synced.length}/${rows} redova` : 'bez vremena'}  ${Math.round((Date.now() - t) / 1000)}s`)
    } catch (e) {
      console.log(`${String(n).padStart(3)}/${todo.length}  ✖  ${p.song}  ${(e as Error).message.slice(0, 160)}`)
    }
  }
  console.log(`\nGotovo: ${ok}/${todo.length} s vremenima\n`)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})

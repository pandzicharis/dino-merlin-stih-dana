/**
 * Svaki stih mora imati pjesmu koja se pušta odmah. Ova skripta to provjeri
 * i sredi što fali: preuzme pjesmu, kodira je (HE-AAC) i upiše trajanje —
 * isto što admin uradi sam kad se stih sačuva lokalno (lib/audio-files.ts).
 * Zvuk samo uz vlastite pjesme (lib/flags.ts, FF_OWN_AUDIO); inače pjesme idu
 * preko YouTubea i skripta sređuje samo tekstove (vremena po YouTube videu).
 *
 *   npm run audio                  stihovi s produkcije (/api/verses)
 *   npm run audio -- --local       stihovi iz lokalnog admina (.data/catalog.json)
 *   npm run audio -- --check       samo provjera, ništa ne preuzima (izlaz 1 ako fali)
 *   npm run audio -- --lyrics      samo tekstovi (uz vlastite pjesme: pjesme koje već imaju zvuk)
 *
 * Uz svaku pjesmu sa zvukom jednom se spremi i njen tekst (data/lyrics.json,
 * lib/lyrics-store.ts) — aplikacija ga onda ne traži ni od jednog sajta.
 *
 * Poslije preuzimanja: commit public/audio + data/audio.json + data/lyrics.json i push. Na
 * GitHubu (.github/workflows/audio.yml) to ide samo, kad admin na produkciji
 * sačuva stih — pjesmu koju je poslao dobije i kroz AUDIO_SONG/AUDIO_YOUTUBE,
 * za slučaj da /api/verses na CDN-u još nije osvježen.
 */
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { PUBLIC_URL } from '../lib/site'
import { audioSlug, youtubeId } from '../lib/text'
import { prepareSong, readAlias, readDurations, songState } from '../lib/audio-files'
import { readLyrics, storeLyrics } from '../lib/lyrics-store'
import { audioFile } from '../lib/audio-name'
import { OWN_AUDIO } from '../lib/flags'
import { lyricsDuration } from '../lib/yt-duration'

type V = { id: string; song: string; youtube?: string; text?: string; active?: boolean }

const local = process.argv.includes('--local')
const check = process.argv.includes('--check')
const lyricsOnly = process.argv.includes('--lyrics')
/** tekstovi koji ne prate pjesmu — LRCLIB iznova: `*` svi, ili naziv pjesme (admin → "Preuzmi tekst") */
const resync = process.env.LYRICS_RESYNC?.trim() || ''
/** admin → Sinhronizacija: samo ove pjesme (red po red) — zvuk koji fali i tekst iznova */
const only = new Set(
  (process.env.SYNC_SONGS ?? '')
    .split('\n')
    .map((x) => audioSlug(x.trim()))
    .filter(Boolean),
)

async function verses(): Promise<V[]> {
  const sent: V[] = process.env.AUDIO_SONG ? [{ id: '(iz admina)', song: process.env.AUDIO_SONG, youtube: process.env.AUDIO_YOUTUBE || undefined }] : []
  return [...(await catalog()), ...sent]
}

async function catalog(): Promise<V[]> {
  if (local) return (JSON.parse(await readFile(join(process.cwd(), '.data', 'catalog.json'), 'utf8')) as { verses: V[] }).verses
  const r = await fetch(`${PUBLIC_URL}/api/verses`, { cache: 'no-store' })
  if (!r.ok) throw new Error(`${PUBLIC_URL}/api/verses → ${r.status}`)
  return (await r.json()) as V[]
}

async function main() {
  const list = await verses()
  console.log(`\n${list.length} stihova · ${local ? '.data/catalog.json' : PUBLIC_URL}\n`)

  // pjesma → stihovi iz nje (više stihova može biti iz iste pjesme)
  // (link: vremena redova po videu i titlovi; stih: pjesma po stihu kad je po nazivu nema)
  const songs = new Map<string, { song: string; youtube?: string; verse?: string; ids: string[] }>()
  let noLink = 0
  for (const v of list) {
    if (!youtubeId(v.youtube)) {
      noLink++
      console.log(`  ✖  ${v.id}: nema YouTube linka — plejer ne radi bez njega`)
    }
    const k = audioSlug(v.song)
    const s = songs.get(k) ?? { song: v.song, ids: [] }
    s.ids.push(v.id)
    if (!s.youtube && youtubeId(v.youtube)) s.youtube = v.youtube
    if (!s.verse && v.text) s.verse = v.text
    songs.set(k, s)
  }

  // Sinhronizacija iz admina — samo izabrane pjesme
  if (only.size) for (const k of [...songs.keys()]) if (!only.has(k)) songs.delete(k)

  const durations = await readDurations()
  const todo: string[] = []
  // zvuk samo uz vlastite pjesme — preko YouTubea ovdje ide samo tekst
  if (OWN_AUDIO)
    for (const [k, s] of [...songs].sort()) {
      const st = await songState(s.song, durations)
      const ok = st.state === 'ready'
      if (!ok) todo.push(k)
      console.log(`  ${ok ? '✓' : '·'}  ${s.song.padEnd(26)} ${ok ? `${durations[k].toFixed(0)} s` : 'fali'}   ${s.ids.join(', ')}`)
    }

  if (todo.length && !check && !lyricsOnly) {
    console.log(`\nPreuzimam ${todo.length}…`)
    for (const k of todo) {
      const s = songs.get(k)!
      try {
        await prepareSong(s.song, s.youtube)
        console.log(`  ✓  ${s.song}`)
      } catch (e) {
        console.log(`  ✖  ${s.song}: ${(e as Error).message.split('\n').pop()}`)
      }
    }
  }

  const left = (await Promise.all(todo.map((k) => songState(songs.get(k)!.song)))).filter((s) => s.state !== 'ready').length
  const audioNote = OWN_AUDIO ? ` · ${left ? `${left} bez zvuka` : 'sve spremne'}` : ''
  console.log(`\n${songs.size} pjesama za ${list.length} stihova${audioNote}${noLink ? ` · ${noLink} bez linka` : ''}\n`)

  // tekstovi: pjesma bez spremljenog teksta — svoja vremena redova po njenom videu
  // (uz vlastite pjesme po fajlu, pa tad samo pjesma sa zvukom); izabrane pjesme (SYNC_SONGS)
  // se uvijek ponovo usklade, a uz LYRICS_RESYNC i one bez vremena redova
  const [stored, alias, secs] = await Promise.all([readLyrics(), readAlias(), readDurations()])
  const again = (s: { song: string }) =>
    only.has(audioSlug(s.song)) || (!stored[audioFile(s.song, alias)]?.synced && Boolean(resync) && (resync === '*' || audioSlug(resync) === audioSlug(s.song)))
  // trajanje: video (stranica, yt-dlp), pa izmjereno u adminu (AUDIO_DURATION), pa već spremljeno
  const sentSecs = Number(process.env.AUDIO_DURATION) || 0
  const durationOf = async (f: string, s: { song: string; youtube?: string }) =>
    (await lyricsDuration(f, s.youtube, secs)) || (s.song === process.env.AUDIO_SONG ? sentSecs : 0) || stored[f]?.duration || 0
  const can = (s: { song: string; youtube?: string }) => (OWN_AUDIO ? audioFile(s.song, alias) in secs : Boolean(youtubeId(s.youtube)))
  const bare = [...songs.values()].filter((s) => can(s) && (!(audioFile(s.song, alias) in stored) || again(s)))
  let lyricsLeft = bare.length
  if (bare.length && !check) {
    console.log(`Tekstovi: ${bare.length}…`)
    let todoLyrics = bare
    // LRCLIB zna biti pretrpan — što nije odgovorilo, još dva puta, malo kasnije
    for (let round = 0; round < 3 && todoLyrics.length; round++) {
      if (round) {
        console.log(`  … ${todoLyrics.length} ponovo za ${round * 20} s`)
        await new Promise((r) => setTimeout(r, round * 20_000))
      }
      const failed: typeof bare = []
      for (const s of todoLyrics) {
        const f = audioFile(s.song, alias)
        const ok = await storeLyrics(f, s.song, await durationOf(f, s), true, { youtube: s.youtube, verse: s.verse }).catch(() => false)
        if (ok) lyricsLeft--
        else failed.push(s)
        const l = ok ? (await readLyrics())[f] : null
        console.log(`  ${ok ? '✓' : '✖'}  ${s.song.padEnd(26)} ${l ? `${l.lines.length} redova${l.synced ? ' · prati pjesmu' : ''}` : 'izvor nije odgovorio'}`)
      }
      todoLyrics = failed
    }
  }
  const all = await readLyrics()
  console.log(`\nTekstovi: ${Object.keys(all).length} spremljeno · ${Object.values(all).filter((l) => l.synced).length} prati pjesmu${lyricsLeft ? ` · ${lyricsLeft} nije odgovorio` : ''}\n`)

  if (!check && ((todo.length && !left) || bare.length > lyricsLeft)) console.log('Sad: git add public/audio data/audio.json data/lyrics.json, commit i push.\n')
  // preuzimanje: greška samo kad pjesma fali (stih bez linka javi provjera); tekst nije obavezan
  if (!lyricsOnly && (left || (check && noLink))) process.exit(1)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})

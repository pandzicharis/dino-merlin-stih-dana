/**
 * Svaki red teksta s vremenom — prisilno poravnanje (scripts/force-align.py:
 * vokal iz pjesme, CTC model slova, struktura pjesme). Za pjesme kojima
 * preslušavanje nije pokrilo cijeli tekst (lib/song-lyrics.ts `coverOf` < 100)
 * ili ih je admin označio "Ne valja": svaki napisani red dobije vrijeme, a
 * ponovljen refren se nađe gdje se pjeva. Zvuk se odmah obriše.
 *
 *   ALIGN_PYTHON=… npm run lyrics:fit               sve ispod 100% i "Ne valja"
 *   ALIGN_PYTHON=… npm run lyrics:fit -- duhovi-konjaka jedna-si-jedina
 *
 * Python: torch, torchaudio (MMS_FA), demucs, mlx-whisper (nagovještaji); ffmpeg i yt-dlp. Poslije: commit data/lyrics.json.
 */
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { readLyrics, updateLyrics } from '../lib/lyrics-store'
import { coverOf } from '../lib/song-lyrics'
import { youtubeId } from '../lib/text'
import { watch, ytdlp } from '../lib/ytdlp'

type Out = { lines: { t: number; l: string; p: number }[]; rows: number; low: number }

async function main() {
  const want = process.argv.slice(2)
  const stored = await readLyrics()
  const keys = Object.keys(stored).filter((k) => {
    const l = stored[k]
    if (!youtubeId(l.youtube) || !l.lines.some((x) => x.trim())) return false
    return want.length ? want.includes(k) : l.ok === false || coverOf(l.lines, l.synced) < 100
  })
  console.log(`\n${keys.length} pjesama za poravnanje\n`)
  if (!keys.length) return

  const tmp = await mkdtemp(path.join(tmpdir(), 'stih-fit-'))
  try {
    // zvuk svih pjesama, pa jedan Python za sve (modeli se učitaju jednom)
    const jobs: { key: string; audio: string; lines: string[]; out: string }[] = []
    for (const k of keys) {
      const dir = path.join(tmp, k)
      try {
        await ytdlp(['-f', 'ba[ext=m4a]/ba', '--no-playlist', '-q', '-N', '4', '-o', path.join(dir, 'zvuk.%(ext)s'), watch(youtubeId(stored[k].youtube)!)])
        const f = (await readdir(dir)).find((x) => x.startsWith('zvuk.'))
        if (!f) throw new Error('zvuk se nije preuzeo')
        jobs.push({ key: k, audio: path.join(dir, f), lines: stored[k].lines, out: path.join(tmp, `${k}.json`) })
      } catch (e) {
        console.log(`✖  ${k}  ${(e as Error).message.split('\n').pop()?.slice(0, 160)}`)
      }
    }
    const list = path.join(tmp, 'posao.json')
    await writeFile(list, JSON.stringify(jobs))
    await new Promise<void>((ok, no) => {
      const p = spawn(process.env.ALIGN_PYTHON || 'python3', [path.join(process.cwd(), 'scripts', 'force-align.py'), list], { stdio: ['ignore', 'inherit', 'pipe'] })
      p.stderr.on('data', (b: Buffer) => {
        for (const l of b.toString().split(/\r|\n/)) if (/^[✓✖]/.test(l)) console.log(l)
      })
      p.on('close', (c) => (c === 0 ? ok() : no(new Error(`force-align.py: ${c}`))))
    })

    let n = 0
    for (const j of jobs) {
      const r = JSON.parse(await readFile(j.out, 'utf8').catch(() => 'null')) as Out | null
      if (!r?.lines.length) continue
      const synced = r.lines.map(({ t, l }) => ({ t, l }))
      await updateLyrics((d) => {
        const l = d[j.key]
        if (!l) return
        l.synced = synced
        delete l.offset // vremena su nova — stari pomak i ocjena više ne važe
        delete l.ok
      })
      n++
    }
    console.log(`\nGotovo: ${n}/${keys.length}\n`)
  } finally {
    await rm(tmp, { recursive: true, force: true }).catch(() => {})
  }
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})

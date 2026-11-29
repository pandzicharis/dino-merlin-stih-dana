/**
 * GitHub za pjesme (SAMO SERVER): produkcija sama ne može mijenjati
 * public/audio, pa javi workflowu .github/workflows/audio.yml.
 *
 * GITHUB_AUDIO_TOKEN: fine-grained token samo za ovaj repo, dozvole
 * Contents: read & write (pokretanje) i Actions: read (stanje) — DEPLOY.md.
 */
import { formatLyrics, mergeLyrics, type StoredLyrics } from './lyrics-store'

export const GITHUB_REPO = process.env.GITHUB_REPO || 'pandzicharis/dino-merlin-stih-dana'
export const GITHUB_TOKEN = process.env.GITHUB_AUDIO_TOKEN

export function gh(path: string, init?: RequestInit) {
  return fetch(`https://api.github.com/repos/${GITHUB_REPO}${path}`, {
    ...init,
    cache: 'no-store',
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${GITHUB_TOKEN}`,
      'X-GitHub-Api-Version': '2022-11-28',
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init?.headers as Record<string, string> | undefined),
    },
  })
}

/** Pokreni workflow za pjesme; null = poslano, inače poruka za admina. */
export async function dispatchAudio(type: 'audio' | 'audio-rename' | 'lyrics-offset' | 'lyrics-sync' | 'sync', payload: Record<string, string>): Promise<string | null> {
  if (!GITHUB_TOKEN) return 'Pjesme se na produkciji mijenjaju preko GitHuba — dodaj GITHUB_AUDIO_TOKEN u Vercel (DEPLOY.md).'
  const r = await gh('/dispatches', { method: 'POST', body: JSON.stringify({ event_type: type, client_payload: payload }) }).catch(() => null)
  return r?.ok ? null : `GitHub nije primio zahtjev (${r?.status ?? 'nema veze'}) — provjeri GITHUB_AUDIO_TOKEN.`
}

/* grana koju Vercel objavljuje; autor je vlasnik projekta — Vercel objavljuje samo njegove commite */
const BRANCH = process.env.GITHUB_BRANCH || 'trunk'
const OWNER = { name: 'Haris Pandžić', email: '42070972+pandzicharis@users.noreply.github.com' }

/**
 * Tekst pjesme pravo u repo (data/lyrics.json) — bez GitHub posla, par sekundi;
 * Vercel ga objavi kao svaki commit. Za tekst koji već prati pjesmu (LRCLIB),
 * kad ne treba ni titl ni preslušavanje. null = upisano, inače poruka.
 */
export async function commitLyrics(file: string, l: StoredLyrics, song: string): Promise<string | null> {
  if (!GITHUB_TOKEN) return 'Nema GITHUB_AUDIO_TOKEN (DEPLOY.md).'
  for (let i = 0; i < 3; i++) {
    const r = await gh(`/contents/data/lyrics.json?ref=${BRANCH}`).catch(() => null)
    if (!r?.ok) return `GitHub nije dao tekstove (${r?.status ?? 'nema veze'}).`
    const f = (await r.json()) as { sha: string; content?: string; encoding?: string }
    if (f.encoding !== 'base64' || !f.content) return 'Tekstovi se ne mogu upisati direktno.'
    const before = Buffer.from(f.content, 'base64').toString('utf8')
    const d = JSON.parse(before) as Record<string, StoredLyrics>
    mergeLyrics(d, file, l)
    const after = formatLyrics(d)
    if (after === before) return null
    const put = await gh('/contents/data/lyrics.json', {
      method: 'PUT',
      body: JSON.stringify({ message: `Pjesme: tekst — ${song}`, content: Buffer.from(after).toString('base64'), sha: f.sha, branch: BRANCH, author: OWNER, committer: OWNER }),
    }).catch(() => null)
    if (put?.ok) return null
    // neko je upravo mijenjao fajl (GitHub posao) — iznova, uz novi sha
    if (put?.status !== 409 && put?.status !== 422) return `GitHub nije primio tekst (${put?.status ?? 'nema veze'}).`
  }
  return 'Tekstovi su se upravo mijenjali — pokušaj ponovo.'
}

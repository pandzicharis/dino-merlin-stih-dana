"""
Vremena redova preslušavanjem pjesme (lib/yt-align.ts ga zove).

    python3 scripts/align-lyrics.py <zvuk> <redovi.json>

Whisper (stable-ts) zapiše šta se pjeva, riječ po riječ s vremenom, pa se naš
tekst (dinomerlin.com, prazan red = nova strofa) poravna sa zapisom: redovi
idu redom, a pjesma smije skočiti nazad (refren, ponovljena strofa) ili
preskočiti. Riječi ostaju naše — iz zapisa se uzima samo kad koji red počne.
Redovi koje zapis nije uhvatio (Whisper ponekad preskoči strofu), a po tekstu
stoje u rupi, prisilno se usklade samo s tim dijelom zvuka.
Na izlazu JSON: {"lines": [{"t", "l"}], "score"} (redovi koji se ponove
ponove se i ovdje); nesigurno → izlaz 3, bez alata → izlaz 2.

ALIGN_MODEL (podrazumijevano "small"; s "/" MLX model s Hugging Facea, npr.
mlx-community/whisper-large-v3-turbo — Apple Silicon, treba mlx-whisper),
ALIGN_LANG ("hr"), ALIGN_MIN_SCORE (0.5).
Zvuk čita ffmpeg, a bez njega macOS afconvert (GitHub runner nema ffmpeg).
Za probu: ALIGN_WORDS=<fajl> čita/piše zapis riječi, da se pjesma ne sluša ponovo.
"""

import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import unicodedata
import wave
from difflib import SequenceMatcher

MODEL = os.environ.get('ALIGN_MODEL', 'small')
LANG = os.environ.get('ALIGN_LANG', 'hr')
MIN_SCORE = float(os.environ.get('ALIGN_MIN_SCORE', '0.5'))
SR = 16000

# bodovi poravnanja: riječ zapisa uz našu riječ dobije 2·sličnost−1
INS = -0.4  # riječ zapisa koje nema u redu (šum, "ooo", krivo čuto)
INS_GAP = -0.1  # isto, između redova (uzvici, instrumental)
DEL = -0.5  # naša riječ koja se ne čuje u zapisu
JUMP_STANZA = -1.5  # skok na početak strofe (refren, ponavljanje)
JUMP_LINE = -3.0  # skok na bilo koji drugi red
GOOD = 0.55  # riječ se računa kao "čuta" od ove sličnosti
NEG = -1e9


def norm(s: str) -> list[str]:
    s = s.lower().replace('đ', 'dj')
    s = ''.join(c for c in unicodedata.normalize('NFKD', s) if not unicodedata.combining(c))
    return re.findall(r'[a-z0-9]+', s)


class Ear:
    """Model i zvuk, učitani tek kad zatrebaju (zapis iz keša ne treba ništa)."""

    def __init__(self, path: str):
        self.path, self._model, self._audio = path, None, None

    @property
    def model(self):
        if self._model is None:
            try:
                import stable_whisper
                import torch
            except ImportError:
                sys.exit(2)
            torch.manual_seed(0)  # isti zvuk → isti zapis (druga temperatura uzorkuje)
            if '/' in MODEL:
                import mlx.core as mx

                mx.random.seed(0)
                self._model = stable_whisper.load_mlx_whisper(MODEL)
            else:
                self._model = stable_whisper.load_model(MODEL, device='cpu')
        return self._model

    @property
    def audio(self):
        if self._audio is None:
            import numpy as np

            if shutil.which('ffmpeg'):
                from whisper.audio import load_audio

                self._audio = load_audio(self.path)
            else:
                with tempfile.TemporaryDirectory() as d:
                    wav = os.path.join(d, 'zvuk.wav')
                    subprocess.run(['afconvert', '-f', 'WAVE', '-d', f'LEI16@{SR}', self.path, wav], check=True, capture_output=True)
                    with wave.open(wav) as w:
                        ch, raw = w.getnchannels(), w.readframes(w.getnframes())
                pcm = np.frombuffer(raw, np.int16).astype(np.float32) / 32768.0
                self._audio = pcm.reshape(-1, ch).mean(axis=1) if ch > 1 else pcm
        return self._audio


def transcribe(ear: Ear) -> list[tuple[float, str]]:
    cache = os.environ.get('ALIGN_WORDS')
    if cache and os.path.exists(cache):
        with open(cache, encoding='utf-8') as f:
            return [tuple(w) for w in json.load(f)]
    result = ear.model.transcribe(
        ear.audio,
        language=LANG,
        vad=True,
        temperature=(0.0, 0.3, 0.6),  # druga temperatura samo za dio koji se zavrti ("ooo…")
        condition_on_previous_text=False,
        verbose=None,
    )
    words = [(round(w.start, 2), w.word) for s in result.segments for w in s.words]
    if cache:
        with open(cache, 'w', encoding='utf-8') as f:
            json.dump(words, f, ensure_ascii=False)
    return words


def match(heard: list[tuple[float, str]], lines: list[str], starts: list[bool]):
    """
    Poravnanje zapisa (vrijeme, riječ) s redovima. Vraća redove onako kako se
    pjevaju: [vrijeme | None, red, vrijeme zadnje riječi | None, umetnut], i
    udio redova koji su čuti bar jednom.
    """
    toks = [norm(l) for l in lines]
    words = [(t, n) for t, w in heard for n in norm(w)]
    T, L = len(words), len(lines)
    if T < 8:
        return [], 0.0

    memo: dict[tuple[str, str], float] = {}

    def sim(a: str, b: str) -> float:
        k = (a, b)
        if k not in memo:
            memo[k] = SequenceMatcher(None, a, b).ratio()
        return memo[k]

    # V[l][k]: najbolji bodovi kad je pročitano i riječi zapisa, a u redu l k riječi
    # (k = 0: tek ulazi u red). P[i][l][k]: odakle se došlo — 'm' slaganje, 'i' šum,
    # 'd' preskočena naša riječ, ('s',) ostao na ulazu, ('j', red) iz kraja tog reda.
    V = [[NEG] * (len(t) + 1) for t in toks]
    for l in range(L):
        V[l][0] = 0.0 if l == 0 else (JUMP_STANZA if starts[l] else JUMP_LINE)
    P = []

    for i in range(T):
        w = words[i][1]
        row, ptr = [], []
        for l, t in enumerate(toks):
            prev, n = V[l], len(t)
            cur, pr = [NEG] * (n + 1), [None] * (n + 1)
            cur[0], pr[0] = prev[0] + INS_GAP, ('s',)
            for k in range(1, n + 1):
                m = prev[k - 1] + 2 * sim(w, t[k - 1]) - 1
                s = prev[k] + (INS_GAP if k == n else INS)
                d = cur[k - 1] + DEL
                if m >= s and m >= d:
                    cur[k], pr[k] = m, 'm'
                elif s >= d:
                    cur[k], pr[k] = s, 'i'
                else:
                    cur[k], pr[k] = d, 'd'
            row.append(cur)
            ptr.append(pr)
        ends = [row[l][-1] for l in range(L)]
        best = max(range(L), key=lambda l: ends[l])
        for l in range(L):
            cands = [(row[l][0], ptr[l][0])]
            if l > 0:
                cands.append((ends[l - 1], ('j', l - 1)))
            if best != l - 1:
                cands.append((ends[best] + (JUMP_STANZA if starts[l] else JUMP_LINE), ('j', best)))
            row[l][0], ptr[l][0] = max(cands, key=lambda c: c[0])
            # preskakanje prvih riječi odmah po ulasku u red (kraj reda je već dao skokove)
            for k in range(1, len(toks[l])):
                if row[l][k - 1] + DEL > row[l][k]:
                    row[l][k], ptr[l][k] = row[l][k - 1] + DEL, 'd'
        V = row
        P.append(ptr)

    # unazad od najboljeg kraja: posjete redova, svaka sa svojim riječima (vrijeme, sličnost)
    l, k = max(((l, k) for l in range(L) for k in range(len(toks[l]) + 1)), key=lambda q: V[q[0]][q[1]])
    i, visits, got = T - 1, [], []
    while i >= 0:
        p = P[i][l][k]
        if p == 'm':
            got.append((words[i][0], sim(words[i][1], toks[l][k - 1])))
            i, k = i - 1, k - 1
        elif p == 'd':
            k -= 1
        elif p == 'i' or p[0] == 's':
            i -= 1
        else:
            visits.append((l, got[::-1]))
            l, k, got = p[1], len(toks[p[1]]), []
    visits.append((l, got[::-1]))
    visits.reverse()

    def start(l: int, got: list[tuple[float, float]]) -> float | None:
        ok = [t for t, s in got if s >= GOOD]
        if len(ok) < max(1, len(toks[l]) // 3):
            return None
        # krivo čuta prva riječ reda je i dalje početak reda (ako je tik pred prvom čutom)
        return min(t for t, _ in got if t >= ok[0] - 2.5)

    heard_lines = {l for l, got in visits if start(l, got) is not None}
    rows, skipped, prev = [], set(), -1
    for l, got in visits:
        # pjesma je preskočila redove koji se nigdje ne čuju — vjerovatno ih zapis nije uhvatio
        for s in range(prev + 1, l):
            if s not in heard_lines and s not in skipped:
                skipped.add(s)
                rows.append([None, s, None, True])
        t = start(l, got)
        rows.append([t, l, got[-1][0] if t is not None else None, False])
        prev = l
    return rows, len(heard_lines) / L


def place(ear: Ear, texts: list[str], a: float, b: float) -> list[float] | None:
    """Prisilno usklađivanje redova `texts` s isječkom zvuka a–b; None kad ne sjedne."""
    if b - a < 1.2 * len(texts):
        return None
    try:
        r = ear.model.align(ear.audio[int(a * SR) : int(b * SR)], '\n'.join(texts), language=LANG, original_split=True, verbose=None)
    except Exception:
        return None
    if r is None or len(r.segments) != len(texts):
        return None
    ts = [round(a + s.start, 2) for s in r.segments]
    words = [w for s in r.segments for w in s.words]
    sure = sum(w.probability for w in words) / max(len(words), 1)
    if sure < 0.3 or ts[0] < a or ts[-1] >= b or any(y <= x for x, y in zip(ts, ts[1:])):
        return None
    return ts


def fill(ear: Ear, rows: list, lines: list[str]) -> list[tuple[float, str]]:
    """Redovi bez vremena dobiju ga iz zvuka između susjeda; inače sredina (prošao red) ili otpadnu (umetnut)."""
    while rows and rows[-1][0] is None:
        rows.pop()
    j = 0
    while j < len(rows):
        if rows[j][0] is not None:
            j += 1
            continue
        e = j
        while rows[e][0] is None:
            e += 1
        run, b = rows[j:e], rows[e][0]
        a = (rows[j - 1][2] or rows[j - 1][0]) + 0.2 if j else 0.0
        ts = place(ear, [lines[r[1]] for r in run], a, b)
        if ts:
            for r, t in zip(run, ts):
                r[0] = t
        elif j:
            keep = [r for r in run if not r[3]]
            a0 = rows[j - 1][0]
            for q, r in enumerate(keep):
                r[0] = round(a0 + (b - a0) * (q + 1) / (len(keep) + 1), 2)
        j = e
    out = []
    for t, l, _, _ in rows:
        if t is not None and (not out or t > out[-1][0]):
            out.append((t, lines[l]))
    return out


def main() -> None:
    audio, lines_file = sys.argv[1], sys.argv[2]
    with open(lines_file, encoding='utf-8') as f:
        raw = [str(l) for l in json.load(f)]
    lines, starts, new = [], [], True  # neprazni redovi; da li red počinje strofu (poslije praznog)
    for l in raw:
        if not norm(l):
            new = True
            continue
        lines.append(l.strip())
        starts.append(new)
        new = False
    if len(lines) < 4:
        sys.exit(3)
    ear = Ear(audio)
    rows, score = match(transcribe(ear), lines, starts)
    out = fill(ear, rows, lines) if score >= MIN_SCORE else []
    print(json.dumps({'lines': [{'t': t, 'l': l} for t, l in out], 'score': round(score, 3)}, ensure_ascii=False))
    sys.exit(0 if out else 3)


if __name__ == '__main__':
    main()

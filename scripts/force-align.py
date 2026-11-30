"""
force-align.py <posao.json>
posao.json: [{"audio": "...", "lines": ["red", "", ...], "out": "....json", "vocals"?: "keš.wav"}]

Svaki napisani red s vremenom (scripts/lyrics-fit.ts ga zove):
 - vokal iz pjesme (demucs htdemucs), pa CTC model slova (torchaudio MMS_FA)
 - Viterbi po strukturi pjesme: strofe se prvi put pjevaju redom i svaki red
   tačno jednom (zato je pokriven cio tekst), a već otpjevani redovi smiju se
   ponoviti (refren, ponovljena strofa) kad ih zvuk potvrdi
 - Whisper zapis (mlx-whisper, ako ga ima) samo nagovijesti gdje se koji red
   ponavlja; riječi i vremena su iz poravnanja
Izlaz po pjesmi: {"lines": [{"t","l","e","p"}], "rows": n, "low": n}

FA_STAR (-4) cijena nepoznatog pjevanja po okviru, FA_ENTER (10) / FA_MID (0)
ulaz u ponovljenu strofu od početka / od sredine, FA_SHORT (1) kazna po slovu
ispod 10 za ponovljen kratak red, FA_HINT (40) / FA_RHINT (40) nagovještaj za
prvi / ponovljen red, FA_HMIN (6) kraći red nema nagovještaj, FA_RP (0.3)
najmanja sigurnost ponovljenog reda, FA_LEAD (0.3) red se pokaže toliko sekundi
ranije, FA_HINTS=0 bez Whispera.
"""
import json
import os
import re
import subprocess
import sys
import time
import unicodedata
from difflib import SequenceMatcher

import numpy as np
import torch
import torchaudio
import torchaudio.functional as F

SR = 16000
STAR = float(os.environ.get('FA_STAR', '-4'))
ENTER = float(os.environ.get('FA_ENTER', '10'))
MID = float(os.environ.get('FA_MID', '0'))
HINT = float(os.environ.get('FA_HINT', '40'))
RHINT = float(os.environ.get('FA_RHINT', '40'))
HMIN = int(os.environ.get('FA_HMIN', '6'))
SHORT = float(os.environ.get('FA_SHORT', '1'))
RP = float(os.environ.get('FA_RP', '0.3'))
LEAD = float(os.environ.get('FA_LEAD', '0.3'))
WHISPER = os.environ.get('FA_WHISPER', 'mlx-community/whisper-large-v3-turbo')
NEG = np.float32(-1e9)


def log(*a):
    print(*a, file=sys.stderr, flush=True)


def load(path: str, sr: int, ch: int) -> torch.Tensor:
    raw = subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-i', path, '-f', 'f32le', '-ac', str(ch), '-ar', str(sr), '-'], capture_output=True, check=True).stdout
    return torch.from_numpy(np.frombuffer(raw, np.float32).reshape(-1, ch).T.copy())


SEP = None


def vocals(path: str, cache: str | None) -> torch.Tensor:
    global SEP
    if cache and os.path.exists(cache):
        return load(cache, SR, 1)
    if SEP is None:
        from demucs.api import Separator

        SEP = Separator(model='htdemucs', device='mps' if torch.backends.mps.is_available() else 'cpu', progress=False)
    wav = load(path, SEP.samplerate, 2)
    _, stems = SEP.separate_tensor(wav, SEP.samplerate)
    v = F.resample(stems['vocals'].mean(0, keepdim=True).cpu(), SEP.samplerate, SR)
    if cache:
        subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', cache], input=v.numpy().astype(np.float32).tobytes(), check=True)
    return v


def norm(s: str) -> list[str]:
    s = s.lower().replace('đ', 'dj')
    s = ''.join(c for c in unicodedata.normalize('NFKD', s) if not unicodedata.combining(c))
    return re.findall(r'[a-z]+', s)


def emissions(model, wav: torch.Tensor) -> np.ndarray:
    """log-vjerovatnoće slova po okviru (20 ms), u komadima od 15 s s 2 s okoline."""
    n = wav.size(1)
    step, ctx = 15 * SR, 2 * SR
    out = []
    with torch.inference_mode():
        for s in range(0, n, step):
            a, b = max(0, s - ctx), min(n, s + step + ctx)
            em, _ = model(wav[:, a:b])
            fr = em.size(1) / (b - a)
            lo = round((s - a) * fr)
            hi = lo + round((min(n, s + step) - s) * fr)
            out.append(em[0, lo:hi])
    return torch.log_softmax(torch.cat(out), -1).numpy()


def words(path: str) -> list[tuple[float, str]]:
    """Whisper zapis vokala, riječ po riječ: (početak, riječ). Bez mlx-whispera prazno."""
    if os.environ.get('FA_HINTS') == '0':
        return []
    try:
        import mlx_whisper
    except ImportError:
        return []
    r = mlx_whisper.transcribe(path, path_or_hf_repo=WHISPER, language='hr', condition_on_previous_text=False, word_timestamps=True)
    out = [(float(w['start']), ''.join(norm(w['word']))) for s in r['segments'] for w in s.get('words', [])]
    return [x for x in out if x[1]]


def hints(W: list[tuple[float, str]], rows: list[str], T: int, sec: float, thr=0.7, win=1.5) -> np.ndarray | None:
    """nagovještaj po (okvir, red): gdje zapis liči na red (lokalni vrh sličnosti ≥ thr)"""
    if not W:
        return None
    bo = np.zeros((T, len(rows)), np.float32)
    for k, l in enumerate(rows):
        tg, n = ''.join(norm(l)), len(norm(l))
        if len(tg) < HMIN:
            continue
        sc = [max([SequenceMatcher(None, tg, ''.join(x[1] for x in W[i:i + m])).ratio() for m in (n - 1, n, n + 1) if m >= 1 and i + m <= len(W)] or [0]) for i in range(len(W))]
        for i, r in enumerate(sc):
            if r >= thr and r >= max(sc[max(0, i - 2):i + 3]):
                a, b = int((W[i][0] - win) / sec), int((W[i][0] + win) / sec)
                bo[max(0, a):min(T, b), k] = 1
    return bo


def progress(em: np.ndarray, toks: list[list[int]], stanza_of: list[int], bonus: np.ndarray | None):
    """Viterbi s napretkom. Sloj l = strofe 0..l-1 otpjevane; u sloju: punilo (nepoznato
    pjevanje), ponovljeni redovi otpjevanih strofa (ulaz ENTER/MID) i nova strofa l (red po red).
    Vraća pojave redova: {k, new, s, e, c: [(početak, kraj, p) po slovu]} u okvirima."""
    T, L = em.shape[0], len(toks)
    S = max(stanza_of) + 1
    first = [min(k for k in range(L) if stanza_of[k] == s) for s in range(S)]
    last = [max(k for k in range(L) if stanza_of[k] == s) for s in range(S)]
    inst, idx = [], {}
    for lay in range(S + 1):
        for k in range(L):
            kind = 0 if stanza_of[k] < lay else 1 if lay < S and stanza_of[k] == lay else -1
            if kind >= 0:
                idx[(lay, k, kind)] = len(inst)
                inst.append((lay, k, kind))
    I = len(inst)
    tok, rel, own = [], [], []
    ioff = np.zeros(I, np.int64)
    for i, (_, k, _) in enumerate(inst):
        ioff[i] = len(tok)
        for j, c in enumerate(toks[k]):
            tok += [c, 0]
            rel += [2 * j, 2 * j + 1]
            own += [i, i]
    N = len(tok)
    tok, rel, own = np.array(tok), np.array(rel), np.array(own)
    lc = ioff + 2 * np.array([len(toks[k]) for _, k, _ in inst]) - 2
    lb = lc + 1
    ok1 = rel > 0
    ok2 = np.zeros(N, bool)
    ok2[2:] = (rel[2:] % 2 == 0) & (rel[2:] >= 2) & (tok[2:] != tok[:-2])
    ilay = np.array([lay for lay, _, _ in inst])
    iline = np.array([k for _, k, _ in inst])
    fcost = np.full(I, NEG, np.float32)
    pred = np.full(I, -1, np.int64)
    for i, (lay, k, kind) in enumerate(inst):
        if kind == 0:
            fcost[i] = (ENTER if k == first[stanza_of[k]] else MID) - SHORT * max(0, 10 - len(toks[k]))
            if k > 0 and stanza_of[k - 1] < lay:
                pred[i] = idx[(lay, k - 1, 0)]
        elif k == first[lay]:
            fcost[i] = 0.0
            if lay > 0:
                pred[i] = idx[(lay - 1, last[lay - 1], 1)]
        else:
            pred[i] = idx[(lay, k - 1, 1)]
    hw = np.array([HINT if kind == 1 else RHINT for _, _, kind in inst], np.float32)
    fsrc = [[i for i, (l2, _, kd) in enumerate(inst) if l2 == lay and kd == 0] + ([idx[(lay - 1, last[lay - 1], 1)]] if lay > 0 else []) for lay in range(S + 1)]
    hasp, pp = pred >= 0, np.maximum(pred, 0)
    fill = np.maximum(em[:, 0], STAR).astype(np.float32)
    choice = np.zeros((T, N), np.int8)
    exarg = np.zeros((T, I), np.int8)
    fback = np.full((T, S + 1), -1, np.int32)
    V = np.full(N, NEG, np.float32)
    i0 = idx[(0, first[0], 1)]
    V[ioff[i0]] = em[0, tok[ioff[i0]]]
    Fv = np.full(S + 1, NEG, np.float32)
    Fv[0] = fill[0]
    for t in range(1, T):
        ec, eb = V[lc], V[lb]
        ex = np.maximum(ec, eb)
        exarg[t - 1] = eb > ec
        best = V.copy()
        code = np.zeros(N, np.int8)
        s1 = np.full(N, NEG, np.float32)
        s1[1:] = V[:-1]
        s1[~ok1] = NEG
        m = s1 > best
        best[m], code[m] = s1[m], 1
        s2 = np.full(N, NEG, np.float32)
        s2[2:] = V[:-2]
        s2[~ok2] = NEG
        m = s2 > best
        best[m], code[m] = s2[m], 2
        fromF = Fv[ilay] + fcost + (bonus[t, iline] * hw if bonus is not None else 0)
        fromP = np.where(hasp, ex[pp], NEG)
        bs, cs = best[ioff], code[ioff]
        m = fromF > bs
        bs, cs = np.where(m, fromF, bs), np.where(m, 3, cs)
        m = fromP > bs
        bs, cs = np.where(m, fromP, bs), np.where(m, 4, cs)
        best[ioff], code[ioff] = bs, cs
        choice[t] = code
        nF = Fv.copy()
        for lay in range(S + 1):
            src = fsrc[lay]
            if src:
                j = src[int(np.argmax(ex[src]))]
                if ex[j] > nF[lay]:
                    nF[lay] = ex[j]
                    fback[t, lay] = j
        Fv = nF + fill[t]
        V = best + em[t, tok]
    ec, eb = V[lc], V[lb]
    ex = np.maximum(ec, eb)
    exarg[T - 1] = eb > ec
    fin = [i for i, (lay, _, _) in enumerate(inst) if lay == S] + [idx[(S - 1, last[S - 1], 1)]]
    j = max(fin, key=lambda i: ex[i])
    st, fl = (int(lb[j] if exarg[T - 1, j] else lc[j]), -1) if ex[j] > Fv[S] else (-1, S)
    path = np.full(T, -1, np.int64)
    for t in range(T - 1, 0, -1):
        path[t] = st
        if st < 0:
            src = fback[t, fl]
            if src >= 0:
                st, fl = int(lb[src] if exarg[t - 1, src] else lc[src]), -1
            continue
        c = choice[t, st]
        if c == 1:
            st -= 1
        elif c == 2:
            st -= 2
        elif c == 3:
            fl, st = int(ilay[own[st]]), -1
        elif c == 4:
            p = int(pred[own[st]])
            st = int(lb[p] if exarg[t - 1, p] else lc[p])
    path[0] = st
    out, t = [], 0
    while t < T:
        if path[t] < 0:
            t += 1
            continue
        i = own[path[t]]
        u = t
        while u < T and path[u] >= 0 and own[path[u]] == i:
            u += 1
        chars: dict[int, list[int]] = {}
        for f in range(t, u):
            if rel[path[f]] % 2 == 0:
                chars.setdefault(int(rel[path[f]]) // 2, []).append(f)
        cl = [(min(fs), max(fs) + 1, float(np.mean(np.exp(em[fs, tok[ioff[i] + 2 * j]])))) for j, fs in sorted(chars.items())]
        if cl:
            out.append({'k': int(inst[i][1]), 'new': inst[i][2] == 1, 's': t, 'e': u, 'c': cl})
        t = u
    return out


def song(model, d: dict, job: dict) -> dict:
    rows, stanza_of, s = [], [], 0
    for l in (str(x).strip() for x in job['lines']):
        if not norm(l):
            if stanza_of and stanza_of[-1] == s:
                s += 1
            continue
        if not [c for w in norm(l) for c in w if c in d]:
            continue
        rows.append(l)
        stanza_of.append(s)
    stanza_of = [sorted(set(stanza_of)).index(x) for x in stanza_of]
    toks = [[d[c] for w in norm(l) for c in w if c in d] for l in rows]

    wav = vocals(job['audio'], job.get('vocals'))
    em = emissions(model, wav)
    # dug tekst × duga pjesma: okviri po dva (40 ms), da tabela unazad stane u memoriju
    n_states = 2 * sum(len(toks[k]) for k in range(len(rows))) * (max(stanza_of) + 2) // 2
    while em.shape[0] * n_states > 6e8:
        em = np.logaddexp(em[0:-1:2], em[1::2]) - np.log(2)
    T = em.shape[0]
    sec = wav.size(1) / SR / T

    tmp = None
    W: list[tuple[float, str]] = []
    try:
        if job.get('words') and os.path.exists(job['words']):
            W = [tuple(x) for x in json.load(open(job['words']))]
        elif os.environ.get('FA_HINTS') != '0':
            tmp = job['out'] + '.voc.wav'
            subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', tmp], input=wav.numpy().astype(np.float32).tobytes(), check=True)
            W = words(tmp)
            if job.get('words'):
                json.dump(W, open(job['words'], 'w'))
    except Exception as e:  # noqa: BLE001 — bez nagovještaja ide i dalje
        log(f'  whisper: {e}')
    finally:
        if tmp and os.path.exists(tmp):
            os.remove(tmp)

    occ = progress(em, toks, stanza_of, hints(W, rows, T, sec))
    if len({o['k'] for o in occ if o['new']}) < len(rows):
        raise RuntimeError('nisu svi redovi poravnani')
    # ponovljen red kraći od pjevanja ili odmah iza istog — nagovještaj ga zna nagomilati
    kept = []
    for o in occ:
        if not o['new']:
            if (o['e'] - o['s']) * sec < max(0.3, 0.06 * len(toks[o['k']])) or np.mean([x[2] for x in o['c']]) < RP:
                continue
            if kept and rows[kept[-1]['k']] == rows[o['k']] and (o['s'] - kept[-1]['e']) * sec < 1.0:
                continue
        kept.append(o)
    occ = kept
    out = []
    for o in occ:
        c = o['c']
        # početak: prvo sigurno slovo (p ≥ 0.5) minus slova prije njega — slaba slova na
        # početku reda znaju pobjeći unazad
        i = next((j for j, x in enumerate(c) if x[2] >= 0.5), int(np.argmax([x[2] for x in c])))
        start = max(o['s'], c[i][0] - int(i * 0.15 / sec)) * sec
        out.append({'t': round(max(0.0, start - LEAD), 2), 'l': rows[o['k']], 'e': round(o['e'] * sec, 2), 'p': round(float(np.mean([x[2] for x in c])), 3)})
    low = sum(1 for o, x in zip(occ, out) if o['new'] and x['p'] < 0.15)
    out.sort(key=lambda x: x['t'])
    return {'lines': out, 'rows': len(rows), 'low': low, 'hints': len(W)}


def main() -> None:
    jobs = json.load(open(sys.argv[1], encoding='utf-8'))
    bundle = torchaudio.pipelines.MMS_FA
    model = bundle.get_model(with_star=False)
    d = bundle.get_dict(star=None)
    for job in jobs:
        t = time.time()
        try:
            r = song(model, d, job)
            with open(job['out'], 'w', encoding='utf-8') as f:
                json.dump(r, f, ensure_ascii=False)
            log(f"✓ {os.path.basename(job['out'])}  {len(r['lines'])} pojava ({r['rows']} redova, {r['hints']} riječi zapisa)  {time.time() - t:.0f}s")
        except Exception as e:  # noqa: BLE001
            log(f"✖ {os.path.basename(job['out'])}  {e}")


if __name__ == '__main__':
    main()

#!/usr/bin/env python3
"""Generate rhythm charts (notes + rolls) for the three tracks from real onset analysis.

Outputs charts.json / charts.js and debug timeline PNGs.
"""
import subprocess, json, os, math
import numpy as np
from scipy.signal import stft
from PIL import Image, ImageDraw

SR = 22050
HOP = 256
NFFT = 1024
FR = SR / HOP

def load(path):
    p = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"],
                       capture_output=True, check=True)
    return np.frombuffer(p.stdout, dtype=np.float32).astype(np.float64)

def features(path):
    y = load(path)
    dur = len(y) / SR
    f, t, Z = stft(y, fs=SR, nperseg=NFFT, noverlap=NFFT - HOP, boundary=None, padded=False)
    lm = np.log1p(10 * np.abs(Z))
    d = np.maximum(0, np.diff(lm, axis=1))
    d = np.concatenate([np.zeros((d.shape[0], 1)), d], axis=1)
    sm = lambda a: np.convolve(a, np.array([.25, .5, .25]), mode='same')
    tot = sm(d.sum(0))
    lo = sm(d[f < 140].sum(0))
    hi = sm(d[f >= 2000].sum(0))
    return dur, tot, lo, hi

def sample(arr, tt, w=0.045):
    i0 = int((tt - w) * FR); i1 = int((tt + w) * FR) + 1
    i0 = max(0, i0); i1 = min(len(arr), i1)
    if i1 <= i0: return 0.0
    return float(arr[i0:i1].max())

# ---------------------------------------------------------------------------
# Song definitions (tempo / phase measured from onset analysis — see README)
# ---------------------------------------------------------------------------
SONGS = [
    dict(
        id="catlife", file="audio/cat_life.mp3",
        title="Cat life", bpm=120.0, phase=0.064, unit=0.25,      # 8th note grid
        # 曲は34小節（68.0秒）のループ。2小節ぶんの頭（0–4.06s）を除いた1周をまるごと使う。
        # 終わりはループ境界 68.06s（フレーズの切れ目）。
        playFrom=4.06, playTo=68.06,
        rollPlan=[[56.2, 60.0]],
        hot=[[56.2, 66.0]],
        charts=[
            dict(id="easy", label="かんたん", stars=2, kind="cat_easy"),
            dict(id="normal", label="ふつう", stars=3, kind="cat_normal"),
        ],
    ),
    dict(
        id="shiningstar", file="audio/shining_star_short.mp3",
        title="シャイニングスター", bpm=157.99, phase=0.003, unit=60.0 / 157.99 / 4,   # 16th grid
        # イントロ（3.04s〜）→ Aメロ（9.65s〜）→ Bメロ（22.0s〜）→ サビ（35.3s〜65.32s）。
        # サビの歌い切り「トキメキを感じて」の余韻が終わる 65.32s（43小節目の頭）で終わる。
        # 歌詞のフレーズ途中（LaLaLa の前）で切らない。
        playFrom=3.05, playTo=65.32,
        rollPlan=[[56.25, 58.0]],
        hot=[[35.29, 65.32]],
        charts=[
            dict(id="normal", label="ふつう", stars=3, kind="star_normal"),
            dict(id="hard", label="むずかしい", stars=4, kind="star_hard"),
        ],
    ),
    dict(
        id="fantasy15", file="audio/fantasy15.mp3",
        title="駆け抜ける戦場の嵐", bpm=120.0, phase=0.007, unit=1.0 / 6.0,   # 1/6s = triplet-8th grid
        # 後半のAメロ（64.0s〜）→ 大サビ（88.0s〜112.0s）→ 原曲のアウトロが自然に消える 120.0s まで。
        # 原曲自体がループ用の曲で、112.0s からは冒頭テーマの再現アウトロがフェードしていく。
        playFrom=64.0, playTo=120.0,
        rollPlan=[[100.1, 104.0]],
        hot=[[88.0, 112.0]],
        charts=[
            dict(id="hard", label="むずかしい", stars=4, kind="fant_hard"),
            dict(id="oni", label="おに", stars=5, kind="fant_oni"),
        ],
    ),
]

# ---------------------------------------------------------------------------
# Difficulty recipes
#   step   : candidate slot every `step` base units (1 = base unit grid, 2 = every other unit)
#   density: target fraction of candidate slots used
#   minGap : minimum gap between notes (ms)
#   blueMax: cap on ka (blue) share of notes
#   beatBonus: score bonus for notes on the beat (metric accent)
#   sub16  : optional pickup slots between candidate slots (strong onsets only)
#   runMax : max consecutive notes in a fast run (rest breaks inserted beyond it)
# ---------------------------------------------------------------------------
RECIPES = {
    "cat_easy":   dict(step=1, density=0.38, minGap=240, blueMax=0.17, beatBonus=0.45, sub16=False, runMax=3, fastMs=290),
    "cat_normal": dict(step=1, density=0.62, minGap=120, blueMax=0.30, beatBonus=0.35, sub16=True, sub16_quantile=0.90, sub16_max=0.30, runMax=7, fastMs=150),
    "star_normal": dict(step=2, density=0.62, minGap=115, blueMax=0.30, beatBonus=0.35, sub16=True, sub16_quantile=0.86, sub16_max=0.30, runMax=6, fastMs=150),
    "star_hard":  dict(step=1, density=0.42, minGap=88, blueMax=0.36, beatBonus=0.35, sub16=False, runMax=7, fastMs=150),
    "fant_hard":  dict(step=1, density=0.46, minGap=160, blueMax=0.34, beatBonus=0.40, sub16=False, runMax=4, fastMs=200),
    "fant_oni":   dict(step=1, density=0.66, minGap=80, blueMax=0.36, beatBonus=0.35, sub16=False, runMax=8, fastMs=200),
}


def make_chart(song, chart, feats):
    dur, tot, lo, hi = feats
    unit = song["unit"]; ph = song["phase"]
    rec = RECIPES[chart["kind"]]
    step = rec["step"]
    beat_sec = 60.0 / song["bpm"]
    # 終わり際は最後の FADE_OUT 秒で音量を絞ってフェードアウトするため、
    # 譜面のノーツもその手前（playTo - FADE_OUT）で終わらせる（無音の死角で叩かせない）。
    fade_out = song.get("fadeOut", 2.0)
    note_end = song["playTo"] - fade_out
    k0 = int(math.ceil((song["playFrom"] - ph) / unit))
    k1 = int(math.floor((note_end - ph) / unit))
    rolls = [r for r in song["rollPlan"]]
    def in_roll(t, pad=0.12):
        for a, b in rolls:
            if a - pad <= t <= b + pad: return True
        return False

    slots = []
    for k in range(k0, k1 + 1):
        if k % step != 0: continue
        tt = ph + k * unit
        if in_roll(tt): continue
        s = sample(tot, tt, 0.05)
        l = sample(lo, tt, 0.05)
        h = sample(hi, tt, 0.05)
        slots.append(dict(k=k, t=tt, s=s, lo=l, hi=h, sub=False))

    S = np.array([x["s"] for x in slots])
    sd = float(np.std(S)) or 1.0
    mean = float(np.mean(S))
    jit = lambda k: ((math.sin(k * 12.9898) * 43758.5453) % 1.0) - 0.5
    for x in slots:
        pos = ((x["t"] - ph) / beat_sec) % 1.0
        on_beat = pos < 0.08 or pos > 0.92
        x["on_beat"] = on_beat
        x["v"] = (x["s"] - mean) / sd + (rec["beatBonus"] if on_beat else 0.0) + jit(x["k"]) * 0.12

    # pickup slots (sub-16th) for normal charts
    if rec.get("sub16"):
        q = float(np.quantile(S, rec["sub16_quantile"]))
        for k in range(k0, k1 + 1):
            if k % step == 0: continue
            tt = ph + k * unit
            if in_roll(tt): continue
            s = sample(tot, tt, 0.035)
            if s >= q:
                slots.append(dict(k=k, t=tt, s=s, lo=sample(lo, tt, 0.035), hi=sample(hi, tt, 0.035), sub=True,
                                  on_beat=False, v=(s - mean) / sd * 0.8 + jit(k) * 0.12))

    base_slots = [x for x in slots if not x["sub"]]
    target = int(round(len(base_slots) * rec["density"]))
    cand = sorted(slots, key=lambda x: -x["v"])
    minGap = rec["minGap"] / 1000.0
    chosen = []
    sub_added = 0
    max_sub = int(len(base_slots) * rec["density"] * rec.get("sub16_max", 0))
    def free(tt, gap=minGap):
        for c in chosen:
            if abs(c["t"] - tt) < gap: return False
        return True
    for x in cand:
        if x["sub"]:
            if sub_added >= max_sub: continue
            if free(x["t"]):
                chosen.append(x); sub_added += 1
            continue
        if len(chosen) - sub_added >= target: continue
        if free(x["t"]):
            chosen.append(x)

    # ---- run limiting: break long fast runs with rests ----
    fast = rec["fastMs"] / 1000.0
    runMax = rec["runMax"]
    changed = True
    guard = 0
    while changed and guard < 40:
        changed = False; guard += 1
        chosen.sort(key=lambda x: x["t"])
        i = 0
        while i < len(chosen):
            j = i
            while j + 1 < len(chosen) and (chosen[j + 1]["t"] - chosen[j]["t"]) < fast:
                j += 1
            run_len = j - i + 1
            if run_len > runMax:
                # drop the weakest interior note (not the first/last)
                interior = chosen[i + 1:j]
                if interior:
                    w = min(interior, key=lambda x: x["v"])
                    chosen.remove(w); changed = True
                    break
            i = j + 1
        # also remove notes too close after a removal (min gap)
        for a, b in zip(list(chosen), list(chosen)[1:]):
            if b["t"] - a["t"] < minGap - 1e-6:
                w = a if (a["sub"] and not b["sub"]) else (b if (b["sub"] and not a["sub"]) else min([a, b], key=lambda x: x["v"]))
                chosen.remove(w); changed = True; break
    chosen.sort(key=lambda x: x["t"])

    # ---- colors ----
    notes = []
    for x in chosen:
        pos = ((x["t"] - ph) / beat_sec) % 1.0
        off8 = 0.30 < pos < 0.70  # the "and" of the beat
        if x["on_beat"]:
            k = 0
            blue_score = -1.0
        else:
            # blueness: high band dominance, offbeats preferred
            ratio = x["hi"] / (x["lo"] + 0.3)
            blue_score = ratio + (0.6 if off8 else 0.0) + (0.4 if x["sub"] else 0.0)
            k = 1 if ratio > 1.3 else 0
        notes.append(dict(t=x["t"], k=k, s=x["s"], blue_score=blue_score, sub=x["sub"], on_beat=x["on_beat"], off8=off8))
    total = len(notes)
    max_blue = int(round(total * rec["blueMax"]))
    blues = [n for n in notes if n["k"] == 1]
    if len(blues) > max_blue:
        # convert the least "blue" notes back to red
        blues_sorted = sorted(blues, key=lambda n: n["blue_score"])
        for n in blues_sorted[:len(blues) - max_blue]:
            n["k"] = 0
    # if too few blues, promote strongest offbeat red notes
    blues = [n for n in notes if n["k"] == 1]
    if len(blues) < max_blue:
        reds = [n for n in notes if n["k"] == 0 and not n["on_beat"] and n["blue_score"] > -0.5]
        reds.sort(key=lambda n: -n["blue_score"])
        for n in reds[:max_blue - len(blues)]:
            n["k"] = 1

    out_notes = [dict(t=int(round(n["t"] * 1000)), k=n["k"]) for n in notes]
    out_rolls = [dict(start=int(round(a * 1000)), end=int(round(b * 1000))) for a, b in rolls]
    return dict(id=chart["id"], label=chart["label"], stars=chart["stars"], notes=out_notes, rolls=out_rolls)


def debug_plot(song, chart, feats, out_png):
    dur, tot, lo, hi = feats
    W, H = 1600, 260
    im = Image.new("RGB", (W, H), (245, 242, 232))
    dr = ImageDraw.Draw(im)
    mx = float(tot.max())
    pts = []
    for x in range(W):
        t = x / W * dur
        i = min(len(tot) - 1, int(t * FR))
        pts.append((x, H - 20 - int(tot[max(0, i - 2):i + 3].mean() / mx * (H - 40))))
    dr.line(pts, fill=(150, 140, 120), width=1)
    for a, b in song["rollPlan"]:
        dr.rectangle([a / dur * W, 0, b / dur * W, H], outline=(120, 160, 120))
    for a, b in song["hot"]:
        dr.line([(a / dur * W, 4), (a / dur * W, 12)], fill=(180, 60, 60), width=2)
        dr.line([(b / dur * W, 4), (b / dur * W, 12)], fill=(180, 60, 60), width=2)
    for n in chart["notes"]:
        x = n["t"] / 1000 / dur * W
        y = 8 if n["k"] == 0 else 20
        dr.ellipse([x - 2, y - 2, x + 2, y + 2], fill=(190, 60, 50) if n["k"] == 0 else (50, 90, 170))
    for r in chart["rolls"]:
        x0 = r["start"] / 1000 / dur * W; x1 = r["end"] / 1000 / dur * W
        dr.line([(x0, 30), (x1, 30)], fill=(60, 140, 70), width=3)
    for s in range(0, int(dur) + 1, 10):
        x = s / dur * W
        dr.line([(x, H - 14), (x, H - 6)], fill=(90, 90, 90))
        dr.text((x + 2, H - 14), str(s), fill=(60, 60, 60))
    im.save(out_png)


def main():
    out = {"songs": []}
    os.makedirs("tools/debug", exist_ok=True)
    for song in SONGS:
        feats = features(song["file"])
        dur = feats[0]
        entry = dict(
            id=song["id"], title=song["title"], audio="audio/" + os.path.basename(song["file"]),
            bpm=round(song["bpm"], 2), durationMs=int(round(dur * 1000)),
            playFrom=int(song["playFrom"] * 1000), playTo=int(song["playTo"] * 1000),
            hot=[[int(a * 1000), int(b * 1000)] for a, b in song["hot"]],
            charts=[],
        )
        for chart in song["charts"]:
            c = make_chart(song, chart, feats)
            entry["charts"].append(c)
            n = len(c["notes"]); span = (c["notes"][-1]["t"] - c["notes"][0]["t"]) / 1000
            don = sum(1 for x in c["notes"] if x["k"] == 0)
            print(f"{song['id']:12s} {c['label']:6s} notes={n:4d} don={don:4d} ka={n-don:4d} span={span:5.1f}s nps={n/span:.2f} first={c['notes'][0]['t']} last={c['notes'][-1]['t']} rolls={[(r['start'],r['end']) for r in c['rolls']]}")
            gaps = np.diff([x["t"] for x in c["notes"]])
            if len(gaps): print("     gaps min/med/p5/mean:", int(gaps.min()), int(np.median(gaps)), int(np.percentile(gaps, 5)), round(float(gaps.mean())))
            dd = []
            for s0 in range(0, int(dur), 10):
                cnt = sum(1 for x in c["notes"] if s0 * 1000 <= x["t"] < (s0 + 10) * 1000)
                dd.append(cnt)
            print("     /10s:", dd)
            debug_plot(song, c, feats, f"tools/debug/{song['id']}_{c['id']}.png")
        out["songs"].append(entry)
    json.dump(out, open("charts.json", "w"), ensure_ascii=False, separators=(",", ":"))
    with open("charts.js", "w", encoding="utf-8") as fh:
        fh.write("window.MOCHI_CHARTS = " + json.dumps(out, ensure_ascii=False, separators=(",", ":")) + ";\n")
    print("wrote charts.json / charts.js", os.path.getsize("charts.js"), "bytes")

if __name__ == "__main__":
    main()

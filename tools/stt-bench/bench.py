"""
VoiceNest speech-to-text benchmark.

Runs every clip listed in refs.csv through each provider whose API key is set,
then scores the transcripts against your hand-written references (WER + CER,
with Arabic-aware normalization). Writes results.csv and prints a summary.

Usage:
    pip install requests jiwer
    # ffmpeg must be installed (used to convert phone .m4a to .mp3)
    export COHERE_API_KEY=...  GROQ_API_KEY=...  ELEVENLABS_API_KEY=...  MISTRAL_API_KEY=...
    python bench.py clips/ refs.csv            # all providers with a key
    python bench.py clips/ refs.csv --only cohere_ar groq_v3

refs.csv columns:  file,type,reference
    file       name of the audio file inside clips/
    type       egy | mix | en      (Egyptian Arabic / Arabic-English mix / English)
    reference  exactly what was said, typed by hand. Write English words in Latin
               letters (e.g. "عندي meeting بكرة الساعة 5") so mixed speech is scored fairly.
"""
import argparse
import csv
import os
import re
import subprocess
import sys
import tempfile
import time
from pathlib import Path

import requests

try:
    import jiwer
except ImportError:
    sys.exit("pip install jiwer")

# --------------------------------------------------------------------------- providers
# Each provider: (env var for key, seconds to wait between calls, function)
# Waits keep you under the free-tier per-minute limits.


def _post(url, headers, files, data, timeout=120):
    r = requests.post(url, headers=headers, files=files, data=data, timeout=timeout)
    if r.status_code != 200:
        raise RuntimeError(f"HTTP {r.status_code}: {r.text[:300]}")
    return r.json()


def cohere(model):
    def run(path, key, lang):
        with open(path, "rb") as f:
            j = _post(
                "https://api.cohere.com/v2/audio/transcriptions",
                {"Authorization": f"Bearer {key}"},
                {"file": (Path(path).name, f, "audio/mpeg")},
                {"model": model, "language": lang or "ar"},   # Cohere requires a language
            )
        return j.get("text", "")
    return run


# Example of how mixed notes should be written (English in Latin letters). Whisper copies the
# style of its prompt. Deliberately uses words that are NOT in the test sentences.
MIX_PROMPT = "بعتلك الfile على الgroup وهنعمل call بالليل"


def groq(model, prompt=None):
    def run(path, key, lang):
        data = {"model": model, "temperature": "0"}
        if lang:
            data["language"] = lang
        if prompt:
            data["prompt"] = prompt
        with open(path, "rb") as f:
            j = _post(
                "https://api.groq.com/openai/v1/audio/transcriptions",
                {"Authorization": f"Bearer {key}"},
                {"file": (Path(path).name, f, "audio/mpeg")},
                data,
            )
        return j.get("text", "")
    return run


def elevenlabs(path, key, lang):
    with open(path, "rb") as f:
        j = _post(
            "https://api.elevenlabs.io/v1/speech-to-text",
            {"xi-api-key": key},
            {"file": (Path(path).name, f, "audio/mpeg")},
            {"model_id": "scribe_v2", **({"language_code": lang} if lang else {})},
        )
    return j.get("text", "")


def mistral(path, key, lang):
    with open(path, "rb") as f:
        j = _post(
            "https://api.mistral.ai/v1/audio/transcriptions",
            {"Authorization": f"Bearer {key}"},
            {"file": (Path(path).name, f, "audio/mpeg")},
            {"model": "voxtral-mini-latest", **({"language": lang} if lang else {})},
        )
    return j.get("text", "")


PROVIDERS = {
    #  name           env var               wait  function
    "cohere_ar":    ("COHERE_API_KEY",      13.0, cohere("cohere-transcribe-arabic-07-2026")),
    "cohere_base":  ("COHERE_API_KEY",      13.0, cohere("cohere-transcribe-03-2026")),
    "groq_v3":      ("GROQ_API_KEY",         3.5, groq("whisper-large-v3")),
    "groq_turbo":   ("GROQ_API_KEY",         3.5, groq("whisper-large-v3-turbo")),
    "groq_v3_prompt": ("GROQ_API_KEY",       3.5, groq("whisper-large-v3", MIX_PROMPT)),
    "elevenlabs":   ("ELEVENLABS_API_KEY",   1.0, elevenlabs),
    "mistral":      ("MISTRAL_API_KEY",      1.0, mistral),
}

# --------------------------------------------------------------------------- scoring
AR_DIACRITICS = re.compile(r"[ؐ-ًؚ-ٰٟۖ-ۭ]")
PUNCT = re.compile(r"[^\w\s%]", re.UNICODE)

# Hesitation sounds and filler words, ignored on BOTH sides when scoring, so it doesn't
# matter whether you typed them in the reference or a model kept/dropped them.
# Written in normalized form (ا not أ/آ). Edit this list as a team, then keep it fixed.
FILLERS = {
    "اه", "ااه", "اا", "امم", "اممم", "مم", "ممم", "ههه",
    "uh", "um", "umm", "uhm", "hmm", "erm", "ah", "eh",
    "يعني",          # usually a filler; remove this line if you want it scored
}

# Same word, different common spelling (written in normalized form: ة→ه, ى→ي, أ→ا).
# Only add pairs that can never mean different things. Fix the list before comparing models.
SPELLING = {
    "معاد": "ميعاد",
    "انهارده": "النهارده",
    "كدا": "كده", "دا": "ده",
    "الجي": "الجاي",
    "الي": "اللي",
}

# Spoken numbers -> digits, so "الساعه تلاته" and "الساعه 3" match (normalized spellings).
# Left out on purpose because they are also common words: "واحد" (someone), "ست" (lady), "تمن" (price).
NUMBER_WORDS = {
    "اتنين": "2", "اثنين": "2", "تلاته": "3", "ثلاثه": "3", "تلات": "3", "اربعه": "4", "اربع": "4",
    "خمسه": "5", "خمس": "5", "سته": "6", "سبعه": "7", "سبع": "7", "تمانيه": "8", "ثمانيه": "8",
    "تسعه": "9", "تسع": "9", "عشره": "10", "حداشر": "11", "اتناشر": "12", "عشرين": "20",
    "two": "2", "three": "3", "four": "4", "five": "5", "six": "6", "seven": "7", "eight": "8",
    "nine": "9", "ten": "10", "eleven": "11", "twelve": "12", "twenty": "20",
}


def normalize(text: str) -> str:
    """Arabic-aware normalization so spelling variants don't count as errors."""
    t = text or ""
    t = AR_DIACRITICS.sub("", t)
    t = t.replace("ـ", "")                      # tatweel ـ
    t = re.sub("[إأآٱ]", "ا", t)
    t = t.replace("ى", "ي").replace("ة", "ه").replace("ؤ", "و").replace("ئ", "ي")
    t = t.translate(str.maketrans("٠١٢٣٤٥٦٧٨٩", "0123456789"))
    # A prefix written as its own word gets attached to the next word:
    # "ال meeting" = "الmeeting", "لل report" = "للreport", "و عيش" = "وعيش", "ب mix" = "بmix"
    # "في" before a word is said and written as "ف" in Egyptian ("ف المواصلات"), so treat them the same.
    t = re.sub(r"(?<!\S)في(?=\s)", "ف", t)
    t = re.sub(r"(?<!\S)(ال|لل|و|ف|ب)\s+", r"\1", t)
    t = PUNCT.sub(" ", t).lower()
    t = re.sub(r"بقا\b", "بقي", t)                    # بقا/تبقا/هيبقا = بقى/تبقى/هيبقى
    words = [SPELLING.get(w, NUMBER_WORDS.get(w, w)) for w in t.split()]
    return " ".join(w for w in words if w not in FILLERS)


def scores(ref: str, hyp: str):
    r, h = normalize(ref), normalize(hyp)
    if not r:
        return None, None
    return round(100 * jiwer.wer(r, h or " "), 1), round(100 * jiwer.cer(r, h or " "), 1)


# --------------------------------------------------------------------------- audio
def find_clip(clips_dir: str, name: str) -> Path:
    """Find a clip even if capitals or the extension differ (e.g. refs say jana_01.m4a, disk has Jana_01.mp4)."""
    p = Path(clips_dir) / name
    if p.exists():
        return p
    stem = Path(name).stem.lower()
    hits = sorted(f for f in Path(clips_dir).iterdir() if f.is_file() and f.stem.lower() == stem)
    if len(hits) > 1:
        print(f"warning: {len(hits)} files for '{name}' ({', '.join(h.name for h in hits)}), using {hits[0].name}")
    if hits:
        return hits[0]
    raise FileNotFoundError(f"no audio file for '{name}' in {clips_dir}")


def to_mp3(src: Path, tmpdir: str) -> str:
    """Convert anything (phone .m4a etc.) to 16 kHz mono mp3, which every provider accepts."""
    out = os.path.join(tmpdir, src.stem + ".mp3")
    if not os.path.exists(out):
        subprocess.run(
            ["ffmpeg", "-y", "-loglevel", "fatal", "-i", str(src), "-ac", "1", "-ar", "16000", out],
            check=True,
        )
    return out


# --------------------------------------------------------------------------- main
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("clips_dir")
    ap.add_argument("refs_csv")
    ap.add_argument("--only", nargs="*", help="provider names to run")
    ap.add_argument("--lang", default="bytype",
                    help="language hint: 'bytype' (default) sends en for clips of type en and ar for the rest; "
                         "'auto' sends no hint (the model detects it; Cohere still gets ar); "
                         "or a fixed code like ar to send the same hint for every clip")
    ap.add_argument("--out", default="results.csv")
    args = ap.parse_args()

    rows = list(csv.DictReader(open(args.refs_csv, encoding="utf-8-sig")))
    missing = []
    for row in rows:
        try:
            row["path"] = find_clip(args.clips_dir, row["file"])
        except FileNotFoundError:
            missing.append(row["file"])
    if missing:
        print(f"Skipping {len(missing)} rows with no matching audio file: {', '.join(missing)}")
        rows = [r for r in rows if "path" in r]
    names = args.only or list(PROVIDERS)
    active = []
    for n in names:
        env, wait, fn = PROVIDERS[n]
        key = os.environ.get(env)
        if key:
            active.append((n, key, wait, fn))
        else:
            print(f"skip {n}: {env} not set")
    if not active:
        sys.exit("No API keys set.")

    results = []
    fields = ["provider", "file", "type", "wer", "cer", "seconds", "reference", "hypothesis", "error"]
    # Rows are written as they come, so stopping early (Ctrl+C) keeps what was done.
    with open(args.out, "w", newline="", encoding="utf-8-sig") as out, \
            tempfile.TemporaryDirectory() as tmp:          # utf-8-sig opens cleanly in Excel
        writer = csv.DictWriter(out, fieldnames=fields)
        writer.writeheader()
        try:
            for name, key, wait, fn in active:
                print(f"\n== {name}")
                for row in rows:
                    try:
                        mp3 = to_mp3(row["path"], tmp)
                    except subprocess.CalledProcessError:
                        print(f"  {row['file']:<22} SKIPPED: ffmpeg could not read {row['path'].name}")
                        continue
                    if args.lang == "bytype":
                        lang = "en" if row["type"] == "en" else "ar"
                    elif args.lang == "auto":
                        lang = None
                    else:
                        lang = args.lang
                    t0 = time.time()                       # time the API call only, not the conversion
                    try:
                        hyp, err = fn(mp3, key, lang), ""
                    except Exception as e:                 # keep going if one call fails
                        hyp, err = "", str(e)[:200]
                    secs = round(time.time() - t0, 2)
                    wer, cer = (None, None) if err else scores(row["reference"], hyp)
                    rec = dict(provider=name, file=row["file"], type=row["type"], wer=wer, cer=cer,
                               seconds=secs, reference=row["reference"], hypothesis=hyp, error=err)
                    results.append(rec)
                    writer.writerow(rec)
                    out.flush()
                    shown = f"ERROR {err}" if err else f"WER {wer!s:>6}  {secs:>5}s  {hyp[:60]}"
                    print(f"  {row['file']:<22} {shown}")
                    time.sleep(wait)
        except KeyboardInterrupt:
            print("\nStopped early. Results so far are saved.")

    if not results:
        sys.exit("No results.")

    # summary: mean WER per provider per clip type (failed calls are excluded and counted)
    print(f"\nMean WER % (lower is better)  ->  saved to {args.out}")
    types = sorted({r["type"] for r in results})
    print(f"{'provider':<14}" + "".join(f"{t:>8}" for t in types) + f"{'all':>8}{'avg s':>8}{'clips':>7}{'errors':>8}")

    def mean(xs):
        return f"{sum(xs) / len(xs):.1f}" if xs else "-"

    for name, *_ in active:
        mine = [r for r in results if r["provider"] == name]
        ok = [r for r in mine if not r["error"] and r["wer"] is not None]
        if not mine:
            continue
        cells = [mean([r["wer"] for r in ok if r["type"] == t]) for t in types]
        print(f"{name:<14}" + "".join(f"{c:>8}" for c in cells)
              + f"{mean([r['wer'] for r in ok]):>8}{mean([r['seconds'] for r in ok]):>8}"
              + f"{len(ok):>7}{len(mine) - len(ok):>8}")
    print("\nIf a model has errors, rerun just that model with --only to fill the gaps.")
    print("Read the transcripts in the CSV too: an English word written in Arabic letters counts "
          "as an error but may be fine for search.")


if __name__ == "__main__":
    main()

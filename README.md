# VoiceNest speech-to-text experiment

Goal: pick the transcription model using **our own voice notes** (Egyptian Arabic, Arabic–English mix, English), not other people's benchmarks.

## 1. Record the test set (≈30 min for the team)

1. Each teammate records the 15 sentences in `refs_template.csv` on their phone. Use the voice recorder app, or later our Expo app. Speak naturally, the way you'd really leave yourself a note.
2. Name each file `<name>_<number>.m4a`, e.g. `sara_07.m4a`, and put all the files in one `clips/` folder.
3. Copy `refs_template.csv` to `refs.csv` and duplicate the rows for each speaker, replacing `SPEAKER` with the name. If someone said a sentence differently, fix that row's reference to match **exactly** what they said.
4. Record a few **in a noisy place** (street, transport) and a few **quiet**. Optionally add a column for this.

Reference rules, so scoring is fair:
- Write English words in Latin letters (`الassignment`).
- Write numbers as digits.
- No punctuation needed.

Also add 5–10 sentences of your own: real things you'd capture, names of courses, places in Alexandria and so on. About 60–100 clips in total is enough to see clear differences.

## 2. Get free API keys

| Provider | Where | Free allowance (check when you sign up) |
|---|---|---|
| Cohere (Transcribe Arabic) | dashboard.cohere.com | Trial key: 5 calls/min, 1,000 calls/month |
| Groq (Whisper large-v3 / turbo) | console.groq.com | 20 req/min, 2,000/day, no card |
| ElevenLabs (Scribe v2) | elevenlabs.io → API keys | Free monthly credits, non-commercial |
| Mistral (Voxtral) | console.mistral.ai | Check the free "Experiment" plan |

Never put keys in the app or in git. Use environment variables.

**Budget the Cohere trial:** 100 clips × 2 Cohere models = 200 of the 1,000 monthly calls.

## 3. Run

```bash
pip install requests jiwer          # plus ffmpeg installed on your machine
export COHERE_API_KEY=... GROQ_API_KEY=... ELEVENLABS_API_KEY=... MISTRAL_API_KEY=...
python bench.py clips/ refs.csv                       # every provider with a key
python bench.py clips/ refs.csv --only cohere_ar groq_v3   # just some
```

What the script does:
- converts every clip to 16 kHz mono mp3 (Cohere doesn't accept m4a)
- sends it to each provider with language `ar`
- scores word error rate (WER) and character error rate (CER) after Arabic normalization (أ/إ/آ→ا, ة→ه, ى→ي, diacritics removed, Arabic digits converted, `الـ` and `و` joined)
- writes `results.csv` with every transcript
- prints mean WER by clip type and the average response time

The waits between calls keep you under each free-tier rate limit, so Cohere is slow: about 13 s per clip.

## 4. Read the results, not just the numbers

- **WER is harsh on mixed speech.** `meeting` written as `ميتنج` counts as wrong, even though a person, and our search, could live with it. Look at the `mix` rows by eye.
- **Check that the dialect is kept.** Some models rewrite Egyptian into formal Arabic (احنا → نحن). That's bad for a personal notes app.
- **Speed matters for the user experience.** It's the `avg s` column.
- **Look for hallucinations** on silent or very short clips.

Compare the three types (`egy`, `mix`, `en`) separately. Our survey says 39% of users would mix languages and 32% would speak Arabic only.

## 5. Optional: open-weight models on Google Colab (free GPU)

Only if you want an open-source option for the report, or for the future self-hosted version:

- **QwenCleo-ASR**, an Egyptian Arabic and code-switching fine-tune of Qwen3-ASR (1.7B): `pip install qwencleo-asr`, then
  ```python
  from qwencleo_asr import QwenCleoASR
  asr = QwenCleoASR()
  print(asr.transcribe("clip.wav").text)
  ```
  The model card links Colab notebooks.
- **Cohere Transcribe Arabic open weights**: `CohereLabs/cohere-transcribe-arabic-07-2026` on Hugging Face. Use the model card's quickstart.
- **Jais-ASR**: `IFM/Jais-ASR`. It's heavy (about 12 GB of GPU memory in bf16). Use the quantized versions on Colab.

Write the Colab outputs into the same `results.csv` format (provider, file, hypothesis), and score them with `bench.scores(ref, hyp)`.

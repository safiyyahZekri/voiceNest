// Smoke test for /embed (Milestone 3 checkpoint): "exam" must be much closer to
// "لازم اذاكر للامتحان بكرة" than to "اشتري عيش".
// Usage (from api/):
//   npm run smoke:embed                                  → local server must be running (npm run dev)
//   npm run smoke:embed -- https://voicenest-api-orcin.vercel.app
const base = (process.argv[2] ?? 'http://localhost:3000').replace(/\/$/, '');

async function embed(texts: string[], kind: 'document' | 'query') {
  const r = await fetch(`${base}/api/v1/embed`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ texts, kind }),
  });
  const j: any = await r.json();
  if (!r.ok) throw new Error(`HTTP ${r.status}: ${JSON.stringify(j)}`);
  return j as { vectors: number[][]; model: string };
}

const dot = (a: number[], b: number[]) => a.reduce((s, x, i) => s + x * b[i], 0); // vectors are unit length

async function main() {
  const query = await embed(['exam'], 'query');
  const notes = await embed(['لازم اذاكر للامتحان بكرة', 'اشتري عيش'], 'document');
  const related = dot(query.vectors[0], notes.vectors[0]);
  const unrelated = dot(query.vectors[0], notes.vectors[1]);

  console.log(`model: ${query.model}, vector size: ${query.vectors[0].length}`);
  console.log(`"exam" vs "لازم اذاكر للامتحان بكرة": ${related.toFixed(3)}`);
  console.log(`"exam" vs "اشتري عيش":               ${unrelated.toFixed(3)}`);
  console.log(related > unrelated + 0.05 ? 'PASS: related note is clearly closer' : 'FAIL: not clearly closer');
  process.exitCode = related > unrelated + 0.05 ? 0 : 1;
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});

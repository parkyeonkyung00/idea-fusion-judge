import { put, list } from "@vercel/blob";

const C = { c1: 20, c2: 25, c3: 20, c4: 15, c5: 20 };
const N = 11, J = 3;

function cleanScores(raw) {
  const out = {};
  if (!raw || typeof raw !== "object") return out;
  for (let t = 1; t <= N; t++) {
    const d = raw[t];
    if (!d || typeof d !== "object") continue;
    const s = {};
    for (const [k, max] of Object.entries(C)) {
      const v = Number(d.s?.[k]);
      if ([1, .8, .6, .4, .2].some(p => Math.round(max * p) === v)) s[k] = v;
    }
    const pen = Math.min(5, Math.max(0, Math.round(Number(d.pen) || 0)));
    const note = String(d.note ?? "").slice(0, 1000);
    out[t] = { s, pen, note };
  }
  return out;
}

async function latest() {
  const { blobs } = await list({ prefix: "v1/", limit: 1000 });
  const best = {};
  for (const b of blobs) {
    const m = /^v1\/(j[1-3]|config)-/.exec(b.pathname);
    if (!m) continue;
    const t = new Date(b.uploadedAt).getTime();
    if (!best[m[1]] || best[m[1]].t < t) best[m[1]] = { t, url: b.url };
  }
  const read = async k => best[k] ? (await fetch(best[k].url, { cache: "no-store" })).json() : null;
  const [config, ...judges] = await Promise.all(["config", "j1", "j2", "j3"].map(k => read(k).catch(() => null)));
  return { config, judges };
}

export default async function handler(req, res) {
  try {
    if (req.method === "GET") {
      const data = await latest();
      res.setHeader("Cache-Control", "public, s-maxage=5, stale-while-revalidate=5");
      return res.status(200).json(data);
    }
    if (req.method === "POST") {
      const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : (req.body || {});
      res.setHeader("Cache-Control", "no-store");
      if (body.kind === "judge") {
        const j = Number(body.judge);
        if (!(j >= 1 && j <= J)) return res.status(400).json({ error: "bad judge" });
        const doc = { judge: j, at: new Date().toISOString(), scores: cleanScores(body.scores) };
        await put(`v1/j${j}-${Date.now()}.json`, JSON.stringify(doc), { access: "public", addRandomSuffix: true, contentType: "application/json" });
        return res.status(200).json({ ok: true, at: doc.at });
      }
      if (body.kind === "config") {
        const teams = Array.from({ length: N }, (_, i) => ({
          name: String(body.teams?.[i]?.name ?? "").slice(0, 60),
          topic: String(body.teams?.[i]?.topic ?? "").slice(0, 120),
        }));
        const doc = { at: new Date().toISOString(), teams };
        await put(`v1/config-${Date.now()}.json`, JSON.stringify(doc), { access: "public", addRandomSuffix: true, contentType: "application/json" });
        return res.status(200).json({ ok: true });
      }
      return res.status(400).json({ error: "bad kind" });
    }
    res.setHeader("Allow", "GET, POST");
    return res.status(405).end();
  } catch (e) {
    console.error(e);
    return res.status(500).json({ error: "server error" });
  }
}

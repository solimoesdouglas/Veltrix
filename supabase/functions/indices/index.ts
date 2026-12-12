// Veltrix: busca CDI (12), Selic (11) e IPCA (433) no Banco Central para o site.
// Supabase > Edge Functions > Deploy a new function > Via Editor, nome "indices", cole este arquivo e clique em Deploy.
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};
const br = (d: Date) => `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
const iso = (s: string) => { const [d, m, a] = s.split("/"); return `${a}-${m}-${d}`; };

async function serie(n: number): Promise<{ data: string; valor: string }[]> {
  const f = new Date(), i = new Date(); i.setFullYear(i.getFullYear() - 9);
  const url = `https://api.bcb.gov.br/dados/serie/bcdata.sgs.${n}/dados?formato=json&dataInicial=${br(i)}&dataFinal=${br(f)}`;
  for (let t = 0; t < 3; t++) {
    const r = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 (Veltrix)", "Accept": "application/json", "Cache-Control": "no-cache" } });
    if (r.ok) { const j = await r.json(); if (Array.isArray(j) && j.length) return j; }
    await new Promise((ok) => setTimeout(ok, 1500 * (t + 1)));
  }
  throw new Error(`Banco Central não respondeu a série ${n}`);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const [cdi, selic, ipca] = await Promise.all([serie(12), serie(11), serie(433)]);
    const out = {
      atualizado: new Date().toISOString().slice(0, 10),
      fonte: "Banco Central do Brasil (SGS)",
      cdi: Object.fromEntries(cdi.map((x) => [iso(x.data), parseFloat(x.valor)])),
      selic: Object.fromEntries(selic.map((x) => [iso(x.data), parseFloat(x.valor)])),
      ipca: Object.fromEntries(ipca.map((x) => [iso(x.data).slice(0, 7), parseFloat(x.valor)])),
    };
    return new Response(JSON.stringify(out), { headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": "public, max-age=21600" } });
  } catch (e) {
    return new Response(JSON.stringify({ erro: String(e) }), { status: 502, headers: { ...CORS, "Content-Type": "application/json" } });
  }
});

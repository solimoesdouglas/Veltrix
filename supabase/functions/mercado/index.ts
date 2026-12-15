// Veltrix: notícias do mercado, cotações e alertas de alta e baixa por notificação.
// Supabase > Edge Functions > Deploy a new function > Via Editor, nome "mercado", cole este arquivo e clique em Deploy.
// Depois, em Details da função, DESLIGUE "Verify JWT with legacy secret" (a checagem automática chama a função sem login).
//
// Rotas:
//   GET  ?noticias=ultimas|mercado|negocios|internacional|economia|cripto
//   GET  ?cotacoes=IBOV,DOLAR,BTC,PETR4,MXRF11
//   GET  ?vapid=1                      chave pública das notificações (criada sozinha na primeira vez)
//   POST {acao:"inscrever", sub}       guarda o aparelho do usuário logado
//   POST {acao:"desinscrever", endpoint}
//   POST {acao:"teste"}                manda uma notificação de teste para o usuário logado
//   POST {acao:"verificar"}            chamado pelo agendamento (pg_cron) a cada 15 minutos
import { createClient } from "npm:@supabase/supabase-js@2";
import * as webpush from "jsr:@negrel/webpush@0.5.0";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};
const SITE = Deno.env.get("VX_SITE") || "https://solimoesdouglas.github.io/Veltrix/";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

const json = (o: unknown, status = 200, cache = "no-store") =>
  new Response(JSON.stringify(o), { status, headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": cache } });

const admin = () => createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

/* ---------------- notícias (RSS) ---------------- */
const gnews = (q: string) => `https://news.google.com/rss/search?q=${encodeURIComponent(q + " when:2d")}&hl=pt-BR&gl=BR&ceid=BR:pt-419`;
const FEEDS: Record<string, { rotulo: string; urls: string[] }> = {
  ultimas: { rotulo: "Últimas", urls: ["https://www.infomoney.com.br/feed/", gnews("mercado financeiro")] },
  mercado: { rotulo: "Mercado", urls: ["https://www.infomoney.com.br/mercados/feed/", gnews("ibovespa ações bolsa")] },
  negocios: { rotulo: "Negócios", urls: ["https://www.infomoney.com.br/business/feed/", gnews("empresas negócios")] },
  internacional: { rotulo: "Internacional", urls: ["https://www.infomoney.com.br/mundo/feed/", gnews("mercados globais Wall Street")] },
  economia: { rotulo: "Economia", urls: ["https://www.infomoney.com.br/economia/feed/", gnews("economia brasileira")] },
  cripto: { rotulo: "Cripto", urls: ["https://www.infomoney.com.br/tudo-sobre/criptomoedas/feed/", gnews("bitcoin criptomoedas")] },
};
type Noticia = { titulo: string; link: string; data: string; categoria: string; imagem: string; fonte: string };

const ENT: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
function texto(s = ""): string {
  return s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/<[^>]+>/g, " ")
    .replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e) => e[0] === "#" ? String.fromCodePoint(parseInt(e[1] === "x" || e[1] === "X" ? e.slice(2) : e.slice(1), e[1] === "x" || e[1] === "X" ? 16 : 10)) : ENT[e.toLowerCase()] ?? m)
    .replace(/\s+/g, " ").trim();
}
const tag = (xml: string, t: string) => { const m = xml.match(new RegExp(`<${t}(?:\\s[^>]*)?>([\\s\\S]*?)</${t}>`, "i")); return m ? m[1] : ""; };
function imagem(item: string): string {
  const pads = [
    /<media:content[^>]*url="([^"]+)"/i, /<media:thumbnail[^>]*url="([^"]+)"/i,
    /<enclosure[^>]*url="([^"]+\.(?:jpe?g|png|webp)[^"]*)"/i, /<enclosure[^>]*type="image[^"]*"[^>]*url="([^"]+)"/i,
    /<img[^>]*src=["']([^"']+)["']/i, /&lt;img[^&]*src=&quot;([^&]+)&quot;/i,
  ];
  for (const p of pads) { const m = item.match(p); if (m && /^https:\/\//.test(m[1])) return m[1].replace(/&amp;/g, "&"); }
  return "";
}
export function parseRss(xml: string, rotulo: string): Noticia[] {
  const fonteCanal = texto(tag(xml.split(/<item[\s>]/i)[0], "title"));
  return (xml.match(/<item[\s>][\s\S]*?<\/item>/gi) || []).map((it) => {
    let titulo = texto(tag(it, "title"));
    let fonte = texto(tag(it, "source")) || fonteCanal.replace(/\s*[-|].*$/, "");
    if (/news\.google\./.test(it) || /Google/.test(fonteCanal)) {
      const m = titulo.match(/^(.*) - ([^-]+)$/); if (m) { titulo = m[1]; fonte = fonte || m[2]; }
    }
    const d = new Date(texto(tag(it, "pubDate")) || texto(tag(it, "dc:date")) || Date.now());
    return {
      titulo, fonte, link: texto(tag(it, "link")) || (it.match(/<guid[^>]*>(https?:[^<]+)</i) || [])[1] || "",
      data: isNaN(+d) ? new Date().toISOString() : d.toISOString(),
      categoria: (texto(tag(it, "category")) || rotulo).slice(0, 24), imagem: imagem(it),
    };
  }).filter((n) => n.titulo && /^https?:\/\//.test(n.link));
}
const memo = new Map<string, { t: number; v: unknown }>();
async function cache<T>(k: string, ms: number, f: () => Promise<T>): Promise<T> {
  const c = memo.get(k); if (c && Date.now() - c.t < ms) return c.v as T;
  const v = await f(); memo.set(k, { t: Date.now(), v }); return v;
}
async function buscar(url: string, ms = 9000): Promise<Response> {
  const ac = new AbortController(); const t = setTimeout(() => ac.abort(), ms);
  try { return await fetch(url, { signal: ac.signal, headers: { "User-Agent": UA, "Accept": "*/*", "Accept-Language": "pt-BR,pt;q=0.9" } }); }
  finally { clearTimeout(t); }
}
async function noticias(cat: string): Promise<Noticia[]> {
  const f = FEEDS[cat] || FEEDS.ultimas;
  return cache("n:" + cat, 10 * 60e3, async () => {
    let out: Noticia[] = [];
    for (const u of f.urls) {
      try { const r = await buscar(u); if (r.ok) out = out.concat(parseRss(await r.text(), f.rotulo)); } catch (e) { console.warn("feed", u, String(e)); }
      if (out.length >= 12) break;
    }
    const vistos = new Set<string>();
    out = out.filter((n) => { const k = n.titulo.toLowerCase().slice(0, 60); if (vistos.has(k)) return false; vistos.add(k); return true; });
    out.sort((a, b) => b.data.localeCompare(a.data));
    if (!out.length) throw new Error("nenhuma fonte de notícias respondeu");
    return out.slice(0, 40);
  });
}

/* ---------------- cotações (Yahoo Finance) ---------------- */
const ESPECIAIS: Record<string, { y: string; nome: string; moeda?: string }> = {
  IBOV: { y: "^BVSP", nome: "Ibovespa", moeda: "pts" }, DOLAR: { y: "BRL=X", nome: "Dólar" }, EURO: { y: "EURBRL=X", nome: "Euro" },
  SP500: { y: "^GSPC", nome: "S&P 500", moeda: "pts" }, BTC: { y: "BTC-BRL", nome: "Bitcoin" }, ETH: { y: "ETH-BRL", nome: "Ethereum" },
};
export function simbolo(s: string): { y: string; nome: string; moeda?: string } {
  s = s.toUpperCase().trim();
  if (ESPECIAIS[s]) return ESPECIAIS[s];
  if (/^[A-Z]{4}\d{1,2}F?$/.test(s)) return { y: s.replace(/F$/, "") + ".SA", nome: s };
  if (/^[A-Z0-9]{2,10}$/.test(s)) return { y: s + "-BRL", nome: s };
  return { y: s, nome: s };
}
type Cot = { s: string; nome: string; preco: number; ant: number; var: number; sessao: string; moeda: string; t?: number };
const GECKO: Record<string, string> = {
  BTC: "bitcoin", ETH: "ethereum", SOL: "solana", XRP: "ripple", ADA: "cardano", DOGE: "dogecoin", BNB: "binancecoin",
  USDT: "tether", USDC: "usd-coin", LTC: "litecoin", DOT: "polkadot", AVAX: "avalanche-2", LINK: "chainlink", POL: "polygon-ecosystem-token", MATIC: "matic-network", TRX: "tron", SHIB: "shiba-inu",
};
/* cripto: CoinGecko (preço em reais e variação de 24 h), quando o Yahoo não responde */
async function cotacaoGecko(s: string): Promise<Cot | null> {
  const id = GECKO[s.toUpperCase()]; if (!id) return null;
  try {
    const r = await buscar(`https://api.coingecko.com/api/v3/simple/price?ids=${id}&vs_currencies=brl&include_24hr_change=true&include_last_updated_at=true`, 7000);
    if (!r.ok) return null;
    const d = (await r.json())?.[id]; const preco = d?.brl, v = d?.brl_24h_change;
    if (typeof preco !== "number" || typeof v !== "number") return null;
    const t = (d.last_updated_at || Date.now() / 1000) * 1000;
    return { s: s.toUpperCase(), nome: ESPECIAIS[s.toUpperCase()]?.nome || s.toUpperCase(), preco, ant: preco / (1 + v / 100), var: v, sessao: new Date(t - 3 * 3600e3).toISOString().slice(0, 10), moeda: "BRL", t };
  } catch (e) { console.warn("coingecko", s, String(e)); return null; }
}
async function cotacao(s: string): Promise<Cot | null> {
  const m = simbolo(s);
  return cache("c:" + m.y, 4 * 60e3, async () => {
    for (const host of ["query1", "query2"]) {
      try {
        const r = await buscar(`https://${host}.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(m.y)}?range=5d&interval=1d`, 7000);
        if (!r.ok) continue;
        const res = (await r.json())?.chart?.result?.[0], meta = res?.meta;
        /* fechamento anterior: do resumo, ou o penúltimo fechamento dos últimos 5 dias */
        const closes: number[] = (res?.indicators?.quote?.[0]?.close || []).filter((x: unknown) => typeof x === "number");
        const preco = meta?.regularMarketPrice ?? closes[closes.length - 1];
        const ant = meta?.previousClose ?? (closes.length >= 2 ? closes[closes.length - 2] : meta?.chartPreviousClose);
        if (typeof preco !== "number" || typeof ant !== "number" || !ant) continue;
        const t = new Date((meta.regularMarketTime || Date.now() / 1000) * 1000 + (meta.gmtoffset || 0) * 1000);
        return {
          s: s.toUpperCase(), nome: ESPECIAIS[s.toUpperCase()] ? m.nome : (meta.shortName || m.nome).replace(/\s+/g, " ").trim(),
          preco, ant, var: (preco - ant) / ant * 100, sessao: t.toISOString().slice(0, 10), moeda: m.moeda || meta.currency || "BRL",
          t: (meta.regularMarketTime || Date.now() / 1000) * 1000,
        };
      } catch (e) { console.warn("cotação", m.y, String(e)); }
    }
    return await cotacaoGecko(s);
  });
}
export async function cotacoes(lista: string[]): Promise<Record<string, Cot>> {
  const out: Record<string, Cot> = {};
  const fila = [...new Set(lista.map((s) => String(s).toUpperCase().trim()).filter((s) => /^[A-Z0-9.^=-]{2,12}$/.test(s)))].slice(0, 120);
  await Promise.all(Array.from({ length: 6 }, async () => {
    while (fila.length) { const s = fila.shift()!; const c = await cotacao(s); if (c) out[s] = c; }
  }));
  return out;
}

/* ---------------- notificações (Web Push) ---------------- */
let appServer: webpush.ApplicationServer | null = null, chavePublica = "";
async function vapid() {
  if (appServer) return { appServer, chavePublica };
  const db = admin();
  const r = await db.from("vx_sistema").select("v").eq("k", "vapid").maybeSingle();
  if (r.error) { console.error("vapid", r.error); throw new ErroPublico("configuração incompleta: rode supabase/mercado.sql e supabase/seguranca.sql", 503); }
  let exp = r.data?.v as webpush.ExportedVapidKeys | undefined;
  if (!exp) {
    exp = await webpush.exportVapidKeys(await webpush.generateVapidKeys({ extractable: true }));
    const w = await db.from("vx_sistema").insert({ k: "vapid", v: exp });
    if (w.error) { const again = await db.from("vx_sistema").select("v").eq("k", "vapid").single(); exp = again.data!.v; }
  }
  const keys = await webpush.importVapidKeys(exp!, { extractable: false });
  appServer = await webpush.ApplicationServer.new({ contactInformation: SITE, vapidKeys: keys });
  chavePublica = await webpush.exportApplicationServerKey(keys);
  return { appServer, chavePublica };
}
type Aviso = { titulo: string; texto: string; tag: string; url?: string; dir?: "alta" | "baixa"; s?: string; data?: string };
async function enviar(db: ReturnType<typeof admin>, userId: string, a: Aviso): Promise<number> {
  const { appServer } = await vapid();
  const subs = await db.from("vx_push").select("endpoint,sub").eq("user_id", userId);
  let ok = 0;
  for (const row of subs.data || []) {
    try {
      await appServer.subscribe(row.sub).pushTextMessage(JSON.stringify({ title: a.titulo, body: a.texto, tag: a.tag, url: a.url || "./#mercado" }), { urgency: webpush.Urgency.High, ttl: 6 * 3600, topic: a.tag.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 32) });
      ok++;
    } catch (e) {
      const st = (e as webpush.PushMessageError)?.response?.status;
      if (st === 404 || st === 410) await db.from("vx_push").delete().eq("endpoint", row.endpoint);
      else console.warn("push", st, String(e));
    }
  }
  return ok;
}
/* erro que pode ser mostrado ao usuário; os outros viram "erro interno" (detalhe só no log) */
class ErroPublico extends Error { constructor(msg: string, public status = 400) { super(msg); } }
async function usuario(req: Request): Promise<string> {
  const tok = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!tok) throw new ErroPublico("entre na sua conta", 401);
  const r = await admin().auth.getUser(tok);
  if (r.error || !r.data.user) throw new ErroPublico("sessão expirada, entre de novo", 401);
  return r.data.user.id;
}
/* só serviços de notificação conhecidos (evita usar o servidor para chamar endereços quaisquer) */
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^android\.googleapis\.com$/, /(^|\.)push\.apple\.com$/, /^updates\.push\.services\.mozilla\.com$/, /(^|\.)notify\.windows\.com$/, /(^|\.)push\.services\.mozilla\.com$/];
export function endpointValido(u: string): boolean {
  try { const x = new URL(u); return x.protocol === "https:" && !x.port && PUSH_HOSTS.some((h) => h.test(x.hostname)) && u.length < 1024; } catch { return false; }
}
const B64U = /^[A-Za-z0-9_-]{16,200}={0,2}$/;
/* trava de envio de teste: 1 a cada 30 s por usuário */
const ultimoTeste = new Map<string, number>();

/* ---------------- regras de alerta ---------------- */
type RegraAtivo = { s: string; var?: number; acima?: number | null; abaixo?: number | null; off?: boolean };
type Regras = { ligado?: boolean; contas?: boolean; proventos?: boolean; mercado?: Record<string, number>; ativos?: RegraAtivo[] };
export const MERCADO_PADRAO: Record<string, number> = { IBOV: 2, DOLAR: 1, BTC: 5 };
const num = (v: number, d = 2) => v.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });
export function fmtPreco(c: Cot): string {
  if (c.moeda === "pts") return num(c.preco, 0) + " pontos";
  return "R$ " + num(c.preco, c.preco < 1 ? 4 : 2);
}
export function avisos(regras: Regras, cot: Record<string, Cot>, enviados: Record<string, string>): { lista: Aviso[]; chaves: string[] } {
  const lista: Aviso[] = [], chaves: string[] = [];
  if (regras.ligado === false) return { lista, chaves };
  const add = (k: string, a: Aviso) => { if (enviados[k]) return; chaves.push(k); lista.push(a); };
  const mov = (c: Cot, lim: number, origem: string) => {
    if (!lim || Math.abs(c.var) < lim) return;
    if (c.t && Date.now() - c.t > 18 * 3600e3) return; // pregão antigo (fim de semana, feriado): não avisa
    const dir = c.var > 0 ? "alta" : "baixa";
    const verbo = c.var > 0 ? "sobe" : "cai";
    add(`${c.s}:${dir}:${c.sessao}`, {
      titulo: `${c.var > 0 ? "📈" : "📉"} ${ESPECIAIS[c.s] ? c.nome : c.s} ${verbo} ${num(Math.abs(c.var), 1)}% hoje`,
      texto: `${origem}${c.nome !== c.s && !ESPECIAIS[c.s] ? c.nome + " · " : ""}Agora em ${fmtPreco(c)}. Seu alerta: variação de ${num(lim, lim % 1 ? 1 : 0)}% ou mais.`,
      tag: `vx-${c.s}-${dir}`, dir, s: c.s, data: new Date().toISOString(),
    });
  };
  const mk = { ...MERCADO_PADRAO, ...(regras.mercado || {}) };
  for (const s of Object.keys(mk)) if (cot[s]) mov(cot[s], mk[s], "");
  for (const r of (Array.isArray(regras.ativos) ? regras.ativos : []).slice(0, 30)) {
    const c = cot[r.s?.toUpperCase()]; if (!c || r.off) continue;
    mov(c, r.var ?? 0, "");
    if (r.acima && c.preco >= r.acima) add(`${c.s}:acima:${r.acima}:${c.sessao}`, { titulo: `🎯 ${c.s} passou de R$ ${num(r.acima)}`, texto: `Agora em ${fmtPreco(c)} (${c.var >= 0 ? "+" : ""}${num(c.var, 1)}% hoje).`, tag: `vx-${c.s}-acima`, dir: "alta", s: c.s, data: new Date().toISOString() });
    if (r.abaixo && c.preco <= r.abaixo) add(`${c.s}:abaixo:${r.abaixo}:${c.sessao}`, { titulo: `🔻 ${c.s} caiu abaixo de R$ ${num(r.abaixo)}`, texto: `Agora em ${fmtPreco(c)} (${c.var >= 0 ? "+" : ""}${num(c.var, 1)}% hoje).`, tag: `vx-${c.s}-abaixo`, dir: "baixa", s: c.s, data: new Date().toISOString() });
  }
  return { lista, chaves };
}
function simbolosDe(regras: Regras): string[] {
  const mk = { ...MERCADO_PADRAO, ...(regras.mercado || {}) };
  return [...Object.keys(MERCADO_PADRAO).filter((k) => mk[k]), ...(Array.isArray(regras.ativos) ? regras.ativos : []).slice(0, 30).filter((r) => r && !r.off && typeof r.s === "string").map((r) => r.s.toUpperCase())];
}
/* ---------------- lembretes de contas a pagar ---------------- */
type Conta = { id: number | string; desc: string; val: number; venc: string; pago?: boolean; tipo?: string; n?: number; total?: number };
export const DIAS_LEMBRETE = [5, 3, 0];
const brl = (v: number) => "R$ " + num(v || 0);
const dm = (iso: string) => iso.slice(8, 10) + "/" + iso.slice(5, 7);
/* contas de todos os perfis do usuário (chaves caixa_contas e caixa_contas@perfil) */
export function lembretesContas(rows: { k: string; v: unknown }[], hoje: string, enviados: Record<string, string>): { lista: Aviso[]; chaves: string[] } {
  const perfis = (rows.find((r) => r.k === "caixa_perfis")?.v as { list?: { id: string; nome: string }[] } | undefined)?.list || [];
  const nomePerfil = (id: string) => perfis.find((p) => p.id === id)?.nome || "";
  const porDia: Record<number, { c: Conta; perfil: string; k: string }[]> = {};
  for (const r of rows) {
    if (!/^caixa_contas(@.+)?$/.test(r.k) || !Array.isArray(r.v)) continue;
    const pid = r.k.includes("@") ? r.k.split("@")[1] : "p0";
    for (const c of r.v as Conta[]) {
      if (!c || c.pago || c.tipo === "in" || !/^\d{4}-\d{2}-\d{2}$/.test(String(c.venc))) continue;
      const dias = Math.round((Date.parse(c.venc) - Date.parse(hoje)) / 864e5);
      if (!DIAS_LEMBRETE.includes(dias)) continue;
      const k = `conta:${pid}:${c.id}:${c.venc}:${dias}`;
      if (enviados[k]) continue;
      (porDia[dias] ||= []).push({ c, perfil: perfis.length > 1 ? nomePerfil(pid) : "", k });
    }
  }
  const lista: Aviso[] = [], chaves: string[] = [];
  const quando = (d: number) => d === 0 ? "vence hoje" : `vence em ${d} dias`;
  for (const d of Object.keys(porDia).map(Number).sort((a, b) => a - b)) {
    const it = porDia[d]; it.forEach((x) => chaves.push(x.k));
    const icone = d === 0 ? "⏰" : "📅";
    if (it.length <= 3) {
      for (const { c, perfil } of it) lista.push({
        titulo: `${icone} ${c.desc} ${quando(d)}`,
        texto: `${brl(c.val)} · vencimento ${dm(c.venc)}${c.total && c.total > 1 ? ` · parcela ${c.n}/${c.total}` : ""}${perfil ? ` · ${perfil}` : ""}`,
        tag: `vx-conta-${c.id}-${d}`, url: "./#contas", s: "CONTA", data: new Date().toISOString(),
      });
    } else {
      const soma = it.reduce((t, x) => t + (x.c.val || 0), 0);
      lista.push({
        titulo: `${icone} ${it.length} contas ${d === 0 ? "vencem hoje" : `vencem em ${d} dias`}`,
        texto: `${it.slice(0, 4).map((x) => x.c.desc).join(", ")}${it.length > 4 ? "…" : ""} · total ${brl(soma)}`,
        tag: `vx-contas-${d}`, url: "./#contas", s: "CONTA", data: new Date().toISOString(),
      });
    }
  }
  return { lista, chaves };
}

/* ---------------- proventos (dividendos, JCP e rendimentos da carteira) ---------------- */
export type Provento = { s: string; tipo: string; ed: string; pd: string; v: number };
type Op = { t?: string; q?: number; d?: string };
export type PosCarteira = { s: string; cl: string; ops: Op[] };
const TICKER_B3 = /^[A-Z]{4}\d{1,2}[A-Z]?$/;
function isoData(x: unknown): string {
  const t = String(x ?? "").trim();
  const m = t.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (m) return `${m[3]}-${m[2]}-${m[1]}`;
  return /^\d{4}-\d{2}-\d{2}/.test(t) ? t.slice(0, 10) : "";
}
/* resposta do Status Invest: { assetEarningsModels: [{ ed: "data com", pd: "pagamento", v: valor, et: "Dividendo" }] } */
export function parseProventos(s: string, data: unknown): Provento[] {
  // deno-lint-ignore no-explicit-any
  const lista: any[] | undefined = Array.isArray(data) ? data : (data as any)?.assetEarningsModels;
  if (!Array.isArray(lista)) return [];
  const vistos = new Set<string>(), out: Provento[] = [];
  for (const it of lista) {
    if (!it || typeof it !== "object") continue;
    const ed = isoData(it.ed ?? it.dataCom), pd = isoData(it.pd ?? it.dataPagamento);
    const v = typeof it.v === "number" ? it.v : parseFloat(String(it.v ?? it.valor ?? "").replace(",", "."));
    if (!ed || !Number.isFinite(v) || v <= 0) continue;
    const tipo = String(it.et ?? it.etd ?? it.tipo ?? "Provento").replace(/[<>]/g, "").slice(0, 30) || "Provento";
    const k = `${ed}|${pd}|${v}|${tipo}`; if (vistos.has(k)) continue; vistos.add(k);
    out.push({ s, tipo, ed, pd, v });
  }
  return out.sort((a, b) => (b.pd || b.ed).localeCompare(a.pd || a.ed));
}
const PROV_CACHE_H = 12;
/* busca os proventos de um ativo (guarda por 12 horas em vx_sistema para não sobrecarregar a fonte) */
// deno-lint-ignore no-explicit-any
async function proventosDe(db: any, s: string, cl: string): Promise<Provento[]> {
  if (!TICKER_B3.test(s)) return [];
  const k = `prov:${s}`;
  const c = await db.from("vx_sistema").select("v").eq("k", k).maybeSingle();
  const cv = c.data?.v as { t?: string; l?: Provento[] } | undefined;
  if (cv?.t && Date.now() - Date.parse(cv.t) < PROV_CACHE_H * 3600e3 && Array.isArray(cv.l)) return cv.l;
  const tipos = cl === "fii" ? ["fii", "acao", "etf", "fiagro"] : ["acao", "fii", "bdr"];
  let respondeu = false, achados: Provento[] = [];
  for (const t of tipos) {
    try {
      const r = await fetch(`https://statusinvest.com.br/${t}/companytickerprovents?ticker=${s}&chartProventsType=2`, {
        headers: { "User-Agent": UA, Accept: "application/json, text/plain, */*", Referer: `https://statusinvest.com.br/`, "X-Requested-With": "XMLHttpRequest" },
        signal: AbortSignal.timeout(8000),
      });
      if (!r.ok) continue;
      respondeu = true;
      achados = parseProventos(s, await r.json().catch(() => null));
      if (achados.length) break;
    } catch (_) { /* tenta o próximo tipo */ }
  }
  /* guarda só o que interessa: anunciados e pagos nos últimos 60 dias */
  const corte = new Date(Date.now() - 60 * 864e5).toISOString().slice(0, 10);
  const l = achados.filter((p) => (p.pd || p.ed) >= corte).slice(0, 20);
  // se a fonte não respondeu, tenta de novo em 1 hora (mantendo o que já tinha)
  const t = respondeu ? new Date().toISOString() : new Date(Date.now() - (PROV_CACHE_H - 1) * 3600e3).toISOString();
  await db.from("vx_sistema").upsert({ k, v: { t, l: respondeu ? l : (cv?.l || []) } });
  return respondeu ? l : (cv?.l || []);
}
export async function proventosVarios(db: unknown, lista: { s: string; cl: string }[]): Promise<Record<string, Provento[]>> {
  const out: Record<string, Provento[]> = {};
  const unicos = [...new Map(lista.filter((a) => TICKER_B3.test(a.s)).map((a) => [a.s, a])).values()].slice(0, 40);
  for (let i = 0; i < unicos.length; i += 4) {
    await Promise.all(unicos.slice(i, i + 4).map(async (a) => {
      try { out[a.s] = await proventosDe(db, a.s, a.cl); } catch (e) { console.warn("proventos", a.s, e); out[a.s] = []; }
    }));
  }
  return out;
}
/* ações e FIIs da carteira (de todos os perfis), a partir do que o app guarda em vx_kv */
export function carteiraDe(rows: { k: string; v: unknown }[]): PosCarteira[] {
  const m = new Map<string, PosCarteira>();
  for (const r of rows) {
    if (!/^caixa_extra(@.+)?$/.test(r.k) || !r.v || typeof r.v !== "object") continue;
    const ativos = (r.v as { inv?: { ativos?: unknown } }).inv?.ativos;
    if (!Array.isArray(ativos)) continue;
    for (const a of ativos as { nome?: unknown; cl?: unknown; ops?: unknown }[]) {
      if (!a || (a.cl !== "ac" && a.cl !== "fii") || !Array.isArray(a.ops)) continue;
      const s = String(a.nome || "").toUpperCase().trim();
      if (!TICKER_B3.test(s)) continue;
      const p = m.get(s) || { s, cl: String(a.cl), ops: [] };
      p.ops.push(...(a.ops as Op[]).filter((o) => o && typeof o === "object"));
      m.set(s, p);
    }
  }
  return [...m.values()];
}
/* quantidade que a pessoa tinha no fim do dia "data" (compras menos vendas até ela) */
export function qtdEm(ops: Op[], data: string): number {
  let q = 0;
  for (const o of [...ops].filter((o) => String(o.d || "") <= data).sort((a, b) => String(a.d).localeCompare(String(b.d)))) {
    const n = Number(o.q) || 0;
    if (o.t === "c") q += n; else if (o.t === "v") q = Math.max(0, q - n);
  }
  return q < 1e-9 ? 0 : q;
}
const somaDias = (iso: string, d: number) => new Date(Date.parse(iso) + d * 864e5).toISOString().slice(0, 10);
const EXTENSO = ["Nenhum", "Um", "Dois", "Três", "Quatro", "Cinco", "Seis", "Sete", "Oito", "Nove", "Dez"];
const porExtenso = (n: number) => EXTENSO[n] || String(n);
const unid = (cl: string) => cl === "fii" ? "cota" : "ação";
const tipoTxt = (t: string) => /^[A-Z]{2,}$/.test(t) ? t : t.toLowerCase();
const porUn = (v: number) => "R$ " + v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 6 });
/* um aviso por dia, no estilo do mercado: quem paga hoje, data com de hoje, anúncios novos e o que vem pela frente */
export function avisosProventos(cart: PosCarteira[], provs: Record<string, Provento[]>, hoje: string, enviados: Record<string, string>): { lista: Aviso[]; marcar: Record<string, string> } {
  const marcar: Record<string, string> = {};
  const pagaHoje: { p: Provento; total: number }[] = [], comHoje: { p: Provento; cl: string }[] = [], novos: { p: Provento; cl: string }[] = [], proximos: Provento[] = [];
  const ate = somaDias(hoje, 7);
  for (const c of cart) {
    for (const p of provs[c.s] || []) {
      const qCom = qtdEm(c.ops, p.ed), qHoje = qtdEm(c.ops, hoje);
      const id = `${p.s}:${p.ed}:${p.pd}:${p.v}`;
      if (p.pd === hoje) {
        if (qCom > 0 && !enviados[`prov:pg:${id}`]) {
          const ja = pagaHoje.find((x) => x.p.s === p.s);
          if (ja) { ja.total += p.v * qCom; if (ja.p.tipo !== p.tipo) ja.p = { ...ja.p, tipo: "Proventos" }; } else pagaHoje.push({ p, total: p.v * qCom });
          marcar[`prov:pg:${id}`] = hoje;
        }
      } else if (p.ed === hoje) {
        if (qHoje > 0 && !enviados[`prov:com:${id}`]) { if (!comHoje.some((x) => x.p.s === p.s)) comHoje.push({ p, cl: c.cl }); marcar[`prov:com:${id}`] = hoje; }
      } else if (p.ed > hoje) {
        if (qHoje > 0 && !enviados[`prov:novo:${id}`]) { novos.push({ p, cl: c.cl }); marcar[`prov:novo:${id}`] = p.pd && p.pd > p.ed ? p.pd : p.ed; }
      }
      if (p.pd > hoje && p.pd <= ate && qCom > 0) proximos.push(p);
      // anúncio já visto no dia da data com ou do pagamento não precisa virar "novo" depois
      if (p.ed <= hoje && !enviados[`prov:novo:${id}`]) marcar[`prov:novo:${id}`] = p.pd && p.pd > hoje ? p.pd : hoje;
    }
  }
  if (!pagaHoje.length && !comHoje.length && !novos.length) return { lista: [], marcar };
  const nomes = (l: { p: Provento }[]) => l.length <= 3 ? l.map((x) => x.p.s).join(", ").replace(/, ([^,]+)$/, " e $1") : `${l.slice(0, 2).map((x) => x.p.s).join(", ")} e mais ${l.length - 2}`;
  let titulo: string;
  const partes: string[] = [];
  if (pagaHoje.length) {
    const soma = pagaHoje.reduce((t, x) => t + x.total, 0);
    titulo = pagaHoje.length === 1 ? `💰 ${pagaHoje[0].p.s} paga ${tipoTxt(pagaHoje[0].p.tipo)} hoje` : `💰 ${pagaHoje.length} ativos da carteira pagam proventos hoje`;
    partes.push(`Você deve receber cerca de ${brl(soma)}${pagaHoje.length > 1 ? ` (${pagaHoje.slice(0, 3).map((x) => `${x.p.s} ${brl(x.total)}`).join(", ")}${pagaHoje.length > 3 ? "…" : ""})` : ""}.`);
  } else if (novos.length) {
    const n = novos[0];
    titulo = novos.length === 1 ? `📢 ${n.p.s} anunciou ${tipoTxt(n.p.tipo)}` : `📢 ${novos.length} ativos da carteira anunciaram proventos`;
  } else titulo = `📅 Hoje é a data com de ${nomes(comHoje)}`;
  if (novos.length) {
    if (novos.length === 1) { const n = novos[0]; partes.push(`${pagaHoje.length ? `${n.p.s} anunciou: ` : ""}${porUn(n.p.v)} por ${unid(n.cl)}, data com ${dm(n.p.ed)}${n.p.pd ? `, pagamento ${dm(n.p.pd)}` : ""}.`); }
    else partes.push(`${pagaHoje.length ? "Novos anúncios: " : ""}${nomes(novos)}, com data com a partir de ${dm(novos.map((x) => x.p.ed).sort()[0])}.`);
  }
  if (comHoje.length && (pagaHoje.length || novos.length)) partes.push(`Data com hoje: ${nomes(comHoje)}.`);
  else if (comHoje.length === 1) { const c = comHoje[0]; partes.push(`Quem tiver o ativo no fim do dia recebe ${porUn(c.p.v)} por ${unid(c.cl)}${c.p.pd ? ` em ${dm(c.p.pd)}` : ""}.`); }
  else if (comHoje.length) partes.push(`Quem tiver os ativos no fim do dia tem direito aos proventos.`);
  const futuros = proximos.filter((p) => !pagaHoje.some((x) => x.p === p));
  if (futuros.length) {
    const ult = futuros.map((p) => p.pd).sort().pop() as string;
    partes.push(`${porExtenso(futuros.length)} ${futuros.length === 1 ? "está com pagamento programado" : "estão com pagamentos programados"} até o dia ${Number(ult.slice(8, 10))}.`);
  }
  return {
    lista: [{ titulo, texto: partes.join(" "), tag: `vx-proventos-${hoje}`, url: "./?aba=proventos#mercado", s: "PROV", data: new Date().toISOString() }],
    marcar,
  };
}

async function verificar(req: Request) {
  const db = admin();
  /* só o agendamento do próprio Supabase (pg_cron) chama: ele manda o segredo guardado em vx_sistema */
  const seg = await db.from("vx_sistema").select("v").eq("k", "cron").maybeSingle();
  const esperado = typeof seg.data?.v === "string" ? seg.data.v : "";
  const veio = req.headers.get("x-vx-cron") || "";
  if (!esperado || esperado.length < 20 || veio.length !== esperado.length || !igual(veio, esperado)) throw new ErroPublico("não autorizado", 401);
  // trava simples: no máximo uma checagem a cada 5 minutos, mesmo se alguém chamar a função de fora
  const tr = await db.from("vx_sistema").select("v").eq("k", "ultima_verificacao").maybeSingle();
  if (tr.data?.v && Date.now() - Date.parse(tr.data.v as string) < 5 * 60e3) return { pulou: true };
  await db.from("vx_sistema").upsert({ k: "ultima_verificacao", v: new Date().toISOString() });
  const comPush = await db.from("vx_push").select("user_id");
  const ids = [...new Set((comPush.data || []).map((r) => r.user_id))];
  if (!ids.length) return { usuarios: 0, enviados: 0 };
  const al = await db.from("vx_alertas").select("user_id,regras,enviados,historico").in("user_id", ids);
  const porUser = new Map((al.data || []).map((r) => [r.user_id, r]));
  const todas = ids.map((id) => ({ id, regras: (porUser.get(id)?.regras || {}) as Regras }));
  const cot = await cotacoes(todas.flatMap((u) => simbolosDe(u.regras)));
  let total = 0;
  const hoje = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
  for (const u of todas) {
    const row = porUser.get(u.id) || { enviados: {}, historico: [] };
    const enviados: Record<string, string> = row.enviados || {};
    const { lista, chaves } = avisos(u.regras, cot, enviados);
    /* lembretes de vencimento: uma vez por dia, a partir das 8h (horário de Brasília) */
    const horaBR = new Date(Date.now() - 3 * 3600e3).getUTCHours();
    if (u.regras.contas !== false && horaBR >= 8 && horaBR < 22) {
      const kv = await db.from("vx_kv").select("k,v").eq("user_id", u.id).or("k.like.caixa_contas*,k.eq.caixa_perfis");
      if (kv.error) console.warn("contas", kv.error.message);
      const lc = lembretesContas(kv.data || [], hoje, enviados);
      lista.push(...lc.lista); chaves.push(...lc.chaves);
    }
    /* proventos da carteira: uma vez por dia, a partir das 9h (horário de Brasília) */
    const marcar: Record<string, string> = {};
    if (u.regras.proventos !== false && horaBR >= 9 && horaBR < 22 && enviados["prov:dia"] !== hoje) {
      const kv = await db.from("vx_kv").select("k,v").eq("user_id", u.id).like("k", "caixa_extra%");
      if (kv.error) console.warn("proventos", kv.error.message);
      else {
        const cart = carteiraDe(kv.data || []);
        const provs = cart.length ? await proventosVarios(db, cart) : {};
        const pv = avisosProventos(cart, provs, hoje, enviados);
        lista.push(...pv.lista); Object.assign(marcar, pv.marcar);
        marcar["prov:dia"] = hoje;
      }
    }
    if (!lista.length && !Object.keys(marcar).length) continue;
    for (const a of lista) total += await enviar(db, u.id, a);
    // guarda o que já avisou (limpa chaves com mais de 10 dias) e o histórico para a tela Mercado
    for (const k of chaves) enviados[k] = hoje;
    Object.assign(enviados, marcar);
    for (const k of Object.keys(enviados)) if (Date.parse(enviados[k]) < Date.now() - 40 * 864e5) delete enviados[k];
    const historico = [...lista, ...(row.historico || [])].slice(0, 40);
    if (porUser.has(u.id)) await db.from("vx_alertas").update({ enviados, historico }).eq("user_id", u.id);
    else await db.from("vx_alertas").insert({ user_id: u.id, enviados, historico });
  }
  return { usuarios: ids.length, enviados: total, cotacoes: Object.keys(cot).length };
}

function igual(a: string, b: string): boolean { let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; }

/* ---------------- servidor ---------------- */
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const url = new URL(req.url);
  try {
    if (req.method === "GET") {
      const cat = url.searchParams.get("noticias");
      if (cat !== null) return json({ categoria: cat, itens: await noticias(cat) }, 200, "public, max-age=600");
      const cs = url.searchParams.get("cotacoes");
      if (cs !== null) return json({ cotacoes: await cotacoes(cs.split(",")), hora: new Date().toISOString() }, 200, "public, max-age=120");
      const pv = url.searchParams.get("proventos");
      if (pv !== null) {
        /* ex.: ?proventos=PETR4,HGLG11:fii (até 30 ativos) */
        const lista = pv.split(",").slice(0, 30).map((x) => { const [s, cl] = x.trim().toUpperCase().split(":"); return { s, cl: cl === "FII" ? "fii" : "ac" }; });
        return json({ proventos: await proventosVarios(admin(), lista), hora: new Date().toISOString() }, 200, "public, max-age=1800");
      }
      if (url.searchParams.has("vapid")) return json({ chave: (await vapid()).chavePublica }, 200, "public, max-age=3600");
      return json({ ok: true, servico: "Veltrix mercado" });
    }
    const body = await req.json().catch(() => ({}));
    if (body.acao === "verificar") return json(await verificar(req));
    const userId = await usuario(req);
    const db = admin();
    if (body.acao === "inscrever") {
      const sub = body.sub;
      if (!sub || typeof sub.endpoint !== "string" || !endpointValido(sub.endpoint) || !B64U.test(String(sub.keys?.p256dh || "")) || !B64U.test(String(sub.keys?.auth || ""))) throw new ErroPublico("inscrição inválida");
      const qt = await db.from("vx_push").select("endpoint", { count: "exact", head: true }).eq("user_id", userId);
      if ((qt.count || 0) >= 10) {
        /* muitos aparelhos: apaga o mais antigo */
        const velho = await db.from("vx_push").select("endpoint").eq("user_id", userId).order("criado", { ascending: true }).limit(1);
        if (velho.data?.[0]) await db.from("vx_push").delete().eq("endpoint", velho.data[0].endpoint);
      }
      const r = await db.from("vx_push").upsert({ endpoint: sub.endpoint, user_id: userId, sub: { endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth } }, aparelho: String(body.aparelho || "").slice(0, 80) });
      if (r.error) throw r.error;
      return json({ ok: true });
    }
    if (body.acao === "desinscrever") {
      await db.from("vx_push").delete().eq("endpoint", String(body.endpoint || "")).eq("user_id", userId);
      return json({ ok: true });
    }
    if (body.acao === "teste") {
      if (Date.now() - (ultimoTeste.get(userId) || 0) < 30e3) throw new ErroPublico("espere alguns segundos para mandar outro teste", 429);
      ultimoTeste.set(userId, Date.now());
      const n = await enviar(db, userId, { titulo: "📈 Veltrix: notificações ligadas", texto: "É assim que vão chegar os avisos de alta e baixa dos seus ativos.", tag: "vx-teste" });
      return json({ ok: n > 0, enviados: n });
    }
    return json({ erro: "ação desconhecida" }, 400);
  } catch (e) {
    console.error(e);
    if (e instanceof ErroPublico) return json({ erro: e.message }, e.status);
    return json({ erro: "erro interno, tente de novo em instantes" }, 502);
  }
});

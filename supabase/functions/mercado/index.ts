// Veltrix: notícias do mercado, cotações e alertas de alta e baixa por notificação.
// Supabase > Edge Functions > Deploy a new function > Via Editor, nome "mercado", cole este arquivo e clique em Deploy.
// Depois, em Details da função, DESLIGUE "Verify JWT with legacy secret" (a checagem automática chama a função sem login).
//
// Rotas:
//   GET  ?noticias=ultimas|mercado|negocios|internacional|economia|cripto
//   GET  ?cotacoes=IBOV,DOLAR,BTC,PETR4,MXRF11
//   GET  ?cotacao_dia=USDT&data=2026-12-10
//   GET  ?vapid=1                      chave pública das notificações (criada sozinha na primeira vez)
//   POST {acao:"inscrever", sub}       guarda o aparelho do usuário logado
//   POST {acao:"desinscrever", endpoint}
//   POST {acao:"teste"}                manda uma notificação de teste para o usuário logado
//   POST {acao:"verificar"}            chamado pelo agendamento (pg_cron) a cada 15 minutos
//   POST {acao:"telegram_status"|"telegram_codigo"|"telegram_desligar"}  ligar o Telegram à conta
//   POST {acao:"excluir_conta", confirmar:"EXCLUIR"}  apaga a conta e todos os dados (LGPD)
//   POST ?tg=1                         mensagens do bot do Telegram (webhook com segredo)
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
  /* ações americanas: "AAPL.US", "BRK-B.US" → preço em dólar no Yahoo */
  if (/^[A-Z]{1,5}(-[A-Z])?\.US$/.test(s)) return { y: s.slice(0, -3), nome: s.slice(0, -3), moeda: "USD" };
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
/* cotação de um dia: hoje = preço atual; dia passado = fechamento daquele dia (ou do último pregão antes dele) */
export const CRIPTO = Object.keys(GECKO);
export async function cotacaoDia(s: string, data: string): Promise<{ s: string; preco: number; data: string } | null> {
  s = s.toUpperCase().trim();
  if (!/^[A-Z0-9.-]{2,12}$/.test(s) || !/^\d{4}-\d{2}-\d{2}$/.test(data)) return null;
  const hoje = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
  if (data >= hoje) { const c = await cotacao(s); return c ? { s, preco: c.preco, data: hoje } : null; }
  const r = await cache(`cd:${s}:${data}`, 12 * 3600e3, async () => {
    const m = simbolo(s), t0 = Math.floor(Date.parse(data + "T00:00:00Z") / 1000);
    for (const host of ["query1", "query2"]) {
      try {
        const r = await buscar(`https://${host}.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(m.y)}?period1=${t0 - 8 * 86400}&period2=${t0 + 86400}&interval=1d`, 7000);
        if (!r.ok) continue;
        const res = (await r.json())?.chart?.result?.[0];
        const ts: number[] = res?.timestamp || [], cl: (number | null)[] = res?.indicators?.quote?.[0]?.close || [];
        let melhor: { preco: number; data: string } | null = null;
        ts.forEach((x, i) => { const d = new Date((x + (res?.meta?.gmtoffset || 0)) * 1000).toISOString().slice(0, 10); if (d <= data && typeof cl[i] === "number") melhor = { preco: cl[i] as number, data: d }; });
        if (melhor) return { s, ...(melhor as { preco: number; data: string }) };
      } catch (e) { console.warn("cotação do dia", m.y, String(e)); }
    }
    const id = GECKO[s];
    if (id) {
      try {
        const r = await buscar(`https://api.coingecko.com/api/v3/coins/${id}/history?date=${data.slice(8, 10)}-${data.slice(5, 7)}-${data.slice(0, 4)}&localization=false`, 7000);
        const preco = r.ok ? (await r.json())?.market_data?.current_price?.brl : null;
        if (typeof preco === "number") return { s, preco, data };
      } catch (e) { console.warn("coingecko histórico", s, String(e)); }
    }
    return null;
  });
  if (!r) memo.delete(`cd:${s}:${data}`);
  return r;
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
export type Provento = { s: string; tipo: string; ed: string; pd: string; v: number; moeda?: "USD" };
type Op = { t?: string; q?: number; d?: string };
export type PosCarteira = { s: string; cl: string; ops: Op[] };
const TICKER_B3 = /^[A-Z]{4}\d{1,2}[A-Z]?$/;
/* ações dos EUA chegam como "AAPL.US" (código + .US) */
const TICKER_US = /^[A-Z]{1,5}(-[A-Z])?\.US$/;
const semUS = (s: string) => s.replace(/\.US$/, "");
/* data "11/13/2025" (formato americano) → "2025-11-13" */
function isoUS(x: unknown): string {
  const m = String(x ?? "").trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  return m ? `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}` : "";
}
/* Nasdaq: { data: { dividends: { rows: [{ exOrEffDate, paymentDate, amount: "$0.26", type: "Cash" }] } } } */
export function parseDividendosUS(s: string, data: unknown): Provento[] {
  // deno-lint-ignore no-explicit-any
  const rows: any[] = (data as any)?.data?.dividends?.rows || [];
  const out: Provento[] = [], vistos = new Set<string>();
  for (const r of Array.isArray(rows) ? rows : []) {
    const ed = isoUS(r?.exOrEffDate), pd = isoUS(r?.paymentDate), v = parseFloat(String(r?.amount ?? "").replace(/[$,\s]/g, ""));
    if (!ed || !Number.isFinite(v) || v <= 0) continue;
    const k = `${ed}|${pd}|${v}`; if (vistos.has(k)) continue; vistos.add(k);
    out.push({ s, tipo: /special/i.test(String(r?.type || "")) ? "Dividendo especial" : "Dividendo", ed, pd, v, moeda: "USD" });
  }
  return out.sort((a, b) => (b.pd || b.ed).localeCompare(a.pd || a.ed));
}
/* Yahoo (reserva, sem data de pagamento): chart?events=div → { events: { dividends: { "ts": { amount, date } } } } */
export function parseDividendosYahoo(s: string, data: unknown): Provento[] {
  // deno-lint-ignore no-explicit-any
  const ev = (data as any)?.chart?.result?.[0]?.events?.dividends || {};
  return Object.values(ev as Record<string, { amount?: number; date?: number }>)
    .filter((d) => typeof d?.amount === "number" && d.amount > 0 && typeof d?.date === "number")
    .map((d) => ({ s, tipo: "Dividendo", ed: new Date((d.date as number) * 1000).toISOString().slice(0, 10), pd: "", v: d.amount as number, moeda: "USD" as const }))
    .sort((a, b) => b.ed.localeCompare(a.ed));
}
// deno-lint-ignore no-explicit-any
async function dividendosUS(db: any, s: string): Promise<Provento[]> {
  const k = `prov:${s}`, t0 = semUS(s);
  const c = await db.from("vx_sistema").select("v").eq("k", k).maybeSingle();
  const cv = c.data?.v as { t?: string; l?: Provento[] } | undefined;
  if (cv?.t && Date.now() - Date.parse(cv.t) < PROV_CACHE_H * 3600e3 && Array.isArray(cv.l)) return cv.l;
  let achados: Provento[] = [], respondeu = false;
  for (const ac of ["stocks", "etf"]) {
    try {
      const r = await fetch(`https://api.nasdaq.com/api/quote/${encodeURIComponent(t0)}/dividends?assetclass=${ac}`, {
        headers: { "User-Agent": UA, Accept: "application/json, text/plain, */*", Origin: "https://www.nasdaq.com", Referer: "https://www.nasdaq.com/" },
        signal: AbortSignal.timeout(8000),
      });
      if (!r.ok) continue;
      respondeu = true;
      achados = parseDividendosUS(s, await r.json().catch(() => null));
      if (achados.length) break;
    } catch (_) { /* tenta a próxima */ }
  }
  if (!achados.length) {
    try {
      const r = await buscar(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(t0)}?range=2y&interval=1mo&events=div`, 8000);
      if (r.ok) { respondeu = true; achados = parseDividendosYahoo(s, await r.json().catch(() => null)); }
    } catch (_) { /* fica com o que tinha */ }
  }
  const corte = new Date(Date.now() - 2 * 366 * 864e5).toISOString().slice(0, 10);
  const l = achados.filter((p) => (p.pd || p.ed) >= corte).slice(0, 40);
  const t = respondeu ? new Date().toISOString() : new Date(Date.now() - (PROV_CACHE_H - 1) * 3600e3).toISOString();
  await db.from("vx_sistema").upsert({ k, v: { t, l: respondeu ? l : (cv?.l || []) } });
  return respondeu ? l : (cv?.l || []);
}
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
  /* guarda os anunciados e o histórico dos últimos 2 anos (para "Meus proventos" e o gráfico mensal/anual) */
  const corte = new Date(Date.now() - 2 * 366 * 864e5).toISOString().slice(0, 10);
  const l = achados.filter((p) => (p.pd || p.ed) >= corte).slice(0, 80);
  // se a fonte não respondeu, tenta de novo em 1 hora (mantendo o que já tinha)
  const t = respondeu ? new Date().toISOString() : new Date(Date.now() - (PROV_CACHE_H - 1) * 3600e3).toISOString();
  await db.from("vx_sistema").upsert({ k, v: { t, l: respondeu ? l : (cv?.l || []) } });
  return respondeu ? l : (cv?.l || []);
}
export async function proventosVarios(db: unknown, lista: { s: string; cl: string }[]): Promise<Record<string, Provento[]>> {
  const out: Record<string, Provento[]> = {};
  const unicos = [...new Map(lista.filter((a) => TICKER_B3.test(a.s) || TICKER_US.test(a.s)).map((a) => [a.s, a])).values()].slice(0, 40);
  for (let i = 0; i < unicos.length; i += 4) {
    await Promise.all(unicos.slice(i, i + 4).map(async (a) => {
      try { out[a.s] = TICKER_US.test(a.s) ? await dividendosUS(db, a.s) : await proventosDe(db, a.s, a.cl); } catch (e) { console.warn("proventos", a.s, e); out[a.s] = []; }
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
      if (!a || (a.cl !== "ac" && a.cl !== "fii" && a.cl !== "us") || !Array.isArray(a.ops)) continue;
      const s = String(a.nome || "").toUpperCase().trim() + (a.cl === "us" ? ".US" : "");
      if (!(a.cl === "us" ? TICKER_US : TICKER_B3).test(s)) continue;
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
const usdTxt = (v: number) => "US$ " + v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const valUn = (p: Provento) => p.moeda === "USD" ? "US$ " + p.v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 4 }) + " (bruto)" : porUn(p.v);
const porUn = (v: number) => "R$ " + v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 6 });
/* um aviso por dia, no estilo do mercado: quem paga hoje, data com de hoje, anúncios novos e o que vem pela frente */
export function avisosProventos(cart: PosCarteira[], provs: Record<string, Provento[]>, hoje: string, enviados: Record<string, string>, fx = 0): { lista: Aviso[]; marcar: Record<string, string> } {
  const marcar: Record<string, string> = {};
  const pagaHoje: { s: string; cl: string; itens: { p: Provento; q: number }[]; total: number; usd: number }[] = [], comHoje: { p: Provento; cl: string }[] = [], novos: { p: Provento; cl: string }[] = [], proximos: Provento[] = [];
  const ate = somaDias(hoje, 7);
  for (const c of cart) {
    for (const p of provs[c.s] || []) {
      if ((p.pd || p.ed) < somaDias(hoje, -60)) continue; // histórico antigo não gera aviso
      const qCom = qtdEm(c.ops, p.ed), qHoje = qtdEm(c.ops, hoje);
      const id = `${p.s}:${p.ed}:${p.pd}:${p.v}`;
      if (p.pd === hoje) {
        if (qCom > 0 && !enviados[`prov:pg:${id}`]) {
          let ja = pagaHoje.find((x) => x.s === p.s);
          if (!ja) { ja = { s: p.s, cl: c.cl, itens: [], total: 0, usd: 0 }; pagaHoje.push(ja); }
          ja.itens.push({ p, q: qCom });
          /* EUA: retêm 30% de imposto na fonte; o valor que chega é o líquido, em dólar */
          if (p.moeda === "USD") { const liq = p.v * qCom * 0.7; ja.usd += liq; ja.total += liq * (fx || 0); } else ja.total += p.v * qCom;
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
  const lista: Aviso[] = [];
  /* pagamento: um aviso por ativo, com o valor recebido e o detalhe de cada provento */
  for (const x of pagaHoje) {
    const tipos = [...new Set(x.itens.map((i) => normTipo(i.p.tipo)))], nome = semUS(x.s);
    const titulo = tipos.length > 1 ? `💰 Proventos recebidos de ${nome}` : tipos[0] === "JCP" ? `💰 JCP recebido de ${nome}` : `💰 ${tipos[0] === "Rendimento" ? "Rendimentos" : tipos[0] === "Amortização" ? "Amortização recebida" : tipos[0] === "Dividendo" ? "Dividendos" : "Proventos"}${tipos[0] === "Amortização" ? "" : " recebidos"} de ${nome}`;
    const det = x.itens.length > 1 ? `: ${x.itens.map((i) => `${tipoTxt(normTipo(i.p.tipo))} ${brl(i.p.v * i.q)}`).join(" + ")}` : "";
    const jcp = x.itens.some((i) => normTipo(i.p.tipo) === "JCP");
    lista.push({
      titulo,
      texto: x.usd > 0
        ? `Você recebeu ${usdTxt(x.usd)} de ${nome}${fx ? ` (≈ ${brl(x.total)})` : ""}, já descontado o imposto de 30% dos EUA.`
        : `Você recebeu ${brl(x.total)} de ${nome}${det}.${jcp ? " Valor bruto, antes do IR do JCP." : ""}`,
      tag: `vx-prov-pg-${x.s}-${hoje}`, url: "./?aba=proventos#mercado", s: x.s, data: new Date().toISOString(),
    });
  }
  if (!comHoje.length && !novos.length) return { lista, marcar };
  /* anúncios e data com: um aviso só, com o resumo */
  const nomes = (l: { p: Provento }[]) => l.length <= 3 ? l.map((x) => semUS(x.p.s)).join(", ").replace(/, ([^,]+)$/, " e $1") : `${l.slice(0, 2).map((x) => semUS(x.p.s)).join(", ")} e mais ${l.length - 2}`;
  let titulo: string;
  const partes: string[] = [];
  if (novos.length) {
    const n = novos[0];
    titulo = novos.length === 1 ? `📢 ${semUS(n.p.s)} anunciou ${tipoTxt(n.p.tipo)}` : `📢 ${novos.length} ativos da carteira anunciaram proventos`;
    if (novos.length === 1) partes.push(`${valUn(n.p)} por ${unid(n.cl)}, data com ${dm(n.p.ed)}${n.p.pd ? `, pagamento ${dm(n.p.pd)}` : ""}.`);
    else partes.push(`${nomes(novos)}, com data com a partir de ${dm(novos.map((x) => x.p.ed).sort()[0])}.`);
  } else titulo = `📅 Hoje é a data com de ${nomes(comHoje)}`;
  if (comHoje.length && novos.length) partes.push(`Data com hoje: ${nomes(comHoje)}.`);
  else if (comHoje.length === 1) { const c = comHoje[0]; partes.push(`Quem tiver o ativo no fim do dia recebe ${valUn(c.p)} por ${unid(c.cl)}${c.p.pd ? ` em ${dm(c.p.pd)}` : ""}.`); }
  else if (comHoje.length) partes.push(`Quem tiver os ativos no fim do dia tem direito aos proventos.`);
  if (proximos.length) {
    const ult = proximos.map((p) => p.pd).sort().pop() as string;
    partes.push(`${porExtenso(proximos.length)} ${proximos.length === 1 ? "está com pagamento programado" : "estão com pagamentos programados"} até o dia ${Number(ult.slice(8, 10))}.`);
  }
  lista.push({ titulo, texto: partes.join(" "), tag: `vx-proventos-${hoje}`, url: "./?aba=proventos#mercado", s: "PROV", data: new Date().toISOString() });
  return { lista, marcar };
}
/* "Dividendos", "DIVIDENDO", "Juros sobre capital próprio", "JSCP", "Rendimento" → nome curto */
function normTipo(t: string): string {
  const x = String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  if (/jcp|jscp|juros/.test(x)) return "JCP";
  if (/rend/.test(x)) return "Rendimento";
  if (/amort/.test(x)) return "Amortização";
  if (/divid/.test(x)) return "Dividendo";
  return "Provento";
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
        const fxUS = cart.some((c) => c.cl === "us") ? (await cotacao("DOLAR").catch(() => null))?.preco || 0 : 0;
        const pv = avisosProventos(cart, provs, hoje, enviados, fxUS);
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

/* ---------------- Telegram: lançar gastos, receitas e compras de ações por mensagem ---------------- */
/* Token do bot em Edge Functions > Secrets: TELEGRAM_BOT_TOKEN. O webhook é configurado sozinho quando alguém
   toca em "Conectar Telegram" no app. Cada lançamento vira uma linha "vx_in:..." em vx_kv, que o app junta
   aos dados quando abre (assim nada que está aberto no celular é sobrescrito). */
export type Entrada =
  | { t: "out" | "in"; desc: string; val: number; cat: string; data: string; card?: number | string; cardNome?: string; parc?: number; id: string }
  | { t: "inv"; op: "c" | "v"; s: string; cl: "ac" | "fii" | "cr" | "us"; q: number; p: number; data: string; id: string; auto?: boolean; fx?: number };
export type Contexto = {
  hoje: string;
  cards: { id: number | string; nome: string; banco?: string }[];
  cats: { out: string[]; in: string[] };
  hist: { desc: string; cat: string; tipo: string }[];
  carteira: Record<string, string>;
};
const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
/* "1.234,56" "85" "85,9" "1500.50" "2 mil" "2,5k" → número */
export function valorBR(txt: string, casas = 2): number {
  let t = txt.trim().toLowerCase().replace(/^r\$\s*/, "");
  let mult = 1;
  const m = t.match(/^([\d.,]+)\s*(mil|k)$/); if (m) { t = m[1]; mult = 1000; }
  if (!/^[\d.,]+$/.test(t)) return NaN;
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, "");
  const v = parseFloat(t) * mult;
  return Number.isFinite(v) ? Math.round(v * 10 ** casas) / 10 ** casas : NaN;
}
const PALAVRAS_CAT: [string, string[]][] = [
  ["Alimentação", ["mercado", "supermercado", "ifood", "i food", "restaurante", "lanche", "lanchonete", "padaria", "almoco", "jantar", "cafe", "pizza", "hamburguer", "acougue", "feira", "hortifruti", "delivery", "comida", "rappi", "sorvete", "marmita", "atacadao", "assai", "carrefour"]],
  ["Transporte", ["uber", "99", "gasolina", "combustivel", "posto", "estacionamento", "onibus", "metro", "pedagio", "taxi", "etanol", "alcool", "diesel", "mecanico", "oficina", "ipva", "passagem", "brt", "trem", "lava jato", "pneu"]],
  ["Moradia", ["aluguel", "condominio", "iptu", "reforma", "movel", "moveis", "faxina", "diarista", "casa"]],
  ["Contas", ["luz", "energia", "agua", "internet", "telefone", "celular", "gas", "boleto", "conta", "tarifa", "seguro", "plano"]],
  ["Saúde", ["farmacia", "remedio", "medico", "consulta", "dentista", "academia", "exame", "hospital", "plano de saude", "drogaria", "psicologo", "terapia"]],
  ["Lazer", ["cinema", "show", "viagem", "netflix", "spotify", "bar", "cerveja", "festa", "passeio", "jogo", "hotel", "ingresso", "streaming", "disney", "prime video", "hbo", "balada"]],
  ["Educação", ["curso", "faculdade", "escola", "livro", "material escolar", "mensalidade escolar", "aula", "udemy", "alura"]],
  ["Compras", ["roupa", "sapato", "tenis", "shopping", "amazon", "mercado livre", "presente", "eletronico", "shopee", "shein", "magalu", "loja", "perfume"]],
];
const PALAVRAS_IN: [string, string[]][] = [
  ["Salário", ["salario", "holerite", "pagamento do mes", "vale", "adiantamento", "13o", "decimo terceiro", "ferias"]],
  ["Extra", ["freela", "freelance", "bonus", "venda", "reembolso", "dividendo", "dividendos", "jcp", "rendimento", "pix", "comissao", "bico", "premio", "cashback"]],
];
function escolherCat(desc: string, tipo: "out" | "in", ctx: Contexto): string {
  const lista = (tipo === "in" ? ctx.cats.in : ctx.cats.out) || [];
  const d = semAcento(desc);
  const antes = ctx.hist.find((h) => h.tipo === tipo && semAcento(h.desc) === d && lista.includes(h.cat));
  if (antes) return antes.cat;
  // categoria com o mesmo nome da descrição ("Saúde 50")
  const igual = lista.find((c) => semAcento(c) === d || d.split(/\s+/).includes(semAcento(c)));
  if (igual) return igual;
  for (const [cat, ps] of tipo === "in" ? PALAVRAS_IN : PALAVRAS_CAT) {
    if (!lista.includes(cat)) continue;
    if (ps.some((p) => new RegExp(`(^|\\s)${p}(\\s|$)`).test(d))) return cat;
  }
  return lista.includes("Outros") ? "Outros" : (lista[0] || "Outros");
}
const VERBOS_IN = /\b(recebi|ganhei|entrou|entraram|caiu|cairam|receita|renda|rendeu|me pagaram|pagaram|recebimento)\b/;
const VERBOS_OUT = /\b(gastei|paguei|comprei|gasto|despesa|torrei|saiu|debitou|transferi|mandei)\b/;
export function entenderMensagem(texto: string, ctx: Contexto): { item?: Entrada; erro?: string } {
  const orig = texto.replace(/\s+/g, " ").trim().slice(0, 300);
  if (!orig) return { erro: "vazio" };
  let t = semAcento(orig);
  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
  /* data */
  let data = ctx.hoje;
  const menosDias = (n: number) => new Date(Date.parse(ctx.hoje) - n * 864e5).toISOString().slice(0, 10);
  const tiraData = (re: RegExp, f: (m: RegExpMatchArray) => string | null) => { const m = t.match(re); if (m) { const d = f(m); if (d) { data = d; t = t.replace(m[0], " "); } } };
  tiraData(/\banteontem\b/, () => menosDias(2));
  tiraData(/\bontem\b/, () => menosDias(1));
  tiraData(/\bhoje\b/, () => ctx.hoje);
  // "10 de dezembro", "dia 3 de novembro de 2025"
  const MESES_BR = ["janeiro", "fevereiro", "marco", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
  tiraData(new RegExp(`\\b(?:dia|em|no dia|data)?\\s*(\\d{1,2})\\s+de\\s+(${MESES_BR.join("|")})(?:\\s+(?:de\\s+)?(\\d{4}))?\\b`), (m) => {
    const dd = Number(m[1]); if (dd < 1 || dd > 31) return null;
    const ano = m[3] || ctx.hoje.slice(0, 4), mm = String(MESES_BR.indexOf(m[2]) + 1).padStart(2, "0");
    const d = `${ano}-${mm}-${String(dd).padStart(2, "0")}`;
    if (isNaN(Date.parse(d)) || new Date(Date.parse(d)).toISOString().slice(0, 10) !== d) return null;
    return !m[3] && d > ctx.hoje ? `${Number(ano) - 1}${d.slice(4)}` : d;
  });
  // "na segunda", "sexta passada": o último dia da semana com esse nome (hoje não conta)
  const SEMANA = ["domingo", "segunda", "terca", "quarta", "quinta", "sexta", "sabado"];
  const ultimo = (m: RegExpMatchArray) => { const alvo = SEMANA.indexOf(m[1]), hj = new Date(Date.parse(ctx.hoje)).getUTCDay(); return menosDias(((hj - alvo + 7) % 7) || 7); };
  tiraData(new RegExp(`\\b(?:na|no|em)\\s+(${SEMANA.join("|")})(?:-feira| feira)?(?:\\s+passad[oa])?\\b`), ultimo);
  tiraData(new RegExp(`\\b(${SEMANA.join("|")})(?:(?:-feira| feira)(?:\\s+passad[oa])?|\\s+passad[oa])\\b`), ultimo);
  tiraData(/\b(?:dia|em|no dia|data)?\s*(\d{1,2})[\/-](\d{1,2})(?:[\/-](\d{2,4}))?\b/, (m) => {
    const ano = m[3] ? (m[3].length === 2 ? "20" + m[3] : m[3]) : ctx.hoje.slice(0, 4);
    const d = `${ano}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
    if (isNaN(Date.parse(d))) return null;
    // sem ano e no futuro: é do ano passado
    return !m[3] && d > ctx.hoje ? `${Number(ano) - 1}${d.slice(4)}` : d;
  });
  tiraData(/\bdia (\d{1,2})\b/, (m) => {
    const dd = Number(m[1]); if (dd < 1 || dd > 31) return null;
    let d = `${ctx.hoje.slice(0, 8)}${String(dd).padStart(2, "0")}`;
    if (d > ctx.hoje) { const x = new Date(Date.parse(ctx.hoje.slice(0, 8) + "01") - 864e5).toISOString().slice(0, 8); d = x + String(dd).padStart(2, "0"); }
    return isNaN(Date.parse(d)) ? null : d;
  });
  /* cripto (USDT, BTC...): "comprei 500 USDT", "adicionei 500 usdt", "vendi 0,01 BTC a 550 mil". Sem preço, vale a cotação do dia. */
  const crx = t.match(new RegExp(`\\b(comprei|compra|vendi|venda|adicionei|acrescentei|adiciona|acrescenta|coloquei|aportei|tenho mais|mais)\\s+([\\d.,]+(?:\\s*(?:mil|k)\\b)?)\\s*(?:de\\s+)?(${CRIPTO.join("|").toLowerCase()})\\b\\s*(?:(a|@|cada|por|no total|total|pagando|cotacao de|cotado a|de)\\s*)?(?:r\\$\\s*)?([\\d.,]+(?:\\s*(?:mil|k)\\b)?)?\\s*(cada|no total|total)?`));
  if (crx) {
    const s = crx[3].toUpperCase(), q = valorBR(crx[2], 8);
    if (!(q > 0)) return { erro: "quantidade" };
    const v = crx[5] ? valorBR(crx[5]) : NaN;
    const total = /total/.test(crx[6] || "") || /total/.test(crx[4] || "") || (crx[4] === "por" && crx[6] !== "cada");
    const op = /vend/.test(crx[1]) ? "v" : "c";
    if (v > 0) return { item: { t: "inv", op, s, cl: "cr", q, p: Math.round((total ? v / q : v) * 1e6) / 1e6, data, id } };
    return { item: { t: "inv", op, s, cl: "cr", q, p: 0, data, id, auto: true } };
  }
  /* compra/venda de ações e FIIs: "comprei 100 PETR4 a 38,50", "vendi 10 cotas de HGLG11 por 1600" */
  const inv = t.match(/\b(comprei|compra|vendi|venda)\s+([\d.,]+)\s*(?:acoes|acao|cotas?|papeis|unidades)?\s*(?:de\s+|da\s+|do\s+)?([a-z]{4}\d{1,2}[a-z]?)\b\s*(?:(a|@|cada|por|no total|total|pagando|preco de|valor de|de)\s*)?(?:r\$\s*)?([\d.,]+(?:\s*(?:mil|k))?)?\s*(cada|no total|total)?/);
  if (inv) {
    const s = inv[3].toUpperCase(), q = valorBR(inv[2]);
    const v = inv[5] ? valorBR(inv[5]) : NaN;
    if (!(q > 0)) return { erro: "quantidade" };
    if (!(v > 0)) return { erro: "preco" };
    const total = /total/.test(inv[6] || "") || /total/.test(inv[4] || "") || (inv[4] === "por" && inv[6] !== "cada" && v / q >= 1 && q > 1 && v > 1000);
    const p = Math.round((total ? v / q : v) * 1e6) / 1e6;
    const cl = (ctx.carteira[s] === "ac" || ctx.carteira[s] === "fii") ? ctx.carteira[s] as "ac" | "fii" : (/11$/.test(s) && !/^(TAEE|SANB|KLBN|BPAC|ALUP|ENGI|SAPR|ITSA|TIET|IGTI|BRBI|PPLA|RNEW|SULA|CPLE|AESB|STBP|DASA|PSSA|MDNE|GGPS|BRCR)/.test(s) ? "fii" : "ac");
    return { item: { t: "inv", op: /vend/.test(inv[1]) ? "v" : "c", s, cl, q, p, data, id } };
  }
  /* ações americanas (preço em dólar): "comprei 2 AAPL a 190 dólares", "vendi 1 MSFT a US$ 420" */
  const us = t.match(/\b(comprei|compra|vendi|venda)\s+([\d.,]+)\s*(?:acoes|acao|papeis|unidades)?\s*(?:de\s+|da\s+|do\s+)?([a-z]{1,5}(?:[-.][a-z])?)\b\s*(?:(a|@|cada|por|no total|total|pagando|de)\s*)?(?:us\$|u\$|\$)?\s*([\d.,]+)?\s*(?:dolares|dolar|usd|us\$)?\s*(cada|no total|total)?/);
  if (us && (/\b(dolar|dolares|usd)\b|us\$|u\$/.test(t) || orig.includes(us[3].toUpperCase())) && !/^(de|da|do|em|no|na|um|uma|mais|reais)$/.test(us[3])) {
    const s = us[3].toUpperCase().replace(".", "-"), q = valorBR(us[2], 8);
    if (!(q > 0)) return { erro: "quantidade" };
    const v = us[5] ? valorBR(us[5]) : NaN;
    const total = /total/.test(us[6] || "") || /total/.test(us[4] || "");
    const op = /vend/.test(us[1]) ? "v" : "c";
    if (v > 0) return { item: { t: "inv", op, s, cl: "us", q, p: Math.round((total ? v / q : v) * 1e6) / 1e6, data, id } };
    return { item: { t: "inv", op, s, cl: "us", q, p: 0, data, id, auto: true } };
  }
  /* tipo */
  const ehIn = VERBOS_IN.test(t) || /^\+/.test(t) || /\b(salario|freela|reembolso|dividendos?)\b/.test(t) && !VERBOS_OUT.test(t);
  const tipo: "out" | "in" = ehIn ? "in" : "out";
  /* cartão e parcelas */
  let card: Contexto["cards"][number] | undefined, parc = 1, falouCartao = false;
  const pm = t.match(/\b(?:em|parcelad[oa] em|parcelei em|dividido em)?\s*(\d{1,2})\s*(?:x|vezes|parcelas)\b/);
  if (pm && Number(pm[1]) >= 1 && Number(pm[1]) <= 48) { parc = Number(pm[1]); t = t.replace(pm[0], " "); falouCartao = true; }
  for (const c of ctx.cards) {
    const nomes = [c.nome, c.banco].filter(Boolean).map((x) => semAcento(String(x)).trim()).filter((x) => x.length >= 2);
    for (const n of nomes) {
      const re = new RegExp(`\\b(?:(?:no|na|pelo|pela|com o|com a|com)\\s+)?(?:cartao\\s+(?:de credito\\s+)?(?:do\\s+|da\\s+)?)?${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`);
      const m = t.match(re);
      if (m) { card = c; t = t.replace(m[0], " "); break; }
    }
    if (card) break;
  }
  const mc = t.match(/\b(?:no|na|pelo)?\s*(cartao(?: de credito)?|credito)\b/);
  if (mc) { falouCartao = true; t = t.replace(mc[0], " "); }
  if (!card && falouCartao && tipo === "out") {
    if (ctx.cards.length === 1) card = ctx.cards[0];
    else if (ctx.cards.length > 1) return { erro: "qual_cartao" };
  }
  t = t.replace(/\b(no|na|pelo|pela)\s+(debito|pix|dinheiro|especie|boleto)\b/, " ");
  /* valor: o primeiro número que não é parte de um nome */
  const vm = t.match(/(?:r\$\s*)?(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)(\s*(?:mil|k)\b)?(\s*reais)?/);
  if (!vm) return { erro: "valor" };
  const val = valorBR(vm[1] + (vm[2] || ""));
  if (!(val > 0) || val > 1e9) return { erro: "valor" };
  t = t.replace(vm[0], " ");
  /* descrição: o que sobrou, sem verbos e palavras de ligação */
  let desc = t.replace(VERBOS_IN, " ").replace(VERBOS_OUT, " ").replace(/^\+/, " ").replace(/r\$/g, " ")
    .replace(/[^\p{L}\p{N}\s&'-]/gu, " ").replace(/\s+/g, " ").trim();
  /* tira palavras de ligação só das pontas ("no mercado" → "mercado", mas "conta de luz" fica) */
  const LIGA = /^(reais|real|de|do|da|dos|das|no|na|nos|nas|em|com|pro|pra|para|o|a|os|as|um|uma|uns|umas|foi|foram|meu|minha|valor|total|e)$/;
  const ws = desc.split(" ").filter(Boolean);
  while (ws.length && LIGA.test(ws[0])) ws.shift();
  while (ws.length && LIGA.test(ws[ws.length - 1])) ws.pop();
  desc = ws.join(" ");
  // recupera as letras com acento do texto original quando a palavra aparece lá
  if (desc) {
    const palavrasOrig = orig.split(/\s+/);
    desc = desc.split(" ").map((w) => palavrasOrig.find((o) => semAcento(o).replace(/[^\p{L}\p{N}]/gu, "") === w)?.replace(/[^\p{L}\p{N}&'-]/gu, "") || w).join(" ");
  }
  desc = desc.slice(0, 60);
  const cat = escolherCat(desc || "", tipo, ctx);
  if (!desc) desc = tipo === "in" ? (cat === "Outros" ? "Receita" : cat) : (cat === "Outros" ? "Gasto" : cat);
  desc = desc.charAt(0).toUpperCase() + desc.slice(1);
  const item: Entrada = { t: tipo, desc, val, cat, data, id };
  if (card && tipo === "out") { item.card = card.id; item.cardNome = card.nome; if (parc > 1) item.parc = parc; }
  return { item };
}
const fmtData = (iso: string, hoje: string) => iso === hoje ? "hoje" : iso === new Date(Date.parse(hoje) - 864e5).toISOString().slice(0, 10) ? "ontem" : `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
export function resumoEntrada(e: Entrada, hoje: string): string {
  if (e.t === "inv" && e.cl === "us") {
    const usd = (v: number) => "US$ " + v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 4 });
    return `${e.op === "c" ? "📈 Compra" : "📉 Venda"}: ${e.q.toLocaleString("pt-BR")} ${e.s} a ${usd(e.p)}${e.auto ? " (cotação do dia)" : ""}\nTotal: ${usd(e.q * e.p)}${e.fx ? ` ≈ ${brl(e.q * e.p * e.fx)} (dólar a ${porUn(e.fx)})` : ""} · ${fmtData(e.data, hoje)}\nVai para a Carteira (Ações EUA).`;
  }
  if (e.t === "inv") {
    return `${e.op === "c" ? "📈 Compra" : "📉 Venda"}: ${e.q.toLocaleString("pt-BR")} ${e.s} a ${porUn(e.p)}${e.auto ? " (cotação do dia)" : ""}\nTotal: ${brl(e.q * e.p)} · ${fmtData(e.data, hoje)}\nVai para a Carteira (${e.cl === "fii" ? "FIIs e ETFs" : e.cl === "cr" ? "Criptoativos" : "Ações"}).`;
  }
  const linhas = [`${e.t === "in" ? "💵 Receita" : "💸 Gasto"}: ${e.desc} · ${brl(e.val)}`, `Categoria: ${e.cat} · ${fmtData(e.data, hoje)}`];
  if (e.cardNome) linhas.push(`Cartão ${e.cardNome}${e.parc ? ` em ${e.parc}x de ${brl(Math.floor(e.val / e.parc * 100) / 100)}` : ""}`);
  return linhas.join("\n");
}
const AJUDA = [
  "Mande uma mensagem por lançamento, do jeito que você falaria:",
  "• gastei 85 no mercado",
  "• uber 23,90 ontem",
  "• farmácia 120 no cartão Nubank",
  "• tênis 600 em 3x no cartão",
  "• recebi 3.500 de salário",
  "• freela 800",
  "• comprei 100 PETR4 a 38,50",
  "• comprei 100 PETR4 a 38,50 dia 10/12 (compra em outro dia)",
  "• vendi 10 HGLG11 a 165",
  "• comprei 500 USDT (usa a cotação do dia sozinho)",
  "• comprei 2 AAPL a 190 dólares (ações dos EUA)",
  "",
  "A data é opcional: sem data, vale hoje. Pode escrever ontem, dia 10, 10/12, 10/12/2025, 10 de dezembro ou na segunda.",
  "Pode mandar várias linhas numa mensagem só (uma por lançamento).",
  "/desfazer apaga o último lançamento (se o app ainda não abriu).",
].join("\n");
const ERROS: Record<string, string> = {
  valor: "Não achei o valor. Escreva assim: \"mercado 85\" ou \"recebi 3.500 de salário\".",
  quantidade: "Não entendi a quantidade. Exemplo: \"comprei 100 PETR4 a 38,50\".",
  preco: "Faltou o preço. Exemplo: \"comprei 100 PETR4 a 38,50\" (preço de cada) ou \"comprei 100 PETR4 por 3.850 no total\".",
  qual_cartao: "Qual cartão? Escreva o nome dele, por exemplo: \"farmácia 120 no cartão Nubank\".",
  vazio: "Mande um lançamento, por exemplo: \"gastei 85 no mercado\".",
};
function tgToken(): string { return Deno.env.get("TELEGRAM_BOT_TOKEN") || ""; }
async function tgSegredo(): Promise<string> {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("vx-tg:" + tgToken()));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 48);
}
// deno-lint-ignore no-explicit-any
async function tg(metodo: string, corpo: Record<string, unknown>): Promise<any> {
  const r = await fetch(`https://api.telegram.org/bot${tgToken()}/${metodo}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo), signal: AbortSignal.timeout(10000) });
  const j = await r.json().catch(() => ({}));
  if (!j.ok) console.warn("telegram", metodo, j.description);
  return j;
}
let botNome = "";
async function tgConfigurar(): Promise<string> {
  if (!tgToken()) throw new ErroPublico("o bot do Telegram ainda não foi configurado (falta TELEGRAM_BOT_TOKEN nos Secrets da função)", 503);
  if (!botNome) {
    const me = await tg("getMe", {});
    if (!me.ok) throw new ErroPublico("o token do Telegram não funcionou; confira TELEGRAM_BOT_TOKEN nos Secrets", 503);
    botNome = me.result.username;
  }
  const url = `${Deno.env.get("SUPABASE_URL")}/functions/v1/${Deno.env.get("VX_FUNCAO") || "Mercado"}?tg=1`;
  const info = await tg("getWebhookInfo", {});
  if (info.result?.url !== url) {
    const r = await tg("setWebhook", { url, secret_token: await tgSegredo(), allowed_updates: ["message"], drop_pending_updates: true });
    if (!r.ok) throw new ErroPublico("não deu para ligar o bot do Telegram agora, tente de novo", 502);
    await tg("setMyCommands", { commands: [{ command: "ajuda", description: "Exemplos de como lançar" }, { command: "desfazer", description: "Apaga o último lançamento" }] });
  }
  return botNome;
}
// deno-lint-ignore no-explicit-any
async function contextoDe(db: any, uid: string, hoje: string): Promise<Contexto> {
  const per = await db.from("vx_kv").select("v").eq("user_id", uid).eq("k", "caixa_perfis").maybeSingle();
  const cur = (per.data?.v as { cur?: string } | null)?.cur || "p0";
  const sfx = cur === "p0" ? "" : "@" + cur;
  const kv = await db.from("vx_kv").select("k,v").eq("user_id", uid).in("k", ["caixa" + sfx, "caixa_extra" + sfx]);
  const tx = (kv.data || []).find((r: { k: string }) => r.k === "caixa" + sfx)?.v;
  const ex = ((kv.data || []).find((r: { k: string }) => r.k === "caixa_extra" + sfx)?.v || {}) as { cards?: unknown; cats?: { out?: string[]; in?: string[] }; inv?: { ativos?: { nome?: string; cl?: string }[] } };
  const cats = ex.cats && Array.isArray(ex.cats.out) && Array.isArray(ex.cats.in) ? { out: ex.cats.out, in: ex.cats.in } : { out: ["Moradia", "Alimentação", "Transporte", "Lazer", "Saúde", "Contas", "Educação", "Compras", "Outros"], in: ["Salário", "Extra", "Outros"] };
  const cards = (Array.isArray(ex.cards) ? ex.cards : []).filter((c: { id?: unknown; nome?: unknown }) => c && c.id != null && typeof c.nome === "string").map((c: { id: number; nome: string; banco?: string }) => ({ id: c.id, nome: c.nome, banco: String(c.banco || "").replace(/[-_]/g, " ") }));
  const hist = (Array.isArray(tx) ? tx : []).slice(-400).reverse().filter((x: { desc?: unknown }) => x && typeof x.desc === "string").map((x: { desc: string; cat: string; tipo: string }) => ({ desc: x.desc, cat: x.cat, tipo: x.tipo }));
  const carteira: Record<string, string> = {};
  for (const a of ex.inv?.ativos || []) if (a && typeof a.nome === "string" && (a.cl === "ac" || a.cl === "fii")) carteira[a.nome.toUpperCase()] = a.cl;
  return { hoje, cards, cats, hist, carteira };
}
// deno-lint-ignore no-explicit-any
async function telegramWebhook(req: Request, db: any): Promise<Response> {
  const seg = req.headers.get("x-telegram-bot-api-secret-token") || "";
  const esperado = tgToken() ? await tgSegredo() : "";
  if (!esperado || seg.length !== esperado.length || !igual(seg, esperado)) return json({ ok: false }, 401);
  // deno-lint-ignore no-explicit-any
  const up: any = await req.json().catch(() => ({}));
  const msg = up.message;
  if (!msg || !msg.chat || msg.chat.type !== "private") return json({ ok: true });
  const chat = String(msg.chat.id);
  const texto = String(msg.text || "").trim();
  const responder = (text: string) => tg("sendMessage", { chat_id: msg.chat.id, text, disable_web_page_preview: true });
  const hoje = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
  /* /start CODIGO: liga este chat à conta que pediu o código no app */
  const st = texto.match(/^\/start(?:\s+([A-Za-z0-9]{6,16}))?$/);
  if (st) {
    if (!st[1]) { await responder("Olá! Para usar, abra o Veltrix, vá em Menu > Telegram e toque em Conectar."); return json({ ok: true }); }
    const c = await db.from("vx_sistema").select("v").eq("k", "tgcod:" + st[1].toUpperCase()).maybeSingle();
    const v = c.data?.v as { uid?: string; exp?: number } | undefined;
    if (!v?.uid || !v.exp || v.exp < Date.now()) { await responder("Esse código venceu. Gere outro no Veltrix em Menu > Telegram."); return json({ ok: true }); }
    await db.from("vx_sistema").delete().eq("k", "tgcod:" + st[1].toUpperCase());
    // um chat por conta: desliga o anterior
    const ant = await db.from("vx_sistema").select("v").eq("k", "tgu:" + v.uid).maybeSingle();
    if (ant.data?.v?.chat) await db.from("vx_sistema").delete().eq("k", "tg:" + ant.data.v.chat);
    await db.from("vx_sistema").upsert([{ k: "tg:" + chat, v: { uid: v.uid } }, { k: "tgu:" + v.uid, v: { chat, nome: String(msg.from?.first_name || "").slice(0, 40), desde: new Date().toISOString() } }]);
    await responder("✅ Telegram conectado ao seu Veltrix!\n\n" + AJUDA);
    return json({ ok: true });
  }
  const lig = await db.from("vx_sistema").select("v").eq("k", "tg:" + chat).maybeSingle();
  const uid = lig.data?.v?.uid as string | undefined;
  if (!uid) { await responder("Este Telegram ainda não está ligado a uma conta. Abra o Veltrix, vá em Menu > Telegram e toque em Conectar."); return json({ ok: true }); }
  if (!texto) { await responder("Por enquanto eu só entendo texto. " + ERROS.vazio); return json({ ok: true }); }
  if (/^\/(ajuda|help)\b/i.test(texto)) { await responder(AJUDA); return json({ ok: true }); }
  if (/^\/desfazer\b/i.test(texto)) {
    const ult = await db.from("vx_kv").select("k,v").eq("user_id", uid).like("k", "vx_in:%").order("k", { ascending: false }).limit(1);
    const r = ult.data?.[0];
    if (!r) { await responder("Não há lançamento para desfazer aqui: o app já juntou os anteriores. Apague pelo Veltrix."); return json({ ok: true }); }
    await db.from("vx_kv").delete().eq("user_id", uid).eq("k", r.k);
    await responder("↩️ Desfeito:\n" + resumoEntrada(r.v as Entrada, hoje));
    return json({ ok: true });
  }
  /* limite simples: até 60 lançamentos pendentes por conta */
  const pend = await db.from("vx_kv").select("k", { count: "exact", head: true }).eq("user_id", uid).like("k", "vx_in:%");
  if ((pend.count || 0) >= 60) { await responder("Tem muitos lançamentos esperando o app abrir. Abra o Veltrix para juntar e depois continue."); return json({ ok: true }); }
  const ctx = await contextoDe(db, uid, hoje);
  const linhas = texto.split(/\n+/).map((l) => l.trim()).filter(Boolean).slice(0, 10);
  const ok: string[] = [], erros: string[] = [];
  let n = 0;
  for (const l of linhas) {
    const r = entenderMensagem(l, ctx);
    if (!r.item) { erros.push(`"${l.slice(0, 40)}": ${ERROS[r.erro || "valor"]}`); continue; }
    if (r.item.t === "inv" && r.item.cl === "us") {
      const d = await cotacaoDia("DOLAR", r.item.data).catch(() => null);
      if (!d) { erros.push(`"${l.slice(0, 40)}": não consegui a cotação do dólar agora, tente de novo em alguns minutos.`); continue; }
      r.item.fx = Math.round(d.preco * 1e4) / 1e4;
    }
    if (r.item.t === "inv" && r.item.auto) {
      const c = await cotacaoDia(r.item.cl === "us" ? r.item.s + ".US" : r.item.s, r.item.data).catch(() => null);
      if (!c) { erros.push(`"${l.slice(0, 40)}": não consegui a cotação do ${r.item.s} agora. Mande com o preço, ex.: "comprei ${r.item.q.toLocaleString("pt-BR")} ${r.item.s} a 5,50".`); continue; }
      r.item.p = Math.round(c.preco * 1e6) / 1e6;
    }
    const k = `vx_in:${Date.now().toString(36).padStart(9, "0")}${String(n++).padStart(2, "0")}${Math.random().toString(36).slice(2, 5)}`;
    const ins = await db.from("vx_kv").insert({ user_id: uid, k, v: r.item, updated_at: new Date().toISOString() });
    if (ins.error) { console.error("vx_in", ins.error.message); erros.push(`"${l.slice(0, 40)}": não consegui salvar agora, tente de novo.`); continue; }
    ok.push(resumoEntrada(r.item, hoje));
  }
  let resp = "";
  if (ok.length) resp += `✅ Anotado no Veltrix${ok.length > 1 ? ` (${ok.length})` : ""}\n\n` + ok.join("\n\n");
  if (erros.length) resp += (resp ? "\n\n" : "") + "⚠️ " + erros.join("\n⚠️ ");
  if (ok.length) resp += "\n\nAparece no app assim que você abrir. Errou? /desfazer";
  await responder(resp);
  return json({ ok: true });
}
// deno-lint-ignore no-explicit-any
async function telegramAcao(acao: string, userId: string, db: any): Promise<unknown> {
  if (acao === "telegram_status") {
    const l = await db.from("vx_sistema").select("v").eq("k", "tgu:" + userId).maybeSingle();
    return { configurado: !!tgToken(), ligado: !!l.data?.v?.chat, nome: l.data?.v?.nome || "", bot: tgToken() ? await tgConfigurar().catch(() => "") : "" };
  }
  if (acao === "telegram_codigo") {
    const bot = await tgConfigurar();
    const ab = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    const codigo = [...crypto.getRandomValues(new Uint8Array(8))].map((b) => ab[b % ab.length]).join("");
    await db.from("vx_sistema").upsert({ k: "tgcod:" + codigo, v: { uid: userId, exp: Date.now() + 15 * 60e3 } });
    return { bot, codigo, link: `https://t.me/${bot}?start=${codigo}` };
  }
  if (acao === "telegram_desligar") {
    const l = await db.from("vx_sistema").select("v").eq("k", "tgu:" + userId).maybeSingle();
    if (l.data?.v?.chat) await db.from("vx_sistema").delete().eq("k", "tg:" + l.data.v.chat);
    await db.from("vx_sistema").delete().eq("k", "tgu:" + userId);
    return { ok: true };
  }
  throw new ErroPublico("ação desconhecida");
}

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
      const cd = url.searchParams.get("cotacao_dia");
      if (cd !== null) {
        /* ex.: ?cotacao_dia=USDT&data=2026-12-10 */
        const c = await cotacaoDia(cd, url.searchParams.get("data") || new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10));
        return c ? json(c, 200, "public, max-age=300") : json({ erro: "sem cotação para esse ativo e dia" }, 404);
      }
      const pv = url.searchParams.get("proventos");
      if (pv !== null) {
        /* ex.: ?proventos=PETR4,HGLG11:fii (até 30 ativos) */
        const lista = pv.split(",").slice(0, 30).map((x) => { const [s, cl] = x.trim().toUpperCase().split(":"); return { s, cl: cl === "FII" ? "fii" : "ac" }; });
        return json({ proventos: await proventosVarios(admin(), lista), hora: new Date().toISOString() }, 200, "public, max-age=1800");
      }
      if (url.searchParams.has("vapid")) return json({ chave: (await vapid()).chavePublica }, 200, "public, max-age=3600");
      return json({ ok: true, servico: "Veltrix mercado" });
    }
    if (url.searchParams.get("tg") === "1") return await telegramWebhook(req, admin());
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
    if (body.acao === "excluir_conta") {
      /* LGPD: apaga a conta e todos os dados do usuário logado */
      if (body.confirmar !== "EXCLUIR") throw new ErroPublico("confirmação inválida");
      for (const t of ["vx_kv", "vx_alertas", "vx_push"]) {
        const d = await db.from(t).delete().eq("user_id", userId);
        if (d.error) { console.error("excluir", t, d.error.message); throw new ErroPublico("não deu para apagar os dados agora; rode supabase/telegram.sql e tente de novo", 503); }
      }
      const l = await db.from("vx_sistema").select("v").eq("k", "tgu:" + userId).maybeSingle();
      if (l.data?.v?.chat) await db.from("vx_sistema").delete().eq("k", "tg:" + l.data.v.chat);
      await db.from("vx_sistema").delete().eq("k", "tgu:" + userId);
      const r = await db.auth.admin.deleteUser(userId);
      if (r.error) { console.error("excluir usuario", r.error.message); throw new ErroPublico("os dados foram apagados, mas não deu para remover o login; tente de novo", 502); }
      return json({ ok: true });
    }
    if (typeof body.acao === "string" && body.acao.startsWith("telegram_")) return json(await telegramAcao(body.acao, userId, db));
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

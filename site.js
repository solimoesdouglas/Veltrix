/* Veltrix — versão site: login (Supabase), dados na nuvem e índices (CDI, Selic, IPCA). */
(function(){
  "use strict";
  window.VX_SITE = true;
  var CFG = window.VX_CONFIG || {};
  var LS_PREFIX = "vx_cache:";
  var sb = null, user = null, startFn = null, started = false;

  /* ---------- tela de login ---------- */
  var css = `
  #vxAuth{position:fixed;inset:0;z-index:50;display:grid;place-items:center;padding:20px;background:var(--bg);overflow:auto}
  #vxAuth .box{width:100%;max-width:400px;background:var(--surface);border:1px solid var(--line);border-radius:18px;padding:24px;box-shadow:var(--shadow)}
  #vxAuth .brand{display:flex;align-items:center;gap:10px;margin-bottom:6px}
  #vxAuth .brand img{width:44px;height:auto}
  #vxAuth .brand b{font:800 26px/1 'Saira',sans-serif;letter-spacing:.04em}
  #vxAuth p{color:var(--muted);margin:0 0 16px}
  #vxAuth form{display:grid;gap:10px}
  #vxAuth .lnk{background:none;border:0;color:var(--brand);font-weight:700;cursor:pointer;padding:6px 0;min-height:36px}
  #vxAuth .msg{min-height:22px;font-size:14px;font-weight:600}
  #vxAuth .msg.err{color:var(--out)}#vxAuth .msg.ok{color:var(--in)}
  #vxAuth .pw{position:relative;display:block}
  #vxAuth .pw input{padding-right:52px}
  #vxAuth .olho{position:absolute;right:4px;bottom:2px;width:44px;height:40px;border:0;background:none;color:var(--muted);cursor:pointer;display:grid;place-items:center;border-radius:8px}
  #vxAuth .olho:hover{color:var(--ink)}
  #vxAuth .olho svg{width:22px;height:22px}
  #vxAuth .row2{display:flex;justify-content:space-between;flex-wrap:wrap;gap:4px}
  body.vx-locked .wrap{visibility:hidden}
  #vxSync{position:fixed;right:12px;bottom:calc(12px + env(safe-area-inset-bottom,0px));z-index:40;font-size:13px;font-weight:700;padding:6px 12px;border-radius:999px;background:var(--surface);border:1px solid var(--line);color:var(--muted)}
  #vxSync.err{color:var(--out)}
  `;
  var st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);

  function el(html){var d=document.createElement("div");d.innerHTML=html.trim();return d.firstChild}
  var MODES = {
    entrar:{t:"Entre na sua conta",f:'<label>E-mail<input id="vxE" type="email" autocomplete="email" required></label><label>Senha<input id="vxP" type="password" autocomplete="current-password" required minlength="6"></label>',b:"Entrar"},
    criar:{t:"Crie sua conta grátis",f:'<label>Seu nome<input id="vxN" type="text" autocomplete="given-name" required maxlength="40"></label><label>E-mail<input id="vxE" type="email" autocomplete="email" required></label><label>Senha (mínimo 6 caracteres)<input id="vxP" type="password" autocomplete="new-password" required minlength="6"></label>',b:"Criar conta"},
    esqueci:{t:"Recuperar senha",f:'<label>E-mail<input id="vxE" type="email" autocomplete="email" required></label>',b:"Enviar link"},
    nova:{t:"Escolha uma nova senha",f:'<label>Nova senha<input id="vxP" type="password" autocomplete="new-password" required minlength="6"></label>',b:"Salvar senha"}
  };
  var auth = null, mode = "entrar";
  function showAuth(m, msg, ok){
    mode = m || mode;
    document.body.classList.add("vx-locked");
    if(!auth){auth = el('<div id="vxAuth" role="dialog" aria-modal="true" aria-labelledby="vxT"></div>');document.body.appendChild(auth)}
    var M = MODES[mode];
    auth.innerHTML = '<div class="box"><div class="brand"><img src="logo.png" alt=""><b>VELTRIX</b></div><p id="vxT">'+M.t+'</p><form id="vxF" novalidate>'+M.f+
      '<div class="msg" id="vxMsg" role="status"></div><button class="btn full" type="submit">'+M.b+'</button></form><div class="row2">'+
      (mode==="entrar"?'<button class="lnk" data-m="criar" type="button">Criar conta</button><button class="lnk" data-m="esqueci" type="button">Esqueci a senha</button>':
       mode==="nova"?'':'<button class="lnk" data-m="entrar" type="button">Já tenho conta</button>')+'</div></div>';
    var msgEl = auth.querySelector("#vxMsg");
    if(msg){msgEl.textContent = msg; msgEl.className = "msg " + (ok ? "ok" : "err")}
    auth.querySelectorAll("[data-m]").forEach(function(b){b.onclick=function(){showAuth(b.dataset.m)}});
    auth.querySelector("#vxF").onsubmit = onSubmit;
    /* olho para mostrar ou esconder a senha */
    var pw = auth.querySelector("#vxP");
    if(pw){
      var OLHO = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
      var RISCO = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.6 5.1A10.4 10.4 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-2.6 3.4M6.5 6.5C3.7 8.3 2 12 2 12s3.6 7 10 7a9.8 9.8 0 0 0 5.5-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/><path d="M3 3l18 18"/></svg>';
      var lab = pw.parentNode, wrap = document.createElement("span"); wrap.className = "pw";
      lab.insertBefore(wrap, pw); wrap.appendChild(pw);
      var bo = document.createElement("button"); bo.type = "button"; bo.className = "olho";
      var mostra = function(on){pw.type = on ? "text" : "password"; bo.innerHTML = on ? RISCO : OLHO; bo.setAttribute("aria-label", on ? "Esconder senha" : "Mostrar senha"); bo.setAttribute("aria-pressed", on)};
      mostra(false); wrap.appendChild(bo);
      bo.onclick = function(){var p = pw.selectionStart; mostra(pw.type === "password"); pw.focus(); try{pw.setSelectionRange(p, p)}catch(e){}};
    }
    var first = auth.querySelector("input"); if(first) first.focus();
  }
  function hideAuth(){if(auth){auth.remove();auth=null}document.body.classList.remove("vx-locked")}
  function v(id){var e=document.getElementById(id);return e?e.value.trim():""}
  function traduz(e){
    var m = (e && (e.message || e.error_description)) || String(e);
    if(/Invalid login/i.test(m)) return "E-mail ou senha incorretos.";
    if(/Email not confirmed/i.test(m)) return "Confirme seu e-mail: abra o link que enviamos e depois entre.";
    if(/already registered|already exists/i.test(m)) return "Este e-mail já tem conta. Use Entrar.";
    if(/Password should be/i.test(m)) return "A senha precisa ter pelo menos 6 caracteres.";
    if(/rate limit|too many/i.test(m)) return "Muitas tentativas. Espere alguns minutos e tente de novo.";
    if(/fetch|network/i.test(m)) return "Sem conexão com o servidor. Verifique a internet.";
    return m;
  }
  async function onSubmit(ev){
    ev.preventDefault();
    var f = ev.target; if(!f.reportValidity()) return;
    var btn = f.querySelector("button[type=submit]"); btn.disabled = true;
    var msgEl = document.getElementById("vxMsg"); msgEl.textContent = ""; msgEl.className = "msg";
    var redirect = location.origin + location.pathname;
    try{
      var r;
      if(mode==="entrar"){r = await sb.auth.signInWithPassword({email:v("vxE"),password:document.getElementById("vxP").value})}
      else if(mode==="criar"){
        r = await sb.auth.signUp({email:v("vxE"),password:document.getElementById("vxP").value,options:{data:{nome:v("vxN")},emailRedirectTo:redirect}});
        if(!r.error && !r.data.session){showAuth("entrar","Conta criada! Abra o link que enviamos para o seu e-mail e depois entre.",true);return}
      }
      else if(mode==="esqueci"){
        r = await sb.auth.resetPasswordForEmail(v("vxE"),{redirectTo:redirect});
        if(!r.error){showAuth("entrar","Se o e-mail tiver conta, enviamos um link para criar uma nova senha.",true);return}
      }
      else if(mode==="nova"){
        r = await sb.auth.updateUser({password:document.getElementById("vxP").value});
        if(!r.error){hideAuth();if(!started)await entrar(r.data.user);return}
      }
      if(r && r.error) throw r.error;
    }catch(e){msgEl.textContent = traduz(e); msgEl.className = "msg err"}
    finally{if(btn.isConnected) btn.disabled = false}
  }

  /* ---------- armazenamento na nuvem ---------- */
  var cache = new Map(), pend = new Map(), timer = 0, syncEl = null, busy = false;
  function syncMsg(t, err){
    if(!syncEl){syncEl = el('<div id="vxSync" role="status" aria-live="polite"></div>');document.body.appendChild(syncEl)}
    syncEl.textContent = t; syncEl.className = err ? "err" : ""; syncEl.hidden = !t;
  }
  function lsKey(k){return LS_PREFIX + user.id + ":" + k}
  function cacheLocal(k, val){try{if(val===undefined)localStorage.removeItem(lsKey(k));else localStorage.setItem(lsKey(k), JSON.stringify(val))}catch(e){}}
  function agenda(){clearTimeout(timer); timer = setTimeout(flush, 800)}
  async function flush(){
    if(busy || !pend.size) return;
    busy = true; clearTimeout(timer);
    var lote = Array.from(pend.entries()); pend.clear();
    var ups = lote.filter(function(x){return x[1]!==undefined}).map(function(x){return {user_id:user.id,k:x[0],v:x[1],updated_at:new Date().toISOString()}});
    var dels = lote.filter(function(x){return x[1]===undefined}).map(function(x){return x[0]});
    try{
      if(ups.length){var a = await sb.from("vx_kv").upsert(ups,{onConflict:"user_id,k"}); if(a.error) throw a.error}
      if(dels.length){var b = await sb.from("vx_kv").delete().eq("user_id",user.id).in("k",dels); if(b.error) throw b.error}
      syncMsg("");
    }catch(e){
      lote.forEach(function(x){if(!pend.has(x[0])) pend.set(x[0], x[1])});
      syncMsg("Sem conexão: salvo neste aparelho, envio quando voltar", true);
      clearTimeout(timer); timer = setTimeout(flush, 15000);
    }finally{busy = false; if(pend.size) agenda()}
  }
  window.addEventListener("online", function(){if(pend.size) flush()});
  document.addEventListener("visibilitychange", function(){if(document.visibilityState==="hidden") flush()});
  window.addEventListener("pagehide", flush);

  var STORE = {
    get:function(k){return cache.has(k) ? cache.get(k) : undefined},
    put:function(k,val){var c = JSON.parse(JSON.stringify(val)); cache.set(k,c); cacheLocal(k,c); pend.set(k,c); agenda()},
    del:function(k){cache.delete(k); cacheLocal(k,undefined); pend.set(k,undefined); agenda()}
  };

  async function carregar(){
    var rows = null;
    try{
      var r = await sb.from("vx_kv").select("k,v").eq("user_id", user.id);
      if(r.error) throw r.error; rows = r.data;
    }catch(e){rows = null}
    cache.clear();
    if(rows){rows.forEach(function(x){cache.set(x.k, x.v)})}
    else{
      /* sem internet: usa a cópia deste aparelho */
      var pre = LS_PREFIX + user.id + ":";
      try{for(var i=0;i<localStorage.length;i++){var k = localStorage.key(i); if(k && k.indexOf(pre)===0) cache.set(k.slice(pre.length), JSON.parse(localStorage.getItem(k)))}}catch(e){}
      syncMsg("Sem conexão: mostrando a cópia deste aparelho", true);
    }
  }

  /* ---------- índices (CDI, Selic, IPCA) ---------- */
  /* 1º o arquivo do site (data/indices.json); se estiver vazio ou velho, busca direto no Banco Central
     pelo navegador e guarda uma cópia do dia neste aparelho. */
  var IDX_LS = "vx_idx_cache";
  function diasDesde(iso){if(!iso) return 1e9; var p = iso.split("-").map(Number); return (Date.now() - new Date(p[0],p[1]-1,p[2]).getTime())/864e5}
  function fmtBR(d){return String(d.getDate()).padStart(2,"0")+"/"+String(d.getMonth()+1).padStart(2,"0")+"/"+d.getFullYear()}
  function isoBR(s){var p = s.split("/"); return p[2]+"-"+p[1]+"-"+p[0]}
  async function serieBCB(n, anos){
    try{
    var f = new Date(), i = new Date(); i.setFullYear(i.getFullYear() - anos);
    var r = await fetch("https://api.bcb.gov.br/dados/serie/bcdata.sgs."+n+"/dados?formato=json&dataInicial="+fmtBR(i)+"&dataFinal="+fmtBR(f));
    if(!r.ok) throw new Error("BCB " + n + ": " + r.status);
    var j = await r.json(); if(!Array.isArray(j) || !j.length) throw new Error("BCB " + n + " vazio");
    return j;
    }catch(e){throw new Error(/Failed to fetch|NetworkError|Load failed/i.test(e.message) ? "o navegador bloqueou o acesso ao Banco Central" : e.message)}
  }
  async function indicesFuncao(){
    var r = await sb.functions.invoke("indices", {method:"GET"});
    if(r.error) throw new Error("função indices: " + (r.error.message || r.error));
    var j = r.data; if(typeof j === "string") j = JSON.parse(j);
    if(!j || !j.cdi || !Object.keys(j.cdi).length) throw new Error("função indices vazia");
    return j;
  }
  async function indicesBCB(){
    try{return await indicesDireto()}
    catch(e1){
      try{return await indicesFuncao()}
      catch(e2){console.warn("Veltrix: função indices", e2); throw e1}
    }
  }
  async function indicesDireto(){
    var a = await Promise.all([serieBCB(12, 9), serieBCB(11, 9), serieBCB(433, 9)]);
    var o = {atualizado: new Date().toISOString().slice(0,10), fonte: "Banco Central do Brasil (SGS)", cdi:{}, selic:{}, ipca:{}};
    a[0].forEach(function(x){o.cdi[isoBR(x.data)] = parseFloat(x.valor)});
    a[1].forEach(function(x){o.selic[isoBR(x.data)] = parseFloat(x.valor)});
    a[2].forEach(function(x){o.ipca[isoBR(x.data).slice(0,7)] = parseFloat(x.valor)});
    return o;
  }
  async function indices(){
    var arq = null, loc = null;
    try{var r = await fetch("data/indices.json", {cache:"no-cache"}); if(r.ok) arq = await r.json()}catch(e){}
    if(arq && arq.cdi && Object.keys(arq.cdi).length && diasDesde(arq.atualizado) < 4){window.VX_IDX = arq; return}
    try{loc = JSON.parse(localStorage.getItem(IDX_LS) || "null")}catch(e){}
    if(loc && loc.cdi && diasDesde(loc.atualizado) < 1){window.VX_IDX = loc; return}
    try{
      var novo = await Promise.race([indicesBCB(), new Promise(function(_, rej){setTimeout(function(){rej(new Error("o Banco Central demorou demais para responder"))}, 20000)})]);
      window.VX_IDX = novo;
      try{localStorage.setItem(IDX_LS, JSON.stringify(novo))}catch(e){}
      return;
    }catch(e){window.VX_IDX_ERR = (e && e.message) || "erro"; console.warn("Veltrix: índices do BCB", e)}
    /* sem internet ou Banco Central fora do ar: usa o que tiver, mesmo antigo */
    var cands = [arq, loc].filter(function(x){return x && x.cdi && Object.keys(x.cdi).length});
    cands.sort(function(a,b){return String(b.atualizado).localeCompare(String(a.atualizado))});
    if(cands[0]) window.VX_IDX = cands[0];
  }

  /* ---------- sai da conta depois de 60 minutos sem uso ---------- */
  var INATIVO_MS = 60 * 60e3, ATIV_LS = "vx_ultima_atividade", ultimaGravada = 0, saindo = false;
  function marcarAtividade(){
    var t = Date.now(); if(t - ultimaGravada < 15e3) return;
    ultimaGravada = t; try{localStorage.setItem(ATIV_LS, String(t))}catch(e){}
  }
  function ultimaAtividade(){try{return Number(localStorage.getItem(ATIV_LS) || 0)}catch(e){return 0}}
  function inativoDemais(){var u = ultimaAtividade(); return u > 0 && Date.now() - u > INATIVO_MS}
  async function sairPorInatividade(){
    if(saindo) return; saindo = true;
    try{if(started) await flush()}catch(e){}
    try{await sb.auth.signOut()}catch(e){}
    try{localStorage.removeItem(ATIV_LS); sessionStorage.setItem("vx_saiu_inativo", "1")}catch(e){}
    location.reload();
  }
  function vigiarInatividade(){
    ["pointerdown","keydown","touchstart","wheel","scroll"].forEach(function(ev){window.addEventListener(ev, marcarAtividade, {passive:true, capture:true})});
    document.addEventListener("visibilitychange", function(){if(document.visibilityState === "visible" && started && inativoDemais()) sairPorInatividade()});
    setInterval(function(){if(started && inativoDemais()) sairPorInatividade()}, 30e3);
  }

  /* ---------- sair da conta ---------- */
  async function sair(){
    try{await flush()}catch(e){}
    try{await sb.auth.signOut()}catch(e){}
    try{localStorage.removeItem("vx_ultima_atividade")}catch(e){}
    location.reload();
  }
  window.VX_SAIR = sair;
  function addSairTopo(){
    var tops = document.querySelector(".tops"); if(!tops || document.getElementById("vxSairTopo")) return;
    var b = el('<button class="tema" id="vxSairTopo" type="button" aria-label="Sair da conta"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3"/><path d="M10 17l-5-5 5-5"/><path d="M5 12h11"/></svg><span class="tl">Sair</span></button>');
    b.onclick = function(){if(confirmarSair(b)) sair()};
    tops.insertBefore(b, tops.firstChild);
  }
  /* primeiro toque pede confirmação, o segundo (em até 4 s) sai */
  var armado = 0;
  function confirmarSair(b){
    if(Date.now() - armado < 4000) return true;
    armado = Date.now();
    var tl = b.querySelector(".tl"), antes = tl ? tl.textContent : "";
    if(tl){tl.textContent = "Sair?"; tl.style.display = "inline"}
    b.setAttribute("aria-label", "Toque de novo para sair da conta"); setTimeout(function(){b.setAttribute("aria-label", "Sair da conta")}, 4000);
    b.style.borderColor = "var(--out)"; b.style.color = "var(--out)";
    setTimeout(function(){if(tl){tl.textContent = antes; tl.style.display = ""} b.style.borderColor = ""; b.style.color = ""}, 4000);
    return false;
  }
  window.VX_CONFIRMAR_SAIR = confirmarSair;

  /* ---------- botão sair, na aba Importar e backup ---------- */
  function addSair(){
    var alvo = document.getElementById("v-mais"); if(!alvo || document.getElementById("vxConta")) return;
    var p = el('<section class="panel" id="vxConta"><h2>Sua conta</h2><p class="mut" style="margin:0 0 12px"></p><button class="btn ghost full" type="button">Sair da conta</button></section>');
    p.querySelector("p").textContent = "Conectado como " + (user.email || "") + ". Seus dados ficam salvos na nuvem e aparecem em qualquer aparelho em que você entrar.";
    p.querySelector("button").onclick = sair;
    alvo.appendChild(p);
  }

  async function entrar(u){
    if(started) return;
    user = u; started = true; window.VX_USER = u;
    ultimaGravada = 0; marcarAtividade();
    await Promise.all([carregar(), indices()]);
    window.__VX_STORE = STORE;
    var nome = (u.user_metadata && u.user_metadata.nome) || "";
    window.VX_NOME = nome;
    hideAuth();
    startFn();
    addSair();
    addSairTopo();
  }

  window.VX_BOOT = async function(start){
    startFn = start;
    document.body.classList.add("vx-locked");
    if(!CFG.url || !CFG.anonKey || !window.supabase){
      showAuth("entrar", "Site ainda não configurado: preencha config.js com os dados do Supabase.");
      return;
    }
    /* o login fica guardado só nesta aba (sessionStorage): fechou a aba ou o app, pede login de novo */
    try{Object.keys(localStorage).forEach(function(k){if(/^sb-.*-auth-token/.test(k)) localStorage.removeItem(k)})}catch(e){}
    var guarda = null; try{sessionStorage.setItem("vx_t","1"); sessionStorage.removeItem("vx_t"); guarda = window.sessionStorage}catch(e){}
    sb = window.supabase.createClient(CFG.url, CFG.anonKey, {auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,storage:guarda||undefined}});
    window.VX_SB = sb;
    sb.auth.onAuthStateChange(function(ev, session){
      if(ev==="PASSWORD_RECOVERY"){showAuth("nova");return}
      if(ev==="SIGNED_OUT" && started){location.reload()}
    });
    var s = await sb.auth.getSession();
    if(location.hash.indexOf("type=recovery")>=0) return; /* o evento acima abre a tela de nova senha */
    vigiarInatividade();
    if(s.data && s.data.session && inativoDemais()){await sairPorInatividade(); return}
    var aviso = false; try{aviso = sessionStorage.getItem("vx_saiu_inativo") === "1"; sessionStorage.removeItem("vx_saiu_inativo")}catch(e){}
    if(s.data && s.data.session) entrar(s.data.session.user);
    else if(aviso) showAuth("entrar", "Você ficou mais de 60 minutos sem usar o Veltrix e saiu da conta por segurança. Entre de novo.");
    else showAuth("entrar");
    sb.auth.onAuthStateChange(function(ev, session){if(ev==="SIGNED_IN" && session && !started && mode!=="nova") entrar(session.user)});
  };
})();

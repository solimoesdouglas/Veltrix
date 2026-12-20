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
  #vxAuth .box{position:relative;z-index:1;width:100%;max-width:400px;background:var(--surface);border:1px solid var(--line);border-radius:18px;padding:24px;box-shadow:var(--shadow)}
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
  #vxAuth .ck{display:flex;gap:10px;align-items:flex-start;font-size:14px;line-height:1.45;color:var(--ink);margin:4px 0 6px}
  #vxAuth .ck input{width:20px;height:20px;min-height:0;margin:1px 0 0;flex:none;accent-color:var(--brand)}
  #vxAuth a,#vxTermos a,#vxCk a{color:var(--brand)}
  #vxAuth .legal{text-align:center;font-size:13px;color:var(--muted);margin:14px 0 0}
  #vxTermos{position:fixed;inset:0;z-index:60;display:grid;place-items:center;padding:20px;background:rgba(0,0,0,.6)}
  #vxTermos .box{width:100%;max-width:420px;background:var(--surface);border:1px solid var(--line);border-radius:18px;padding:22px}
  #vxTermos h2{margin:0 0 8px;font-size:19px}#vxTermos p{margin:0 0 12px;color:var(--muted);font-size:15px}
  #vxCk{position:fixed;left:12px;right:12px;bottom:calc(84px + env(safe-area-inset-bottom,0px));z-index:70;max-width:560px;margin:0 auto;background:var(--surface);border:1px solid var(--line);border-radius:16px;padding:16px;box-shadow:0 10px 30px rgba(0,0,0,.35);font-size:14.5px}
  #vxCk b{display:block;font-size:15.5px;margin-bottom:4px}#vxCk p{margin:0 0 12px;color:var(--muted)}
  #vxCk .bt{display:flex;gap:8px;flex-wrap:wrap}#vxCk .bt .btn{flex:1;min-width:130px}
  #vxDel{margin-top:12px}#vxDel input{width:100%;margin:8px 0}
  `;
  var st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);

  function el(html){var d=document.createElement("div");d.innerHTML=html.trim();return d.firstChild}
  var MODES = {
    entrar:{t:"Entre na sua conta",f:'<label>E-mail<input id="vxE" type="email" autocomplete="email" required></label><label>Senha<input id="vxP" type="password" autocomplete="current-password" required minlength="6"></label>',b:"Entrar"},
    criar:{t:"Crie sua conta grátis",f:'<label>Seu nome<input id="vxN" type="text" autocomplete="given-name" required maxlength="40"></label><label>E-mail<input id="vxE" type="email" autocomplete="email" required></label><label>Senha (mínimo 8 caracteres)<input id="vxP" type="password" autocomplete="new-password" required minlength="8"></label><label class="ck"><input id="vxAc" type="checkbox" required> <span>Li e aceito os <a href="termos.html" target="_blank" rel="noopener">Termos de Uso</a> e a <a href="privacidade.html" target="_blank" rel="noopener">Política de Privacidade</a></span></label>',b:"Criar conta"},
    esqueci:{t:"Recuperar senha",f:'<label>E-mail<input id="vxE" type="email" autocomplete="email" required></label>',b:"Enviar link"},
    nova:{t:"Escolha uma nova senha",f:'<label>Nova senha (mínimo 8 caracteres)<input id="vxP" type="password" autocomplete="new-password" required minlength="8"></label>',b:"Salvar senha"}
  };
  var auth = null, mode = "entrar";
  /* versão dos Termos de Uso e da Política de Privacidade; mudou, pede aceite de novo */
  var TERMOS_VER = "2026-12-20";
  function showAuth(m, msg, ok){
    mode = m || mode;
    document.body.classList.add("vx-locked");
    if(!auth){auth = el('<div id="vxAuth" role="dialog" aria-modal="true" aria-labelledby="vxT"></div>');document.body.appendChild(auth)}
    var M = MODES[mode];
    var fundo = fundoMercado();
    auth.innerHTML = '<div class="box"><div class="brand"><img src="logo.png" alt=""><b>VELTRIX</b></div><p id="vxT">'+M.t+'</p><form id="vxF" novalidate>'+M.f+
      '<div class="msg" id="vxMsg" role="status"></div><button class="btn full" type="submit">'+M.b+'</button></form><div class="row2">'+
      (mode==="entrar"?'<button class="lnk" data-m="criar" type="button">Criar conta</button><button class="lnk" data-m="esqueci" type="button">Esqueci a senha</button>':
       mode==="nova"?'':'<button class="lnk" data-m="entrar" type="button">Já tenho conta</button>')+'</div>'+
      '<p class="legal"><a href="termos.html" target="_blank" rel="noopener">Termos de Uso</a> · <a href="privacidade.html" target="_blank" rel="noopener">Privacidade</a></p></div>';
    auth.insertBefore(fundo, auth.firstChild);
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

  /* ---------- fundo da tela de login: telas do Veltrix em marca d'água, aparecendo uma a uma até encher a página ---------- */
  var fundoEl = null;
  var FCSS = `
  #vxFundo{position:fixed;inset:0;z-index:0;pointer-events:none;overflow:hidden;opacity:.2}
  :root[data-vx="light"] #vxFundo{opacity:.32}
  #vxFundo .fg{position:absolute;inset:-20px;display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));grid-auto-rows:minmax(150px,auto);gap:18px;padding:20px;animation:vxDeriva 60s linear infinite alternate}
  #vxFundo .fg{transition:opacity .8s}#vxFundo.sai .fg{opacity:0}
  #vxFundo .fc{background:var(--surface);border:1px solid var(--line);border-radius:16px;padding:16px;color:var(--ink);font-size:13px;opacity:0;transform:translateY(18px) scale(.97);overflow:hidden}
  #vxFundo.on .fc{animation:vxEntra .9s cubic-bezier(.2,.7,.2,1) forwards;animation-delay:var(--d)}
  #vxFundo .fc h4{margin:0 0 10px;font-size:12px;letter-spacing:.06em;text-transform:uppercase;color:var(--muted)}
  #vxFundo .big{font:800 26px/1.1 Saira,'Plus Jakarta Sans',sans-serif;margin:0 0 4px}
  #vxFundo .in{color:var(--in)}#vxFundo .out{color:var(--out)}#vxFundo .mut{color:var(--muted)}
  #vxFundo .row{display:flex;align-items:center;gap:10px;padding:7px 0;border-top:1px solid var(--line);opacity:0}
  #vxFundo .row:first-of-type{border-top:0}
  #vxFundo.on .row{animation:vxLinha .5s ease forwards;animation-delay:calc(var(--d) + .4s + var(--i) * .35s)}
  #vxFundo .ic{width:28px;height:28px;border-radius:9px;display:grid;place-items:center;font-size:14px;background:var(--soft);flex:none}
  #vxFundo .row b{flex:1;font-weight:700}#vxFundo .row small{display:block;color:var(--muted);font-weight:500}
  #vxFundo .bars{display:flex;align-items:flex-end;gap:6px;height:90px}
  #vxFundo .bars i{flex:1;background:var(--brand);border-radius:4px 4px 0 0;height:var(--h);transform:scaleY(0);transform-origin:bottom}
  #vxFundo .bars i.o{background:var(--out)}
  #vxFundo.on .bars i{animation:vxCresce .8s ease forwards;animation-delay:calc(var(--d) + .3s + var(--i) * .08s)}
  #vxFundo .pg{height:10px;border-radius:99px;background:var(--soft);overflow:hidden;margin:8px 0 4px}
  #vxFundo .pg i{display:block;height:100%;width:var(--w);background:var(--brand);border-radius:99px;transform:scaleX(0);transform-origin:left}
  #vxFundo .pg i.w{background:var(--warn)}#vxFundo .pg i.o{background:var(--out)}
  #vxFundo.on .pg i{animation:vxEnche 1.4s ease forwards;animation-delay:calc(var(--d) + .5s)}
  #vxFundo .rosca circle{fill:none;stroke-width:14;transform:rotate(-90deg);transform-origin:50% 50%}
  #vxFundo .rosca .s{stroke-dasharray:var(--l) 400;stroke-dashoffset:var(--o)}
  #vxFundo.on .rosca .s{animation:vxRosca 1.2s ease both;animation-delay:calc(var(--d) + .4s)}
  #vxFundo .leg{display:grid;gap:4px;font-size:12px}#vxFundo .leg span{display:flex;gap:6px;align-items:center}#vxFundo .leg i{width:9px;height:9px;border-radius:3px;display:inline-block}
  #vxFundo .cartao{border-radius:14px;padding:16px;height:118px;color:#fff;background:linear-gradient(135deg,#820AD1,#4B0682);display:flex;flex-direction:column;justify-content:space-between;font-weight:700}
  #vxFundo .chk{width:20px;height:20px;border-radius:6px;border:2px solid var(--line);display:grid;place-items:center;font-size:12px;flex:none}
  #vxFundo .chk.ok{background:var(--brand);border-color:var(--brand);color:var(--onbrand)}
  @keyframes vxEntra{to{opacity:1;transform:none}}
  @keyframes vxLinha{from{opacity:0;transform:translateX(-10px)}to{opacity:1;transform:none}}
  @keyframes vxCresce{to{transform:scaleY(1)}}
  @keyframes vxEnche{to{transform:scaleX(1)}}
  @keyframes vxRosca{from{stroke-dasharray:0 400}}
  @keyframes vxDeriva{from{transform:translateY(0)}to{transform:translateY(-120px)}}
  @media (prefers-reduced-motion:reduce){#vxFundo .fg{animation:none}#vxFundo .fc,#vxFundo .row{opacity:1;transform:none;animation:none!important}#vxFundo .bars i,#vxFundo .pg i{transform:none;animation:none!important}}
  `;
  function cartoesFundo(){
    var ROW = function(ic, nome, sub, val, cls, i){return '<div class="row" style="--i:'+i+'"><span class="ic">'+ic+'</span><b>'+nome+'<small>'+sub+'</small></b><span class="'+cls+'">'+val+'</span></div>'};
    var BARS = function(hs, neg){return '<div class="bars">'+hs.map(function(h, i){return '<i'+(neg && neg.indexOf(i) >= 0 ? ' class="o"' : '')+' style="--h:'+h+'%;--i:'+i+'"></i>'}).join("")+'</div>'};
    var segs = [["var(--c1)",38],["var(--c2)",24],["var(--c3)",18],["var(--c4)",12],["var(--c5)",8]], acc = 0, C = 2 * Math.PI * 42;
    var rosca = '<div style="display:flex;gap:14px;align-items:center"><svg class="rosca" viewBox="0 0 110 110" width="110" height="110"><circle cx="55" cy="55" r="42" style="stroke:var(--soft)"/>'+
      segs.map(function(sg){var l = C * sg[1] / 100, o = -C * acc / 100; acc += sg[1]; return '<circle class="s" cx="55" cy="55" r="42" style="stroke:'+sg[0]+';--l:'+l.toFixed(1)+';--o:'+o.toFixed(1)+'"/>'}).join("")+
      '</svg><div class="leg"><span><i style="background:var(--c1)"></i>Moradia 38%</span><span><i style="background:var(--c2)"></i>Alimentação 24%</span><span><i style="background:var(--c3)"></i>Transporte 18%</span><span><i style="background:var(--c4)"></i>Lazer 12%</span><span><i style="background:var(--c5)"></i>Saúde 8%</span></div></div>';
    return [
      '<h4>Saldo do mês</h4><p class="big">R$ 4.218,40</p><p class="in" style="margin:0 0 10px;font-weight:700">▲ 12% em relação a novembro</p>'+BARS([40,55,48,62,58,70,66,74,80,77,86,92]),
      '<h4>Últimos lançamentos</h4>'+ROW("🛒","Mercado","Alimentação · hoje","− R$ 85,00","out",0)+ROW("💼","Salário","Receita · dia 5","+ R$ 3.500,00","in",1)+ROW("⛽","Gasolina","Transporte · ontem","− R$ 200,00","out",2)+ROW("💊","Farmácia","Saúde · cartão","− R$ 120,00","out",3)+ROW("🎬","Cinema","Lazer · sábado","− R$ 64,00","out",4),
      '<h4>Gastos por categoria</h4>'+rosca,
      '<h4>Meta: reserva de emergência</h4><p class="big">R$ 6.800 <span class="mut" style="font-size:15px">de R$ 10.000</span></p><div class="pg"><i style="--w:68%"></i></div><p class="mut" style="margin:6px 0 0">68% · faltam 8 meses no ritmo atual</p>',
      '<h4>Cartão de crédito</h4><div class="cartao"><span>Nubank</span><span style="letter-spacing:.12em">•••• •••• •••• 4821</span><span style="display:flex;justify-content:space-between"><small>Fatura de janeiro</small><span>R$ 1.240,90</span></span></div>',
      '<h4>Contas a pagar</h4>'+['Luz · vence dia 10','Internet · vence dia 15','Aluguel · vence dia 20','Condomínio · vence dia 25'].map(function(t, i){return '<div class="row" style="--i:'+i+'"><span class="chk'+(i<2?' ok':'')+'">'+(i<2?'✓':'')+'</span><b>'+t.split(' · ')[0]+'<small>'+t.split(' · ')[1]+'</small></b><span class="'+(i<2?'mut':'')+'">'+['R$ 230,00','R$ 99,90','R$ 1.500,00','R$ 420,00'][i]+'</span></div>'}).join(""),
      '<h4>Orçamento do mês</h4>'+[["Alimentação","72%",""],["Transporte","48%",""],["Lazer","91%","w"],["Compras","104%","o"]].map(function(o){return '<div style="margin-bottom:8px"><div style="display:flex;justify-content:space-between"><b>'+o[0]+'</b><span class="mut">'+o[1]+'</span></div><div class="pg"><i class="'+o[2]+'" style="--w:'+Math.min(100,parseInt(o[1]))+'%"></i></div></div>'}).join(""),
      '<h4>Receitas e despesas</h4>'+BARS([70,52,74,48,72,60,78,55,80,50,84,46],[1,3,5,7,9,11])+'<p class="mut" style="margin:8px 0 0">Jul a dez · verde entra, vermelho sai</p>',
      '<h4>Investimentos</h4><p class="big">R$ 23.540,12</p><p class="in" style="margin:0 0 6px;font-weight:700">▲ R$ 1.204,30 no ano</p>'+ROW("🏦","Tesouro Selic","Renda fixa","R$ 12.300","",0)+ROW("📈","Ações","Carteira","R$ 7.840","",1)+ROW("🏢","FIIs","Rendimentos mensais","R$ 3.400","",2),
      '<h4>Saúde financeira</h4><p class="big in">82 <span class="mut" style="font-size:15px">de 100</span></p><div class="pg"><i style="--w:82%"></i></div><p class="mut" style="margin:6px 0 0">Gastou menos do que ganhou nos últimos 6 meses</p>'
    ];
  }
  function fundoMercado(){
    if(fundoEl) return fundoEl;
    if(!document.getElementById("vxFundoCss")){var st = document.createElement("style"); st.id = "vxFundoCss"; st.textContent = FCSS; document.head.appendChild(st)}
    var d = document.createElement("div"); d.id = "vxFundo"; d.setAttribute("aria-hidden", "true");
    var cs = cartoesFundo(), ordem = [];
    for(var i = 0; i < 24; i++) ordem.push(cs[i % cs.length]);
    d.innerHTML = '<div class="fg">' + ordem.map(function(h, i){return '<section class="fc" style="--d:'+(i * .45).toFixed(2)+'s">'+h+'</section>'}).join("") + '</div>';
    fundoEl = d;
    /* começa logo e repete o "encher a página" a cada 40 s */
    var ligar = function(){d.classList.remove("on", "sai"); void d.offsetWidth; d.classList.add("on")};
    requestAnimationFrame(ligar);
    var tm = setInterval(function(){
      if(!d.isConnected){clearInterval(tm); fundoEl = null; return}
      if(document.hidden) return;
      d.classList.add("sai"); setTimeout(ligar, 900);
    }, 40000);
    return d;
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
      if(mode==="entrar"){
        var em = v("vxE"), pw = document.getElementById("vxP").value;
        try{r = await sb.auth.signInWithPassword({email:em,password:pw})}
        catch(eNet){r = {error:eNet}}
        if(r.error && semRede(r.error)){
          /* sem internet: confere a senha com a cópia segura guardada neste aparelho */
          var u0 = await credOffline(em, pw);
          if(u0){senhaMem = {email:em, senha:pw}; offline = true; await entrar(u0); return}
          throw new Error(credSalva() ? "Sem internet e a senha não confere com a do último login neste aparelho." : "Sem internet. Para usar offline, entre uma vez com internet neste aparelho.");
        }
        if(!r.error && r.data && r.data.user) guardarCred(em, pw, r.data.user);
      }
      else if(mode==="criar"){
        r = await sb.auth.signUp({email:v("vxE"),password:document.getElementById("vxP").value,options:{data:{nome:v("vxN"),termos:TERMOS_VER,termos_em:new Date().toISOString()},emailRedirectTo:redirect}});
        if(!r.error && !r.data.session){showAuth("entrar","Conta criada! Abra o link que enviamos para o seu e-mail e depois entre.",true);return}
      }
      else if(mode==="esqueci"){
        r = await sb.auth.resetPasswordForEmail(v("vxE"),{redirectTo:redirect});
        if(!r.error){showAuth("entrar","Se o e-mail tiver conta, enviamos um link para criar uma nova senha.",true);return}
      }
      else if(mode==="nova"){
        r = await sb.auth.updateUser({password:document.getElementById("vxP").value});
        if(!r.error && r.data && r.data.user) guardarCred(r.data.user.email, document.getElementById("vxP").value, r.data.user);
        if(!r.error){hideAuth();if(!started)await entrar(r.data.user);return}
      }
      if(r && r.error) throw r.error;
    }catch(e){msgEl.textContent = traduz(e); msgEl.className = "msg err"}
    finally{if(btn.isConnected) btn.disabled = false}
  }

  /* ---------- entrar sem internet ---------- */
  /* No login com internet guardamos só um "resumo" da senha (PBKDF2 com sal, 600 mil rodadas), nunca a senha.
     Sem internet, a senha digitada é conferida com esse resumo. A senha fica só na memória enquanto o app
     está aberto, para entrar na nuvem e enviar os dados assim que a conexão voltar. */
  var CRED_LS = "vx_cred_offline", offline = false, senhaMem = null;
  function semRede(e){var m = (e && (e.message || e.name)) || String(e); return !navigator.onLine || /fetch|network|Load failed|NetworkError|AuthRetryableFetchError|timed? ?out/i.test(m) || (e && e.status === 0)}
  function b64(buf){return btoa(String.fromCharCode.apply(null, new Uint8Array(buf)))}
  var RODADAS = 600000;
  async function resumo(senha, sal, it){
    var k = await crypto.subtle.importKey("raw", new TextEncoder().encode(senha), "PBKDF2", false, ["deriveBits"]);
    return b64(await crypto.subtle.deriveBits({name:"PBKDF2", hash:"SHA-256", salt:Uint8Array.from(atob(sal), function(c){return c.charCodeAt(0)}), iterations:it || 150000}, k, 256));
  }
  function credSalva(){try{return JSON.parse(localStorage.getItem(CRED_LS) || "null")}catch(e){return null}}
  async function guardarCred(email, senha, u){
    try{
      if(!window.crypto || !crypto.subtle) return;
      var sal = b64(crypto.getRandomValues(new Uint8Array(16)));
      localStorage.setItem(CRED_LS, JSON.stringify({email:String(email).toLowerCase(), sal:sal, it:RODADAS, h:await resumo(senha, sal, RODADAS),
        user:{id:u.id, email:u.email, user_metadata:{nome:(u.user_metadata && u.user_metadata.nome) || ""}}}));
    }catch(e){console.warn("Veltrix: credencial offline", e)}
  }
  async function credOffline(email, senha){
    var c = credSalva(); if(!c || !window.crypto || !crypto.subtle) return null;
    if(c.email !== String(email).toLowerCase()) return null;
    return (await resumo(senha, c.sal, c.it)) === c.h ? c.user : null;
  }
  /* voltou a internet no modo offline: entra na nuvem com a senha da memória e envia o que ficou guardado */
  async function reconectar(){
    if(!offline || !senhaMem) return !offline;
    try{
      var r = await sb.auth.signInWithPassword({email:senhaMem.email, password:senhaMem.senha});
      if(r.error || !r.data.user || r.data.user.id !== user.id) return false;
      offline = false; senhaMem = null; return true;
    }catch(e){return false}
  }

  /* ---------- armazenamento na nuvem ---------- */
  var cache = new Map(), pend = new Map(), timer = 0, syncEl = null, busy = false;
  /* fila do que ainda não foi para a nuvem, guardada no aparelho (não se perde se fechar o app sem internet) */
  var seq = 0;
  function filaKey(){return "vx_fila:" + user.id}
  function lerFila(){try{return JSON.parse(localStorage.getItem(filaKey()) || "{}")}catch(e){return {}}}
  function gravarFila(f){try{if(Object.keys(f).length) localStorage.setItem(filaKey(), JSON.stringify(f)); else localStorage.removeItem(filaKey())}catch(e){}}
  function enfileirar(k, val){var f = lerFila(); f[k] = {t: Date.now() + "-" + (++seq), d: val === undefined ? 1 : 0, v: val === undefined ? null : val}; gravarFila(f); return f[k].t}
  function syncMsg(t, err){
    if(!syncEl){syncEl = el('<div id="vxSync" role="status" aria-live="polite"></div>');document.body.appendChild(syncEl)}
    syncEl.textContent = t; syncEl.className = err ? "err" : ""; syncEl.hidden = !t;
  }
  function lsKey(k){return LS_PREFIX + user.id + ":" + k}
  function cacheLocal(k, val){try{if(val===undefined)localStorage.removeItem(lsKey(k));else localStorage.setItem(lsKey(k), JSON.stringify(val))}catch(e){}}
  function agenda(){clearTimeout(timer); timer = setTimeout(flush, 800)}
  async function flush(){
    if(busy || !pend.size || !user) return;
    if(offline){
      if(!navigator.onLine || !(await reconectar())){syncMsg("Modo offline: salvo neste aparelho, envio quando a internet voltar", true); clearTimeout(timer); timer = setTimeout(flush, 15000); return}
    }
    busy = true; clearTimeout(timer);
    var marcas = lerFila();
    var lote = Array.from(pend.entries()); pend.clear();
    var ups = lote.filter(function(x){return x[1]!==undefined}).map(function(x){return {user_id:user.id,k:x[0],v:x[1],updated_at:new Date().toISOString()}});
    var dels = lote.filter(function(x){return x[1]===undefined}).map(function(x){return x[0]});
    try{
      if(ups.length){var a = await sb.from("vx_kv").upsert(ups,{onConflict:"user_id,k"}); if(a.error) throw a.error}
      if(dels.length){var b = await sb.from("vx_kv").delete().eq("user_id",user.id).in("k",dels); if(b.error) throw b.error}
      /* tira da fila só o que foi enviado e não mudou de novo enquanto enviava */
      var f = lerFila(); lote.forEach(function(x){if(f[x[0]] && marcas[x[0]] && f[x[0]].t === marcas[x[0]].t) delete f[x[0]]}); gravarFila(f);
      syncMsg("");
    }catch(e){
      lote.forEach(function(x){if(!pend.has(x[0])) pend.set(x[0], x[1])});
      syncMsg("Sem conexão: salvo neste aparelho, envio quando voltar", true);
      clearTimeout(timer); timer = setTimeout(flush, 15000);
    }finally{busy = false; if(pend.size) agenda()}
  }
  window.addEventListener("online", function(){if(pend.size) flush()});
  window.addEventListener("offline", function(){if(started) syncMsg("Sem internet: pode continuar usando, envio quando voltar", true)});
  document.addEventListener("visibilitychange", function(){if(document.visibilityState==="hidden") flush()});
  window.addEventListener("pagehide", flush);

  var STORE = {
    get:function(k){return cache.has(k) ? cache.get(k) : undefined},
    put:function(k,val){var c = JSON.parse(JSON.stringify(val)); cache.set(k,c); cacheLocal(k,c); enfileirar(k,c); pend.set(k,c); agenda()},
    del:function(k){cache.delete(k); cacheLocal(k,undefined); enfileirar(k,undefined); pend.set(k,undefined); agenda()}
  };

  async function carregar(){
    var rows = null;
    try{
      if(offline) throw new Error("offline");
      /* internet lenta: depois de 6 s usa a cópia do aparelho */
      var r = await Promise.race([sb.from("vx_kv").select("k,v").eq("user_id", user.id), new Promise(function(_, rej){setTimeout(function(){rej(new Error("lento"))}, 6000)})]);
      if(r.error) throw r.error; rows = r.data;
    }catch(e){rows = null}
    cache.clear();
    if(rows){rows.forEach(function(x){cache.set(x.k, x.v)})}
    else{
      /* sem internet: usa a cópia deste aparelho */
      var pre = LS_PREFIX + user.id + ":";
      try{for(var i=0;i<localStorage.length;i++){var k = localStorage.key(i); if(k && k.indexOf(pre)===0) cache.set(k.slice(pre.length), JSON.parse(localStorage.getItem(k)))}}catch(e){}
      syncMsg(offline ? "Modo offline: seus lançamentos ficam no aparelho e são enviados quando a internet voltar" : "Sem conexão: mostrando a cópia deste aparelho", true);
    }
    /* o que foi lançado sem internet e ainda não subiu vale mais do que a cópia da nuvem */
    var f = lerFila(), ks = Object.keys(f);
    ks.forEach(function(k){
      if(f[k].d){cache.delete(k); cacheLocal(k, undefined); pend.set(k, undefined)}
      else{cache.set(k, f[k].v); cacheLocal(k, f[k].v); pend.set(k, f[k].v)}
    });
    if(rows) rows.forEach(function(x){if(!f[x.k]) cacheLocal(x.k, x.v)});
    if(ks.length){syncMsg("Enviando " + ks.length + " alteração(ões) feitas sem internet…"); agenda()}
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
  /* Abre na hora com a cópia guardada no aparelho; se ela estiver velha, atualiza em segundo plano
     (vale na próxima abertura). Só espera o Banco Central quando o aparelho não tem cópia nenhuma. */
  async function indices(){
    var loc0 = null; try{loc0 = JSON.parse(localStorage.getItem(IDX_LS) || "null")}catch(e){}
    if(loc0 && loc0.cdi && Object.keys(loc0.cdi).length){
      window.VX_IDX = loc0;
      if(diasDesde(loc0.atualizado) >= 1) setTimeout(function(){indicesBusca().catch(function(){})}, 3000);
      return;
    }
    return Promise.race([indicesBusca(), new Promise(function(ok){setTimeout(ok, 8000)})]);
  }
  async function indicesBusca(){
    var arq = null, loc = null;
    try{var r = await fetch("data/indices.json", {cache:"no-cache"}); if(r.ok) arq = await r.json()}catch(e){}
    if(arq && arq.cdi && Object.keys(arq.cdi).length && diasDesde(arq.atualizado) < 4){window.VX_IDX = arq; try{localStorage.setItem(IDX_LS, JSON.stringify(arq))}catch(e){} return}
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
    var ex = el('<div><p class="mut" style="margin:14px 0 0;font-size:14px"><a href="privacidade.html" target="_blank" rel="noopener">Política de Privacidade</a> · <a href="termos.html" target="_blank" rel="noopener">Termos de Uso</a> · <button type="button" id="vxCkAbrir" style="padding:0;font-size:14px;background:none;border:0;color:var(--brand);text-decoration:underline;cursor:pointer;font-family:inherit">Cookies</button></p>'+
      '<button class="btn ghost full" type="button" id="vxDelAbrir" style="margin-top:12px;color:var(--out)">Excluir minha conta</button>'+
      '<div id="vxDel" hidden><p style="margin:0;font-size:14.5px">Isso apaga <b>para sempre</b> sua conta e todos os seus dados (lançamentos, cartões, investimentos, alertas e Telegram). Se quiser guardar uma cópia, baixe o backup antes. Para confirmar, digite <b>EXCLUIR</b>:</p>'+
      '<input id="vxDelTxt" autocomplete="off" autocapitalize="characters" aria-label="Digite EXCLUIR para confirmar"><button class="btn full" type="button" id="vxDelOk" disabled style="background:var(--out);color:#fff">Excluir conta e dados</button><p class="mut" id="vxDelMsg" role="status" style="font-size:14px;margin:8px 0 0"></p></div></div>');
    p.appendChild(ex);
    ex.querySelector("#vxCkAbrir").onclick = function(){avisoCookies(true)};
    ex.querySelector("#vxDelAbrir").onclick = function(){var d = ex.querySelector("#vxDel"); d.hidden = !d.hidden; if(!d.hidden) ex.querySelector("#vxDelTxt").focus()};
    var txt = ex.querySelector("#vxDelTxt"), okb = ex.querySelector("#vxDelOk");
    txt.oninput = function(){okb.disabled = txt.value.trim().toUpperCase() !== "EXCLUIR" || offline || !navigator.onLine};
    okb.onclick = function(){if(txt.value.trim().toUpperCase() === "EXCLUIR") excluirConta(okb, ex.querySelector("#vxDelMsg"))};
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
    puxarTelegram();
    pedirAceite(u);
    document.addEventListener("visibilitychange", function(){if(document.visibilityState === "visible") puxarTelegram()});
    setInterval(function(){if(document.visibilityState === "visible") puxarTelegram()}, 60e3);
  }


  /* ---------- aceite dos Termos e da Política (contas antigas ou versão nova) ---------- */
  function pedirAceite(u){
    if(offline || document.getElementById("vxTermos")) return;
    if(u && u.user_metadata && u.user_metadata.termos === TERMOS_VER) return;
    var d = el('<div id="vxTermos" role="dialog" aria-modal="true" aria-labelledby="vxTermosT"><div class="box"><h2 id="vxTermosT">Termos de Uso e Privacidade</h2>'+
      '<p>Para continuar usando o Veltrix, leia e aceite os <a href="termos.html" target="_blank" rel="noopener">Termos de Uso</a> e a <a href="privacidade.html" target="_blank" rel="noopener">Política de Privacidade</a>. Eles explicam quais dados guardamos, para quê, e como baixar ou apagar tudo.</p>'+
      '<div class="msg" id="vxTermosM" role="status" style="color:var(--out);font-size:14px;min-height:0;margin:0 0 8px"></div>'+
      '<button class="btn full" type="button" id="vxTermosOk">Li e aceito</button><button class="btn ghost full" type="button" id="vxTermosSair" style="margin-top:8px">Agora não (sair da conta)</button></div></div>');
    document.body.appendChild(d);
    var ok = document.getElementById("vxTermosOk");
    ok.onclick = async function(){
      ok.disabled = true;
      try{
        var r = await sb.auth.updateUser({data:{termos:TERMOS_VER, termos_em:new Date().toISOString()}});
        if(r.error) throw r.error;
        d.remove();
      }catch(e){document.getElementById("vxTermosM").textContent = "Não deu para salvar agora. Verifique a internet e tente de novo."; ok.disabled = false}
    };
    document.getElementById("vxTermosSair").onclick = sair;
  }

  /* ---------- aviso de cookies ---------- */
  var CK_LS = "vx_cookies";
  function avisoCookies(forcar){
    var atual = null; try{atual = JSON.parse(localStorage.getItem(CK_LS) || "null")}catch(e){}
    if(atual && !forcar) return;
    var velho = document.getElementById("vxCk"); if(velho) velho.remove();
    var b = el('<div id="vxCk" role="dialog" aria-labelledby="vxCkT" aria-live="polite"><b id="vxCkT">Cookies e privacidade</b>'+
      '<p>O Veltrix não usa cookies de publicidade nem de rastreamento. Guardamos no seu aparelho só o essencial para o app funcionar (login, dados para usar sem internet e preferências). Se um dia houver algo opcional, como medição de uso, só será ligado se você aceitar. <a href="privacidade.html#armazenamento" target="_blank" rel="noopener">Saiba mais</a></p>'+
      '<div class="bt"><button class="btn" type="button" data-ck="1">Aceitar</button><button class="btn ghost" type="button" data-ck="0">Só os essenciais</button></div></div>');
    document.body.appendChild(b);
    b.querySelectorAll("[data-ck]").forEach(function(x){x.onclick = function(){
      try{localStorage.setItem(CK_LS, JSON.stringify({opcionais: x.dataset.ck === "1", em: new Date().toISOString(), v: 1}))}catch(e){}
      b.remove();
    }});
  }
  window.VX_COOKIES = function(){avisoCookies(true)};

  /* ---------- excluir a conta (LGPD: eliminação dos dados) ---------- */
  async function excluirConta(btn, msg){
    btn.disabled = true; msg.textContent = "Excluindo…";
    try{
      var s = await sb.auth.getSession(); var tok = s.data && s.data.session && s.data.session.access_token;
      var fn = (CFG.url || "") + "/functions/v1/" + (CFG.funcaoMercado || "Mercado");
      var r = await fetch(fn, {method:"POST", headers:{"Content-Type":"application/json", apikey: CFG.anonKey || "", Authorization: "Bearer " + tok}, body: JSON.stringify({acao:"excluir_conta", confirmar:"EXCLUIR"})});
      var j = await r.json().catch(function(){return {}});
      if(!r.ok || !j.ok) throw new Error(j.erro || ("servidor respondeu " + r.status));
      /* apaga também o que ficou neste aparelho */
      try{Object.keys(localStorage).forEach(function(k){if(k.indexOf(user.id) >= 0 || k === CRED_LS || k === "vx_prov_cache" || k === "vx_ultima_atividade") localStorage.removeItem(k)})}catch(e){}
      pend.clear(); cache.clear();
      try{await sb.auth.signOut()}catch(e){}
      try{sessionStorage.setItem("vx_conta_excluida", "1")}catch(e){}
      location.reload();
    }catch(e){msg.textContent = "Não deu para excluir agora (" + e.message + "). Tente de novo com internet."; btn.disabled = false}
  }

  /* ---------- lançamentos que chegaram pelo Telegram (linhas "vx_in:..." na nuvem) ---------- */
  var puxando = false;
  async function puxarTelegram(){
    if(puxando || offline || !navigator.onLine || !user || !window.VX_RECEBER) return;
    puxando = true;
    try{
      var r = await sb.from("vx_kv").select("k,v").eq("user_id", user.id).like("k", "vx_in:%").order("k", {ascending: true}).limit(100);
      if(r.error || !r.data || !r.data.length) return;
      window.VX_RECEBER(r.data.map(function(x){return x.v}));
      /* espera os dados irem para a nuvem antes de apagar a caixa de entrada */
      await flush();
      if(pend.size) return;
      var ks = r.data.map(function(x){return x.k});
      await sb.from("vx_kv").delete().eq("user_id", user.id).in("k", ks);
      ks.forEach(function(k){cache.delete(k); cacheLocal(k, undefined)});
    }catch(e){console.warn("Veltrix: Telegram", e)}
    finally{puxando = false}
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
    avisoCookies();
    var excluida = false; try{excluida = sessionStorage.getItem("vx_conta_excluida") === "1"; sessionStorage.removeItem("vx_conta_excluida")}catch(e){}
    if(excluida){showAuth("entrar", "Sua conta e todos os seus dados foram excluídos.", true); return}
    var aviso = false; try{aviso = sessionStorage.getItem("vx_saiu_inativo") === "1"; sessionStorage.removeItem("vx_saiu_inativo")}catch(e){}
    if(s.data && s.data.session) entrar(s.data.session.user);
    else if(aviso) showAuth("entrar", "Você ficou mais de 60 minutos sem usar o Veltrix e saiu da conta por segurança. Entre de novo.");
    else if(!navigator.onLine && credSalva()) showAuth("entrar", "Sem internet: entre com a sua senha de sempre para usar o Veltrix offline.", true);
    else showAuth("entrar");
    sb.auth.onAuthStateChange(function(ev, session){if(ev==="SIGNED_IN" && session && !started && mode!=="nova") entrar(session.user)});
  };
})();

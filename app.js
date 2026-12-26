/* Veltrix — jeito de app no celular: instalação (PWA), barra de navegação inferior,
   tela Mercado (notícias, cotações) e alertas de alta e baixa por notificação. */
(function(){
  "use strict";
  var CFG = window.VX_CONFIG || {};
  var FN = (CFG.url || "") + "/functions/v1/" + (CFG.funcaoMercado || "Mercado");
  var $ = function(id){return document.getElementById(id)};
  var esc = function(s){return String(s == null ? "" : s).replace(/[&<>"']/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]})};
  var num = function(v,d){return Number(v).toLocaleString("pt-BR",{minimumFractionDigits:d,maximumFractionDigits:d})};
  var brl = function(v){return "R$ " + num(v || 0, 2)};
  var isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  var standalone = function(){return (window.matchMedia && matchMedia("(display-mode: standalone)").matches) || navigator.standalone === true};
  var pushOk = function(){return "serviceWorker" in navigator && "PushManager" in window && "Notification" in window};

  /* ---------- service worker (funciona offline e recebe notificações) ---------- */
  var swReg = null;
  if("serviceWorker" in navigator && location.protocol !== "file:"){
    window.addEventListener("load", function(){
      navigator.serviceWorker.register("sw.js", {updateViaCache: "none"}).then(function(r){swReg = r; r.update().catch(function(){})}).catch(function(e){console.warn("Veltrix: service worker", e)});
    });
  }

  /* versão nova publicada: recarrega uma vez para mostrar as mudanças */
  if("serviceWorker" in navigator && navigator.serviceWorker.controller){
    var recarregou = false;
    navigator.serviceWorker.addEventListener("controllerchange", function(){if(recarregou) return; recarregou = true; location.reload()});
  }
  document.addEventListener("visibilitychange", function(){if(document.visibilityState === "visible" && swReg) swReg.update().catch(function(){})});

  /* ---------- estilos ---------- */
  var css = `
  .vx-bn{position:fixed;left:0;right:0;bottom:0;z-index:30;display:none;background:var(--surface);border-top:1px solid var(--line);padding:6px 4px calc(6px + env(safe-area-inset-bottom,0px))}
  .vx-bn a,.vx-bn button{flex:1;display:flex;flex-direction:column;align-items:center;gap:2px;min-height:50px;justify-content:center;text-decoration:none;color:var(--muted);font:700 11.5px/1.2 'Plus Jakarta Sans',sans-serif;background:none;border:0;cursor:pointer;border-radius:12px}
  .vx-bn [aria-current=page]{color:var(--brand)}
  .vx-bn svg{width:24px;height:24px}
  @media (max-width:760px){
    .vx-bn{display:flex}
    body.vx-has-bn #tabs{display:none}
    body.vx-has-bn .fab{bottom:calc(80px + env(safe-area-inset-bottom,0px))!important}
    body.vx-has-bn .toast{bottom:calc(146px + env(safe-area-inset-bottom,0px))!important}
    body.vx-has-bn #vxSync{bottom:calc(76px + env(safe-area-inset-bottom,0px))!important}
    body.vx-has-bn .wrap{padding-bottom:170px}
  }
  body.vx-locked .vx-bn,body.vx-locked .vx-inst{display:none!important}
  #vxMenu{padding:8px 0 calc(8px + env(safe-area-inset-bottom,0px));width:min(520px,100vw);margin:auto auto 0;border-radius:18px 18px 0 0;max-height:80dvh}
  #vxMenu h2{padding:8px 18px 4px}
  #vxMenu a{display:flex;align-items:center;min-height:50px;padding:0 18px;text-decoration:none;color:var(--ink);font-weight:700;border-top:1px solid var(--line)}
  #vxMenu a[aria-current=page]{color:var(--brand)}
  #vxMenu .mfoot{padding:10px 18px 4px}
  .vx-inst{display:flex;gap:12px;align-items:center;background:var(--tipBg);border:1px solid var(--heroLine);border-radius:16px;padding:12px 14px;margin-bottom:16px}
  .vx-inst img{width:44px;height:44px;border-radius:12px;flex:none}
  .vx-inst div{flex:1}
  .vx-inst b{display:block}
  .vx-inst small{color:var(--muted)}
  .vx-inst .x{border:0;background:none;color:var(--muted);font-size:22px;min-width:40px;min-height:40px;cursor:pointer}
  @media (max-width:520px){.vx-inst{display:grid;grid-template-columns:44px 1fr 40px;gap:4px 12px}.vx-inst .btn{grid-column:1/-1;grid-row:2}.vx-inst .x{grid-column:3;grid-row:1}}
  body[data-view=mercado] .per,body[data-view=mercado] .tipb,body[data-view=mercado] .fab{display:none!important}

  #v-mercado{max-width:820px}
  .mk-strip{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin-bottom:14px}
  .mk-q{background:var(--surface);border:1px solid var(--line);border-radius:14px;padding:10px 12px}
  .mk-q span{display:block;font-size:12.5px;color:var(--muted);font-weight:700}
  .mk-q b{display:block;font-size:16px;font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .mk-q i{font-style:normal;font-size:13px;font-weight:800}
  .mk-chips{display:flex;gap:8px;overflow-x:auto;scrollbar-width:none;padding:2px 0 12px;margin:0 -2px}
  .mk-chips::-webkit-scrollbar{display:none}
  .mk-chips button{flex:none;border:1px solid var(--line);background:var(--surface);color:var(--ink);border-radius:999px;padding:8px 16px;min-height:42px;font:600 15px 'Plus Jakarta Sans',sans-serif;cursor:pointer}
  .mk-chips button[aria-pressed=true]{background:var(--ink);color:var(--bg);border-color:var(--ink)}
  .mk-news{background:var(--surface);border:1px solid var(--line);border-radius:16px;padding:0 14px}
  .mk-news li{padding:0;border-top:1px solid var(--line)}
  .mk-news li:first-child{border-top:0}
  .mk-news a{display:flex;gap:14px;align-items:center;padding:14px 0;text-decoration:none;color:var(--ink);width:100%}
  .mk-img{width:104px;height:86px;border-radius:10px;flex:none;object-fit:cover;background:var(--soft);display:grid;place-items:center;overflow:hidden;color:var(--muted);font:800 13px 'Saira',sans-serif;letter-spacing:.05em}
  .mk-img.ph{background:linear-gradient(150deg,var(--brandSoft),var(--soft));color:var(--brand)}
  .mk-tx{flex:1;min-width:0}
  .mk-tag{display:inline-block;font-size:11.5px;font-weight:700;letter-spacing:.03em;text-transform:uppercase;padding:2px 7px;border-radius:5px;background:var(--soft);border:1px solid var(--line);color:var(--muted);margin-bottom:4px}
  .mk-tag.alta{color:var(--in);background:var(--inSoft);border-color:transparent}
  .mk-tag.baixa{color:var(--out);background:var(--outSoft);border-color:transparent}
  .mk-tit{font-size:16px;line-height:1.35;font-weight:600;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
  .mk-dt{font-size:13.5px;color:var(--muted);margin-top:3px}
  .mk-note{font-size:13px;color:var(--muted);margin:10px 2px 0}
  .mk-tag.pv{color:var(--brand);background:color-mix(in srgb,var(--brand) 14%,transparent);border-color:transparent}
  .mk-pvres{background:var(--surface);border:1px solid var(--line);border-radius:16px;padding:16px;margin-bottom:12px}
  .mk-pvres b{display:block;font-size:17px;line-height:1.35}
  .mk-pvres small{display:block;color:var(--muted);font-size:14px;margin-top:4px}
  .mk-pvh{font-size:15px;margin:18px 2px 8px;color:var(--muted);font-weight:700}
  .pv-top{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:10px 0 12px}
  .pv-top select{width:100%;min-height:44px;border-radius:12px;border:1px solid var(--line);background:var(--soft);color:var(--ink);font:inherit;font-size:15px;padding:0 12px}
  .pv-tot{display:flex;justify-content:space-between;align-items:baseline;gap:10px;font-size:17px;font-weight:700;margin:4px 2px 2px}
  .pv-tot b{color:var(--in);font-size:22px;white-space:nowrap}
  .pv-sub{font-size:13.5px;color:var(--muted);margin:0 2px 12px;text-align:right}
  .pv-tab{border:1px solid var(--line);border-radius:14px;overflow:hidden}
  .pv-h,.pv-r{display:grid;grid-template-columns:minmax(0,1.55fr) minmax(0,1fr) minmax(0,1fr) 92px;align-items:center;gap:8px;padding:10px 12px}
  .pv-h{background:var(--soft);font-size:13px;color:var(--muted);font-weight:700}
  .pv-h button{all:unset;cursor:pointer;display:inline-flex;align-items:center;gap:4px}.pv-h button:focus-visible{outline:2px solid var(--brand);border-radius:4px}
  .pv-h button i{font-style:normal;opacity:.55;font-size:12px}.pv-h button.on{color:var(--ink)}.pv-h button.on i{opacity:1}
  .pv-h>*:nth-child(2),.pv-h>*:nth-child(3),.pv-r>*:nth-child(2),.pv-r>*:nth-child(3){justify-self:end;text-align:right}
  .pv-h>*:nth-child(4),.pv-r>*:nth-child(4){justify-self:end}
  .pv-r{border-top:1px solid var(--line)}
  .pv-a{display:flex;align-items:center;gap:10px;min-width:0}
  .pv-a svg{flex:none;width:34px;height:34px;padding:6px;border-radius:10px;background:var(--soft);color:var(--muted)}
  .pv-a b{display:block;font-size:15px}.pv-a small{display:block;font-size:12.5px;color:var(--muted)}
  .pv-v b{display:block;color:var(--in);font-size:14.5px;white-space:nowrap}.pv-v small{display:block;font-size:12.5px;color:var(--muted)}
  .pv-t{color:var(--in);font-weight:800;font-size:15px;white-space:nowrap}
  .pv-s{font-size:13px;font-weight:800;padding:5px 10px;border-radius:999px;white-space:nowrap}
  .pv-s.pg{background:var(--inSoft);color:var(--in)}.pv-s.ar{background:var(--warnSoft);color:var(--warn)}.pv-s.an{background:var(--soft);color:var(--muted);border:1px solid var(--line)}
  .pv-mais{display:flex;justify-content:center;margin-top:12px}
  .pv-hh{display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:10px}
  .pv-seg{display:inline-flex;background:var(--soft);border:1px solid var(--line);border-radius:12px;padding:3px}
  .pv-seg button{all:unset;cursor:pointer;padding:7px 16px;border-radius:9px;font-weight:700;font-size:14px;color:var(--muted)}
  .pv-seg button.on{background:var(--surface);color:var(--ink);box-shadow:0 1px 3px rgba(0,0,0,.25)}
  .pv-bars{display:flex;align-items:flex-end;gap:6px;height:170px;margin-top:14px;padding-top:18px}
  .pv-bars div{flex:1;min-width:0;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;height:100%;gap:4px}
  .pv-bars em{font-style:normal;font-size:10.5px;color:var(--muted);white-space:nowrap}
  .pv-bars span{display:block;width:100%;max-width:34px;border-radius:6px 6px 2px 2px;background:var(--in);min-height:2px}
  .pv-bars span.fut{background:repeating-linear-gradient(45deg,var(--warn) 0 4px,color-mix(in srgb,var(--warn) 55%,transparent) 4px 8px)}
  .pv-bars small{font-size:11px;color:var(--muted);font-weight:700}
  @media (max-width:520px){.pv-h,.pv-r{grid-template-columns:minmax(0,1.3fr) minmax(0,.95fr) minmax(0,.95fr) 78px;padding:10px 8px;gap:6px}.pv-a svg{width:28px;height:28px;padding:5px}.pv-s{padding:4px 8px;font-size:12px}.pv-bars em{display:none}}
  @media (max-width:440px){.pv-a svg{display:none}.pv-h,.pv-r{grid-template-columns:minmax(0,1.1fr) minmax(0,1fr) minmax(0,.95fr) 74px;gap:8px}.pv-a b{font-size:14px}.pv-v b{font-size:13.5px}.pv-t{font-size:14px}.pv-top select{font-size:14px;padding:0 8px}}
  .mk-news .mk-ic{flex:none;width:44px;height:44px;border-radius:12px;display:grid;place-items:center;font-size:20px;background:var(--soft)}
  .mk-sk{height:86px;border-radius:10px;background:linear-gradient(90deg,var(--soft),var(--line),var(--soft));background-size:200% 100%;animation:mksk 1.2s infinite linear;margin:14px 0}
  @keyframes mksk{to{background-position:-200% 0}}
  .mk-row{display:flex;align-items:center;gap:10px;padding:10px 0;border-top:1px solid var(--line)}
  .mk-row:first-of-type{border-top:0}
  .mk-row .nm{flex:1;min-width:0}
  .mk-row .nm b{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .mk-row .nm small{color:var(--muted)}
  .mk-row .pr{text-align:right;font-weight:800;white-space:nowrap}
  .mk-row .pr small{display:block;font-weight:800}
  .mk-row select{min-height:40px;border-radius:10px;border:1px solid var(--line);background:var(--soft);padding:0 8px;font-weight:700;color:var(--ink)}
  .mk-bell{border:1px solid var(--line);background:var(--soft);border-radius:10px;min-height:40px;padding:0 10px;font-weight:700;font-size:13px;color:var(--ink);cursor:pointer;white-space:nowrap}
  .mk-bell.on{color:var(--brand);border-color:var(--heroLine);background:var(--brandSoft)}
  .mk-st{display:flex;gap:10px;align-items:flex-start;margin-bottom:12px}
  .mk-st .ic{font-size:26px;line-height:1}
  .mk-btns{display:flex;flex-wrap:wrap;gap:8px}
  .mk-steps{margin:8px 0 0;padding-left:20px;color:var(--muted);font-size:14.5px}
  .mk-steps li{display:list-item;border:0;padding:3px 0}
  .mk-add{display:flex;gap:8px;margin-top:12px}
  .mk-add input{flex:1;min-height:44px;border-radius:10px;border:1px solid var(--line);background:var(--soft);padding:0 12px;font-size:16px;text-transform:uppercase;color:var(--ink)}
  @media (max-width:520px){.mk-img{width:92px;height:76px}.mk-tit{font-size:15px}.mk-q b{font-size:14.5px}.mk-strip{gap:8px}.mk-q{padding:9px 10px}}
  `;
  var st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);

  /* ---------- barra inferior e menu (celular) ---------- */
  var IC = {
    inicio:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/></svg>',
    lancamentos:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/></svg>',
    mercado:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/></svg>',
    investimentos:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="6" width="18" height="14" rx="2.5"/><path d="M16 13h2M3 10h18M7 6V4h10v2"/></svg>',
    menu:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h16"/></svg>'
  };
  function montarBarra(){
    if($("vxBn")) return;
    var bn = document.createElement("nav"); bn.className = "vx-bn"; bn.id = "vxBn"; bn.setAttribute("aria-label","Navegação principal");
    bn.innerHTML = '<a href="#inicio">'+IC.inicio+'Painel</a><a href="#lancamentos">'+IC.lancamentos+'Lançamentos</a><a href="#mercado">'+IC.mercado+'Mercado</a><a href="#investimentos">'+IC.investimentos+'Carteira</a><button type="button" id="vxBnMenu" aria-haspopup="dialog">'+IC.menu+'Menu</button>';
    document.body.appendChild(bn); document.body.classList.add("vx-has-bn");
    var dlg = document.createElement("dialog"); dlg.id = "vxMenu"; dlg.setAttribute("aria-labelledby","vxMenuT");
    document.body.appendChild(dlg);
    $("vxBnMenu").onclick = function(){
      var links = Array.prototype.map.call(document.querySelectorAll("#tabs a"), function(a){
        return '<a href="'+esc(a.getAttribute("href"))+'"'+(a.hasAttribute("aria-current")?' aria-current="page"':'')+'>'+esc(a.textContent)+'</a>';
      }).join("");
      if(window.VX_SITE) links += '<a href="#mais" id="vxMenuTg">Lançar pelo Telegram</a>';
      var legal = '<p style="text-align:center;font-size:13.5px;margin:12px 0 0;color:var(--muted)"><a href="privacidade.html" target="_blank" rel="noopener" style="color:inherit">Privacidade</a> · <a href="termos.html" target="_blank" rel="noopener" style="color:inherit">Termos de Uso</a>'+(window.VX_COOKIES?' · <button type="button" id="vxMenuCk" style="background:none;border:0;padding:0;color:inherit;text-decoration:underline;font:inherit;cursor:pointer">Cookies</button>':'')+'</p>';
      dlg.innerHTML = '<h2 id="vxMenuT">Menu</h2>'+links+'<div class="mfoot" style="display:grid;gap:8px"><button class="btn ghost full" type="button" id="vxMenuSair" style="color:var(--out)">Sair da conta</button><button class="btn ghost full" type="button" id="vxMenuX">Fechar</button>'+legal+'</div>';
      dlg.querySelectorAll("a").forEach(function(a){a.onclick = function(){dlg.close()}});
      var mtg = $("vxMenuTg"); if(mtg) mtg.onclick = function(){dlg.close(); setTimeout(function(){var t = $("vxTg"); if(t) t.scrollIntoView({block:"start"})}, 250)};
      $("vxMenuX").onclick = function(){dlg.close()};
      var mck = $("vxMenuCk"); if(mck) mck.onclick = function(){dlg.close(); window.VX_COOKIES()};
      var ms = $("vxMenuSair"); ms.hidden = !window.VX_SAIR;
      ms.onclick = function(){if(window.VX_CONFIRMAR_SAIR && !window.VX_CONFIRMAR_SAIR(ms)) {ms.textContent = "Toque de novo para sair"; setTimeout(function(){if(ms.isConnected) ms.textContent = "Sair da conta"}, 4000); return} window.VX_SAIR()};
      dlg.showModal();
    };
    dlg.addEventListener("click", function(e){if(e.target === dlg) dlg.close()});
    marcarBarra();
  }
  function marcarBarra(){
    var v = location.hash.slice(1) || "inicio";
    document.body.dataset.view = v;
    document.querySelectorAll("#vxBn a").forEach(function(a){
      if(a.getAttribute("href") === "#"+v) a.setAttribute("aria-current","page"); else a.removeAttribute("aria-current");
    });
  }
  window.addEventListener("hashchange", marcarBarra);

  /* ---------- convite para instalar ---------- */
  var promptInstalar = null;
  window.addEventListener("beforeinstallprompt", function(e){e.preventDefault(); promptInstalar = e; convite()});
  window.addEventListener("appinstalled", function(){promptInstalar = null; var c = $("vxInst"); if(c) c.remove()});
  function passosIOS(){
    return '<ol class="mk-steps"><li>No Safari, toque em <b>Compartilhar</b> (o quadrado com a seta para cima).</li><li>Escolha <b>Adicionar à Tela de Início</b> e toque em <b>Adicionar</b>.</li><li>Abra o Veltrix pelo ícone novo na tela do iPhone.</li></ol>';
  }
  function instalar(){
    if(promptInstalar){promptInstalar.prompt(); promptInstalar.userChoice.finally(function(){promptInstalar = null}); return}
    var d = document.createElement("dialog"); d.setAttribute("aria-labelledby","vxInsT");
    d.innerHTML = '<h2 id="vxInsT" style="margin:0 0 6px">Instalar o Veltrix</h2>'+(isIOS ? passosIOS() :
      '<ol class="mk-steps"><li>No Chrome, toque no menu <b>⋮</b> (canto de cima).</li><li>Escolha <b>Instalar app</b> ou <b>Adicionar à tela inicial</b>.</li><li>Abra o Veltrix pelo ícone novo.</li></ol>')+
      '<button class="btn full" type="button" style="margin-top:14px">Entendi</button>';
    document.body.appendChild(d); d.querySelector("button").onclick = function(){d.close(); d.remove()}; d.showModal();
  }
  function convite(){
    if(standalone() || $("vxInst")) return;
    try{if(Date.now() - Number(localStorage.getItem("vx_inst_off") || 0) < 14*864e5) return}catch(e){}
    var celular = isIOS || /Android/i.test(navigator.userAgent) || promptInstalar;
    if(!celular) return;
    var wrap = document.querySelector(".wrap"); if(!wrap) return;
    var c = document.createElement("div"); c.className = "vx-inst"; c.id = "vxInst";
    c.innerHTML = '<img src="icons/icon-192.png" alt=""><div><b>Instale o Veltrix no celular</b><small>Abre como app, em tela cheia, e recebe alertas de alta e baixa.</small></div><button class="btn" type="button">Instalar</button><button class="x" type="button" aria-label="Fechar convite">×</button>';
    c.querySelector(".btn").onclick = instalar;
    c.querySelector(".x").onclick = function(){c.remove(); try{localStorage.setItem("vx_inst_off", String(Date.now()))}catch(e){}};
    var alvo = wrap.querySelector(".tipb") || wrap.firstElementChild; wrap.insertBefore(c, alvo);
  }

  /* ---------- servidor (função "mercado" no Supabase) ---------- */
  async function get(q){
    var r = await fetch(FN + "?" + q, {headers:{apikey: CFG.anonKey || ""}});
    var j = await r.json().catch(function(){return {}});
    if(!r.ok) throw new Error(j.erro || ("servidor respondeu " + r.status));
    return j;
  }
  async function post(body){
    var sb = window.VX_SB; if(!sb) throw new Error("entre na sua conta");
    var s = await sb.auth.getSession(); var tok = s.data && s.data.session && s.data.session.access_token;
    var r = await fetch(FN, {method:"POST", headers:{"Content-Type":"application/json", apikey: CFG.anonKey || "", Authorization: "Bearer " + (tok || CFG.anonKey)}, body: JSON.stringify(body)});
    var j = await r.json().catch(function(){return {}});
    if(!r.ok) throw new Error(j.erro || ("servidor respondeu " + r.status));
    return j;
  }

  /* ---------- tela Mercado ---------- */
  var CATS = [["ultimas","Últimas"],["mercado","Mercado"],["negocios","Negócios"],["internacional","Internacional"],["economia","Economia"],["cripto","Cripto"]];
  var MK = [["IBOV","Ibovespa"],["DOLAR","Dólar"],["BTC","Bitcoin"]];
  /* criptos da carteira também aparecem na faixa de cotações (só as que você tem) */
  var CR_NOMES = {ETH:"Ethereum",USDT:"Tether",SOL:"Solana",XRP:"XRP",BNB:"BNB",USDC:"USD Coin",ADA:"Cardano",DOGE:"Dogecoin",TRX:"Tron",LINK:"Chainlink",AVAX:"Avalanche",DOT:"Polkadot",LTC:"Litecoin",POL:"Polygon",SHIB:"Shiba Inu"};
  function faixa(){
    var ex = {}; MK.forEach(function(m){ex[m[0]] = 1});
    var cr = ativosCarteira.filter(function(a){return a.cl === "cr" && !ex[a.s] && (ex[a.s] = 1)}).map(function(a){return [a.s, CR_NOMES[a.s] || a.s]});
    return MK.concat(cr);
  }
  var PADRAO = {IBOV:2, DOLAR:1, BTC:5};
  var aba = "noticias", cat = "ultimas", cacheN = {}, cot = {}, cotHora = 0;
  var ativosCarteira = [], ativosUS = [], aplicarPrecos = null;
  var regras = null, historico = [], regrasErro = "", saveT = 0;

  function dataCurta(iso){
    var d = new Date(iso); if(isNaN(d)) return "";
    var h = new Date(), mesmoDia = d.toDateString() === h.toDateString();
    var ontem = new Date(h); ontem.setDate(h.getDate() - 1);
    var hh = String(d.getHours()).padStart(2,"0") + ":" + String(d.getMinutes()).padStart(2,"0");
    if(mesmoDia) return "Hoje, " + hh;
    if(d.toDateString() === ontem.toDateString()) return "Ontem, " + hh;
    return d.toLocaleDateString("pt-BR");
  }
  function fmtPreco(c){
    if(!c) return "—";
    if(c.moeda === "pts") return num(c.preco, 0);
    if(c.preco >= 100000) return "R$ " + num(c.preco/1000, 0) + " mil";
    if(c.preco >= 1000) return "R$ " + num(c.preco, 0);
    return "R$ " + num(c.preco, c.preco < 0.01 ? 8 : c.preco < 1 ? 4 : 2);
  }
  function fmtVar(c){
    if(!c) return '<i class="mut">—</i>';
    var v = c["var"]; return '<i class="'+(v>0.004?"in":v<-0.004?"out":"mut")+'">'+(v>0.004?"▲ +":v<-0.004?"▼ −":"")+num(Math.abs(v),2)+'%</i>';
  }

  function raiz(){
    var sec = $("v-mercado"); if(!sec) return null;
    if(!$("mkRoot")){
      sec.innerHTML = '<div id="mkRoot"><div class="mk-strip" id="mkStrip"></div>'+
        '<div class="seg" id="mkAba" role="group" aria-label="Mercado"><button type="button" data-a="noticias" aria-pressed="true">Notícias</button><button type="button" data-a="proventos" aria-pressed="false">Proventos</button><button type="button" data-a="alertas" aria-pressed="false">Cotações e alertas</button></div>'+
        '<div id="mkNot"><div class="mk-chips" id="mkChips" role="group" aria-label="Categorias de notícias"></div><ul class="mk-news" id="mkNews" aria-live="polite"></ul><p class="mk-note">Notícias do InfoMoney e do Google Notícias. Toque para ler a matéria completa no site da fonte.</p></div>'+
        '<div id="mkPv" hidden></div><div id="mkAl" hidden></div></div>';
      $("mkChips").innerHTML = CATS.map(function(c){return '<button type="button" data-c="'+c[0]+'" aria-pressed="'+(c[0]===cat)+'">'+c[1]+'</button>'}).join("");
      $("mkChips").onclick = function(e){var b = e.target.closest("[data-c]"); if(!b) return; cat = b.dataset.c; $("mkChips").querySelectorAll("button").forEach(function(x){x.setAttribute("aria-pressed", x===b)}); carregarNoticias()};
      $("mkAba").onclick = function(e){var b = e.target.closest("[data-a]"); if(!b) return; aba = b.dataset.a; mostrarAba()};
    }
    return sec;
  }
  function mostrarAba(){
    $("mkAba").querySelectorAll("button").forEach(function(x){x.setAttribute("aria-pressed", x.dataset.a===aba)});
    $("mkNot").hidden = aba !== "noticias"; $("mkAl").hidden = aba !== "alertas"; $("mkPv").hidden = aba !== "proventos";
    if(aba === "noticias") carregarNoticias(); else if(aba === "proventos") carregarProventos(); else renderAlertas();
  }

  function renderStrip(){
    $("mkStrip").innerHTML = faixa().map(function(m){var c = cot[m[0]];
      return '<div class="mk-q"><span>'+m[1]+'</span><b>'+fmtPreco(c)+'</b>'+fmtVar(c)+'</div>'}).join("");
  }
  async function carregarCotacoes(forcar){
    if(!forcar && Date.now() - cotHora < 120e3) {renderStrip(); return}
    var lista = faixa().map(function(m){return m[0]}).concat(simbolosRegras()).filter(function(x, i, l){return l.indexOf(x) === i});
    try{
      var j = await get("cotacoes=" + encodeURIComponent(lista.join(",")));
      cot = j.cotacoes || {}; cotHora = Date.now();
    }catch(e){console.warn("Veltrix: cotações", e)}
    renderStrip(); if(aba === "alertas") renderAlertas();
  }

  async function carregarNoticias(){
    var ul = $("mkNews"), c = cat;
    var cache = cacheN[c];
    if(cache && Date.now() - cache.t < 10*60e3){desenharNoticias(cache.itens); return}
    ul.innerHTML = '<li><div class="mk-sk" style="width:100%"></div></li><li><div class="mk-sk" style="width:100%"></div></li><li><div class="mk-sk" style="width:100%"></div></li>';
    try{
      var j = await get("noticias=" + c);
      cacheN[c] = {t: Date.now(), itens: j.itens || []};
      if(c === cat) desenharNoticias(cacheN[c].itens);
    }catch(e){
      if(c !== cat) return;
      ul.innerHTML = '<li class="empty" style="padding:16px 0">Não deu para carregar as notícias agora. '+
        (/404|not found|Failed to fetch|Load failed|NetworkError/i.test(e.message) ? "Verifique a internet. Se continuar, a função <b>mercado</b> ainda não foi publicada no Supabase." : esc(e.message))+
        ' <button class="mk-bell" type="button" id="mkRetry">Tentar de novo</button></li>';
      $("mkRetry").onclick = carregarNoticias;
    }
  }
  function iniciais(s){var w = String(s || "VX").replace(/[^A-Za-zÀ-ú ]/g,"").split(" ").filter(Boolean); return (w.length > 1 ? w[0][0] + w[1][0] : (w[0] || "VX").slice(0,2)).toUpperCase()}
  function desenharNoticias(itens){
    var ul = $("mkNews");
    if(!itens.length){ul.innerHTML = '<li class="empty" style="padding:16px 0">Nenhuma notícia nesta categoria agora.</li>'; return}
    ul.innerHTML = itens.map(function(n, i){
      if (!/^https?:\/\//i.test(String(n.link || ""))) n.link = "#mercado";
      if (n.imagem && !/^https:\/\//i.test(String(n.imagem))) n.imagem = "";
      var img = n.imagem ? '<img class="mk-img" src="'+esc(n.imagem)+'" alt="" loading="'+(i<4?"eager":"lazy")+'" referrerpolicy="no-referrer" data-f="'+esc(iniciais(n.fonte))+'">' : '<div class="mk-img ph" aria-hidden="true">'+esc(iniciais(n.fonte))+'</div>';
      return '<li><a href="'+esc(n.link)+'" target="_blank" rel="noopener noreferrer">'+img+'<div class="mk-tx"><span class="mk-tag">'+esc(n.categoria)+'</span><div class="mk-tit">'+esc(n.titulo)+'</div><div class="mk-dt">'+esc(dataCurta(n.data))+(n.fonte?' · '+esc(n.fonte):'')+'</div></div></a></li>';
    }).join("");
    ul.querySelectorAll("img.mk-img").forEach(function(im){im.onerror = function(){var d = document.createElement("div"); d.className = "mk-img ph"; d.textContent = im.dataset.f; im.replaceWith(d)}});
  }

  /* ---------- regras de alerta ---------- */
  function simbolosRegras(){
    var r = regras || {}; var s = (r.ativos || []).filter(function(a){return !a.off}).map(function(a){return a.s});
    ativosCarteira.forEach(function(a){if(s.indexOf(a.s) < 0) s.push(a.s)});
    return s;
  }
  function lsKey(){var u = window.VX_USER; return "vx_alertas:" + (u ? u.id : "anon")}
  async function carregarRegras(){
    if(regras) return mesclar();
    var sb = window.VX_SB, u = window.VX_USER;
    try{
      if(!sb || !u) throw new Error("sem conta");
      var r = await sb.from("vx_alertas").select("regras,historico").eq("user_id", u.id).maybeSingle();
      if(r.error) throw r.error;
      regras = (r.data && r.data.regras) || {}; historico = (r.data && r.data.historico) || []; regrasErro = "";
    }catch(e){
      regrasErro = /vx_alertas|relation|schema cache|does not exist/i.test(e.message || "") ? "tabela" : (e.message || "erro");
      try{regras = JSON.parse(localStorage.getItem(lsKey()) || "null")}catch(x){}
      regras = regras || {};
    }
    regras.mercado = Object.assign({}, PADRAO, regras.mercado || {});
    if(regras.contas === undefined) regras.contas = true;
    if(regras.proventos === undefined) regras.proventos = true;
    regras.ativos = regras.ativos || [];
    mesclar();
  }
  function mesclar(){
    /* ativos da carteira entram sozinhos com alerta de 3% (se você ainda não configurou) */
    var mudou = false;
    ativosCarteira.forEach(function(a){if(!regras.ativos.some(function(x){return x.s === a.s})){regras.ativos.push({s:a.s, "var":3}); mudou = true}});
    if(mudou) salvarRegras();
  }
  function salvarRegras(){
    try{localStorage.setItem(lsKey(), JSON.stringify(regras))}catch(e){}
    clearTimeout(saveT);
    saveT = setTimeout(async function(){
      var sb = window.VX_SB, u = window.VX_USER; if(!sb || !u || regrasErro === "tabela") return;
      var r = await sb.from("vx_alertas").upsert({user_id: u.id, regras: regras, updated_at: new Date().toISOString()}, {onConflict: "user_id"});
      if(r.error) console.warn("Veltrix: salvar alertas", r.error);
    }, 600);
  }
  function resumo(a){
    if(a.off) return "Sem alerta";
    var p = [];
    if(a["var"]) p.push("±" + num(a["var"], a["var"] % 1 ? 1 : 0) + "%");
    if(a.acima) p.push("> R$ " + num(a.acima, 2));
    if(a.abaixo) p.push("< R$ " + num(a.abaixo, 2));
    return p.length ? "🔔 " + p.join(" · ") : "Sem alerta";
  }

  /* ---------- notificações neste aparelho ---------- */
  var estadoPush = "?";
  async function lerEstadoPush(){
    if(!pushOk()){estadoPush = isIOS && !standalone() ? "instalar" : "sem-suporte"; return}
    if(Notification.permission === "denied"){estadoPush = "negado"; return}
    try{
      var reg = swReg || await navigator.serviceWorker.getRegistration();
      var sub = reg && await reg.pushManager.getSubscription();
      estadoPush = sub && Notification.permission === "granted" ? "ligado" : "desligado";
    }catch(e){estadoPush = "desligado"}
  }
  function b64(s){var p = "=".repeat((4 - s.length % 4) % 4); var raw = atob((s + p).replace(/-/g,"+").replace(/_/g,"/")); var a = new Uint8Array(raw.length); for(var i=0;i<raw.length;i++) a[i] = raw.charCodeAt(i); return a}
  function nomeAparelho(){var u = navigator.userAgent; return (/iPhone/.test(u)?"iPhone":/iPad/.test(u)?"iPad":/Android/.test(u)?"Android":/Mac/.test(u)?"Mac":/Windows/.test(u)?"Windows":"Navegador") + (standalone()?" (app)":"")}
  async function ligarPush(btn){
    btn.disabled = true; var msg = $("mkPushMsg"); msg.textContent = "Ativando…"; msg.className = "mut";
    try{
      var perm = await Notification.requestPermission();
      if(perm !== "granted") throw new Error(perm === "denied" ? "As notificações foram bloqueadas. Libere nas configurações do aparelho para o Veltrix." : "Você não permitiu as notificações.");
      var k = await get("vapid=1");
      var reg = await navigator.serviceWorker.ready;
      var sub = await reg.pushManager.getSubscription();
      if(!sub) sub = await reg.pushManager.subscribe({userVisibleOnly: true, applicationServerKey: b64(k.chave)});
      await post({acao: "inscrever", sub: sub.toJSON(), aparelho: nomeAparelho()});
      salvarRegras();
      await post({acao: "teste"}).catch(function(){});
      estadoPush = "ligado"; renderAlertas();
      var m2 = $("mkPushMsg"); if(m2){m2.textContent = "Pronto! Mandamos uma notificação de teste."; m2.className = "in"}
    }catch(e){
      msg.textContent = /does not exist|não existe|relation|schema cache/i.test(e.message) ? "Falta rodar o arquivo supabase/mercado.sql no Supabase (detalhe: " + e.message + ")" : "Não deu para ativar: " + e.message;
      msg.className = "out"; btn.disabled = false;
    }
  }
  async function desligarPush(){
    try{
      var reg = await navigator.serviceWorker.ready; var sub = await reg.pushManager.getSubscription();
      if(sub){await post({acao:"desinscrever", endpoint: sub.endpoint}).catch(function(){}); await sub.unsubscribe()}
    }catch(e){}
    estadoPush = "desligado"; renderAlertas();
  }
  function painelPush(){
    var s = estadoPush, h = '<section class="panel"><h2>Notificações neste aparelho</h2>';
    if(s === "ligado") h += '<div class="mk-st"><span class="ic">🔔</span><div><b>Ligadas</b><br><span class="mut" style="font-size:14px">Você recebe um aviso quando o Ibovespa, o dólar, o bitcoin ou seus ativos subirem ou caírem além do limite escolhido. A checagem é feita a cada 15 minutos.</span></div></div><div class="mk-btns"><button class="btn ghost" type="button" id="mkTeste">Enviar teste</button><button class="btn ghost" type="button" id="mkOff">Desligar neste aparelho</button></div>';
    else if(s === "instalar") h += '<div class="mk-st"><span class="ic">📲</span><div><b>Instale o app para receber alertas no iPhone</b><br><span class="mut" style="font-size:14px">O iPhone só manda notificações para o Veltrix instalado na tela de início (iOS 16.4 ou mais novo).</span></div></div>' + passosIOS();
    else if(s === "sem-suporte") h += '<div class="mk-st"><span class="ic">⚠️</span><div><b>Este navegador não recebe notificações</b><br><span class="mut" style="font-size:14px">No Android use o Chrome. No iPhone, instale o Veltrix na tela de início pelo Safari.</span></div></div>';
    else if(s === "negado") h += '<div class="mk-st"><span class="ic">🔕</span><div><b>Notificações bloqueadas</b><br><span class="mut" style="font-size:14px">Libere nas configurações: no iPhone, Ajustes > Notificações > Veltrix. No Android, toque no cadeado ao lado do endereço > Permissões > Notificações.</span></div></div>';
    else h += '<div class="mk-st"><span class="ic">🔔</span><div><b>Receba alertas de alta e baixa</b><br><span class="mut" style="font-size:14px">Ex.: “📉 Ibovespa cai 3,0% hoje” ou “📈 PETR4 sobe 4,3% hoje”, mesmo com o app fechado.</span></div></div><button class="btn full" type="button" id="mkOn">Ativar notificações</button>';
    return h + '<p id="mkPushMsg" style="margin:10px 0 0;font-size:14px;font-weight:600"></p>' + (regrasErro === "tabela" ? '<p class="out" style="font-size:14px;margin:6px 0 0">Seus alertas estão salvos só neste aparelho: falta rodar <b>supabase/mercado.sql</b> no Supabase.</p>' : '') + '</section>';
  }

  var OPC = [0,1,1.5,2,3,5,7,10];
  function selVar(id, val){
    return '<select data-mk="'+id+'" aria-label="Avisar com variação de">'+OPC.map(function(o){return '<option value="'+o+'"'+(Number(val||0)===o?" selected":"")+'>'+(o?"±"+num(o, o%1?1:0)+"%":"Desligado")+'</option>'}).join("")+'</select>';
  }
  function renderAlertas(){
    var box = $("mkAl"); if(!box || !regras) {if(box) box.innerHTML = '<div class="mk-sk"></div>'; return}
    var h = painelPush();
    h += '<section class="panel"><h2>Contas a pagar</h2><label style="display:flex;gap:12px;align-items:center;color:var(--ink);font-size:15px;cursor:pointer"><input type="checkbox" id="mkContas" style="width:22px;height:22px;accent-color:var(--brand);flex:none"'+(regras.contas===false?'':' checked')+'> Lembrar do vencimento 5 dias antes, 3 dias antes e no dia</label><p class="mut" style="font-size:13.5px;margin:6px 0 0">Vale para as contas a pagar em aberto da aba Contas (inclusive as que se repetem todo mês), em todos os perfis. Chega às 8h.</p></section>';
    h += '<section class="panel"><h2>Mercado</h2><p class="mut" style="font-size:14px;margin:-4px 0 6px">Avisar quando o dia passar desta variação (para cima ou para baixo).</p>';
    MK.forEach(function(m){var c = cot[m[0]];
      h += '<div class="mk-row"><div class="nm"><b>'+m[1]+'</b><small>'+fmtPreco(c)+'</small></div><div class="pr">'+fmtVar(c)+'</div>'+selVar("m:"+m[0], regras.mercado[m[0]])+'</div>'});
    h += '</section>';
    h += '<section class="panel"><div class="row"><h2 style="margin:0">Seus ativos</h2>'+(aplicarPrecos && ativosCarteira.some(function(a){return cot[a.s]})?'<button class="mk-bell" type="button" id="mkUsar">Usar preços na carteira</button>':'')+'</div>';
    if(!regras.ativos.length) h += '<p class="mut" style="font-size:14px">Cadastre ações, FIIs ou cripto em Investimentos, ou acompanhe um ativo abaixo.</p>';
    regras.ativos.forEach(function(a, i){var c = cot[a.s], carteira = ativosCarteira.some(function(x){return x.s===a.s});
      h += '<div class="mk-row"><div class="nm"><b>'+esc(a.s)+'</b><small>'+(c && c.nome && c.nome!==a.s ? esc(c.nome)+' · ' : '')+(carteira?'na carteira':'acompanhando')+'</small></div><div class="pr">'+fmtPreco(c)+'<small>'+fmtVar(c)+'</small></div><button class="mk-bell'+(a.off?'':' on')+'" type="button" data-ed="'+i+'">'+esc(resumo(a))+'</button></div>'});
    h += '<form class="mk-add" id="mkAdd"><input id="mkAddS" placeholder="Ex.: VALE3, BTC, HGLG11" maxlength="12" aria-label="Código do ativo" autocapitalize="characters"><button class="btn" type="submit">Acompanhar</button></form></section>';
    h += '<section class="panel"><h2>Últimos alertas</h2>';
    if(!historico.length) h += '<p class="mut" style="font-size:14px;margin:0">Nenhum alerta ainda. Quando algo subir ou cair além do limite, aparece aqui e no celular.</p>';
    else h += '<ul class="mk-news" style="border:0;padding:0">' + historico.slice(0,20).map(function(a){
      var esp = a.s==="CONTA"||a.s==="PROV";
      return '<li><a href="'+(a.s==="CONTA"?"#contas":"#mercado")+'" style="cursor:'+(a.s==="CONTA"?"pointer":"default")+'"><div class="mk-tx"><span class="mk-tag '+(a.s==="PROV"?"pv":esc(a.dir||""))+'">'+(a.s==="CONTA"?"Conta":a.s==="PROV"?"Proventos":a.dir==="alta"?"Alta":a.dir==="baixa"?"Baixa":"Alerta")+(a.s&&!esp?" · "+esc(a.s):"")+'</span><div class="mk-tit">'+esc(a.titulo)+'</div><div class="mk-dt">'+esc(a.texto)+' · '+esc(dataCurta(a.data))+'</div></div></a></li>'}).join("") + '</ul>';
    h += '</section>';
    box.innerHTML = h;

    var on = $("mkOn"); if(on) on.onclick = function(){ligarPush(on)};
    var off = $("mkOff"); if(off) off.onclick = desligarPush;
    var te = $("mkTeste"); if(te) te.onclick = async function(){te.disabled = true; var m = $("mkPushMsg"); try{var r = await post({acao:"teste"}); m.textContent = r.enviados ? "Teste enviado. Deve chegar em alguns segundos." : "Nenhum aparelho registrado. Desligue e ligue de novo."; m.className = r.enviados ? "in" : "out"}catch(e){m.textContent = e.message; m.className = "out"} te.disabled = false};
    $("mkContas").onchange = function(){regras.contas = this.checked ? true : false; salvarRegras()};
    box.querySelectorAll("select[data-mk]").forEach(function(s){s.onchange = function(){regras.mercado[s.dataset.mk.slice(2)] = Number(s.value); salvarRegras()}});
    box.querySelectorAll("[data-ed]").forEach(function(b){b.onclick = function(){editar(Number(b.dataset.ed))}});
    $("mkAdd").onsubmit = function(e){
      e.preventDefault(); var s = $("mkAddS").value.trim().toUpperCase().replace(/\.SA$/,"");
      if(!/^[A-Z0-9]{2,12}$/.test(s)) {$("mkAddS").focus(); return}
      if(!regras.ativos.some(function(a){return a.s===s})) regras.ativos.push({s:s, "var":3});
      salvarRegras(); renderAlertas(); carregarCotacoes(true);
    };
    var us = $("mkUsar"); if(us) us.onclick = function(){
      var m = {}; ativosCarteira.forEach(function(a){if(cot[a.s]) m[a.s] = cot[a.s].preco});
      var n = aplicarPrecos(m); us.textContent = n ? "✓ " + n + " preço(s) atualizado(s)" : "Nada para atualizar"; us.disabled = true;
    };
  }
  function editar(i){
    var a = regras.ativos[i]; if(!a) return;
    var carteira = ativosCarteira.some(function(x){return x.s===a.s});
    var d = document.createElement("dialog"); d.setAttribute("aria-labelledby","mkEdT");
    var c = cot[a.s];
    d.innerHTML = '<form method="dialog" class="grid"><h2 class="full" id="mkEdT" style="margin:0">Alerta de '+esc(a.s)+'</h2>'+
      (c ? '<p class="full mut" style="margin:0;font-size:14px">Agora: '+fmtPreco(c)+' · '+fmtVar(c)+' hoje</p>' : '')+
      '<label class="full">Avisar quando o dia passar de'+selVar("var", a["var"]).replace("<select","<select class=\"inp\"")+'</label>'+
      '<label>Avisar se passar de (R$)<input id="mkAc" type="number" step="any" min="0" inputmode="decimal" value="'+(a.acima||"")+'"></label>'+
      '<label>Avisar se cair abaixo de (R$)<input id="mkAb" type="number" step="any" min="0" inputmode="decimal" value="'+(a.abaixo||"")+'"></label>'+
      '<label class="full" style="display:flex;gap:10px;align-items:center;color:var(--ink)"><input id="mkOffC" type="checkbox" style="width:22px;height:22px;accent-color:var(--brand)"'+(a.off?" checked":"")+'> Pausar alertas deste ativo</label>'+
      (carteira ? '' : '<button class="btn ghost full" type="button" id="mkRm">Parar de acompanhar</button>')+
      '<button class="btn ghost" type="button" id="mkCx">Cancelar</button><button class="btn" type="submit">Salvar</button></form>';
    document.body.appendChild(d);
    var fim = function(){d.close(); d.remove()};
    d.querySelector("#mkCx").onclick = fim;
    var rm = d.querySelector("#mkRm"); if(rm) rm.onclick = function(){regras.ativos.splice(i,1); salvarRegras(); fim(); renderAlertas()};
    d.querySelector("form").onsubmit = function(e){
      e.preventDefault();
      a["var"] = Number(d.querySelector("select").value) || 0;
      a.acima = Number(d.querySelector("#mkAc").value) || null;
      a.abaixo = Number(d.querySelector("#mkAb").value) || null;
      a.off = d.querySelector("#mkOffC").checked || undefined;
      salvarRegras(); fim(); renderAlertas();
    };
    d.showModal();
  }


  /* ---------- proventos (dividendos, JCP e rendimentos) da carteira ---------- */
  var pvCache = null, pvCarregando = false;
  function hojeISO(){var d = new Date(); return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0")}
  function dmy(iso){return iso ? iso.slice(8,10)+"/"+iso.slice(5,7) : ""}
  function porUn(v){return "R$ " + Number(v).toLocaleString("pt-BR", {minimumFractionDigits:2, maximumFractionDigits:6})}
  function ativosPv(){return ativosCarteira.filter(function(a){return (a.cl==="ac"||a.cl==="fii") && /^[A-Z]{4}\d{1,2}[A-Z]?$/.test(a.s)}).concat(ativosUS)}
  /* valor em reais de um provento: EUA = líquido (30% retidos lá) convertido pelo dólar de hoje */
  function valPv(p){return p.usd ? p.v * p.q * 0.7 * (p.fx || 0) : p.v * p.q}
  async function carregarProventos(forcar){
    var box = $("mkPv"); if(!box) return;
    var lista = ativosPv();
    var chave = lista.map(function(a){return a.s+(a.cl==="fii"?":fii":"")}).join(",");
    if(!pvCache){try{pvCache = JSON.parse(localStorage.getItem("vx_prov_cache") || "null")}catch(e){}}
    if(pvCache && pvCache.chave === chave) renderProventos();
    else box.innerHTML = '<div class="mk-sk" style="height:90px;margin-bottom:10px"></div><div class="mk-sk" style="height:220px"></div>';
    if(!lista.length){pvCache = {chave: chave, t: Date.now(), d: {}}; renderProventos(); return}
    if(pvCarregando || (!forcar && pvCache && pvCache.chave === chave && Date.now() - pvCache.t < 30*60e3)) return;
    pvCarregando = true;
    try{
      var j = await get("proventos=" + encodeURIComponent(chave));
      pvCache = {chave: chave, t: Date.now(), d: j.proventos || {}};
      try{localStorage.setItem("vx_prov_cache", JSON.stringify(pvCache))}catch(e){}
    }catch(e){
      console.warn("Veltrix: proventos", e);
      if(!pvCache || pvCache.chave !== chave) pvCache = {chave: chave, t: 0, d: {}, erro: e.message};
    }finally{pvCarregando = false}
    if(aba === "proventos") renderProventos();
  }
  function renderProventos(){
    var box = $("mkPv"); if(!box || !pvCache) return;
    var hoje = hojeISO(), qtd = {}, cls = {};
    var opsDe = {};
    var fxDe = {};
    ativosPv().forEach(function(a){qtd[a.s] = Number(a.q) || 0; cls[a.s] = a.cl; opsDe[a.s] = Array.isArray(a.ops) ? a.ops : null; fxDe[a.s] = Number(a.fx) || 0});
    var todos = [];
    Object.keys(pvCache.d || {}).forEach(function(s){(pvCache.d[s] || []).forEach(function(p){
      if(!p || typeof p.v !== "number" || !/^\d{4}-\d{2}-\d{2}$/.test(String(p.ed))) return;
      todos.push({s: s.replace(/\.US$/, ""), usd: p.moeda === "USD" || /\.US$/.test(s), fx: fxDe[s] || 0, cl: cls[s] || "ac", tipo: String(p.tipo || "Provento"), ed: p.ed, pd: /^\d{4}-\d{2}-\d{2}$/.test(String(p.pd)) ? p.pd : "", v: p.v, q: qtdEm(opsDe[s], p.ed, qtd[s] || 0), qHoje: qtd[s] || 0, un: cls[s] === "fii" ? "cota" : "ação"});
    })});
    var futuros = todos.filter(function(p){return (p.pd || p.ed) >= hoje}).sort(function(a, b){return (a.pd || "9999").localeCompare(b.pd || "9999") || a.ed.localeCompare(b.ed)});
    var h = '';
    var ativos = ativosPv();
    if(!ativos.length){
      h = '<div class="mk-pvres"><b>Nenhuma ação ou FII na carteira</b><small>Cadastre suas ações e fundos imobiliários em Carteira para ver aqui as datas com, os pagamentos e quanto você deve receber.</small></div>';
    }else{
      var fim = new Date(); fim.setDate(fim.getDate() + 30);
      var fimISO = fim.getFullYear()+"-"+String(fim.getMonth()+1).padStart(2,"0")+"-"+String(fim.getDate()).padStart(2,"0");
      var mes = futuros.filter(function(p){return p.pd && p.pd <= fimISO});
      var total = mes.reduce(function(t, p){return t + valPv(p)}, 0);
      var comHoje = futuros.filter(function(p){return p.ed === hoje});
      var pagaHoje = futuros.filter(function(p){return p.pd === hoje});
      var nAtivos = {}; mes.forEach(function(p){nAtivos[p.s] = 1});
      var n = Object.keys(nAtivos).length;
      h += '<div class="mk-pvres"><b>'+(pagaHoje.length ? "💰 "+esc(nomesPv(pagaHoje))+" "+(pagaHoje.length>1?"pagam":"paga")+" hoje" : n ? "💰 "+n+" "+(n>1?"ativos da carteira estão":"ativo da carteira está")+" com pagamento programado nos próximos 30 dias" : "Nenhum pagamento programado nos próximos 30 dias")+'</b>'+
        '<small>'+(total > 0 ? "Você deve receber cerca de "+brl(total)+" (valor bruto, com a quantidade de hoje)."+(comHoje.length?" ":"") : "")+(comHoje.length ? "Hoje é a data com de "+esc(nomesPv(comHoje))+"." : "")+(!total && !comHoje.length ? "Assim que uma empresa ou fundo da sua carteira anunciar, aparece aqui e chega no celular." : "")+'</small></div>';
      h += meusProventos(todos, hoje);
      if(pvCache.erro && !Object.keys(pvCache.d || {}).length) h += '<p class="mk-note">Não deu para buscar os proventos agora ('+esc(pvCache.erro)+'). <button class="mk-bell" type="button" id="mkPvRetry">Tentar de novo</button></p>';
    }
    h += '<section class="panel" style="margin-top:14px"><h2>Avisos de proventos</h2><label style="display:flex;gap:12px;align-items:center;color:var(--ink);font-size:15px;cursor:pointer"><input type="checkbox" id="mkProv" style="width:22px;height:22px;accent-color:var(--brand);flex:none"'+(regras && regras.proventos===false?'':' checked')+'> Avisar no celular quando um ativo da carteira anunciar, tiver data com ou pagar proventos</label><p class="mut" style="font-size:13.5px;margin:6px 0 0">Um resumo por dia, a partir das 9h. As notificações precisam estar ligadas em Cotações e alertas.</p></section>';
    h += '<p class="mk-note">Dados do Status Invest. Valores por ação ou cota antes do imposto (JCP tem 15% de IR retido). Confirme sempre com a sua corretora.</p>';
    box.innerHTML = h;
    ligarMeusProventos();
    var cb = $("mkProv"); if(cb) cb.onchange = function(){if(!regras) return; regras.proventos = this.checked ? true : false; salvarRegras()};
    var rt = $("mkPvRetry"); if(rt) rt.onclick = function(){carregarProventos(true)};
  }
  /* quantidade que a pessoa tinha no fim da data com (é ela que dá direito ao provento) */
  function qtdEm(ops, data, padrao){
    if(!ops) return padrao;
    var q = 0; ops.forEach(function(o){if(o && o.d <= data){q += o.t === "v" ? -Number(o.q) : Number(o.q)}});
    return Math.max(0, Math.round(q * 1e6) / 1e6);
  }
  /* ---------- Meus proventos: tabela + histórico ---------- */
  var pvPer = "12m", pvFil = "todos", pvOrd = {k: "data", dir: -1}, pvTudo = false, pvHist = "mes";
  var IC_FII = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 21h18M5 21V8l6-4v17M11 21V10l8 3v8M8 11v2M8 15v2M15 15v2M15 18v1"/></svg>';
  var IC_AC = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3v18h18"/><path d="M7 15l4-4 3 3 5-6"/></svg>';
  var IC_US = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/></svg>';
  function statusPv(p, hoje){return p.pd && p.pd <= hoje ? "pg" : p.pd ? "ar" : "an"}
  function addDias(iso, n){var d = new Date(iso + "T12:00:00"); d.setDate(d.getDate() + n); return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0")}
  function linhasPv(todos, hoje){
    var ini = pvPer === "30d" ? addDias(hoje, -30) : pvPer === "12m" ? addDias(hoje, -365) : pvPer === "ano" ? hoje.slice(0,4)+"-01-01" : "0000";
    return todos.filter(function(p){var d = p.pd || p.ed; return p.q > 0 && d >= ini && (pvFil === "todos" || p.cl === pvFil)});
  }
  function meusProventos(todos, hoje){
    var L = linhasPv(todos, hoje), ordS = {pg: 0, ar: 1, an: 2};
    var pago = 0, areceber = 0; L.forEach(function(p){var st = statusPv(p, hoje); if(st === "pg") pago += valPv(p); else areceber += valPv(p)});
    var k = pvOrd.k, dir = pvOrd.dir;
    L.sort(function(a, b){
      var x = k === "ativo" ? a.s.localeCompare(b.s) : k === "valor" ? a.v - b.v : k === "total" ? valPv(a) - valPv(b) : k === "status" ? ordS[statusPv(a, hoje)] - ordS[statusPv(b, hoje)] : (a.pd || a.ed).localeCompare(b.pd || b.ed);
      return x * dir || (b.pd || b.ed).localeCompare(a.pd || a.ed);
    });
    var cab = function(id, txt){return '<button type="button" data-pvo="'+id+'" class="'+(k === id ? "on" : "")+'" aria-label="Ordenar por '+txt.toLowerCase()+'">'+txt+' <i>'+(k === id ? (dir > 0 ? "↑" : "↓") : "⇅")+'</i></button>'};
    var vis = pvTudo ? L : L.slice(0, 8);
    var h = '<section class="panel" id="pvMeus"><h2 style="margin:0">Meus proventos</h2>'+
      '<div class="pv-top"><select id="pvPer" aria-label="Período"><option value="30d">Últimos 30 dias</option><option value="12m">Últimos 12 meses</option><option value="ano">Este ano</option><option value="tudo">Últimos 2 anos</option></select>'+
      '<select id="pvFil" aria-label="Filtro"><option value="todos">'+(ativosUS.length ? "Todos" : "Ações e FIIs")+'</option><option value="ac">Só ações</option><option value="fii">Só FIIs</option>'+(ativosUS.length ? '<option value="us">Só EUA</option>' : '')+'</select></div>'+
      '<div class="pv-tot"><span>Total recebido:</span><b>'+esc(brl(pago))+'</b></div>'+
      (areceber > 0 ? '<p class="pv-sub">A receber: <b style="color:var(--warn)">'+esc(brl(areceber))+'</b></p>' : '<p class="pv-sub"></p>');
    if(!L.length) h += '<p class="mut" style="font-size:14px;margin:6px 2px">Nenhum provento neste período para os ativos que você tinha na data com.</p>';
    else{
      h += '<div class="pv-tab" role="table"><div class="pv-h" role="row">'+cab("ativo", "Ativo")+cab("valor", "Valor")+cab("total", "Valor total")+cab("status", "Status")+'</div>';
      h += vis.map(function(p){var st = statusPv(p, hoje), d = p.pd || p.ed;
        return '<div class="pv-r" role="row" title="'+esc(p.tipo)+' · data com '+esc(dmy(p.ed))+'"><div class="pv-a">'+(p.cl === "fii" ? IC_FII : p.usd ? IC_US : IC_AC)+'<div><b>'+esc(p.s)+'</b><small>'+esc(dmy(d)+"/"+d.slice(2,4))+(p.pd ? "" : " (data com)")+'</small></div></div>'+
          '<div class="pv-v"><b>'+esc((p.usd ? "US$ " : "R$ ") + p.v.toLocaleString("pt-BR", {minimumFractionDigits:2, maximumFractionDigits: p.v < 0.1 ? 4 : 2}))+'</b><small>'+esc(p.q.toLocaleString("pt-BR"))+'</small></div>'+
          '<div class="pv-t">'+esc(brl(valPv(p)))+'</div>'+
          '<div><span class="pv-s '+st+'">'+(st === "pg" ? "Pago" : st === "ar" ? "A receber" : "Anunciado")+'</span></div></div>'}).join("");
      h += '</div>';
      if(L.length > 8) h += '<div class="pv-mais"><button class="mk-bell" type="button" id="pvTudo">'+(pvTudo ? "Mostrar menos" : "Ver todos ("+L.length+") →")+'</button></div>';
    }
    h += '</section>';
    /* histórico mensal (12 meses) ou anual */
    var H = histPv(todos, hoje), tot = H.reduce(function(t, x){return t + x.pg}, 0), mx = Math.max.apply(null, H.map(function(x){return x.pg + x.ar}).concat([0.01]));
    h += '<section class="panel" id="pvHist"><div class="pv-hh"><h2 style="margin:0">Histórico</h2><div class="pv-seg" role="group" aria-label="Agrupar"><button type="button" data-pvh="mes" class="'+(pvHist === "mes" ? "on" : "")+'">Mensal</button><button type="button" data-pvh="ano" class="'+(pvHist === "ano" ? "on" : "")+'">Anual</button></div></div>'+
      '<div class="pv-tot"><span>Total de proventos:</span><b>'+esc(brl(tot))+'</b></div>'+
      '<div class="pv-bars" role="img" aria-label="Proventos recebidos por '+(pvHist === "mes" ? "mês" : "ano")+'">'+H.map(function(x){
        return '<div title="'+esc(x.nome+": "+brl(x.pg)+(x.ar ? " + "+brl(x.ar)+" a receber" : ""))+'"><em>'+(x.pg + x.ar ? esc(curto(x.pg + x.ar)) : "")+'</em>'+(x.ar ? '<span class="fut" style="height:'+(x.ar / mx * 120)+'px"></span>' : "")+'<span style="height:'+(x.pg / mx * 120)+'px;'+(x.pg ? "" : "opacity:.25")+'"></span><small>'+esc(x.rot)+'</small></div>'}).join("")+'</div>'+
      '<p class="mk-note">Verde: recebido. Listrado: a receber. Pela quantidade que você tinha em cada data com, antes do imposto.'+(ativosUS.length ? ' Ações dos EUA: valor líquido (30% de imposto retido lá) convertido pelo dólar de hoje.' : '')+'</p></section>';
    return h;
  }
  function curto(v){return v >= 1000 ? (v/1000).toLocaleString("pt-BR", {maximumFractionDigits:1})+"k" : Math.round(v).toLocaleString("pt-BR")}
  function histPv(todos, hoje){
    var M = ["jan","fev","mar","abr","mai","jun","jul","ago","set","out","nov","dez"], out = [], idx = {};
    if(pvHist === "mes"){
      var y = +hoje.slice(0,4), m = +hoje.slice(5,7);
      for(var i = 11; i >= 0; i--){var mm = m - i, yy = y; while(mm < 1){mm += 12; yy--} var k = yy+"-"+String(mm).padStart(2,"0"); idx[k] = out.length; out.push({k: k, rot: M[mm-1], nome: M[mm-1]+"/"+String(yy).slice(2), pg: 0, ar: 0})}
    }else{
      var y0 = +hoje.slice(0,4); for(var a = y0 - 1; a <= y0; a++){idx[String(a)] = out.length; out.push({k: String(a), rot: String(a), nome: String(a), pg: 0, ar: 0})}
    }
    todos.forEach(function(p){
      if(!p.pd || !(p.q > 0) || (pvFil !== "todos" && p.cl !== pvFil)) return;
      var k = pvHist === "mes" ? p.pd.slice(0,7) : p.pd.slice(0,4); if(idx[k] == null) return;
      out[idx[k]][p.pd <= hoje ? "pg" : "ar"] += valPv(p);
    });
    return out;
  }
  function ligarMeusProventos(){
    var per = $("pvPer"), fil = $("pvFil"); if(!per) return;
    per.value = pvPer; fil.value = pvFil;
    per.onchange = function(){pvPer = this.value; pvTudo = false; renderProventos()};
    fil.onchange = function(){pvFil = this.value; pvTudo = false; renderProventos()};
    document.querySelectorAll("[data-pvo]").forEach(function(b){b.onclick = function(){var k = b.dataset.pvo; pvOrd = pvOrd.k === k ? {k: k, dir: -pvOrd.dir} : {k: k, dir: k === "ativo" ? 1 : -1}; renderProventos()}});
    document.querySelectorAll("[data-pvh]").forEach(function(b){b.onclick = function(){pvHist = b.dataset.pvh; renderProventos()}});
    var t = $("pvTudo"); if(t) t.onclick = function(){pvTudo = !pvTudo; renderProventos()};
  }
  function nomesPv(l){var u = []; l.forEach(function(p){if(u.indexOf(p.s) < 0) u.push(p.s)}); return u.length <= 3 ? u.join(", ").replace(/, ([^,]+)$/, " e $1") : u.slice(0,2).join(", ")+" e mais "+(u.length-2)}
  function itemPv(p){
    var hoje = hojeISO(), est = p.q > 0 ? (p.pd && p.pd < hoje ? " · cerca de " : " · você recebe ~")+brl(valPv(p)) : "";
    var quando = p.pd === hoje ? "Paga hoje" : p.ed === hoje ? "Data com hoje" : "";
    return '<li><a href="#mercado" style="cursor:default"><span class="mk-ic" aria-hidden="true">'+(p.pd && p.pd < hoje ? "✅" : p.pd === hoje ? "💰" : "📅")+'</span><div class="mk-tx"><span class="mk-tag pv">'+esc(p.tipo)+' · '+esc(p.s)+'</span>'+
      '<div class="mk-tit">'+(quando ? esc(quando)+": " : "")+esc(porUn(p.v))+' por '+p.un+esc(est)+'</div>'+
      '<div class="mk-dt">Data com '+esc(dmy(p.ed))+(p.pd ? ' · pagamento '+esc(dmy(p.pd)) : ' · pagamento a definir')+'</div></div></a></li>';
  }


  /* ---------- Telegram: lançar por mensagem ---------- */
  var tgEstado = null;
  function montarTelegram(){
    var alvo = $("v-mais"); if(!alvo || $("vxTg") || !window.VX_SITE) return;
    var sec = document.createElement("section"); sec.className = "panel"; sec.id = "vxTg";
    sec.innerHTML = '<h2>Lançar pelo Telegram</h2><p class="mut" style="margin:0 0 10px;font-size:14.5px">Mande uma mensagem como <b>gastei 85 no mercado</b>, <b>farmácia 120 no cartão Nubank</b>, <b>recebi 3.500 de salário</b> <b>comprei 100 PETR4 a 38,50 dia 10/12</b> <b>comprei 500 USDT</b> (usa a cotação do dia) ou <b>comprei 2 AAPL a 190 dólares</b>. O Veltrix escolhe a categoria e lança sozinho. Sem data, vale o dia de hoje.</p><div id="vxTgBox"><div class="mk-sk" style="height:46px"></div></div>';
    var primeiro = alvo.querySelector(".panel"); if(primeiro) alvo.insertBefore(sec, primeiro); else alvo.appendChild(sec);
    var visto = false;
    var olhar = function(){if(location.hash === "#mais" && !visto){visto = true; statusTelegram()}};
    window.addEventListener("hashchange", olhar); olhar();
  }
  async function statusTelegram(){
    var box = $("vxTgBox"); if(!box) return;
    try{tgEstado = await post({acao:"telegram_status"})}
    catch(e){box.innerHTML = '<p class="mut" style="font-size:14px;margin:0">Não deu para verificar agora ('+esc(e.message)+'). <button class="mk-bell" type="button" id="vxTgDe">Tentar de novo</button></p>'; $("vxTgDe").onclick = statusTelegram; return}
    desenharTelegram();
  }
  function desenharTelegram(link){
    var box = $("vxTgBox"); if(!box || !tgEstado) return;
    var h = "";
    if(!tgEstado.configurado) h = '<p class="mut" style="font-size:14px;margin:0">O bot ainda não foi criado. Falta colocar o <b>TELEGRAM_BOT_TOKEN</b> nos Secrets da função no Supabase (passo a passo no README).</p>';
    else if(link) h = '<p style="margin:0 0 10px;font-size:15px">Toque no botão, depois em <b>Iniciar</b> no Telegram. O código vale 15 minutos.</p><a class="btn full" style="text-align:center;text-decoration:none;display:block" href="'+esc(link.link)+'" target="_blank" rel="noopener">Abrir no Telegram</a><p class="mut" style="font-size:13.5px;margin:10px 0 0">Ou procure <b>@'+esc(link.bot)+'</b> no Telegram e mande: <b>/start '+esc(link.codigo)+'</b></p><button class="btn ghost full" type="button" id="vxTgOk" style="margin-top:10px">Já conectei</button>';
    else if(tgEstado.ligado) h = '<p style="margin:0 0 10px;font-size:15px">✅ Conectado'+(tgEstado.nome ? ' ao Telegram de <b>'+esc(tgEstado.nome)+'</b>' : '')+(tgEstado.bot ? '. Converse com <a href="https://t.me/'+esc(tgEstado.bot)+'" target="_blank" rel="noopener">@'+esc(tgEstado.bot)+'</a>' : '')+'.</p><p class="mut" style="font-size:13.5px;margin:0 0 10px">Os lançamentos aparecem aqui quando o app está aberto ou na próxima vez que você abrir.</p><button class="btn ghost full" type="button" id="vxTgOff">Desconectar</button>';
    else h = '<button class="btn full" type="button" id="vxTgOn">Conectar Telegram</button>';
    box.innerHTML = h;
    var on = $("vxTgOn"); if(on) on.onclick = async function(){on.disabled = true; on.textContent = "Gerando código…";
      try{desenharTelegram(await post({acao:"telegram_codigo"}))}catch(e){on.disabled = false; on.textContent = "Conectar Telegram"; box.insertAdjacentHTML("beforeend", '<p class="mut" style="font-size:13.5px;margin:8px 0 0">'+esc(e.message)+'</p>')}};
    var ok = $("vxTgOk"); if(ok) ok.onclick = statusTelegram;
    var off = $("vxTgOff"); if(off) off.onclick = async function(){off.disabled = true; try{await post({acao:"telegram_desligar"}); tgEstado.ligado = false; desenharTelegram()}catch(e){off.disabled = false}};
  }

  /* ---------- API usada pelo index.html ---------- */
  window.VX_MERCADO = {
    /* preços atuais em reais: {USDT: 6.12, ...} */
    precos: async function(lista, qualquerMoeda){
      var j = await get("cotacoes=" + encodeURIComponent(lista.join(","))), m = {};
      Object.keys(j.cotacoes || {}).forEach(function(k){var c = j.cotacoes[k]; if(c && (qualquerMoeda || c.moeda === "BRL") && c.preco > 0) m[k] = c.preco});
      return m;
    },
    /* cotação de um dia (hoje = agora; dia passado = fechamento) */
    cotacaoDia: function(s, data){return get("cotacao_dia=" + encodeURIComponent(s) + "&data=" + encodeURIComponent(data))},
    abrir: async function(ativos, aplicar){
      if(!raiz()) return;
      ativosCarteira = (ativos || []).filter(function(a){return a && /^[A-Z0-9]{2,12}$/.test(a.s)});
      /* ações EUA ("AAPL.US") ficam fora dos alertas de preço, mas entram nos proventos */
      ativosUS = (ativos || []).filter(function(a){return a && a.cl === "us" && /^[A-Z]{1,5}(-[A-Z])?\.US$/.test(a.s)});
      aplicarPrecos = aplicar || null;
      mostrarAba();
      await Promise.all([carregarRegras(), lerEstadoPush()]);
      carregarCotacoes();
      /* cotações sempre atualizadas enquanto a tela Mercado está aberta */
      if(!window.__vxCotT) window.__vxCotT = setInterval(function(){var sec = $("v-mercado"); if(sec && !sec.hidden && document.visibilityState === "visible") carregarCotacoes(true)}, 60e3);
      if(aba === "alertas") renderAlertas();
      if(aba === "proventos") renderProventos();
    }
  };
  window.VX_APP_START = function(){montarBarra(); convite(); montarTelegram()};
  var abaUrl = new URLSearchParams(location.search).get("aba");
  if(abaUrl === "alertas" || abaUrl === "proventos") aba = abaUrl;
})();

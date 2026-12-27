/* Veltrix — leitura de fatura de cartão em PDF. Tudo acontece no aparelho: o arquivo não é enviado a lugar nenhum.
   lerFaturaPDF(dados, senha) devolve {itens, venc, totais, texto}; o PDF.js só é baixado quando alguém escolhe um PDF. */
(function(){
"use strict";
const MES3={jan:1,fev:2,mar:3,abr:4,mai:5,jun:6,jul:7,ago:8,set:9,out:10,nov:11,dez:12};
const MESX={janeiro:1,fevereiro:2,marco:3,abril:4,maio:5,junho:6,julho:7,agosto:8,setembro:9,outubro:10,novembro:11,dezembro:12};
const sem=s=>s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
const z=n=>String(n).padStart(2,"0");
const RE_VAL=/^([-−–+]?)(?:R\$)?([-−–+]?)(\d{1,3}(?:\.\d{3})+|\d+),(\d{2})([-−–+]?)([DC]?)$/;
/* depois destes títulos vêm parcelas que ainda não são desta fatura */
const RE_FUTURO=/proximas? faturas?|faturas? futuras?|lancamentos? futuros?|parcelas? (futuras?|a vencer)|compras? futuras?/;
const RE_SECAO=/lancamento|transac|despesa|compras|moviment|pagamento|parcelamento|historico|detalhamento/;
const RE_NAO=/^(sub)?total\b|^saldo\b|^limite\b|^vencimento\b|^valor (total|da fatura|do documento)|^pagamento minimo|^fatura (anterior|atual)|^entrada\b/;
const RE_PAG=/^(pagamento|pagto|pgto)\b/;
const RE_CRED=/^estorno\b|^credito (de|por)\b/;

function erro(codigo){const e=new Error(codigo);e.codigo=codigo;return e}

/* ---------- texto do PDF -> linhas de palavras com posição ---------- */
function linhasDe(itens){
  const its=itens.filter(i=>i.str&&i.str.trim()&&Math.abs(i.transform[1])<.01&&i.transform[0]>0)
    .map(i=>({s:i.str,x:i.transform[4],y:i.transform[5],w:i.width,h:Math.abs(i.transform[3])||i.height||8}))
    .sort((a,b)=>b.y-a.y||a.x-b.x);
  const ls=[];
  its.forEach(i=>{const l=ls[ls.length-1];if(l&&Math.abs(l.y-i.y)<=Math.max(1.5,.3*Math.min(l.h,i.h)))l.its.push(i);else ls.push({y:i.y,h:i.h,its:[i]})});
  return ls.map(l=>{
    const ws=[];let solta=true;
    l.its.sort((a,b)=>a.x-b.x).forEach(i=>{
      const cw=i.w/i.s.length;
      for(const m of i.s.matchAll(/\S+/g)){
        const x=i.x+m.index*cw,x2=x+m[0].length*cw,u=ws[ws.length-1];
        /* alguns PDFs desenham a palavra em pedaços: junta o que está colado */
        if(u&&m.index===0&&!solta&&x-u.x2<.12*i.h&&x-u.x2>-.5*i.h){u.s+=m[0];u.x2=x2}else ws.push({s:m[0],x,x2});
        solta=false;
      }
      solta=/\s$/.test(i.s);
    });
    return {y:l.y,h:l.h,ws};
  }).filter(l=>l.ws.length);
}

/* data a partir da palavra i: 05/11, 05/11/2025, 05 NOV, 05 de nov. 2025, 05/nov */
function dataEm(ws,i){
  const t=ws[i]&&sem(ws[i].s).replace(/[,;]$/,"");if(!t)return null;
  const ok=(d,m,a,n)=>d>=1&&d<=31&&m>=1&&m<=12?{d,m,a:a?(a<100?2000+a:a):0,n}:null;
  let r=t.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?$/);if(r)return ok(+r[1],+r[2],+r[3]||0,1);
  r=t.match(/^(\d{1,2})[\/-]?([a-z]{3})\.?(?:[\/-](\d{4}|\d{2}))?$/);if(r&&MES3[r[2]])return ok(+r[1],MES3[r[2]],+r[3]||0,1);
  if(!/^\d{1,2}$/.test(t))return null;
  let j=i+1;if(ws[j]&&sem(ws[j].s)==="de")j++;
  const mm=ws[j]&&sem(ws[j].s).replace(/[.,]$/,""),m=mm&&(MES3[mm]||MESX[mm]);if(!m)return null;
  let k=j+1,a=0;if(ws[k]&&sem(ws[k].s)==="de"&&ws[k+1]&&/^20\d{2}$/.test(ws[k+1].s))k++;
  if(ws[k]&&/^20\d{2}[,.]?$/.test(ws[k].s)){a=parseInt(ws[k].s,10);k++}
  return ok(+t,m,a,k-i);
}

/* valores (com centavos) da linha, com sinal e posição da borda direita */
function valoresEm(ws,de){
  const out=[];
  for(let i=de||0;i<ws.length;i++){
    const m=ws[i].s.match(RE_VAL);if(!m)continue;
    let dc=false,ini=i,sg=m[1]||m[2]||m[5];
    while(ini>(de||0)&&/^([-−–+]|[-−–+]?R\$|R\$[-−–+])$/.test(ws[ini-1].s)){sg=sg||ws[ini-1].s.replace("R$","");ini--}
    let fim=i+1;if(!sg&&ws[fim]&&/^[-−–]$/.test(ws[fim].s)&&ws[fim].x-ws[i].x2<6){sg="-";fim++}
    if(m[6]==="C")sg="C";else if(m[6]==="D")dc=true;
    const antes=ws[ini-1];
    out.push({v:parseFloat(m[3].replace(/\./g,"")+"."+m[4]),sg:sg==="+"?"+":sg==="C"?"C":sg?"-":"",dc,ini,x2:ws[i].x2,usd:!!(antes&&/^(US\$|USD|U\$|EUR|€)$/i.test(antes.s))});
    i=fim-1;
  }
  return out;
}

/* onde uma data pode ser o começo de um lançamento: início da linha ou depois de um espaço grande (página em duas colunas) */
function iniciosEm(l){
  const out=[];
  for(let i=0;i<l.ws.length;i++){
    const d=dataEm(l.ws,i);if(!d)continue;
    const vao=k=>k===0||l.ws[k].x-l.ws[k-1].x2>.9*l.h;
    if(vao(i)||(i>0&&/^(\d{1,2}|[^\p{L}\d]+)$/u.test(l.ws[i-1].s)&&vao(i-1)))out.push({i,x:l.ws[i].x,d});
    i+=d.n-1;
  }
  return out;
}
function colunas(ls){
  const xs=[];
  ls.forEach(l=>{
    /* outra "data" antes de aparecer um valor é a parcela (03/06) ou a data de lançamento, não uma nova coluna */
    let de=null;const fecha=ate=>{if(de&&valoresEm(l.ws.slice(0,ate),de.i+de.d.n).length){xs.push(de.x);return true}return !de};
    iniciosEm(l).forEach(a=>{if(fecha(a.i))de=a});fecha(l.ws.length);
  });
  xs.sort((a,b)=>a-b);
  const cs=[];xs.forEach(x=>{if(!cs.length||x-cs[cs.length-1]>120)cs.push(x)});
  return cs.length?cs:[0];
}

/* ---------- linhas -> lançamentos ---------- */
function lancamentos(paginas){
  const rows=[];let futuro=false,ult=null;
  paginas.forEach(ls=>{
    const cs=colunas(ls);
    cs.forEach((c0,k)=>{
      const de=k?c0-20:-Infinity,ate=k+1<cs.length?cs[k+1]-20:Infinity;
      const col=ls.map(l=>({y:l.y,h:l.h,ws:l.ws.filter(w=>w.x>=de&&w.x<ate)})).filter(l=>l.ws.length);
      const cand=[];let pend=null,cab=[];
      col.forEach((l,li)=>{
        const ini=iniciosEm(l).find(a=>Math.abs(a.x-c0)<40),txt=l.ws.map(w=>w.s).join(" ");
        if(ini){
          let i=ini.i+ini.d.n;
          const d2=dataEm(l.ws,i);if(d2&&l.ws[i].x-l.ws[i-1].x2<40)i+=d2.n;
          if(l.ws[i]&&sem(l.ws[i].s)==="as")i++;
          if(l.ws[i]&&/^\d{2}:\d{2}(:\d{2})?$/.test(l.ws[i].s))i++;
          const vs=valoresEm(l.ws,i),o={d:ini.d,ws:l.ws,i,vs,l,li,futuro};
          if(vs.length){cand.push(o);pend=null}else pend=o;
          return;
        }
        const vs=valoresEm(l.ws),t=sem(txt);
        /* descrição quebrada em duas linhas, com o valor na de baixo */
        if(pend&&vs.length&&pend.l.y-l.y<2.2*l.h&&!RE_NAO.test(t)){
          const n=pend.ws.length;cand.push({...pend,ws:[...pend.ws,...l.ws],vs:vs.map(v=>({...v,ini:v.ini+n}))});pend=null;return}
        pend=null;
        const iof=t.match(/^repasse de iof/);
        if(iof&&vs.length&&cand.length){cand.push({d:cand[cand.length-1].d,ws:l.ws,i:0,vs:[vs[vs.length-1]],l,li,futuro,solto:true});return}
        if(txt.length<=70){if(RE_FUTURO.test(t))futuro=true;else if(RE_SECAO.test(t)&&!vs.length)futuro=false}
        if(/us\$|r\$/.test(t)&&!vs.length)cab.push(l);
      });
      if(!cand.length)return;
      /* a coluna do valor em reais é a borda direita mais comum; a de dólar é descartada pelo cabeçalho */
      const cont=[];
      cand.forEach(o=>o.vs.forEach(v=>{if(v.usd)return;let g=cont.find(g=>Math.abs(g.x-v.x2)<4);if(!g)cont.push(g={x:v.x2,n:0,nz:0});g.n++;if(v.v)g.nz++}));
      const max=Math.max(0,...cont.map(g=>g.nz));
      let bons=cont.filter(g=>g.nz>=Math.max(1,max*.6));
      const dol=cab.flatMap(l=>l.ws.filter(w=>/US\$/i.test(w.s)).map(w=>w.x2)),rea=cab.flatMap(l=>l.ws.filter(w=>/^\(?R\$\)?$/i.test(w.s)).map(w=>w.x2));
      const perto=(g,L)=>Math.min(Infinity,...L.map(x=>Math.abs(x-g.x)));
      const ehDol=g=>perto(g,dol)<perto(g,rea)&&perto(g,dol)<40;
      cand.forEach(o=>{
        let vs=o.vs.filter(v=>!v.usd&&v.v);if(!vs.length)return;
        if(vs.length>1){
          const sd=vs.filter(v=>!ehDol({x:v.x2}));if(sd.length)vs=sd;
          const nb=vs.filter(v=>bons.some(g=>Math.abs(g.x-v.x2)<4));if(nb.length)vs=nb;
        }
        const v=vs[0],fim=Math.min(...o.vs.map(x=>x.ini));
        let desc=o.ws.slice(o.i,Math.max(fim,o.i)).map(w=>w.s).join(" ").replace(/\s*\b(US\$|USD)$/i,"").replace(/^(repasse de iof) em$/i,"$1");
        const limpa=s=>s.replace(/[\uE000-\uF8FF\uFFFD]/g,"").replace(/^[•●*·.xX]{2,}\s*\d{4}\s+/,"").replace(/^[^\p{L}\d]+/u,"").replace(/[\s\-–−|:]+$/,"").replace(/\s+/g," ").trim();
        desc=limpa(desc);
        if((desc.match(/\p{L}/gu)||[]).length<2){
          /* data e valor sozinhos: a descrição está na linha vizinha */
          const viz=[col[o.li-1],col[o.li+1]].filter(n=>n&&Math.abs(n.y-o.l.y)<1.6*o.l.h&&!iniciosEm(n).length&&!valoresEm(n.ws).length).map(n=>limpa(n.ws.map(w=>w.s).join(" "))).filter(s=>!/venciment|total|limite|fatura|emissao|periodo/.test(sem(s)));
          desc=viz.join(" ").trim();
        }
        const t=sem(desc);
        if((desc.match(/\p{L}/gu)||[]).length<2||RE_NAO.test(t)||/\d{2}\/\d{2}\/\d{4}/.test(desc))return;
        let n=1,total=1;
        const p=desc.match(/[\s\-–(]*\bparc(?:ela|\.)?\s*(\d{1,2})\s*(?:de|\/)\s*(\d{1,2})\)?/i)||desc.match(/[\s\-–(]+(\d{1,2})\s*\/\s*(\d{1,2})\)?(?=\s|$)/)||desc.match(/[\s\-–(]+(\d{1,2}) de (\d{1,2})\)?$/i);
        if(p&&+p[1]>=1&&+p[2]>=2&&+p[1]<=+p[2]){n=+p[1];total=+p[2];desc=limpa(desc.slice(0,p.index)+" "+desc.slice(p.index+p[0].length))||desc}
        rows.push({d:o.d,desc:desc.slice(0,80),v:v.v,sg:v.sg,dc:v.dc,n,total,futuro:o.futuro,est:RE_CRED.test(t),pag:RE_PAG.test(t)&&!t.includes("*")});
      });
    });
  });
  /* se só achou algo depois de um título de "próximas faturas", o título era de outra parte da página */
  const atuais=rows.filter(r=>!r.futuro),L=atuais.length?atuais:rows;
  const neg=L.filter(r=>r.sg==="-").length>L.length/2;
  return L.map(r=>({...r,cred:r.pag||r.est||r.sg==="C"||(neg?r.sg!=="-":r.sg!=="")}));
}

/* ---------- vencimento e total impressos ---------- */
function pertoDe(paginas,re,pega){
  const out=[];
  paginas.forEach(ls=>ls.forEach((l,li)=>{
    const t=l.ws.map(w=>sem(w.s));
    for(let i=0;i<t.length;i++){
      const f=t.slice(i,i+5).join(" ");if(!re.test(f))continue;
      let a=pega(l.ws.slice(i),true);
      if(a==null)for(let j=li+1;j<ls.length&&l.y-ls[j].y<4.5*l.h&&a==null;j++)a=pega(ls[j].ws.filter(w=>w.x2>l.ws[i].x-30&&w.x<l.ws[i].x+170),false);
      if(a!=null)out.push(a);
    }
  }));
  return out;
}
const pegaData=ws=>{for(let i=0;i<ws.length;i++){const d=dataEm(ws,i);if(d)return d}return null};
const pegaValor=ws=>{const v=valoresEm(ws).find(v=>!v.usd);return v?v.v*(v.sg==="-"?-1:1):null};

function interpretar(paginas){
  const texto=sem(paginas.map(ls=>ls.map(l=>l.ws.map(w=>w.s).join(" ")).join("\n")).join("\n"));
  const its=lancamentos(paginas);
  const vs=pertoDe(paginas,/^(data de )?venc(imento|e em|to)?\b/,pegaData),vc=vs.find(d=>d.a)||vs[0]||null;
  const hoje=new Date();
  let venc=null;
  if(vc){let a=vc.a;if(!a){a=hoje.getFullYear();const dif=(a*12+vc.m)-(hoje.getFullYear()*12+hoje.getMonth()+1);if(dif>6)a--;else if(dif<-6)a++}venc=`${a}-${z(vc.m)}-${z(vc.d)}`}
  const lim=venc||`${hoje.getFullYear()}-${z(hoje.getMonth()+1)}-${z(hoje.getDate())}`;
  const iso=d=>{if(d.a)return `${d.a}-${z(d.m)}-${z(d.d)}`;const a=+lim.slice(0,4),s=`${a}-${z(d.m)}-${z(d.d)}`;return s>lim?`${a-1}${s.slice(4)}`:s};
  const totais=[...new Set(pertoDe(paginas,/^(total (desta|da sua|da|a pagar)\b(?! fatura anterior)|valor (total|da fatura|desta fatura)|no valor de)/,pegaValor))];
  /* extrato da conta, e não fatura: o sinal impresso já diz o que é entrada e o que é saída */
  const extrato=/\bextrato\b|saldo (anterior|do dia|total dispon|final|em conta)/.test(texto)&&!(venc&&totais.length);
  if(extrato)return {extrato,venc:null,totais:[],texto,itens:its.map(r=>({data:iso(r.d),desc:r.desc,val:r.sg==="-"||r.dc?-r.v:r.v,n:1,total:1}))};
  return {venc,totais,texto,itens:its.map(r=>({data:iso(r.d),desc:r.desc,val:r.cred?-r.v:r.v,n:r.n,total:r.total,pag:r.pag}))};
}

/* ---------- PDF.js ---------- */
let lib=null;
function carregar(){
  if(!lib)lib=import("./vendor/pdfjs-4.10.38.js").then(p=>{p.GlobalWorkerOptions.workerSrc=new URL("vendor/pdfjs-worker-4.10.38.js",document.baseURI).href;return p}).catch(()=>{lib=null;throw erro("rede")});
  return lib;
}
async function lerFaturaPDF(dados,senha){
  const pdfjs=await carregar();
  /* cópia: o PDF.js toma posse dos bytes, e com senha é preciso tentar de novo */
  const tarefa=pdfjs.getDocument({data:new Uint8Array(dados).slice(),password:senha||undefined,isEvalSupported:false,disableFontFace:true,verbosity:0});
  try{
    const doc=await tarefa.promise,paginas=[];
    for(let i=1;i<=Math.min(doc.numPages,60);i++){const pg=await doc.getPage(i);paginas.push(linhasDe((await pg.getTextContent()).items));pg.cleanup()}
    if(paginas.reduce((s,l)=>s+l.reduce((n,x)=>n+x.ws.length,0),0)<10)throw erro("imagem");
    return interpretar(paginas);
  }catch(e){
    if(e.codigo)throw e;
    if(e.name==="PasswordException")throw erro(senha?"senha-errada":"senha");
    throw erro("invalido");
  }finally{tarefa.destroy()}
}
window.lerFaturaPDF=lerFaturaPDF;
})();

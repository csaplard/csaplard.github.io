/* Őrök a ködben — a kísérlet magja és felülete
   © 2026 Csaplár Dániel · CC BY-NC-SA 4.0 */
/* ===== MAG: N kis ágens, zajos üzenetcsatorna, kézzel írt visszaterjesztés ===== */
function mulberry32(a){return function(){a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
function gauss(rng){let u=0;while(u===0)u=rng();return Math.sqrt(-2*Math.log(u))*Math.cos(6.283185307179586*rng())}
// feladatok: bitsorozat -> 0/1 címke
const TASKFN={
  par:(x,N)=>{let s=0;for(let i=0;i<N;i++)s+=x[i];return s&1},
  maj:(x,N)=>{let s=0;for(let i=0;i<N;i++)s+=x[i];return s*2>N?1:0}
};
function neighbors(N,k){const nb=[];for(let i=0;i<N;i++){const a=[];
  if(k>=N-1){for(let j=0;j<N;j++)if(j!==i)a.push(j)}
  else for(let d=1;d<=k/2;d++){a.push((i-d+N)%N);a.push((i+d)%N)}
  nb.push(a)}return nb}
// felső becslés: Gauss-csatorna, jelteljesítmény <= 1
function capacityBits(C,sigma){return C*0.5*Math.log2(1+1/(sigma*sigma))}
function sigmaForBits(bits,C){return 1/Math.sqrt(Math.pow(2,2*bits/C)-1)}

function makeSwarm(cfg){
  const {N,H,C,R,k}=cfg,rng=mulberry32(cfg.seed||1),nb=neighbors(N,k),K=nb[0].length,RC=K*C;
  let sigma=cfg.sigma,dropR=-1,dropI=-1;
  const params=[];
  function P(n,std){const w=new Float64Array(n);for(let i=0;i<n;i++)w[i]=gauss(rng)*std;const p={w,g:new Float64Array(n),m:new Float64Array(n),v:new Float64Array(n)};params.push(p);return p}
  const A=[];
  for(let i=0;i<N;i++)A.push({Win:P(H,1),bin:P(H,0.1),Wm:P(H*C,1/Math.sqrt(H)),bm:P(C,0),
    Wh:P(H*H,0.7/Math.sqrt(H)),Wr:P(RC*H,1/Math.sqrt(RC)),bh:P(H,0),Wo:P(H*2,1/Math.sqrt(H)),bo:P(2,0)});
  // gyorsítótár egy példára
  const h=[],m=[],mt=[],recv=[];
  for(let r=0;r<=R;r++){h.push([]);for(let i=0;i<N;i++)h[r].push(new Float64Array(H))}
  for(let r=0;r<R;r++){m.push([]);mt.push([]);recv.push([]);for(let i=0;i<N;i++){m[r].push(new Float64Array(C));mt[r].push(new Float64Array(C));recv[r].push(new Float64Array(RC))}}
  const prob=new Float64Array(N),ans=new Int8Array(N);
  const dh=[],dhn=[];for(let i=0;i<N;i++){dh.push(new Float64Array(H));dhn.push(new Float64Array(H))}
  const dmt=[];for(let i=0;i<N;i++)dmt.push(new Float64Array(C));
  const pre=new Float64Array(H);
  // x: 0/1 bitek; mute: elnémított ágensek (Uint8) vagy null; noise: ha false, zaj nélkül
  function forward(x,mute,noisy){
    for(let i=0;i<N;i++){const a=A[i],xi=x[i]?1:-1,h0=h[0][i];for(let j=0;j<H;j++)h0[j]=Math.tanh(xi*a.Win.w[j]+a.bin.w[j])}
    for(let r=0;r<R;r++){
      for(let i=0;i<N;i++){const a=A[i],hi=h[r][i],mi=m[r][i],mti=mt[r][i];
        for(let c=0;c<C;c++){let s=a.bm.w[c];for(let j=0;j<H;j++)s+=hi[j]*a.Wm.w[j*C+c];const v=Math.tanh(s);mi[c]=v;
          mti[c]=(mute&&mute[i])||(r===dropR&&i===dropI)?0:(noisy===false?v:v+sigma*gauss(rng))}}
      for(let i=0;i<N;i++){const a=A[i],rv=recv[r][i],hi=h[r][i],hn=h[r+1][i],ni=nb[i];
        for(let q=0;q<K;q++){const src=mt[r][ni[q]];for(let c=0;c<C;c++)rv[q*C+c]=src[c]}
        for(let j=0;j<H;j++)pre[j]=a.bh.w[j];
        for(let p=0;p<H;p++){const v=hi[p],o=p*H;for(let j=0;j<H;j++)pre[j]+=v*a.Wh.w[o+j]}
        for(let p=0;p<RC;p++){const v=rv[p];if(v===0)continue;const o=p*H;for(let j=0;j<H;j++)pre[j]+=v*a.Wr.w[o+j]}
        for(let j=0;j<H;j++)hn[j]=Math.tanh(pre[j])}}
    for(let i=0;i<N;i++){const a=A[i],hi=h[R][i];let l0=a.bo.w[0],l1=a.bo.w[1];
      for(let j=0;j<H;j++){l0+=hi[j]*a.Wo.w[j*2];l1+=hi[j]*a.Wo.w[j*2+1]}
      const p1=1/(1+Math.exp(l0-l1));prob[i]=p1;ans[i]=p1>0.5?1:0}
  }
  function lossOf(y){let l=0;for(let i=0;i<N;i++)l-=Math.log((y?prob[i]:1-prob[i])+1e-12);return l/N}
  function backward(y,gs){
    for(let i=0;i<N;i++){const a=A[i],hi=h[R][i],d1=(prob[i]-y)*gs/N,d0=-d1,d=dh[i];
      a.bo.g[0]+=d0;a.bo.g[1]+=d1;
      for(let j=0;j<H;j++){a.Wo.g[j*2]+=hi[j]*d0;a.Wo.g[j*2+1]+=hi[j]*d1;d[j]=a.Wo.w[j*2]*d0+a.Wo.w[j*2+1]*d1}}
    for(let r=R-1;r>=0;r--){
      for(let i=0;i<N;i++){dmt[i].fill(0);dhn[i].fill(0)}
      for(let i=0;i<N;i++){const a=A[i],hi=h[r][i],hn=h[r+1][i],rv=recv[r][i],d=dh[i],ni=nb[i];
        for(let j=0;j<H;j++){pre[j]=d[j]*(1-hn[j]*hn[j]);a.bh.g[j]+=pre[j]}
        for(let p=0;p<H;p++){const v=hi[p],o=p*H;let acc=0;for(let j=0;j<H;j++){a.Wh.g[o+j]+=v*pre[j];acc+=a.Wh.w[o+j]*pre[j]}dhn[i][p]+=acc}
        for(let p=0;p<RC;p++){const v=rv[p],o=p*H;let acc=0;for(let j=0;j<H;j++){a.Wr.g[o+j]+=v*pre[j];acc+=a.Wr.w[o+j]*pre[j]}
          dmt[ni[(p/C)|0]][p%C]+=acc}}
      for(let i=0;i<N;i++){const a=A[i],hi=h[r][i],mi=m[r][i];
        for(let c=0;c<C;c++){const dz=(r===dropR&&i===dropI)?0:dmt[i][c]*(1-mi[c]*mi[c]);a.bm.g[c]+=dz;
          for(let j=0;j<H;j++){a.Wm.g[j*C+c]+=hi[j]*dz;dhn[i][j]+=a.Wm.w[j*C+c]*dz}}
        dh[i].set(dhn[i])}}
    for(let i=0;i<N;i++){const a=A[i],h0=h[0][i],d=dh[i],xi=h._x[i]?1:-1;
      for(let j=0;j<H;j++){const dz=d[j]*(1-h0[j]*h0[j]);a.Win.g[j]+=xi*dz;a.bin.g[j]+=dz}}
  }
  let step=0;
  function adam(lr){step++;const b1=0.9,b2=0.99,c1=1-Math.pow(b1,step),c2=1-Math.pow(b2,step);
    for(const p of params){const w=p.w,g=p.g,mm=p.m,v=p.v;
      for(let i=0;i<w.length;i++){const gi=g[i];mm[i]=b1*mm[i]+(1-b1)*gi;v[i]=b2*v[i]+(1-b2)*gi*gi;w[i]-=lr*(mm[i]/c1)/(Math.sqrt(v[i]/c2)+1e-8);g[i]=0}}}
  const xb=new Uint8Array(N),task=TASKFN[cfg.task];
  function trainStep(B,lr,dropP){let ls=0,ok=0;
    for(let b=0;b<B;b++){for(let i=0;i<N;i++)xb[i]=rng()<0.5?1:0;const y=task(xb,N);
      if(dropP&&rng()<dropP){dropR=Math.floor(rng()*R);dropI=Math.floor(rng()*N)}else dropR=-1;
      forward(xb,null,true);ls+=lossOf(y);for(let i=0;i<N;i++)if(ans[i]===y)ok++;h._x=xb;backward(y,1/B)}
    dropR=-1;adam(lr);return{loss:ls/B,acc:ok/(B*N)}}
  // egy őr egy körre elhallgat: minden bemenet, minden (kör, őr) párral; a csoport többségi szavazata
  function evaluateFault(S){S=S||1;const tot=1<<N;let grp=0,n=0;
    for(let s=0;s<S;s++)for(let v=0;v<tot;v++){for(let i=0;i<N;i++)xb[i]=(v>>i)&1;const y=task(xb,N);
      for(let r=0;r<R;r++)for(let d=0;d<N;d++){dropR=r;dropI=d;forward(xb,null,true);let votes=0;for(let i=0;i<N;i++)votes+=ans[i];
        const g=votes*2>N?1:(votes*2<N?0:-1);grp+=g===y?1:(g===-1?0.5:0);n++}}
    dropR=-1;return grp/n}
  // teljes kiértékelés minden bemeneten, S zajmintával: egyéni átlag, többségi szavazat, ágensenkénti pontosság
  function evaluate(mute,S){S=S||3;const tot=1<<N,per=new Float64Array(N);let ind=0,grp=0,n=0;
    for(let s=0;s<S;s++)for(let v=0;v<tot;v++){for(let i=0;i<N;i++)xb[i]=(v>>i)&1;const y=task(xb,N);
      forward(xb,mute,true);let votes=0,live=0;
      for(let i=0;i<N;i++){if(mute&&mute[i])continue;live++;if(ans[i]===y){per[i]++;ind++}votes+=ans[i]}
      const g=votes*2>live?1:(votes*2<live?0:-1);grp+=g===y?1:(g===-1?0.5:0);n++;if(s===0&&v===0)evaluate._live=live}
    const live=evaluate._live;for(let i=0;i<N;i++)per[i]/=n;return{ind:ind/(n*live),grp:grp/n,per}}
  // hatásmátrix: inf[j*N+i] = milyen gyakran változik i válasza, ha j bemenetét átbillentjük (zaj nélkül)
  function influence(){const tot=1<<N,inf=new Float64Array(N*N),base=new Int8Array(N);
    for(let v=0;v<tot;v++){for(let i=0;i<N;i++)xb[i]=(v>>i)&1;forward(xb,null,false);base.set(ans);
      for(let j=0;j<N;j++){xb[j]^=1;forward(xb,null,false);for(let i=0;i<N;i++)if(ans[i]!==base[i])inf[j*N+i]++;xb[j]^=1}}
    for(let i=0;i<N*N;i++)inf[i]/=tot;return inf}
  return{cfg,A,nb,params,forward,lossOf,backward,trainStep,evaluate,evaluateFault,influence,setDrop(r,i){dropR=r;dropI=i},h,m,mt,prob,ans,task,
    setSigma(s){sigma=s},get sigma(){return sigma},get step(){return step},_rng:rng};
}
// legjobb pontosság, amit egy ágens egyedül, csak a saját bitjéből elérhet
function soloBest(taskId,N){const f=TASKFN[taskId],tot=1<<N,x=new Uint8Array(N),c=[[0,0],[0,0]];
  for(let v=0;v<tot;v++){for(let i=0;i<N;i++)x[i]=(v>>i)&1;c[x[0]][f(x,N)]++}
  return(Math.max(c[0][0],c[0][1])+Math.max(c[1][0],c[1][1]))/tot}

(function(){
'use strict';
const $=id=>document.getElementById(id);
const hu=(x,d)=>x.toLocaleString('hu-HU',{minimumFractionDigits:d,maximumFractionDigits:d});
const pct=x=>hu(x*100,0)+'%';
const cssv=n=>getComputedStyle(document.documentElement).getPropertyValue(n).trim();
function rgbOf(hex){hex=hex.replace('#','');if(hex.length===3)hex=hex.split('').map(c=>c+c).join('');const v=parseInt(hex,16);return[(v>>16)&255,(v>>8)&255,v&255]}
function readPal(el){const s=getComputedStyle(el),g=n=>rgbOf(s.getPropertyValue(n).trim());return{bg:g('--bg'),bg2:g('--bg-2'),bg3:g('--bg-3'),ink:g('--ink'),ink2:g('--ink-2'),ink3:g('--ink-3'),line:g('--line'),line2:g('--line-2'),gold:g('--gold'),ok:g('--ok'),alert:g('--alert')}}
const css=c=>'rgb('+c.join(',')+')';
let PAL=readPal(document.documentElement);const SC=readPal($('sceneWrap'));
const LABEL={par:['páros','páratlan'],maj:['kisebbség','többség']};
const H=16,C=2,LR=0.01,B=32,SW_STEPS=1500,SW_BITS=[0.25,0.5,0.75,1,1.25,1.5,2,2.5,3,4];
const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
let CFG={N:5,k:'all',task:'par',R:3},bits=2,S={},SW={active:false,queue:[],i:0,cur:null,pts:[],done:false},FAULT=false,FT={active:false,queue:[],i:0,cur:null,pts:[],done:false,round:0};
const FT_BITS=[0.75,1,1.25,1.5,2,3,4],busy=()=>SW.active||FT.active;
function COL(a){return css(a?PAL.gold:PAL.ink)}
const kval=(k,N)=>k==='all'?N-1:2;
const seed=()=>(Math.random()*1e9)|0;
const mixc=(a,b,t)=>'rgb('+Math.round(a[0]+(b[0]-a[0])*t)+','+Math.round(a[1]+(b[1]-a[1])*t)+','+Math.round(a[2]+(b[2]-a[2])*t)+')';
function cellColor(v){return mixc(PAL.bg2,v>=0?PAL.gold:PAL.ink,Math.min(1,Math.abs(v)))}

/* ---------- állapot ---------- */
function muteArg(){return S.mute.some(x=>x)?S.mute:null}
function build(){
  const N=CFG.N;
  S={sw:makeSwarm({N,H,C,R:CFG.R,k:kval(CFG.k,N),sigma:sigmaForBits(bits,C),task:CFG.task,seed:seed()}),
     hist:[],mute:new Uint8Array(N),solo:soloBest(CFG.task,N),running:false,done:false,streak:0,last:null,muteEval:null,inf:null,lastInf:0,ex:null,fault:null};
  S.last=S.sw.evaluate(null,2);S.fault=S.sw.evaluateFault(1);S.hist.push({s:0,g:S.last.grp,i:S.last.ind});
  for(const b of $('topo').children)b.setAttribute('aria-pressed',b.dataset.k===CFG.k);
  $('cTask').value=CFG.task;$('cN').value=N;$('cR').value=CFG.R;
  $('bars').innerHTML='';$('lesInfo').textContent='';$('muteT').textContent='';
  newScene();renderAll();
}
function setRunning(on){S.running=on;if(on)S.done=false;kick();renderStatus()}
function renderStatus(){
  $('run').textContent=S.running?'Szünet':(S.sw.step?'Folytatás':'Indítás');
  const p=$('status');p.className='k-status'+(S.running?' is-run':(S.done?' is-done':''));
  $('statusT').textContent=SW.active?'A küszöbmérés fut':FT.active?'A hibatűrés-mérés fut':(S.running?'Tanul':(S.done?'Megtanulta, megállt':'Áll'));
}

/* ---------- ütemező: élő tanítás és a nagy kísérlet ---------- */
let ticking=false;
function kick(){if(!ticking&&(S.running||busy())){ticking=true;setTimeout(tick,0)}}
function tick(){
  const t0=performance.now();
  if(SW.active)sweepSlice(t0);
  else if(FT.active)ftSlice(t0);
  else if(S.running){
    do{const o=S.sw.trainStep(B,LR,FAULT?0.5:0),st=S.sw.step;
      if(st%100===0)S.fault=S.sw.evaluateFault(1);
      if(st%50===0){S.last=S.sw.evaluate(null,2);S.hist.push({s:st,g:S.last.grp,i:S.last.ind});
        if(muteArg())S.muteEval=S.sw.evaluate(S.mute,2);
        S.streak=S.last.grp>=0.985&&(!FAULT||S.fault>=0.97)?S.streak+1:0;
        if(S.streak>=8){S.done=true;S.running=false}}
    }while(S.running&&performance.now()-t0<9);
    renderStats();
    const now=performance.now();if(now-S.lastInf>900||!S.running){S.lastInf=now;renderInf();renderChart();renderMute();renderFault()}
    if(!S.running)renderStatus();
  }
  if(S.running||busy())setTimeout(tick,0);else ticking=false;
}

/* ---------- jelenet ---------- */
/* ---------- jelenet: forgó, döntött kör, részecskefolyamok, valódi zajtextúrájú köd ---------- */
const GOODC=SC.ok.join(','),BADC=SC.alert.join(','),INKC=SC.ink.join(','),C_BG=css(SC.bg),C_UNLIT=css(SC.bg2),C_RIM=css(SC.line2),C_TEXT=css(SC.ink2),C_DIM=css(SC.ink3),
  L_HI=mixc(SC.gold,SC.ink,0.8),L_MID=css(SC.gold),L_LO=mixc(SC.gold,SC.bg,0.28),L_RIM=mixc(SC.gold,SC.ink,0.45),M_HI=mixc(SC.gold,SC.bg,0.4),M_MID=mixc(SC.gold,SC.bg,0.58),M_LO=mixc(SC.gold,SC.bg,0.74);
function sprite(rgb){const c=document.createElement('canvas');c.width=c.height=64;const x=c.getContext('2d'),g=x.createRadialGradient(32,32,0,32,32,32);
  g.addColorStop(0,'rgba('+INKC+',1)');g.addColorStop(0.16,'rgba('+rgb+',0.95)');g.addColorStop(0.5,'rgba('+rgb+',0.26)');g.addColorStop(1,'rgba('+rgb+',0)');x.fillStyle=g;x.fillRect(0,0,64,64);return c}
const SPR={g:sprite(SC.gold.join(',')),i:sprite(INKC),w:sprite(INKC)};
const FOGTEX=(function(){const n=256,c=document.createElement('canvas');c.width=c.height=n;const x=c.getContext('2d'),im=x.createImageData(n,n),r=mulberry32(11);
  const oct=[3,6,12,24,48],grids=oct.map(f=>{const a=new Float32Array(f*f);for(let i=0;i<a.length;i++)a[i]=r();return a}),sm=t=>t*t*(3-2*t);
  for(let y=0;y<n;y++)for(let xx=0;xx<n;xx++){let v=0,amp=0.5,tot=0;
    for(let o=0;o<oct.length;o++){const f=oct[o],gx=xx/n*f,gy=y/n*f,x0=Math.floor(gx),y0=Math.floor(gy),fx=sm(gx-x0),fy=sm(gy-y0),g=grids[o],
      a=g[(y0%f)*f+x0%f],b=g[(y0%f)*f+(x0+1)%f],c2=g[((y0+1)%f)*f+x0%f],d=g[((y0+1)%f)*f+(x0+1)%f];
      v+=amp*(a+(b-a)*fx+(c2-a)*fy+(a-b-c2+d)*fx*fy);tot+=amp;amp*=0.5}
    v/=tot;const al=Math.max(0,Math.min(1,(v-0.3)/0.42)),k=(y*n+xx)*4;im.data[k]=SC.ink2[0];im.data[k+1]=SC.ink2[1];im.data[k+2]=SC.ink2[2];im.data[k+3]=al*al*255}
  x.putImageData(im,0,0);return c})();
const cv=$('scene'),cx=cv.getContext('2d');let geo={W:0,Hh:0,pos:[],R:1,U:1},fogPat=null,lowq=false,lastT=0,emaDt=16,frames=0,sceneOn=true,sceneLoop=false;
const T_IN=0.7,T_RD=1.3,T_OUT=2.1;
function newScene(){
  const N=CFG.N,R=CFG.R,sw=S.sw,x=new Uint8Array(N);for(let i=0;i<N;i++)x[i]=Math.random()<0.5?1:0;
  let drop=null;if(FAULT&&Math.random()<0.5){drop=[Math.floor(Math.random()*R),Math.floor(Math.random()*N)];sw.setDrop(drop[0],drop[1])}
  sw.forward(x,muteArg(),true);sw.setDrop(-1,-1);
  const msgs=[];for(let r=0;r<R;r++){msgs.push([]);for(let i=0;i<N;i++)msgs[r].push(Array.from(sw.m[r][i]))}
  const ans=Array.from(sw.ans),prob=Array.from(sw.prob);let v=0,live=0;for(let i=0;i<N;i++)if(!S.mute[i]){live++;v+=ans[i]}
  const P=[],per=sw.nb[0].length>2?(N>5?11:15):26;
  for(let r=0;r<R;r++)for(let i=0;i<N;i++){if(S.mute[i]||(drop&&drop[0]===r&&drop[1]===i))continue;const m=msgs[r][i];
    for(const j of sw.nb[i])for(let p=0;p<per;p++)P.push({r,i,j,t0:Math.random()*0.5,side:(Math.random()-0.5)*0.34,lift:0.15+Math.random()*0.5,ph:Math.random()*6.28,
      die:Math.random(),sz:0.65+Math.random()*0.7,sp:m[0]>=0?'g':'i',a:0.3+0.7*Math.abs(m[0]),w:0.6+0.9*Math.abs(m[1])})}
  S.ex={x,y:sw.task(x,N),msgs,ans,prob,P,drop,grp:v*2>live?1:(v*2<live?0:-1),t0:performance.now()};
  renderSig();
}
function layout(){
  const W=cv.clientWidth,Hh=Math.round(Math.min(Math.max(W*0.6,400),640)),dpr=Math.min(2,window.devicePixelRatio||1);
  if(cv.width!==Math.round(W*dpr)||cv.height!==Math.round(Hh*dpr)){cv.style.height=Hh+'px';cv.width=Math.round(W*dpr);cv.height=Math.round(Hh*dpr);fogPat=null}
  cx.setTransform(dpr,0,0,dpr,0,0);
  const R=Math.min(W*0.36,Hh*0.58);geo.W=W;geo.Hh=Hh;geo.R=R;geo.U=Math.min(1.45,Math.max(0.78,R/190));geo.cx=W/2;geo.cy=Hh*0.57;geo.tilt=0.46;
}
function proj(x,z,h){const s=1/(1-z*0.17);return[geo.cx+x*geo.R*s,geo.cy+z*geo.R*geo.tilt*s-(h||0)*geo.R*s,s]}
function fogLayer(alpha,scale,ox,oy){if(alpha<0.004)return;if(!fogPat)fogPat=cx.createPattern(FOGTEX,'repeat');
  const t=256*scale;cx.save();cx.globalAlpha=Math.min(1,alpha);cx.translate(-(((ox%t)+t)%t),-(((oy%t)+t)%t));cx.scale(scale,scale);cx.fillStyle=fogPat;cx.fillRect(0,0,geo.W/scale+512,geo.Hh/scale+512);cx.restore()}
function drawScene(now){
  if(lastT){emaDt=emaDt*0.95+Math.min(100,now-lastT)*0.05;if(++frames>90&&emaDt>30)lowq=true}lastT=now;
  layout();const {W,Hh,R,U}=geo,N=CFG.N,RR=CFG.R,sw=S.sw,sigma=sw.sigma,total=T_IN+T_RD*RR+T_OUT;
  let t=reduce?total-0.01:(now-S.ex.t0)/1000;
  if(t>total&&!reduce){newScene();t=0}
  const ex=S.ex,ft=now/1000,fog=Math.max(0,Math.min(1,1-bits/4.2)),rot=reduce?0.35:ft*0.085,ui=cssv('--font-disp');
  // világkoordináták
  const wx=[],wz=[],sc=[],pos=[];
  for(let i=0;i<N;i++){const a=rot+i*2*Math.PI/N-Math.PI/2;wx.push(Math.cos(a));wz.push(Math.sin(a));const p=proj(wx[i],wz[i],0);pos.push(p);sc.push(p[2])}
  geo.pos=pos;
  cx.globalCompositeOperation='source-over';cx.clearRect(0,0,W,Hh);
  cx.fillStyle=C_BG;cx.fillRect(0,0,W,Hh);
  // talaj: a kör pályája és az égő lámpák fénytócsái
  cx.strokeStyle='rgba('+INKC+',0.07)';cx.lineWidth=1;cx.beginPath();
  for(let k=0;k<=72;k++){const a=k/72*6.2832,p=proj(Math.cos(a),Math.sin(a),0);k?cx.lineTo(p[0],p[1]):cx.moveTo(p[0],p[1])}cx.stroke();
  cx.globalCompositeOperation='lighter';
  for(let i=0;i<N;i++)if(ex.x[i]&&!S.mute[i]){const w=R*1.25*sc[i],h=w*geo.tilt,fl=0.2+0.03*Math.sin(ft*5.3+i*2.1);cx.globalAlpha=fl*(1-0.5*fog);cx.drawImage(SPR.g,pos[i][0]-w/2,pos[i][1]-h/2+6*U,w,h)}
  cx.globalAlpha=1;cx.globalCompositeOperation='source-over';
  // élek
  const ph=(t-T_IN)/T_RD,rr=Math.floor(ph),fr=ph-rr,inRound=t>=T_IN&&rr<RR&&!reduce;
  cx.lineWidth=1;cx.strokeStyle='rgba('+INKC+','+(inRound?0.11:0.07)+')';
  for(let i=0;i<N;i++)for(const j of sw.nb[i])if(j>i){cx.beginPath();cx.moveTo(pos[i][0],pos[i][1]);cx.lineTo(pos[j][0],pos[j][1]);cx.stroke()}
  fogLayer(fog*0.5,Math.max(W,Hh)/150,ft*9,ft*2.2);
  // részecskefolyamok
  const flash=new Float32Array(N);
  if(inRound){cx.globalCompositeOperation='lighter';
    const psurv=1/(1+sigma*sigma),wob=Math.min(sigma,2.6)*0.055;
    for(const p of ex.P){if(p.r!==rr)continue;const u=(fr-p.t0)/0.48;if(u<0||u>1)continue;
      let al=p.a,ud=2;if(p.die>psurv){ud=0.2+(p.die-psurv)/(1-psurv+1e-9)*0.65;if(u>ud+0.14)continue}
      const dx=wx[p.j]-wx[p.i],dz=wz[p.j]-wz[p.i],len=Math.sqrt(dx*dx+dz*dz)||1,nx=-dz/len,nz=dx/len;
      for(let k=0;k<(lowq?2:3);k++){const uu=u-k*0.04;if(uu<0)break;const e=uu*0.72+uu*uu*(3-2*uu)*0.28,bow=4*uu*(1-uu);
        let spread=0;if(uu>ud)spread=(uu-ud)*3.2;
        const X=wx[p.i]+dx*e+nx*p.side*bow*len+wob*Math.sin(p.ph+uu*11+ft*2.4)+nx*spread*Math.sin(p.ph*3),
              Z=wz[p.i]+dz*e+nz*p.side*bow*len+wob*Math.cos(p.ph*1.7+uu*9+ft*2)+nz*spread*Math.cos(p.ph*2),
              q=proj(X,Z,p.lift*bow*0.32),size=(9+9*p.w)*p.sz*U*q[2]*(1-k*0.22);
        let a=al*(1-k*0.36);if(uu>ud)a*=Math.max(0,1-(uu-ud)/0.14);
        if(a<0.02)continue;cx.globalAlpha=a;cx.drawImage(SPR[p.sp],q[0]-size/2,q[1]-size/2,size,size)}
      if(u>0.9&&ud>1)flash[p.j]+=p.a*0.09}
    cx.globalAlpha=1;cx.globalCompositeOperation='source-over'}
  // őrök hátulról előre, közéjük ködréteg
  const order=Array.from({length:N},(_,i)=>i).sort((a,b)=>wz[a]-wz[b]),tAns=T_IN+T_RD*RR,showAns=t>=tAns,tp=t-tAns,lab=LABEL[CFG.task];
  let fogMid=false;cx.textAlign='center';cx.textBaseline='middle';
  for(const i of order){
    if(!fogMid&&wz[i]>0){fogMid=true;fogLayer(fog*0.34,Math.max(W,Hh)/105,-ft*6+90,ft*1.4+40)}
    const px=pos[i][0],py=pos[i][1],s=sc[i],on=ex.x[i],mu=S.mute[i],rn=17*U*s,ok=ex.ans[i]===ex.y,col=ok?GOODC:BADC,dim=1-0.45*fog*(1-(wz[i]+1)/2);
    cx.globalAlpha=dim;
    if(on&&!mu){cx.globalCompositeOperation='lighter';const g=(150+10*Math.sin(ft*6.1+i*1.9))*U*s;
      cx.globalAlpha=0.85*dim;cx.drawImage(SPR.g,px-g/2,py-g/2,g,g);
      cx.globalAlpha=0.5*dim;cx.drawImage(SPR.g,px-g*1.25,py-2.5*U,g*2.5,5*U);
      cx.globalCompositeOperation='source-over';cx.globalAlpha=dim}
    if(flash[i]>0){cx.globalCompositeOperation='lighter';cx.globalAlpha=Math.min(0.75,flash[i]);const g=74*U*s;cx.drawImage(SPR.w,px-g/2,py-g/2,g,g);cx.globalCompositeOperation='source-over';cx.globalAlpha=dim}
    cx.beginPath();cx.arc(px,py,rn,0,7);
    if(on){const g=cx.createRadialGradient(px-rn*0.3,py-rn*0.35,1,px,py,rn);g.addColorStop(0,mu?M_HI:L_HI);g.addColorStop(0.55,mu?M_MID:L_MID);g.addColorStop(1,mu?M_LO:L_LO);cx.fillStyle=g}else cx.fillStyle=C_UNLIT;
    cx.fill();cx.lineWidth=1.5;cx.setLineDash(mu?[3,3]:[]);cx.strokeStyle=mu?C_RIM:(on?L_RIM:C_RIM);cx.stroke();cx.setLineDash([]);
    cx.font='500 '+Math.round(13*U*s)+'px '+ui;cx.fillStyle=on?C_BG:C_TEXT;cx.fillText(i+1,px,py+0.5);
    if(mu){cx.font=Math.round(12.5*U)+'px '+ui;cx.fillStyle=C_DIM;cx.fillText('elnémítva',px,py+rn+15*U)}
    else if(ex.drop&&inRound&&ex.drop[0]===rr&&ex.drop[1]===i){cx.font=Math.round(12.5*U)+'px '+ui;cx.fillStyle=C_DIM;cx.fillText('most hallgat',px,py+rn+15*U)}
    else if(showAns){const conf=Math.max(ex.prob[i],1-ex.prob[i]),grow=reduce?1:Math.min(1,tp/0.45),e=grow*grow*(3-2*grow);
      cx.strokeStyle='rgba('+col+',0.28)';cx.lineWidth=2.5*U;cx.beginPath();cx.arc(px,py,rn+6*U,0,7);cx.stroke();
      cx.strokeStyle='rgb('+col+')';cx.lineCap='round';cx.beginPath();cx.arc(px,py,rn+6*U,-Math.PI/2,-Math.PI/2+6.2832*conf*e);cx.stroke();cx.lineCap='butt';
      cx.font='500 '+Math.round(13*U)+'px '+ui;cx.fillStyle='rgb('+col+')';cx.fillText(lab[ex.ans[i]],px,py+rn+19*U)}
    cx.globalAlpha=1}
  if(!fogMid)fogLayer(fog*0.34,Math.max(W,Hh)/105,-ft*6+90,ft*1.4+40);
  // a közös válasz pillanata: fényhullám a talajon
  if(showAns&&!reduce&&tp<1.1){const ok=ex.grp===ex.y,col=ok?GOODC:BADC,k=tp/1.1;cx.globalCompositeOperation='lighter';
    for(let w=0;w<2;w++){const kk=k-w*0.16;if(kk<=0)continue;cx.strokeStyle='rgba('+col+','+(0.55*(1-kk)).toFixed(3)+')';cx.lineWidth=(3-w)*U;cx.beginPath();
      for(let q=0;q<=72;q++){const a=q/72*6.2832,p=proj(Math.cos(a)*kk*1.5,Math.sin(a)*kk*1.5,0);q?cx.lineTo(p[0],p[1]):cx.moveTo(p[0],p[1])}cx.stroke()}
    cx.globalCompositeOperation='source-over'}
  if(!lowq)fogLayer(fog*0.16,Math.max(W,Hh)/70,ft*14,-ft*3);
  // felirat fent
  const ty=Math.max(26,Hh*0.07);
  if(showAns){const ok=ex.grp===ex.y;
    cx.font=Math.round(13*Math.min(U,1.15))+'px '+ui;cx.fillStyle=C_TEXT;cx.fillText('a csoport válasza',W/2,ty);
    cx.font='560 '+Math.round(Math.min(38,24+W*0.012))+'px '+ui;cx.fillStyle='rgb('+(ok?GOODC:BADC)+')';cx.fillText(ex.grp<0?'döntetlen':lab[ex.grp],W/2,ty+30);
    cx.font=Math.round(13*Math.min(U,1.15))+'px '+ui;cx.fillStyle=C_TEXT;cx.fillText(ok?'helyes':'hibás, a helyes válasz: '+lab[ex.y],W/2,ty+58);
  }else{cx.font=Math.round(13*Math.min(U,1.15))+'px '+ui;cx.fillStyle=C_TEXT;cx.fillText(t<T_IN?'új eset':(Math.min(rr+1,RR))+'. üzenetkör a '+RR+'-ból',W/2,ty)}
  if(!reduce){if(sceneOn)requestAnimationFrame(drawScene);else sceneLoop=false}
}
cv.addEventListener('click',e=>{const r=cv.getBoundingClientRect(),mx=e.clientX-r.left,my=e.clientY-r.top;let best=-1,bd=1e9;
  for(let i=0;i<CFG.N;i++){const dx=geo.pos[i][0]-mx,dy=geo.pos[i][1]-my,d=dx*dx+dy*dy;if(d<bd){bd=d;best=i}}
  if(best>=0&&bd<Math.pow(34*geo.U,2))toggleMute(best)});
function toggleMute(i){
  const live=CFG.N-S.mute.reduce((a,b)=>a+b,0);if(!S.mute[i]&&live<=2)return;
  S.mute[i]=S.mute[i]?0:1;S.muteEval=muteArg()?S.sw.evaluate(S.mute,3):null;newScene();renderMute();if(reduce)drawScene(performance.now())}

/* ---------- panelek ---------- */
function renderSig(){
  const N=CFG.N,R=CFG.R,ex=S.ex;let h='';const el=$('sig');
  el.style.gridTemplateColumns='minmax(110px,auto) '+Array.from({length:R},()=>'repeat('+C+',minmax(22px,34px))').join(' 10px ');
  h+='<span></span>';for(let r=0;r<R;r++){h+='<span style="grid-column:span '+C+'">'+(r+1)+'. kör</span>';if(r<R-1)h+='<span class="k-gap"></span>'}
  for(let i=0;i<N;i++){h+='<span>'+(i+1)+'. őr'+(ex.x[i]?' · ég':' · nem ég')+'</span>';
    for(let r=0;r<R;r++){for(let c=0;c<C;c++)h+='<span class="k-c" style="background:'+((S.mute[i]||(ex.drop&&ex.drop[0]===r&&ex.drop[1]===i))?'transparent':cellColor(ex.msgs[r][i][c]))+'"></span>';if(r<R-1)h+='<span class="k-gap"></span>'}}
  el.innerHTML=h;
}
function renderInf(){
  const N=CFG.N,inf=S.sw.influence(),cvs=$('inf'),lab=26,avail=Math.min(cvs.parentElement.clientWidth-34,330),cell=Math.floor((avail-lab)/N),W=lab+cell*N,dpr=window.devicePixelRatio||1;
  cvs.style.width=W+'px';cvs.style.height=W+'px';cvs.width=W*dpr;cvs.height=W*dpr;const x=cvs.getContext('2d');x.setTransform(dpr,0,0,dpr,0,0);x.clearRect(0,0,W,W);
  x.textAlign='center';x.textBaseline='middle';let off=0;
  for(let j=0;j<N;j++){x.font='600 13px '+cssv('--font-disp');x.fillStyle=css(PAL.ink2);x.fillText(j+1,lab+j*cell+cell/2,lab/2);x.fillText(j+1,lab/2,lab+j*cell+cell/2);
    for(let i=0;i<N;i++){const v=inf[j*N+i];if(i!==j)off+=v;x.fillStyle=mixc(PAL.bg2,PAL.gold,v);x.beginPath();x.roundRect?x.roundRect(lab+i*cell,lab+j*cell,cell-3,cell-3,5):x.rect(lab+i*cell,lab+j*cell,cell-3,cell-3);x.fill();
      if(cell>=34){x.font='12px '+cssv('--font-disp');x.fillStyle=v>0.55?css(PAL.bg):css(PAL.ink2);x.fillText(Math.round(v*100),lab+i*cell+cell/2-1,lab+j*cell+cell/2)}}}
  $('tInf').textContent=pct(off/(N*(N-1)));
}
function renderMute(){
  const el=$('muteT'),m=[];for(let i=0;i<CFG.N;i++)if(S.mute[i])m.push(i+1);
  if(!m.length||!S.muteEval){el.textContent='';return}
  el.innerHTML='Elnémítva: '+m.join('., ')+'. őr. A többiek szavazata: <b>'+pct(S.muteEval.grp)+'</b>';
}
function renderFault(){$('tFault').textContent=S.fault===null?'–':pct(S.fault)}
function startFt(){
  S.running=false;const q=[];for(const b of FT_BITS){q.push({bits:b,d:0});q.push({bits:b,d:0.5})}
  FT.queue=q;FT.i=0;FT.cur=null;FT.active=true;FT.done=false;FT.cfg={N:CFG.N,task:CFG.task,R:CFG.R,k:CFG.k};FT.round++;
  $('ftVerdict').hidden=true;renderStatus();renderFt();kick();
}
function ftSlice(t0){
  const c=FT.cfg;
  do{
    if(!FT.cur){const j=FT.queue[FT.i];FT.cur={sw:makeSwarm({N:c.N,H,C,R:c.R,k:kval(c.k,c.N),sigma:sigmaForBits(j.bits,C),task:c.task,seed:seed()}),n:0}}
    FT.cur.sw.trainStep(B,LR,FT.queue[FT.i].d);FT.cur.n++;
    if(FT.cur.n>=SW_STEPS){const j=FT.queue[FT.i],sw=FT.cur.sw;FT.pts.push({bits:j.bits,d:j.d,clean:sw.evaluate(null,4).grp,fault:sw.evaluateFault(2)});FT.cur=null;FT.i++;
      if(FT.i>=FT.queue.length){FT.active=false;FT.done=true;break}}
  }while(performance.now()-t0<16);
  renderFt();if(!FT.active)renderStatus();
}
function ftMeans(d,key){const m=new Map();for(const p of FT.pts)if(p.d===d){const a=m.get(p.bits)||[0,0];a[0]+=p[key];a[1]++;m.set(p.bits,a)}
  return Array.from(m.entries()).sort((a,b)=>a[0]-b[0]).map(e=>[e[0],e[1][0]/e[1][1]])}
function renderFt(){
  const solo=soloBest((FT.cfg||CFG).task,(FT.cfg||CFG).N);
  const f=frame($('chFt'),{x0:0.5,x1:4.15,y0:0.4,y1:1,yt:[0.5,0.75,1],xt:[1,2,3,4],xlabel:'bit üzenetenként (jobbra kevesebb a zaj)',base:solo});if(!f)return;
  const x=f.x,bg=cssv('--bg');
  for(const d of [0,0.5])for(const key of ['clean','fault']){const col=COL(d>0),mm=ftMeans(d,key);
    if(mm.length>1){x.strokeStyle=col;x.lineWidth=2;x.setLineDash(key==='fault'?[5,4]:[]);x.globalAlpha=0.7;x.beginPath();mm.forEach((p,i)=>i?x.lineTo(f.X(p[0]),f.Y(p[1])):x.moveTo(f.X(p[0]),f.Y(p[1])));x.stroke();x.setLineDash([]);x.globalAlpha=1}
    for(const p of mm){x.beginPath();x.arc(f.X(p[0]),f.Y(p[1]),4.5,0,7);if(key==='fault'){x.fillStyle=bg;x.fill();x.strokeStyle=col;x.lineWidth=2;x.stroke()}else{x.fillStyle=col;x.fill()}}}
  const info=$('ftInfo'),btn=$('ft');
  if(FT.active){info.textContent=(FT.i+1)+'. csapat tanul a '+FT.queue.length+'-ből ('+Math.round(100*(FT.cur?FT.cur.n:0)/SW_STEPS)+'%)';btn.disabled=true;btn.textContent='Fut…'}
  else{btn.disabled=false;btn.textContent=FT.pts.length?'Még egy sorozat':'Mérés indítása';info.textContent=FT.pts.length?FT.pts.length+' csapat eredménye':'Körülbelül egy perc, telefonon több.'}
  if(FT.done&&FT.pts.length){const v=$('ftVerdict'),ln=[],get=(d,key)=>new Map(ftMeans(d,key)),c0=get(0,'clean'),c1=get(0.5,'clean'),f0=get(0,'fault'),f1=get(0.5,'fault'),hi=FT_BITS[FT_BITS.length-1];
    let name='Kevés zajnál ('+hu(hi,0)+' bit), ha egy őr egy körre elhallgat';
    ln.push('<p><b>'+name+':</b> '+'a szokásosan tanított csapat '+pct(f0.get(hi))+', a kieséssel tanított '+pct(f1.get(hi))+' arányban találja el a választ.</p>');
    let gb=-1,gap=0;for(const b of FT_BITS){const g=c0.get(b)-c1.get(b);if(g>gap){gap=g;gb=b}}
    name='A hibatűrés ára';
    ln.push('<p><b>'+name+':</b> '+(gap>=0.05?'kiesés nélkül mérve a legnagyobb különbség '+hu(gb,2)+' bitnél van, ott a szokásos csapat '+pct(c0.get(gb))+', a kieséssel tanított '+pct(c1.get(gb))+'.':'ebben a mérésben a kieséssel tanított csapat kiesés nélkül mérve sehol sem volt 5 százalékpontnál rosszabb.')+'</p>');
    ln.push('<p class="k-hint">'+FT.round+' sorozat átlaga, csapatonként '+hu(SW_STEPS,0)+' tanulólépés. Kevés sorozatnál a különbségek egy része véletlen.</p>');
    v.innerHTML=ln.join('');v.hidden=false}
}
function lesion(){
  const N=CFG.N,rows=[],base=S.sw.evaluate(null,3).grp;
  for(let i=0;i<N;i++){const mu=new Uint8Array(N);mu[i]=1;rows.push(S.sw.evaluate(mu,3).grp)}
  $('bars').innerHTML=rows.map((v,i)=>'<div class="k-bar"><span>'+(i+1)+'. őr nélkül</span><span class="k-tr"><i style="width:'+(v*100).toFixed(1)+'%"></i></span><span class="k-n">'+pct(v)+'</span></div>').join('');
  $('lesInfo').textContent='Mindenki üzen: '+pct(base)+' · '+hu(S.sw.step,0)+'. lépésnél';
}
function niceStep(r){const p=Math.pow(10,Math.floor(Math.log10(r))),f=r/p;return(f<1.5?1:f<3.5?2:f<7.5?5:10)*p}
function frame(cvs,opt){
  const dpr=window.devicePixelRatio||1,W=cvs.clientWidth,Hh=cvs.clientHeight;if(!W)return null;
  cvs.width=W*dpr;cvs.height=Hh*dpr;const x=cvs.getContext('2d');x.setTransform(dpr,0,0,dpr,0,0);x.clearRect(0,0,W,Hh);
  const ml=44,mr=12,mt=10,mb=opt.xlabel?40:24,pw=W-ml-mr,ph=Hh-mt-mb;
  const X=v=>ml+pw*(v-opt.x0)/(opt.x1-opt.x0),Y=v=>mt+ph*(1-(Math.min(opt.y1,Math.max(opt.y0,v))-opt.y0)/(opt.y1-opt.y0));
  x.font='11px '+cssv('--font-disp');x.fillStyle=css(PAL.ink2);x.strokeStyle='rgba('+PAL.ink2.join(',')+',0.18)';x.lineWidth=1;x.textAlign='right';x.textBaseline='middle';
  for(const v of opt.yt){const yy=Math.round(Y(v))+0.5;x.beginPath();x.moveTo(ml,yy);x.lineTo(W-mr,yy);x.stroke();x.fillText(pct(v),ml-6,yy)}
  x.textAlign='center';x.textBaseline='top';for(const v of opt.xt)x.fillText(hu(v,opt.xd||0),X(v),Hh-mb+7);
  if(opt.xlabel){x.fillText(opt.xlabel,ml+pw/2,Hh-16)}
  if(opt.base!==undefined){x.setLineDash([5,4]);x.strokeStyle=css(PAL.ink3);x.beginPath();x.moveTo(ml,Y(opt.base));x.lineTo(W-mr,Y(opt.base));x.stroke();x.setLineDash([])}
  return{x,X,Y,mt,ph};
}
function line(f,pts,color,w){if(!pts.length)return;const x=f.x;x.strokeStyle=color;x.lineWidth=w||2;x.lineJoin='round';x.beginPath();
  const st=Math.max(1,Math.floor(pts.length/500));for(let i=0;i<pts.length;i+=st){const p=pts[i];i?x.lineTo(f.X(p[0]),f.Y(p[1])):x.moveTo(f.X(p[0]),f.Y(p[1]))}
  const l=pts[pts.length-1];x.lineTo(f.X(l[0]),f.Y(l[1]));x.stroke();x.fillStyle=color;x.beginPath();x.arc(f.X(l[0]),f.Y(l[1]),3.5,0,7);x.fill()}
function renderChart(){
  const h=S.hist,xmax=Math.max(200,h[h.length-1].s),st=niceStep(xmax/4),xt=[];for(let v=0;v<=xmax+1e-9;v+=st)xt.push(v);
  const f=frame($('chAcc'),{x0:0,x1:xmax,y0:0.4,y1:1,yt:[0.5,0.75,1],xt,base:S.solo});if(!f)return;
  line(f,h.map(p=>[p.s,p.i]),css(PAL.ink));line(f,h.map(p=>[p.s,p.g]),css(PAL.gold),2.5);
}
function renderStats(){
  $('tGrp').textContent=pct(S.last.grp);$('tInd').textContent=pct(S.last.ind);$('tSolo').textContent=pct(S.solo);$('tStep').textContent=hu(S.sw.step,0);
}
function renderFog(){$('bitsT').textContent=hu(bits,2)+' bit'}
function renderAll(){renderStats();renderStatus();renderFog();renderInf();renderChart();renderMute();renderFault();renderSweep();renderFt()}

/* ---------- a nagy kísérlet ---------- */
function startSweep(){
  if(busy())return;S.running=false;const q=[];for(const b of SW_BITS){q.push({k:'all',bits:b});q.push({k:'ring',bits:b})}
  SW.queue=q;SW.i=0;SW.cur=null;SW.active=true;SW.done=false;SW.cfg={N:CFG.N,task:CFG.task,R:CFG.R};SW.round=(SW.round||0)+1;
  $('verdict').hidden=true;renderStatus();renderSweep();kick();
}
function sweepSlice(t0){
  const c=SW.cfg;
  do{
    if(!SW.cur){const j=SW.queue[SW.i];SW.cur={sw:makeSwarm({N:c.N,H,C,R:c.R,k:kval(j.k,c.N),sigma:sigmaForBits(j.bits,C),task:c.task,seed:seed()}),n:0}}
    SW.cur.sw.trainStep(B,LR);SW.cur.n++;
    if(SW.cur.n>=SW_STEPS){const j=SW.queue[SW.i];SW.pts.push({k:j.k,bits:j.bits,acc:SW.cur.sw.evaluate(null,4).grp});SW.cur=null;SW.i++;
      if(SW.i>=SW.queue.length){SW.active=false;SW.done=true;break}}
  }while(performance.now()-t0<16);
  renderSweep();if(!busy())renderStatus();
}
function means(k){const m=new Map();for(const p of SW.pts)if(p.k===k){const a=m.get(p.bits)||[0,0];a[0]+=p.acc;a[1]++;m.set(p.bits,a)}
  return Array.from(m.entries()).sort((a,b)=>a[0]-b[0]).map(e=>[e[0],e[1][0]/e[1][1]])}
function jump(mm){let bi=-1,bj=0;for(let i=1;i<mm.length;i++){const d=mm[i][1]-mm[i-1][1];if(d>bj){bj=d;bi=i}}return bi>0&&mm[mm.length-1][1]>=0.9?bi:-1}
function renderSweep(){
  const solo=soloBest((SW.cfg||CFG).task,(SW.cfg||CFG).N);
  const f=frame($('chSweep'),{x0:0,x1:4.15,y0:0.4,y1:1,yt:[0.5,0.75,1],xt:[0,1,2,3,4],xlabel:'bit üzenetenként (jobbra kevesebb a zaj)',base:solo});if(!f)return;
  for(const k of ['ring','all']){const col=css(k==='all'?PAL.gold:PAL.ink),mm=means(k),x=f.x,bi=SW.active?-1:jump(mm);
    if(bi>0){x.fillStyle=col;x.globalAlpha=0.12;x.fillRect(f.X(mm[bi-1][0]),f.mt,f.X(mm[bi][0])-f.X(mm[bi-1][0]),f.ph);x.globalAlpha=1}
    if(mm.length>1){x.strokeStyle=col;x.globalAlpha=0.55;x.lineWidth=2;x.beginPath();mm.forEach((p,i)=>i?x.lineTo(f.X(p[0]),f.Y(p[1])):x.moveTo(f.X(p[0]),f.Y(p[1])));x.stroke();x.globalAlpha=1}
    x.fillStyle=col;for(const p of SW.pts)if(p.k===k){x.beginPath();x.beginPath();x.arc(f.X(p.bits),f.Y(p.acc),4.5,0,7);x.fill()}}
  const info=$('swInfo'),btn=$('sweep');
  if(SW.active){info.textContent=(SW.i+1)+'. csapat tanul a '+SW.queue.length+'-ból ('+Math.round(100*(SW.cur?SW.cur.n:0)/SW_STEPS)+'%)';btn.disabled=true;btn.textContent='Fut…'}
  else{btn.disabled=false;btn.textContent=SW.pts.length?'Még egy sorozat':'Mérés indítása';info.textContent=SW.pts.length?SW.pts.length+' csapat eredménye':'Körülbelül egy perc, telefonon több.'}
  if(SW.done&&SW.pts.length){const v=$('verdict'),ln=[];
    for(const k of ['all','ring']){const mm=means(k),name=k==='all'?'Mindenki mindenkinek üzen':'Csak a két szomszédnak',bi=jump(mm),top=1;
      ln.push('<p><b>'+name+':</b> '+(bi>0&&top>=0.9?'a legnagyobb ugrás '+hu(mm[bi-1][0],2)+' és '+hu(mm[bi][0],2)+' bit között történt, '+pct(mm[bi-1][1])+'-ról '+pct(mm[bi][1])+'-ra.':'ebben a tartományban a csoport nem tanulta meg a feladatot.')+'</p>')}
    ln.push('<p class="k-hint">'+SW.round+' sorozat átlaga, csapatonként '+hu(SW_STEPS,0)+' tanulólépés. Több sorozattal megbízhatóbb.</p>');
    v.innerHTML=ln.join('');v.hidden=false}
}

/* ---------- események ---------- */
$('run').addEventListener('click',()=>{if(busy())return;setRunning(!S.running)});
$('reset').addEventListener('click',()=>{const was=S.running;build();if(was&&!busy())setRunning(true)});
$('topo').addEventListener('click',e=>{const b=e.target.closest('button');if(!b||b.dataset.k===CFG.k)return;CFG.k=b.dataset.k;build();if(!busy())setRunning(true)});
$('apply').addEventListener('click',()=>{CFG.task=$('cTask').value;CFG.N=+$('cN').value;CFG.R=+$('cR').value;build();if(!busy())setRunning(true)});
$('fog').addEventListener('input',e=>{bits=+e.target.value;S.sw.setSigma(sigmaForBits(bits,C));renderFog();S.streak=0;
  if(!S.running&&!busy()&&S.sw.step>0)setRunning(true)});
$('next').addEventListener('click',()=>{newScene();if(reduce)drawScene(performance.now())});
$('lesion').addEventListener('click',()=>{$('lesInfo').textContent='Mérek…';setTimeout(lesion,30)});
$('sweep').addEventListener('click',startSweep);
$('ft').addEventListener('click',()=>{if(!busy())startFt()});
$('faultTrain').addEventListener('change',e=>{FAULT=e.target.checked;S.streak=0;S.done=false;newScene();if(reduce)drawScene(performance.now());if(!S.running&&!busy()&&S.sw.step>0)setRunning(true);renderStatus()});
window.addEventListener('resize',()=>{renderInf();renderChart();renderSweep();renderFt();if(reduce)drawScene(performance.now())});
if(document.fonts&&document.fonts.ready)document.fonts.ready.then(()=>{renderInf();renderChart();renderSweep();renderFt()});

function startScene(){if(reduce){drawScene(performance.now());return}if(!sceneLoop&&sceneOn){sceneLoop=true;lastT=0;requestAnimationFrame(drawScene)}}
function seen(v){sceneOn=v&&!document.hidden;if(sceneOn)startScene()}
let inView=true;
if('IntersectionObserver' in window)new IntersectionObserver(es=>{inView=es[0].isIntersecting;seen(inView)}).observe(cv);
document.addEventListener('visibilitychange',()=>seen(inView));
new MutationObserver(()=>{PAL=readPal(document.documentElement);renderInf();renderChart();renderSweep();renderFt();renderSig()}).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
build();
startScene();
setRunning(true);
})();

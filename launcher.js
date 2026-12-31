const id='deni-isekai-st-host';
let app, menu, retry, pending, disabled=false, attempt=0, generation=0, opening=false,lastFailure="";
const context=()=>globalThis.SillyTavern?.getContext?.();
function status(msg){
 if(menu)menu.textContent=msg||'✦ '+label;
}
function report(code){
 const text='ISEKAI 1.0.4 · '+code;
 status(text);
 globalThis.toastr?.error?.(text);
}
function reason(e){
 if(e?.name==='QuotaExceededError'||/quota/i.test(String(e)))return 'STORAGE FULL';
 if(e?.name==='SecurityError'||/localStorage/i.test(String(e)))return 'STORAGE BLOCKED';
 return 'START '+(e?.name||'Error');
}
function raiseLayer(host){
 if(!host?.isConnected || !host.showPopover)return;
 try{
  host.popover='manual';
  if(!host.matches(':popover-open'))host.showPopover();
 }catch{host.removeAttribute('popover')}
}
function reachable(host,selector){
 const el=host.shadowRoot.querySelector(selector);
 if(!el||el.hidden||!el.getClientRects().length)return false;
 const box=el.getBoundingClientRect();
 const x=box.left+box.width/2,y=box.top+box.height/2;
 const vv=window.visualViewport;
 if(vv&&(x<vv.offsetLeft||x>vv.offsetLeft+vv.width||y<vv.offsetTop||y>vv.offsetTop+vv.height))return false;
 const hit=document.elementFromPoint(x,y);
 return hit===host&&getComputedStyle(host).visibility==='visible'&&Number(getComputedStyle(host).opacity)>0;
}
function ensureVisible(host,selector){
 if(!host?.isConnected||reachable(host,selector))return true;
 raiseLayer(host);
 if(reachable(host,selector))return true;
 const el=host.shadowRoot.querySelector(selector);
 if(!el||el.hidden)return false;
 const vv=window.visualViewport;
 const w=vv?.width||innerWidth,h=vv?.height||innerHeight;
 const panel=selector==='.panel';
 const width=panel?Math.min(430,w-20):58;
 const height=panel?h-32:58;
 const left=(vv?.offsetLeft||0)+(panel?(w-width)/2:w-width-12);
 const top=(vv?.offsetTop||0)+(panel?16:Math.max(8,h-164));
 for(const [k,v] of Object.entries({left:left+'px',top:top+'px',bottom:'auto',right:'auto',...(panel?{width:width+'px','max-height':height+'px',height:height+'px'}:{})}))el.style.setProperty(k,v,'important');
 return reachable(host,selector);
}
async function launch(){
 if(opening||disabled)return;
 opening=true;
 status(ru?'✦ Открываю ISEKAI…':'✦ Opening ISEKAI…');
 try{
  attempt=0;
  await start();
  if(disabled)return;
  if(!app)return report(lastFailure||'START');
  const host=app.host;
  raiseLayer(host);
  const result=await app.core.open();
  if(result)return report(result);
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  if(disabled||app?.host!==host)return;
  if(!ensureVisible(host,'.panel'))return report('PANEL HIDDEN');
  status();
 }catch(e){console.error('ISEKAI open',e);report(reason(e))}
 finally{opening=false}
}
const ru=(navigator.language||'').startsWith('ru');
const label=ru?'Открыть ISEKAI SYSTEM':'Open ISEKAI SYSTEM';
const noop=async()=>{};
globalThis.deniIsekaiIntercept=noop;

function installMenu(){
 const area=document.getElementById('extensions_settings')||document.getElementById('extensions_settings2');
 if(!area||menu?.isConnected)return;
 menu=area.querySelector('[data-deni-open]')||document.createElement('button');
 menu.dataset.deniOpen='1';
 menu.type='button';
 menu.className='menu_button';
 menu.style.cssText='width:fit-content;max-width:100%;padding:8px 12px';
 menu.textContent='✦ '+label;

 if(!menu.isConnected)area.prepend(menu);
}

function release(){
 const old=app;
 app=null;
 globalThis.deniIsekaiIntercept=noop;
 if(!old)return;
 for(const fn of [()=>old.core?.dispose?.(),()=>old.bridge.dispose(),()=>old.lifecycle.dispose(),()=>old.host.remove()]){
  try{fn()}catch(e){console.warn('ISEKAI cleanup',e)}
 }
}

async function mount(token){
 const c=context();
 if(!c?.eventSource?.on||!c.extensionSettings)throw Error('SillyTavern context is not ready');
 if(disabled||token!==generation||document.getElementById(id))return;
 const storage=createScopedStorage(context(),globalThis.localStorage);
 const bridge=makeBridge(context,storage), lifecycle=createLifecycle();
 const host=document.createElement('deni-isk-layer');
 host.id=id;
 host.style.cssText='all:initial;position:fixed!important;inset:0!important;margin:0!important;padding:0!important;border:none!important;background:transparent!important;opacity:1!important;visibility:visible!important;transform:none!important;overflow:visible!important;pointer-events:none!important;z-index:2147483647!important;display:block!important;';
 const shadow=host.attachShadow({mode:'open'});
 const sheet=document.createElement('style');
 sheet.textContent=styles;
 shadow.append(sheet);
 document.body.appendChild(host);
 app={host,bridge,lifecycle};
 try{
  bridge.install();
  app.core=mountCore(bridge.tavo,storage,shadow,lifecycle,launch);
  if(!shadow.querySelector('.orb'))throw Error('ISEKAI launcher unavailable');
  const css=document.createElement('style');
  css.textContent=`
     :host::backdrop {background:transparent!important;pointer-events:none!important;}
     :host {color-scheme:dark; pointer-events:none;}
     #isk-root .orb, #isk-root .panel {pointer-events:auto!important;}
     #isk-root [hidden] {display:none!important;}
     #isk-root input, #isk-root textarea, #isk-root select {color-scheme:dark;}
     @media(max-width:600px) {
       #isk-root .orb {bottom:max(90px,calc(env(safe-area-inset-bottom) + 56px));}
     }`;
  shadow.append(css);
  const check=()=>requestAnimationFrame(()=>{
   if(app?.host!==host||document.hidden)return;
   const panel=shadow.querySelector('.panel');
   ensureVisible(host,panel.hidden?'.orb':'.panel');
  });
  check();
  lifecycle.listen(window,'resize',check);
  if(window.visualViewport)lifecycle.listen(window.visualViewport,'resize',check);
  globalThis.deniIsekaiIntercept=(...args)=>bridge.intercept(...args);
  attempt=0;
  if(menu)menu.textContent='✦ '+label;
 }catch(e){release();throw e}
}

function start(){
 if(disabled)return;
 installMenu();
 if(app?.host.isConnected)return;
 if(pending)return pending;
 if(app)release();
 clearTimeout(retry);
 const token=generation;
 pending=mount(token).catch(error=>{
  if(disabled||token!==generation)return;
  lastFailure=error.message==='SillyTavern context is not ready'?'CONTEXT':reason(error);
  if(++attempt<=8){
   retry=setTimeout(start,Math.min(4000,250*2**attempt));
   return;
  }
  console.error('ISEKAI SYSTEM 1.0.4',error);
  status('ISEKAI 1.0.4 · '+lastFailure);
  globalThis.toastr?.error?.(ru?'ISEKAI SYSTEM не запустилась. Повтори запуск в настройках расширений.':'ISEKAI SYSTEM failed to start. Retry in Extensions.');
 }).finally(()=>{pending=null});
 return pending;
}
function restore(){
 if(disabled)return;
 attempt=0;
 start();
}
function hide(e){
 if(!e.persisted)stop();
}
function fromSettings(event){
 const target=event.target?.closest?.('button[data-deni-open]');
 if(!target||disabled)return;
 event.preventDefault();
 menu=target;
 launch();
}
document.addEventListener('click',fromSettings,true);
function stop(){
 document.removeEventListener('click',fromSettings,true);
 disabled=true;
 generation++;
 clearTimeout(retry);
 document.removeEventListener('DOMContentLoaded',start);
 window.removeEventListener('pageshow',restore);
 window.removeEventListener('pagehide',hide);
 observer.disconnect();
 menu?.remove();
 release();
}
const observer=new MutationObserver(()=>{
 if(disabled)return;
 if(!menu?.isConnected)installMenu();
 if(app&&!app.host.isConnected)start();
});
observer.observe(document.documentElement,{childList:true,subtree:true});
window.addEventListener('pageshow',restore);
window.addEventListener('pagehide',hide);
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});
else start();
export function onDisable(){stop()}
export function onDelete(){stop()}

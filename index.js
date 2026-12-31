const id='deni-isekai-st-host';
let app, menu, retry, pending, disabled=false, attempt=0, generation=0, imports=0;
const context=()=>globalThis.SillyTavern?.getContext?.();
const ru=(navigator.language||'').startsWith('ru');
const label=ru?'Открыть ISEKAI SYSTEM':'Open ISEKAI SYSTEM';
const noop=async()=>{};
globalThis.deniIsekaiIntercept=noop;

function installMenu(){
 const area=document.getElementById('extensions_settings')||document.getElementById('extensions_settings2');
 if(!area||menu?.isConnected)return;
 menu=document.createElement('button');
 menu.type='button';
 menu.className='menu_button';
 menu.style.cssText='width:fit-content;max-width:100%;padding:8px 12px';
 menu.textContent='✦ '+label;
 menu.onclick=async()=>{
  attempt=0;
  await start();
  if(!app||disabled)return;
  const root=app.host.shadowRoot;
  if(root.querySelector('.panel')?.hidden)root.querySelector('.orb')?.click();
 };
 area.prepend(menu);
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
 // Load the launcher separately so the settings button survives a failed module download.
 const suffix='?v=1.0.1'+(imports++?'&retry='+imports:'');
 const [{makeBridge,createScopedStorage,createLifecycle},{mountCore},{styles}]=await Promise.all(
  ['./bridge.js','./core.js','./styles.js'].map(path=>import(new URL(path+suffix,import.meta.url).href))
 );
 if(disabled||token!==generation||document.getElementById(id))return;
 const storage=createScopedStorage(context(),globalThis.localStorage);
 const bridge=makeBridge(context,storage), lifecycle=createLifecycle();
 const host=document.createElement('div');
 host.id=id;
 host.style.cssText='all:initial;position:fixed;inset:0;pointer-events:none;z-index:2147483000;display:block;';
 const shadow=host.attachShadow({mode:'open'});
 const sheet=document.createElement('style');
 sheet.textContent=styles;
 shadow.append(sheet);
 document.body.appendChild(host);
 app={host,bridge,lifecycle};
 try{
  bridge.install();
  app.core=mountCore(bridge.tavo,storage,shadow,lifecycle);
  if(!shadow.querySelector('.orb'))throw Error('ISEKAI launcher unavailable');
  const css=document.createElement('style');
  css.textContent=`
     :host {color-scheme:dark; pointer-events:none;}
     #isk-root .orb, #isk-root .panel {pointer-events:auto!important;}
     #isk-root [hidden] {display:none!important;}
     #isk-root input, #isk-root textarea, #isk-root select {color-scheme:dark;}
     @media(max-width:600px) {
       #isk-root .orb {bottom:max(90px,calc(env(safe-area-inset-bottom) + 56px));}
     }`;
  shadow.append(css);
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
  if(++attempt<=8){
   retry=setTimeout(start,Math.min(4000,250*2**attempt));
   return;
  }
  console.error('ISEKAI SYSTEM 1.0.1',error);
  if(menu)menu.textContent=ru?'✦ ISEKAI SYSTEM · Повторить запуск':'✦ ISEKAI SYSTEM · Retry';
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
function stop(){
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

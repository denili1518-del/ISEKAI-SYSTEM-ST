import {makeBridge,createScopedStorage,createLifecycle} from './bridge.js';
import {mountCore} from './core.js';
import {styles} from './styles.js';

let app;
async function start(){
 try{
  if(app || document.getElementById('deni-isekai-st-host'))return;
  const getContext=()=>globalThis.SillyTavern.getContext();
  const c=getContext();
  if(!c.eventSource || typeof c.generateRaw!=='function' || typeof c.setExtensionPrompt!=='function'){
   throw Error('This SillyTavern build does not expose the required extension APIs.');
  }
  const storage=createScopedStorage(c,globalThis.localStorage);
  const lifecycle=createLifecycle();
  const bridge=makeBridge(getContext,storage);
  const host=document.createElement('div');host.id='deni-isekai-st-host';
  host.style.cssText='all:initial;position:fixed;inset:0;pointer-events:none;z-index:2147483000;display:block;';
  document.body.appendChild(host);
  const shadow=host.attachShadow({mode:'open'});
  const staticStyle=document.createElement('style');staticStyle.textContent=styles;
  shadow.append(staticStyle);
  let core;
  try{
   bridge.install();
   core=mountCore(bridge.tavo,storage,shadow,lifecycle);
   const css=document.createElement('style');
   css.textContent=`
     :host {color-scheme:dark; pointer-events:none;}
     #isk-root .orb, #isk-root .panel {pointer-events:auto!important;}
     #isk-root [hidden] {display:none!important;}
     #isk-root input, #isk-root textarea, #isk-root select {color-scheme:dark;}
     @media(max-width:600px) {
       #isk-root .orb {bottom:max(90px,calc(env(safe-area-inset-bottom) + 56px));}
     }
   `;
   shadow.append(css);
   app={host,bridge,lifecycle,core};
   globalThis.deniIsekaiIntercept=(...args)=>bridge.intercept(...args);
   console.info('ISEKAI SYSTEM by DENI | SillyTavern 0.1.1 alpha');
  }catch(e){bridge.dispose();lifecycle.dispose();host.remove();throw e}
 }catch(error){
  console.error('ISEKAI SYSTEM could not start',error);
  globalThis.toastr?.error?.('ISEKAI SYSTEM: '+error.message);
 }
}
globalThis.deniIsekaiIntercept=async()=>{};
function stop(){
 if(!app)return;
 app.core?.dispose?.();app.bridge.dispose();app.lifecycle.dispose();app.host.remove();app=null;
 globalThis.deniIsekaiIntercept=async()=>{};
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});
else start();
window.addEventListener('pagehide',stop,{once:true});
export function onDisable(){stop()}
export function onDelete(){stop()}

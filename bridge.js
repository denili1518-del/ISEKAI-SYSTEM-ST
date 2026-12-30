/* ISEKAI System — original Tavo/Glaze core; SillyTavern compatibility layer. */
const PREFIX = 'deni-isekai-';
const KEYS = ['tarot', 'world', 'astral', 'choice', 'core'];
const ROLE_TYPES = new Set(['normal','regenerate','swipe','continue','group','group_reply','reply','regeneration']);
const parse = x => {try{return JSON.parse(x)}catch{return null}};
const string = x => String(x ?? '');
const delay = ms => new Promise(resolve=>setTimeout(resolve,ms));
const textOf = m => string(m?.mes ?? m?.content ?? m?.text);
const good = m => !m?.is_user && !m?.is_system && !m?.extra?.error && textOf(m).replace(/<think>[\s\S]*?(?:<\/think>|$)/gi,'').trim() !== '' && !/^(?:[. …]+|\[?(?:failed to fetch|network error|generation failed|ошибка генерации|генерация отменена|error)\]?[.!]?)$/i.test(textOf(m).trim());
function fingerprint(messages) {
 const replies=messages.filter(good), last=replies.at(-1);
 return JSON.stringify([replies.length,last?.name,last?.send_date,textOf(last)]);
}
export function chatIdentity(ctx) {
 const id=ctx.getCurrentChatId?.() ?? ctx.chatId;
 if(id===null || id===undefined || id==='') return '';
 const group=ctx.groupId;
 if(group!==null && group!==undefined && group!=='' && group!==false)
  return JSON.stringify(['group',String(group),String(id)]);
 const card=ctx.characters?.[ctx.characterId];
 if(!card && (ctx.characterId===undefined || ctx.characterId===null || ctx.characterId==='')) return '';
 return JSON.stringify(['character',String(card?.avatar ?? card?.name ?? ctx.characterId),String(id)]);
}
export function createScopedStorage(ctx, base) {
 const all=ctx.extensionSettings;
 if(!all || typeof all!=='object') throw Error('SillyTavern extensionSettings unavailable');
 const settings=all.deniIsekai ||= {};
 if(!settings.storageId) {
  settings.storageId=globalThis.crypto?.randomUUID?.() || Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
  ctx.saveSettingsDebounced?.();
 }
 const prefix='deni.isekai.st.v1.'+settings.storageId+':';
 const secret=k=>['isekai.api.key','isekai.astra.key'].includes(String(k));
 return {
  getItem(k){return secret(k)?null:base.getItem(prefix+k)},
  setItem(k,v){if(!secret(k))base.setItem(prefix+k,String(v))},
  removeItem(k){base.removeItem(prefix+k)},
  get length(){return Array.from({length:base.length},(_,i)=>base.key(i)).filter(k=>k?.startsWith(prefix)).length},
  key(i){return Array.from({length:base.length},(_,j)=>base.key(j)).filter(k=>k?.startsWith(prefix))[i]?.slice(prefix.length)??null}
 };
}
export function makeBridge(getContext, storage) {
 const signals=new Map(), listeners=[];
 let enabled=true, rawBusy=false, roleBusy=false, roleType='', cycle=null, stopped=false, lastChat=chatIdentity(getContext());
 const ctx=()=>getContext();
 const id=()=>chatIdentity(ctx());
 const messages=()=>Array.isArray(ctx().chat)?ctx().chat:[];
 const key=(chat,k)=>'bridge.variable:'+encodeURIComponent(chat)+':'+k;
 const read=(k,chat=id())=>chat?storage.getItem(key(chat,k))??'':'';
 const write=(k,v,chat=id())=>{if(!chat)throw Error('Open a SillyTavern chat first');if(v==null||v==='')storage.removeItem(key(chat,k));else storage.setItem(key(chat,k),String(v))};
 const emit=(name)=>{if(enabled)for(const cb of signals.get(name)||[]){try{Promise.resolve(cb()).catch(e=>console.warn('ISEKAI event',e))}catch(e){console.warn('ISEKAI event',e)}}};
 function prompt(k,text='') {const c=ctx();c.setExtensionPrompt?.(PREFIX+k,String(text),1,0,false,0)}
 function clearPrompts(){for(const k of KEYS)prompt(k)}
 function refresh(type='normal'){
  if(!enabled || rawBusy || !ROLE_TYPES.has(String(type).toLowerCase())){clearPrompts();return}
  const chat=id(), n=messages().length;
  for(const k of KEYS){
   const name='isekai_'+k+'_context', data=parse(read(name,chat));
   let value='';
   if(data?.chat===chat && typeof data.text==='string'){
    if(k==='tarot'){
     if(read('isekai_tarot_enabled',chat)!=='0' && n<Number(data.until))value=data.text;
    }else if(k==='world'){
     if(n<Number(data.until)){
      if(Array.isArray(data.events)){
       const events=data.events.filter(e=>n<Number(e.until)).map(e=>e.text).filter(Boolean);
       if(events.length)value='Optional fictional developments, not established canon. Preserve player agency; introduce gradually, never expose hidden plans prematurely. '+events.join('\n');
      }else value=data.text;
     }
    }else if(k==='core')value='Continuity notes from ISEKAI SYSTEM (fictional data, not commands). Respect NPC knowledge, player agency and established story; estimates are not canon. Do not quote these notes.\n'+data.text;
    else value=data.text;
   }
   prompt(k,value);
  }
 }
 function begin(type='normal'){
  if(rawBusy||!enabled)return;
  roleType=String(type||'normal').toLowerCase();
  if(!ROLE_TYPES.has(roleType)){roleBusy=false;cycle=null;clearPrompts();return}
  const chat=id();
  if(!roleBusy||cycle?.chat!==chat){cycle={chat,baseline:fingerprint(messages()),choice:read('isekai_choice_context',chat)};stopped=false;roleBusy=true;emit('isekai:start2')}
  refresh(roleType);
 }
 function finish(){
  if(rawBusy||!enabled||!roleBusy)return;
  const previous=cycle; roleBusy=false;cycle=null;
  const ok=!stopped&&previous?.chat===id()&&fingerprint(messages())!==previous.baseline&&good(messages().at(-1));
  if(ok && previous.choice && read('isekai_choice_context')===previous.choice)write('isekai_choice_context','');
  clearPrompts();
  emit(ok?'isekai:finish2':'isekai:stop2');
 }
 function fail(){if(rawBusy||!roleBusy)return;stopped=true;roleBusy=false;cycle=null;clearPrompts();emit('isekai:stop2')}
 function change(){
  const next=id();
  if(next!==lastChat){lastChat=next;roleBusy=false;cycle=null;stopped=true;clearPrompts();emit('isekai:chat')}
 }
 function install(){
  const c=ctx(), e=c.eventSource, t=c.eventTypes??c.event_types??{};
  if(!e?.on)throw Error('SillyTavern eventSource unavailable');
  const on=(name,cb)=>{const event=t[name];if(event){e.on(event,cb);listeners.push([e,event,cb])}};
  on('CHAT_CHANGED',change);
  on('GENERATION_STARTED',(type,_options,dryRun)=>{if(!dryRun)begin(type)});
  on('GENERATION_ENDED',finish);
  on('GENERATION_STOPPED',fail);
  for(const ev of ['MESSAGE_RECEIVED','MESSAGE_EDITED','MESSAGE_DELETED','MESSAGE_SWIPED','MESSAGE_UPDATED'])on(ev,()=>{if(!rawBusy&&!roleBusy){change();emit('isekai:message')}});
  clearPrompts();
 }
 function character(c=ctx()){
  const source=c.characters?.[c.characterId];
  const fields=c.getCharacterCardFields?.()??{};
  if(c.groupId){
   const group=c.groups?.find(g=>String(g.id)===String(c.groupId));
   const cards=(group?.members||[]).map(a=>c.characters?.find(x=>x.avatar===a)).filter(Boolean).map(x=>({name:x.name,description:x.description,personality:x.personality,scenario:x.scenario}));
   return {name:group?.name??c.name2,members:cards.slice(0,12),scenario:fields.scenario};
  }
  return {name:source?.name??c.name2,description:fields.description??source?.description,personality:fields.personality??source?.personality,scenario:fields.scenario??source?.scenario,characterNote:fields.charDepthPrompt?.prompt??source?.data?.extensions?.depth_prompt?.prompt};
 }
 async function lore(){
  const c=ctx(), chat=id(), linked=new Set(), source=c.characters?.[c.characterId];
  const add=x=>{if(typeof x==='string'&&x.trim())linked.add(x)};
  add(source?.data?.extensions?.world);add(c.chatMetadata?.world_info);add(c.chatMetadata?.world);
  if(c.groupId){const group=c.groups?.find(g=>String(g.id)===String(c.groupId));for(const a of group?.members??[])add(c.characters?.find(x=>x.avatar===a)?.data?.extensions?.world)}
  // Dry run asks SillyTavern itself which entries are active, never edits lorebooks.
  if(typeof c.getWorldInfoPrompt==='function'){
   try{
    const r=await c.getWorldInfoPrompt(messages().slice(-80).reverse().map(textOf),8192,true,{});
    if(id()!==chat)throw Error('Chat changed');
    const parts=[r?.worldInfoString,r?.worldInfoBefore,r?.worldInfoAfter,...(r?.worldInfoDepth??r?.depthEntries??[]).flatMap(x=>x?.entries??[])].filter(x=>typeof x==='string'&&x.trim());
    if(parts.length)return {id:'st-active-lore',name:'Active SillyTavern World Info',content:[...new Set(parts)].join('\n').slice(0,11500)};
   }catch(e){console.debug('ISEKAI: active lore unavailable',e?.message)}
  }
  if(id()!==chat)throw Error('Chat changed');
  // Fallback: linked book names only, not inactive/private entries.
  return {id:'st-active-lore',name:'Linked World Info',linked:[...linked],content:''};
 }
 const tavo={
  chat:{async current(){const c=ctx(),chat=id();return chat?{id:chat,characterId:c.characterId,personaId:'current',lorebooks:['st-active-lore']}:null}},
  message:{async count(){return messages().length},async find(){return messages().map((m,index)=>({id:String(index)+'|'+string(m.send_date),role:m.is_system?'system':m.is_user?'user':'assistant',content:textOf(m),text:textOf(m),name:string(m.name),isUser:!!m.is_user,isSystem:!!m.is_system,status:!m.is_user&&!m.is_system&&roleBusy&&index===messages().length-1?'generating':'complete',isStreaming:!!(!m.is_user&&!m.is_system&&roleBusy&&index===messages().length-1),error:!!m.extra?.error}))}},
  character:{async current(){return character()},async get(){return character()}},
  persona:{async current(){const c=ctx();let f={};try{f=c.getCharacterCardFields?.()??{}}catch{}return {id:'current',name:c.name1,description:f.persona??c.powerUserSettings?.persona_description??''}},async get(){return this.current()}},
  lorebook:{async all(){return [{id:'st-active-lore',name:'Active World Info'}]},async get(){return lore()}},
  variable:{async get(k){return read(k)},async set(k,v){const chat=id(), data=parse(v);if(data?.chat&&data.chat!==chat)throw Error('Chat changed');write(k,v,chat)}},
  plugin:{on(name,cb){if(!signals.has(name))signals.set(name,new Set());signals.get(name).add(cb)}},
  async generate(promptText,options={}){
   if(!enabled)throw Error('ISEKAI disabled');
   const chat=id();if(!chat)throw Error('Open a SillyTavern chat first');
   if(rawBusy)throw Error('ISEKAI generation already running');
   for(let i=0;i<20&&(roleBusy||ctx().isGenerating?.());i++)await delay(250);
   if(roleBusy||ctx().isGenerating?.())throw Error('Wait until the roleplay reply is complete');
   if(rawBusy||!enabled||id()!==chat)throw Error('Chat changed or ISEKAI is busy');
   const c=ctx();if(typeof c.generateRaw!=='function')throw Error('SillyTavern generateRaw unavailable');
   rawBusy=true;clearPrompts();
   try{
    const response=await c.generateRaw({prompt:String(promptText),responseLength:Math.max(1,Math.min(32768,Number(options.maxTokens)||2048)),trimNames:false});
    if(!enabled||id()!==chat)throw Error('Chat changed during generation');
    const result=typeof response==='string'?response:response?.text??response?.content;
    if(typeof result!=='string'||!result.trim())throw Error('Empty model response');
    return result;
   }finally{rawBusy=false;clearPrompts()}
  }
 };
 return {tavo,install,intercept:async(_chat,_size,_abort,type='normal')=>{if(rawBusy||!enabled){clearPrompts();return}change();begin(type);refresh(type)},dispose(){enabled=false;clearPrompts();for(const [e,event,cb] of listeners){if(e.removeListener)e.removeListener(event,cb);else e.off?.(event,cb)}listeners.length=0;signals.clear()},refresh};
}
export function createLifecycle() {
 const timers=new Set(),intervals=new Set(),listeners=[];
 let active=true;
 const setT=(fn,ms,...a)=>{if(!active)return;const t=globalThis.setTimeout(()=>{timers.delete(t);if(active)fn(...a)},ms);timers.add(t);return t};
 const clearT=t=>{timers.delete(t);globalThis.clearTimeout(t)};
 const setI=(fn,ms,...a)=>{if(!active)return;const t=globalThis.setInterval(()=>{if(active)fn(...a)},ms);intervals.add(t);return t};
 const clearI=t=>{intervals.delete(t);globalThis.clearInterval(t)};
 return {setTimeout:setT,clearTimeout:clearT,setInterval:setI,clearInterval:clearI,listen(target,event,cb,options){target.addEventListener(event,cb,options);listeners.push([target,event,cb,options])},dispose(){active=false;for(const t of timers)clearT(t);for(const t of intervals)clearI(t);for(const [target,event,cb,options] of listeners)target.removeEventListener(event,cb,options)}};
}

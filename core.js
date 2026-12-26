import {signal} from './signals.js'
import {icon} from './icons.js'
export {icon}
export const id=()=>crypto.randomUUID?.()||Array.from(crypto.getRandomValues(new Uint32Array(4)),x=>x.toString(16)).join('-')
export const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
export const iso=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')
export const today=()=>iso(new Date())
const dayMonth=new Intl.DateTimeFormat('ru-RU',{day:'numeric',month:'long',timeZone:'UTC'})
export const dateLabel=date=>dayMonth.format(new Date(date+'T12:00Z'))
export const go=(index,view)=>window.dispatchEvent(new CustomEvent('forgego',{detail:{index,view}}))
export function download(filename,blob){
 const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=filename;a.click()
 setTimeout(()=>URL.revokeObjectURL(a.href),60000)
}
let noticeTimer,cleanup
export function toast(message,kind='error'){
 if(kind==='error'||kind==='success')signal(kind)
 const n=document.querySelector('#notice');n.dataset.kind=kind;n.textContent=message;n.className='visible'
 ;(document.querySelector('dialog[open]')||document.body).append(n)
 clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>{n.className='';document.body.append(n)},3800)
}
export function closeSheet(){
 const d=document.querySelector('#sheet')
 if(d.open){if(d.querySelector('#notice'))document.body.append(d.querySelector('#notice'));d.close();cleanup?.();cleanup=null;d.innerHTML=''}
}
export function sheet(html,onClose){
 closeSheet()
 const d=document.querySelector('#sheet');cleanup=onClose
 d.innerHTML='<button class="sheetClose circle" aria-label="Закрыть">'+icon('x',19)+'</button><div class="sheetInner">'+html+'</div>'
 d.querySelector('button').onclick=closeSheet
 d.oncancel=e=>{e.preventDefault();closeSheet()}
 d.onclick=e=>{if(e.target===d&&e.clientY<d.getBoundingClientRect().top)closeSheet()}
 d.showModal();d.scrollTop=0;return d
}
export function confirmBox(message,okText='Подтвердить'){
 const d=document.querySelector('#confirm')
 d.innerHTML=`<form method="dialog" class="stack"><h2>${esc(message)}</h2><button class="btn primary" value="ok">${esc(okText)}</button><button class="btn" value="cancel">Отмена</button></form>`
 d.returnValue='';d.showModal()
 return new Promise(r=>d.onclose=()=>r(d.returnValue==='ok'))
}
export function fresh(){return {schema:1,created:today(),profile:{name:'',avatar:null},settings:{unit:'кг',step:2.5,autoRest:true,autofill:true,warmup:true,sound:true,vibrate:true,quality:'auto',glass:.9,motion:.9,opacity:.6,font:16},programs:[],activeId:'',history:[],session:null,custom:[],moves:[],measurements:[],photos:[],metrics:[],rest:null,watch:{elapsed:0,start:0,laps:[]},plates:{target:100,bar:20,stock:[[25,2],[20,4],[15,2],[10,2],[5,2],[2.5,2],[1.25,2]]}}}
export const state=fresh()
let db,revision=0,queue=Promise.resolve()
function result(r){return new Promise((ok,no)=>{r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)})}
export async function initDB(seed){
 const open=indexedDB.open('FORGE',1)
 open.onupgradeneeded=()=>{for(const n of ['data','media'])if(!open.result.objectStoreNames.contains(n))open.result.createObjectStore(n)}
 open.onblocked=()=>toast('Закройте остальные вкладки kgrv для обновления')
 db=await result(open)
 db.onversionchange=()=>{db.close();toast('Обновите страницу для продолжения')}
 const rec=await read('current')
 if(rec){
  if(rec.value.schema!==1)throw Error('Нужна новая версия kgrv')
  revision=rec.rev; Object.assign(state,rec.value)
 }else{
  const p=seed();state.programs=[p];state.activeId=p.id;await save()
 }
}
const read=key=>result(db.transaction('data').objectStore('data').get(key))
export async function media(key){const v=await result(db.transaction('media').objectStore('media').get(key));return v?.buffer?new Blob([v.buffer],{type:v.type}):v}
export const snapshot=()=>read('previous')
export const save=(important=false)=>saveMedia({},important)
// Program proposals use the same serialized writer and revision guard as the editor.
// Their undo record is program-only: restoring it cannot roll back workouts or media.
const planKey='ai:lastProgram'
let committing
export const programRevision=()=>revision
export const lastProgramChange=()=>read(planKey)
export function commitProgram(expected,patch,receipt){
 if(committing||revision!==expected)throw Error('conflict')
 const pending=saveMedia({plan:{expected,patch,receipt}})
 committing=pending
 return pending.finally(()=>{committing=null})
}
export function saveMedia({put=[],del=[],wipe=false,plan},important=false){
 // A timer may save while a proposal is being committed. Snapshot it afterwards.
 if(committing)return committing.catch(()=>{}).then(()=>saveMedia({put,del,wipe},important))
 const value=plan?null:structuredClone(state)
 const job=queue.then(async()=>{
  const filesToWrite=await Promise.all(put.map(async ([key,file])=>[key,{type:file.type,buffer:await file.arrayBuffer()}]))
  return new Promise((resolve,reject)=>{
  const t=db.transaction(['data','media'],'readwrite'),data=t.objectStore('data'),files=t.objectStore('media')
  const req=data.get('current');let conflict=false
  req.onsuccess=()=>{
   const old=req.result
   if((old?.rev||0)!==revision||plan&&revision!==plan.expected){conflict=true;t.abort();return}
   if(plan){
    const {programs,activeId,moves}=plan.patch
    data.put(plan.receipt,planKey)
    data.put({rev:revision+1,value:{...old.value,programs,activeId,moves}},'current')
    return
   }
   if(wipe){
    files.clear()
    data.delete('previous')
    data.delete(planKey)
   }else if(important&&old){
    // Retain media of current and previous snapshots only. Explicit photo
    // deletion still removes both sizes immediately in this transaction.
    data.put(old.value,'previous')
    const retained=new Set([value,old.value].flatMap(v=>[v.profile.avatar,...v.photos.flatMap(p=>[p.id,p.thumb]),...(v.settings.audio?.files||[]).map(f=>f.id)]))
    const all=files.getAllKeys()
    all.onsuccess=()=>{for(const key of all.result)if(!retained.has(key))files.delete(key)}
   }
   data.put({rev:revision+1,value},'current')
   for(const k of del)files.delete(k)
   for(const [k,b] of filesToWrite)files.put(b,k)
  }
  t.oncomplete=()=>{revision++;if(plan)Object.assign(state,plan.patch);resolve()}
  t.onabort=()=>reject(conflict?Error('Данные изменились в другой вкладке. Перезагрузите страницу.'):t.error||Error('Не удалось сохранить'))
 })}).catch(e=>{
  toast(e.name==='QuotaExceededError'?'Нет места. Изменения не сохранены. Освободите память и повторите.':e.message.startsWith('Данные')?e.message:'Ошибка сохранения. Сделайте резервную копию.')
  throw e
 })
 queue=job.catch(()=>{});return job
}
export async function replaceAll(next,put=[],wipe=false){
 await queue
 const prev=structuredClone(state)
 Object.assign(state,next)
 try{
  await saveMedia({put,wipe},!wipe)
 }catch(e){Object.assign(state,prev);throw e}
}

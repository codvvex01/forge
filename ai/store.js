import {id} from '../core.js'
import {modelFor,levels} from './models.js'

let connection
export const maxAnswer=200_000
export const draftLimit=12000
export const memoryFields={preferences:'Предпочтения',goals:'Тренировочные цели',facts:'Сохранённые факты',instructions:'Индивидуальные инструкции'}
export function newChat(key,prefs={}){
 const now=Date.now()
 return {id:id(),key,created:now,updated:now,last:0,title:'',draft:'',count:0,
  model:prefs.model||'',effort:prefs.effort||'',pinned:false,archived:false,rev:0}
}
export const titleOf=c=>c.title||c.draft.trim().slice(0,55)||'Новый чат'

function result(req){
 return new Promise((ok,no)=>{req.onsuccess=()=>ok(req.result);req.onerror=()=>no(req.error)})
}
async function open(){
 const req=indexedDB.open('kgrv-ai',3)
 req.onupgradeneeded=({oldVersion})=>{
  const db=req.result
  if(oldVersion===0){
   db.createObjectStore('chats',{keyPath:'id'}).createIndex('assistant','key')
   db.createObjectStore('messages')
   db.createObjectStore('prefs')
  }
  // Existing messages, drafts, settings and sessions stay in their stores.
  if(oldVersion<3)db.createObjectStore('files')
  if(oldVersion<2)req.transaction.objectStore('chats').createIndex('recent',['key','updated'])
 }
 const db=await result(req)
 db.onversionchange=()=>{db.close();connection=null}
 return db
}
async function transaction(stores,mode,run){
 const db=await (connection??=open().catch(e=>{connection=null;throw e}))
 return new Promise((ok,no)=>{
  const t=db.transaction(stores,mode)
  let value
  try{value=run(...stores.map(s=>t.objectStore(s)),t)}
  catch(e){t.abort();no(e);return}
  t.oncomplete=()=>ok(value)
  t.onabort=()=>no(t.error||Error('conflict'))
 })
}
const read=(store,fn)=>transaction([store],'readonly',s=>result(fn(s)))
const range=(chat,from=0,to=Infinity)=>IDBKeyRange.bound([chat.id,from],[chat.id,to])
export const list=key=>read('chats',s=>s.index('assistant').getAll(key))
export const messages=(chat,from=0,to=Infinity)=>read('messages',s=>s.getAll(range(chat,from,to)))
const defaults=()=>({memory:{},enabled:false,training:false})
export const preferences=async key=>(await read('prefs',s=>s.get(key)))||defaults()
export async function startup(key){
 const [prefs,bearer]=await transaction(['prefs'],'readonly',s=>
  Promise.all([result(s.get(key)),result(s.get(sessionKey))]))
 return {prefs:prefs||defaults(),bearer}
}
export async function latest(key){
 await queue
 let latest
 await transaction(['chats'],'readonly',s=>{
  const bounds=IDBKeyRange.bound([key,0],[key,Infinity])
  const request=s.index('recent').openCursor(bounds,'prev')
  request.onsuccess=()=>{
   const cursor=request.result
   if(!cursor)return
   if(cursor.value.archived)cursor.continue()
   else latest=cursor.value
  }
 })
 return latest
}
// Model changes in a stale tab must never restore an old consent or memory.
export const savePrefs=(key,patch)=>transaction(['prefs'],'readwrite',s=>{
 const req=s.get(key)
 req.onsuccess=()=>s.put({memory:{},enabled:false,training:false,...req.result,...patch},key)
})

// Serialize draft snapshots with message writes. Never replace a newer
// revision from another tab, or recreate a chat deleted in another tab.
let queue=Promise.resolve()
const fileKeys=chat=>IDBKeyRange.bound([chat.id],[chat.id,[]])
export const attachment=(chat,file)=>read('files',s=>s.get([chat.id,file.id]))
export const preview=row=>(row?.content?.trim()||row?.files?.map(f=>f.name).join(', ')||'').slice(0,120)
function change(chat,rows,{add=[],drop=[],source}={}){
 const snapshot=structuredClone(chat),batch=rows&&structuredClone(rows)
 const job=queue.then(()=>transaction(['chats','messages','files'],'readwrite',(chats,items,files,t)=>{
  const check=chats.get(chat.id)
  check.onsuccess=()=>{
   if((check.result?.rev||0)!==chat.rev){t.abort();return}
   if(check.result&&check.result.key!==chat.key){t.abort();return}
   for(const f of add)files.add(f,[chat.id,f.id])
   for(const f of drop)files.delete([chat.id,f.id])
   if(source){
    // Branches own independent copies so deleting either chat is safe.
    if(source.key!==chat.key){t.abort();return}
    const refs=[...(snapshot.files||[]),...batch.flatMap(([,row])=>row.files||[])]
    for(const f of refs){
     const read=files.get([source.id,f.id])
     read.onsuccess=()=>{
      if(!read.result){t.abort();return}
      files.add(read.result,[chat.id,f.id])
     }
    }
   }
   snapshot.rev=chat.rev+1
   chats.put(snapshot)
   if(batch)for(const [i,row] of batch)items.put(row,[chat.id,i])
  }
 })).then(()=>{chat.rev=snapshot.rev})
 queue=job.catch(()=>{})
 return job
}
export function saveChat(chat,rows,changes){
 chat.updated=Date.now()
 if(rows?.length)chat.preview=preview(rows.at(-1)[1])
 return change(chat,rows,changes)
}

// A stale confirmation must never delete a newly written chat or attachments.
export async function removeChats(key,selection){
 await queue
 return transaction(['chats','messages','files'],'readwrite',(chats,items,files,t)=>{
  for(const {id,rev} of selection){
   const req=chats.get(id)
   req.onsuccess=()=>{
    const c=req.result
    if(!c||c.key!==key||c.rev!==rev){t.abort();return}
    items.delete(range(c));files.delete(fileKeys(c));chats.delete(id)
   }
  }
 })
}
export async function historySelection(key){
 await queue
 const selected=[]
 await transaction(['chats'],'readonly',chats=>{
  const req=chats.index('assistant').openCursor(key)
  req.onsuccess=()=>{
   const cur=req.result
   if(cur){const {id,rev}=cur.value;selected.push({id,rev});cur.continue()}
  }
 })
 return selected
}

// Fetch one page of metadata. Scan message bodies only for a search.
// IndexedDB cursors can stop as soon as the user changes the query.
export async function historyPage(key,archive,query,ascending,current,after){
 const rows=[],has=s=>s?.toLocaleLowerCase('ru').includes(query)
 const step=ascending?1:-1
 let next
 await transaction(['chats','messages'],'readonly',(chats,items)=>{
  function pass(pin,mark){
   const lo=[key,ascending&&mark?mark.updated:0],hi=[key,!ascending&&mark?mark.updated:Infinity]
   const request=chats.index('recent').openCursor(IDBKeyRange.bound(lo,hi),ascending?'next':'prev')
   request.onsuccess=()=>{
    if(!current())return
    const cur=request.result
    if(!cur){if(pin)pass(false);return}
    const c=cur.value
    if(!!c.archived!==archive||!!c.pinned!==pin||
     mark&&c.updated===mark.updated&&step*indexedDB.cmp(c.id,mark.id)<=0)return cur.continue()
    const collect=()=>{
     if(rows.length===40){next=rows.at(-1);return}
     rows.push(c)
     if(c.count&&!c.preview){
      const last=items.get([c.id,c.count-1])
      last.onsuccess=()=>{c.preview=preview(last.result)}
     }
     cur.continue()
    }
    if(!query||has(c.title)||has(c.draft)||has(c.preview))return collect()
    const scan=items.openCursor(range(c))
    scan.onsuccess=()=>{
     if(!current())return
     const item=scan.result
     if(!item)return cur.continue()
     if(has(item.value.content)||item.value.files?.some(f=>has(f.name)))collect()
     else item.continue()
    }
   }
  }
  pass(after?!!after.pinned:true,after)
 })
 return {rows,next}
}

// Project both directions onto a small, explicit schema. No preferences,
// identifiers, session fields, workout payloads or system messages.
function clean(key,c,rows){
 const check=ok=>{if(!ok)throw Error('format')}
 const date=n=>Number.isSafeInteger(n)&&n>=0&&n<=8640000000000000
 const text=(s,n)=>typeof s==='string'&&s.length<=n
 check(date(c.created)&&date(c.updated)&&text(c.title,150)&&text(c.draft,draftLimit))
 check(c.model===''||modelFor(key,c.model))
 check(c.effort===''||Object.hasOwn(levels,c.effort)&&typeof c.effort==='string')
 check(Array.isArray(rows))
 const messages=rows.map(({role,content,time,model,interrupted})=>{
  check(['user','assistant'].includes(role)&&text(content,role==='user'?draftLimit:maxAnswer)&&date(time))
  check(model===undefined||model===''||modelFor(key,model))
  return {role,content,time,model:model||'',interrupted:interrupted===true}
 })
 return {title:c.title,draft:c.draft,model:c.model,effort:c.effort,created:c.created,updated:c.updated,
  archived:c.archived===true,pinned:c.pinned===true,messages}
}
export async function exportData(key,chat){
 await queue
 const records=chat?[chat]:await list(key),chats=[]
 for(const c of records)chats.push(clean(key,c,await messages(c)))
 return {format:'kgrv-ai',version:1,key,chats}
}
export function parseData(key,text){
 const data=JSON.parse(text)
 if(data.format!=='kgrv-ai'||data.version!==1||data.key!==key||!Array.isArray(data.chats)||!data.chats.length)throw Error('format')
 return data.chats.map(c=>clean(key,c,c.messages))
}
export function importChats(key,records){
 return transaction(['chats','messages'],'readwrite',(chats,items)=>{
  for(const {messages,...fields} of records){
   const chat={...newChat(key),...fields,count:messages.length,last:messages.at(-1)?.time||0,rev:1}
   chats.add(chat)
   messages.forEach((row,i)=>items.add(row,[chat.id,i]))
  }
 })
}
export async function clearAssistant(key){
 await queue
 return transaction(['chats','messages','prefs','files'],'readwrite',(chats,items,prefs,files)=>{
  prefs.delete(key)
  const req=chats.index('assistant').openCursor(key)
  req.onsuccess=()=>{
   const cur=req.result
   if(cur){items.delete(range(cur.value));files.delete(fileKeys(cur.value));cur.delete();cur.continue()}
  }
 })
}

// A session belongs to both assistants and is never part of chat exports.
const sessionKey='session'
export const token=()=>read('prefs',s=>s.get(sessionKey))
export const setToken=value=>transaction(['prefs'],'readwrite',s=>{s.put(value,sessionKey)})
export const forgetToken=value=>transaction(['prefs'],'readwrite',s=>{
 const req=s.get(sessionKey)
 req.onsuccess=()=>{if(req.result===value)s.delete(sessionKey)}
})

// These markers belong to a locally generated reply. Import never restores them.
export async function proposalStatus(chat,index,command,status){
 await queue
 let value
 await transaction(['chats','messages'],status?'readwrite':'readonly',(chats,messages,t)=>{
  const req=chats.get(chat.id)
  req.onsuccess=()=>{
   if(req.result?.key!==chat.key){t.abort();return}
   const lookup=messages.get([chat.id,index])
   lookup.onsuccess=()=>{
    const row=lookup.result
    if(row?.role!=='assistant'||row.interrupted||row.proposal?.id!==command){t.abort();return}
    value=row.proposal.status||'pending'
    if(status){
     if(value!=='pending'&&!(value==='applied'&&status==='undone')){t.abort();return}
     row.proposal.status=status
     messages.put(row,[chat.id,index])
    }
   }
  }
 })
 return value
}

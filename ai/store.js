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
 const req=indexedDB.open('kgrv-ai',2)
 req.onupgradeneeded=({oldVersion})=>{
  const db=req.result
  if(oldVersion===0){
   db.createObjectStore('chats',{keyPath:'id'}).createIndex('assistant','key')
   db.createObjectStore('messages')
   db.createObjectStore('prefs')
  }
  // Existing messages, drafts, settings and sessions stay in their stores.
  req.transaction.objectStore('chats').createIndex('recent',['key','updated'])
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
function change(chat,rows,remove){
 const snapshot=structuredClone(chat),batch=rows&&structuredClone(rows)
 const job=queue.then(()=>transaction(['chats','messages'],'readwrite',(chats,items,t)=>{
  const check=chats.get(chat.id)
  check.onsuccess=()=>{
   if((check.result?.rev||0)!==chat.rev){t.abort();return}
   if(remove){chats.delete(chat.id);items.delete(range(chat));return}
   snapshot.rev=chat.rev+1
   chats.put(snapshot)
   if(batch)for(const [i,row] of batch)items.put(row,[chat.id,i])
  }
 })).then(()=>{chat.rev=snapshot.rev})
 queue=job.catch(()=>{})
 return job
}
export function saveChat(chat,rows){
 chat.updated=Date.now()
 return change(chat,rows,false)
}
export const deleteChat=chat=>change(chat,null,true)
export async function search(key,query,isCurrent){
 const chats=await list(key)
 if(query){
  const has=text=>text.toLocaleLowerCase('ru').includes(query)
  const matched=new Set(chats.filter(c=>has(c.title)||has(c.draft)).map(c=>c.id))
  await transaction(['messages'],'readonly',s=>{
   for(const c of chats){
    if(matched.has(c.id))continue
    const req=s.openCursor(range(c))
    req.onsuccess=()=>{
     const cursor=req.result
     if(!cursor||!isCurrent())return
     if(has(cursor.value.content))matched.add(c.id)
     else cursor.continue()
    }
   }
  })
  return chats.filter(c=>matched.has(c.id))
 }
 return chats
}
export const sortChats=(a,b)=>Number(b.pinned)-Number(a.pinned)||b.updated-a.updated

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
 return transaction(['chats','messages','prefs'],'readwrite',(chats,items,prefs)=>{
  prefs.delete(key)
  const req=chats.index('assistant').openCursor(key)
  req.onsuccess=()=>{
   const cur=req.result
   if(cur){items.delete(range(cur.value));cur.delete();cur.continue()}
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

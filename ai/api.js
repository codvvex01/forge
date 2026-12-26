import {available,modelFor,levels} from './models.js'
import {token,setToken,forgetToken,maxAnswer} from './store.js?v=kgrv-2-2-1'

const origin='https://kgrv-ai.kagirovvv768.workers.dev/v1/'
const errors={
 400:'Сервер отклонил сообщение. Проверьте текст и модель.',
 401:'Сессия или подписка недействительна. Подключите доступ снова.',
 403:'Сервер отклонил доступ. Проверьте подписку.',
 404:'Модель или сервис недоступны.',
 413:'Слишком большой запрос. Сократите сообщение или отключите контекст.',
 429:'Лимит запросов исчерпан. Попробуйте позже.',
 503:'Сервис временно недоступен. Повторите позже.'
}
export class ApiError extends Error{
 constructor(status,message){super(message||errors[status]||errors[503]);this.status=status}
}
export const offline='Нет интернета. История и черновики доступны на устройстве.'
export const errorText=e=>!navigator.onLine?offline:e instanceof ApiError?e.message:'Соединение прервано. Проверьте сеть и повторите.'
export function active(status){
 return status?.active===true&&(status.expires_at===null||Number.isFinite(status.expires_at)&&status.expires_at>Date.now())
}

async function request(path,bearer,signal,body){
 if(path!=='activate'&&!bearer)throw new ApiError(401)
 const headers={}
 if(bearer)headers.Authorization='Bearer '+bearer
 if(body)headers['Content-Type']='application/json'
 const response=await fetch(origin+path,{
  cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',credentials:'omit',
  method:body||path==='logout'?'POST':'GET',body,signal,headers
 })
 if(!response.ok){
  if(response.status===401&&bearer)await forgetToken(bearer)
  // Never reflect raw server errors, including possible credentials, into UI/logs.
  if(path==='activate'&&[400,401,403,404,409,410,422].includes(response.status))
   throw new ApiError(response.status,'Проверьте промокод. Он может быть недействителен, уже использован или отозван.')
  throw new ApiError(response.status)
 }
 return response
}

export async function activate(code,signal){
 const response=await request('activate',null,signal,JSON.stringify({code:code.trim()}))
 const data=await json(response)
 if(response.status!==201||typeof data.token!=='string'||!/^[!-~]{1,4096}$/.test(data.token))throw new ApiError(502)
 try{await setToken(data.token)}
 catch{throw new ApiError(500,'Доступ активирован, но устройство не сохранило сессию. Свяжитесь с администратором.')}
}
export async function logout(signal){
 const bearer=await token()
 if(!bearer)return
 try{
  const data=await json(await request('logout',bearer,signal))
  if(data.ok!==true)throw new ApiError(502)
 }catch(e){if(e.status!==401)throw e}
 await forgetToken(bearer)
}

export function catalog(rows){
 const ids=available(rows),result=new Map()
 for(const {id,efforts} of rows){
  if(!ids.has(id))continue
  const allowed=Array.isArray(efforts)?efforts.filter(x=>typeof x==='string'&&Object.hasOwn(levels,x)):[]
  result.set(id,[...new Map(allowed.map(k=>[levels[k],k])).values()])
 }
 return result
}
export async function readStatus(signal,bearer){
 const value=bearer??await token()
 return value?json(await request('status',value,signal)):null
}
// Both reads require the same session. No generation can start until
// both responses are validated. Private responses are never cached.
async function inspect(bearer,signal){
 const [status,data]=await Promise.all([
  readStatus(signal,bearer),
  request('models',bearer,signal).then(json)
 ])
 const models=active(status)?catalog(data.data):new Map()
 const vision=new Set(data.data.filter(m=>m?.vision===true&&models.has(m.id)).map(m=>m.id))
 return {status,models,vision}
}
export async function checkAccess(signal,bearer){
 const value=bearer??await token()
 return value?inspect(value,signal):{status:null,models:new Map()}
}

export function validateSelection({status,models},key,model,effort){
 if(!active(status))throw new ApiError(401)
 if(!modelFor(key,model)||!models.has(model))throw new ApiError(404,'Модель недоступна. Выберите другую.')
 if(effort&&!models.get(model).includes(effort))throw new ApiError(400,'Уровень мышления недоступен. Измените выбор.')
}
export async function generate({key,model,effort,messages,images=[],signal,append,onAccess}){
 const bearer=await token()
 if(!bearer)throw new ApiError(401)
 const access=await inspect(bearer,signal)
 onAccess(access)
 validateSelection(access,key,model,effort)
 const payload={model,messages,stream:true,max_tokens:2048,...(effort?{reasoning_effort:effort}:{})}
 if(messages.length>100||bytes(JSON.stringify(payload))>24000)throw new ApiError(413)
 if(images.length){
  if(!access.vision.has(model))throw new ApiError(400,'Сервер не подтвердил поддержку фото. Изображения не отправлены.')
  if(images.length>4||images.some(p=>p.image_url.url.length>1048576+23))throw new ApiError(413)
  const last=messages.at(-1)
  payload.messages=[...messages.slice(0,-1),{role:'user',content:[{type:'text',text:last.content},...images]}]
 }
 const body=JSON.stringify(payload)
 await readReply(await request('chat/completions',bearer,signal,body),model,append)
}
export const bytes=text=>new TextEncoder().encode(text).length

// Count serialized UTF-8 bytes, including escaping, and reserve room for the
// envelope. Keep only complete recent pairs. Never truncate the new question.
export function context(system,history,content){
 const messages=[{role:'system',content:system},{role:'user',content}]
 let size=bytes(JSON.stringify(messages))
 if(size>23600)throw new ApiError(413)
 for(let i=history.length-1;i>0&&messages.length<18;i--){
  const reply=history[i],question=history[i-1]
  if(reply.role!=='assistant'||reply.interrupted||question.role!=='user')continue
  const pair=[question,reply].map(({role,content})=>({role,content}))
  size+=bytes(JSON.stringify(pair))+1
  if(size>23600)break
  messages.splice(1,0,...pair)
  i--
 }
 return messages
}

async function* chunks(response,limit){
 const reader=response.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true})
 let size=0
 try{
  while(true){
   const {value,done}=await reader.read()
   if(done)break
   size+=value.length
   if(size>limit)throw new ApiError(413,'Ответ слишком большой.')
   yield decoder.decode(value,{stream:true})
  }
  yield decoder.decode()
 }finally{await reader.cancel().catch(()=>{})}
}
async function json(response){
 let text=''
 for await(const part of chunks(response,2_000_000))text+=part
 return JSON.parse(text)
}
// Accept CRLF and LF, including split multibyte characters and event frames.
async function* events(response){
 let buffer='',lines=[]
 for await(const text of chunks(response,4_000_000)){
  buffer+=text
  let end
  while((end=buffer.indexOf('\n'))>=0){
   const line=buffer.slice(0,end).replace(/\r$/,'')
   buffer=buffer.slice(end+1)
   if(line.startsWith('data:'))lines.push(line.slice(5).trimStart())
   if(!line&&lines.length){yield lines.join('\n');lines=[]}
  }
 }
 if(buffer.startsWith('data:'))lines.push(buffer.slice(5).trim())
 if(lines.length)yield lines.join('\n')
}

export async function readReply(response,model,append){
 let complete=false,length=0
 function consume(row){
  if(row.error)throw new ApiError(502)
  if(row.model&&row.model!==model)throw new ApiError(409,'Сервер вернул другую модель. Ответ отклонён.')
  const choice=row.choices?.[0]
  if(!choice)return
  const text=choice.delta?.content??choice.message?.content
  if(typeof text==='string'&&text){
   length+=text.length
   if(length>maxAnswer)throw new ApiError(413,'Ответ превысил размер сообщения.')
   append(text)
  }
  if(choice.finish_reason==='length')throw new ApiError(413,'Достигнут лимит ответа.')
  if(choice.finish_reason&&choice.finish_reason!=='stop')throw new ApiError(422,'Сервер остановил генерацию.')
  if(choice.finish_reason==='stop')complete=true
 }
 if(response.headers.get('content-type')?.includes('text/event-stream')){
  for await(const event of events(response)){
   if(event.trim()==='[DONE]'){complete=true;break}
   consume(JSON.parse(event))
  }
 }else{consume(await json(response));complete=true}
 if(!complete||!length)throw new ApiError(502,'Ответ пуст или поток прерван.')
}

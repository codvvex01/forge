import test from 'node:test'
import assert from 'node:assert/strict'
import {active,bytes,catalog,context,readReply,validateSelection} from '../ai/api.js'
import {models} from '../ai/models.js'
import {sharedData} from '../ai/workout.js'
import {parseProgram} from '../ai/commands.js'
import {parseData} from '../ai/store.js'
import {state} from '../core.js'
import {seed} from '../catalog.js'
import {validProgram} from '../editor.js'

test('model and effort allowlists plus expiry',()=>{
 const ids=Object.values(models).flat().map(x=>x[0])
 assert.equal(new Set(ids).size,17)
 const allowed=catalog([...ids,'other'].map(id=>({id,efforts:['high','none','fake']})))
 assert.equal(allowed.size,17)
 assert.deepEqual(allowed.get(ids[0]),['high'])
 const access={status:{active:true,expires_at:null},models:allowed}
 validateSelection(access,'claude',ids[0],'high')
 assert.throws(()=>validateSelection(access,'claude',ids[0],'instant'))
 assert.throws(()=>validateSelection(access,'chatgpt',ids[0],'high'))
 for(const expires_at of [undefined,Date.now()-1,'123',0])assert.equal(active({active:true,expires_at}),false)
 assert.equal(active({active:false,expires_at:null}),false)
})
test('stream parses arbitrary byte boundaries, CRLF and final sentinel',async()=>{
 const payload=': keepalive\r\n\r\ndata: {"choices":[{"delta":{"content":"Привет"}}]}\r\n\r\ndata: {"choices":[{"delta":{"content":"!"}}]}\n\ndata: [DONE]'
 const body=new ReadableStream({start(controller){
  for(const byte of new TextEncoder().encode(payload))controller.enqueue(new Uint8Array([byte]))
  controller.close()
 }})
 let answer=''
 await readReply(new Response(body,{headers:{'Content-Type':'text/event-stream'}}),'model',part=>answer+=part)
 assert.equal(answer,'Привет!')
})
test('empty, truncated or substituted replies fail closed',async()=>{
 const sse=text=>new Response(text,{headers:{'Content-Type':'text/event-stream'}})
 for(const response of [sse('data: [DONE]'),sse('data: {"choices":[{"delta":{"content":"часть"}}]}\n\n'),Response.json({model:'other',choices:[{message:{content:'x'}}]})])
  await assert.rejects(readReply(response,'model',()=>{}))
})
test('context uses UTF-8 bytes and complete recent pairs only',()=>{
 const history=Array.from({length:100},(_,i)=>({role:i%2?'assistant':'user',content:'Я'.repeat(800)+i,private:'skip'}))
 const rows=context('правило',history,'вопрос')
 assert.ok(rows.length<=18&&rows.length>2)
 assert.ok(bytes(JSON.stringify(rows))<=23600)
 assert.ok(rows.at(-2).content.endsWith('99'))
 assert.ok(!JSON.stringify(rows).includes('skip'))
 assert.throws(()=>context('x',[],'Я'.repeat(12000)))
})
test('workout sharing is opt-in and excludes identifiers, notes, photos and profile',()=>{
 const p=seed()
 state.programs=[p];state.activeId=p.id
 p.days[0].notes='private';state.profile.name='private';state.photos=[{id:'private'}]
 const memory={goals:'цель'}
 assert.deepEqual(sharedData({memory}),{})
 const content=JSON.stringify(sharedData({memory,training:true,enabled:true}))
 assert.ok(content.includes('цель')&&content.includes('Сила и объём'))
 assert.ok(!content.includes('private')&&!content.includes(p.id))
})
test('a constrained program is converted to local structures with fresh IDs',()=>{
 const data={name:'Программа',days:[{name:'День',weekday:4,exercises:[{name:'Планка',sets:3,reps:20,rest:60}]}]}
 const parse=()=>parseProgram(JSON.stringify(data))
 const p=parse()
 assert.ok(validProgram(p))
 assert.equal(p.days[0].exercises[0].mode,'time')
 assert.notEqual(p.id,parse().id)
 for(const value of [0,20,1.5,'1']){
  data.days[0].exercises[0].sets=value;assert.throws(parse)
 }
 data.days[0].exercises[0].sets=1
 data.name='<script>';assert.throws(parse)
 data.name='Тест';data.id='bad';assert.throws(parse)
})
test('imports are projected onto chat fields and reject foreign roles and families',()=>{
 const chat={created:1,updated:1,title:'',draft:'',model:'',effort:'',token:'private',messages:[{role:'user',time:1,content:'тест',code:'private'}]}
 const data={key:'claude',format:'kgrv-ai',version:1,chats:[chat]}
 const parse=()=>parseData('claude',JSON.stringify(data))
 assert.ok(!JSON.stringify(parse()).includes('private'))
 assert.throws(()=>parseData('chatgpt',JSON.stringify(data)))
 chat.messages[0].role='system';assert.throws(parse)
})

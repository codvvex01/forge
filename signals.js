import {keysOnly,labelOK,percent,object} from './themes.js'

export const categories={workout:'Тренировки',timers:'Таймеры',ui:'Интерфейс',ai:'Ассистенты'}
export const events={
 start:['Начало тренировки','workout'],set:['Завершение подхода','workout'],exercise:['Завершение упражнения','workout'],
 finish:['Завершение тренировки','workout'],record:['Личный рекорд','workout'],
 restStart:['Начало отдыха','timers'],warning:['До конца отдыха 5 секунд','timers'],restEnd:['Окончание отдыха','timers'],timer:['Окончание таймера','timers'],
 claude:['Ответ Claude','ai'],chatgpt:['Ответ ChatGPT','ai'],error:['Ошибка','ui'],success:['Успешное действие','ui']
}
export const patterns={off:['Нет',[]],short:['Короткая',[55]],double:['Двойная',[140,80,140]],long:['Длинная',[340]],custom:['Свой шаблон',[]]}
export const supportsVibration=()=>typeof navigator.vibrate==='function'
export const standard=()=>({master:100,workout:100,timers:100,ui:100,ai:100,files:[],events:{}})
export function eventRule(key,settings){
 const bell=key==='timer'||key==='restEnd'
 return settings?.events[key]||{sound:bell?'alert':'off',volume:100,vibration:bell?'double':'off',pattern:[80,60,80]}
}
// Original percussive tones. Each voice has a frequency, decay, sweep,
// partial ratio, onset and level. Bound the total peak before playback.
const tones={
 Crystal:[[1130,.44,0,2.7],[1701,.32,0,2.1,.035,.42]],
 Pulse:[[455,.13,-85,2],[455,.14,-90,2,.15,.86]],
 Titan:[[196,.39,-34,3.8],[588,.17,-80,1.51,0,.42]],
 Echo:[[830,.23,-16,1.5],[830,.31,-12,1.5,.19,.38]],
 Zen:[[528,.85,0,2.01],[532,.76,0,1.5,.01,.46]],
 Forge:[[345,.26,-92,2.9],[1180,.11,-120,1.48,0,.54]],
 Digital:[[760,.09,170,2],[1210,.12,-45,2,.085,.81]],
 Glass:[[1435,.41,-6,2.35],[1937,.23,-8,2.4,.01,.31]],
 Signal:[[910,.14,0,2],[910,.15,0,2,.185]],
 Nova:[[510,.33,270,2],[1020,.36,120,1.5,.075,.53]],
 Impact:[[248,.2,-146,2.4],[653,.09,-232,2,0,.36]],
 Minimal:[[702,.16,-14,2]]
}
export const toneNames=Object.keys(tones)
export function samples(name,rate){
 const voices=tones[name]
 const out=new Float32Array(Math.ceil(rate*Math.max(...voices.map(([,d,,,delay=0])=>d+delay))))
 for(const [hz,d,sweep,ratio,delay=0,level=1] of voices){
  for(let i=0;i<out.length;i++){
   const t=i/rate-delay
   if(t<0||t>=d)continue
   const phase=2*Math.PI*t*(hz+sweep*t/(2*d))
   const env=Math.min(t/.006,1)*Math.exp(-5*t/d)*Math.min(1,(d-t)/.018)
   out[i]+=level*env*(Math.sin(phase)+.17*Math.sin(phase*ratio))
  }
 }
 let peak=.001
 for(const x of out)peak=Math.max(peak,Math.abs(x))
 for(let i=0;i<out.length;i++)out[i]*=.64/peak
 return out
}
export const validPattern=a=>Array.isArray(a)&&a.length>0&&a.length<=9&&a.every(n=>Number.isInteger(n)&&n>=10&&n<=1000)&&a.reduce((x,y)=>x+y,0)<=3000
const fileId=s=>typeof s==='string'&&/^audio_[a-f0-9-]{16,80}$/i.test(s)
export function validAudio(s){
 const levels=['master',...Object.keys(categories)]
 return keysOnly(s,[...levels,'events','files'])&&levels.every(k=>percent(s[k]))&&
  Array.isArray(s.files)&&s.files.length<=16&&s.files.every(f=>keysOnly(f,['id','name','volume'])&&fileId(f.id)&&labelOK(f.name)&&percent(f.volume))&&
  new Set(s.files.map(f=>f.id)).size===s.files.length&&object(s.events)&&Object.entries(s.events).every(([k,r])=>
   Object.hasOwn(events,k)&&keysOnly(r,['sound','volume','vibration','pattern'])&&percent(r.volume)&&typeof r.sound==='string'&&
   ['off','alert',...toneNames,...s.files.map(f=>f.id)].includes(r.sound)&&typeof r.vibration==='string'&&Object.hasOwn(patterns,r.vibration)&&validPattern(r.pattern))
}
let app,readMedia,ctx,master,limiter,serial=0,tail=Promise.resolve(),queued=0,legacy,previewVersion
const active=new Set(),cache=new Map()
export function initSound(state,media){
 app=state;readMedia=media
 const unlock=()=>{
  if(app.settings.sound&&(app.settings.audio||app.rest)&&(!ctx||ctx.state!=='running'))prime()
 }
 document.addEventListener('click',unlock,{capture:true,passive:true})
 document.addEventListener('keydown',unlock,{capture:true,passive:true})
}
function context(){
 if(ctx)return ctx
 const Audio=window.AudioContext||window.webkitAudioContext
 ctx=new Audio()
 master=ctx.createGain()
 limiter=ctx.createDynamicsCompressor()
 limiter.threshold.value=-3;limiter.knee.value=1;limiter.ratio.value=16
 limiter.attack.value=.002;limiter.release.value=.08
 master.connect(limiter).connect(ctx.destination)
 updateVolume()
 return ctx
}
export function prime(){
 if(!app?.settings.sound)return
 try{
  const c=context()
  if(c.state!=='running')c.resume().catch(()=>{})
 }catch{
  legacy??=new Audio('./alert.wav')
  if(legacy.paused){
   legacy.muted=true
   legacy.play().then(()=>{legacy.pause();legacy.currentTime=0}).catch(()=>{}).finally(()=>{legacy.muted=false})
  }
 }
}
export function updateVolume(){
 const s=app.settings
 const level=s.sound?(s.audio?.master??100)/100:0
 if(master)master.gain.setTargetAtTime(level,ctx.currentTime,.008)
 if(legacy)legacy.volume=level
 if(!level)stopSounds()
}
export function stopSounds(){
 serial++
 legacy?.pause()
 for(const {node,gain} of active){
  gain.gain.cancelScheduledValues(ctx.currentTime)
  gain.gain.setTargetAtTime(0,ctx.currentTime,.004)
  node.stop(ctx.currentTime+.02)
 }
 active.clear()
}
export function stopPreview(){
 if(previewVersion===serial)stopSounds()
}
export function forgetSound(id){cache.delete(id);stopSounds()}

export const fileLimit=2*1024*1024
const types={mp3:'audio/mpeg',wav:'audio/wav',ogg:'audio/ogg',m4a:'audio/mp4'}
export async function inspectSound(file,extension){
 if(!file?.size||file.size>fileLimit)throw Error('Размер файла должен быть до 2 МБ.')
 const bytes=await file.arrayBuffer()
 const head=String.fromCharCode(...new Uint8Array(bytes,0,Math.min(16,bytes.byteLength)))
 const kind=head.startsWith('RIFF')&&head.slice(8,12)==='WAVE'?'wav':
  head.startsWith('OggS')?'ogg':head.slice(4,8)==='ftyp'?'m4a':
  head.startsWith('ID3')||head.charCodeAt(0)===255&&(head.charCodeAt(1)&224)===224?'mp3':''
 if(!kind||extension&&extension!==kind||file.type&&!/^(audio\/|application\/(ogg|octet-stream))/.test(file.type))throw Error('Проверьте тип и содержимое аудиофайла.')
 const blob=new Blob([bytes],{type:types[kind]})
 let data
 try{data=await context().decodeAudioData(bytes)}catch{throw Error('Браузер не смог прочитать звук. Попробуйте WAV или MP3.')}
 if(!data.duration||data.duration>10||data.numberOfChannels>2)throw Error('Нужен звук до 10 секунд, моно или стерео.')
 return {blob,data}
}
async function buffer(name){
 if(cache.has(name))return cache.get(name)
 let data
 if(Object.hasOwn(tones,name)){
  const wave=samples(name,ctx.sampleRate)
  data=ctx.createBuffer(1,wave.length,ctx.sampleRate)
  data.copyToChannel(wave,0)
 }else if(name==='alert'){
  const r=await fetch('./alert.wav')
  if(!r.ok)throw Error('Сигнал недоступен')
  data=await ctx.decodeAudioData(await r.arrayBuffer())
 }else{
  const file=await readMedia(name)
  if(!file)throw Error('Звук не найден')
  data=(await inspectSound(file)).data
  // Only keep the most recently decoded personal sound in memory.
  for(const key of cache.keys())if(fileId(key))cache.delete(key)
 }
 cache.set(name,data)
 return data
}
export function gainFor(settings,key,name){
 const s=settings.audio||standard()
 const event=key?eventRule(key,s).volume*s[events[key][1]]/10000:1
 return event*(s.files.find(f=>f.id===name)?.volume??100)/100
}
export function play(name,key,preview=false){
 if(preview){stopSounds();previewVersion=serial}
 else if(previewVersion===serial)stopSounds()
 const s=app.settings
 if(!s.sound||s.audio?.master===0||!gainFor(s,key,name)||name==='off')return Promise.resolve(false)
 prime()
 if(!ctx){
  if(name==='alert'&&legacy){
   legacy.volume=(s.audio?.master??100)/100*gainFor(s,key,name)
   legacy.muted=false;legacy.currentTime=0
   return legacy.play().then(()=>true)
  }
  return Promise.reject(Error('В этом браузере нет Web Audio.'))
 }
 if(!preview&&(key==='timer'||key==='restEnd'))stopSounds()
 if((queued>=4||active.size>=4)&&!preview)return Promise.resolve(false)
 const version=serial
 queued++
 const run=tail.then(async()=>{
  if(version!==serial)return false
  if(ctx.state!=='running')await Promise.race([ctx.resume(),new Promise(resolve=>setTimeout(resolve,300))])
  if(version!==serial||active.size>=4)return false
  const data=await buffer(name)
  if(version!==serial||!app.settings.sound)return false
  if(ctx.state!=='running')throw Error('Коснитесь экрана и повторите прослушивание.')
  const node=ctx.createBufferSource(),gain=ctx.createGain()
  const at=Math.max(ctx.currentTime,...[...active].map(x=>x.end))
  const end=at+data.duration,volume=gainFor(app.settings,key,name)
  node.buffer=data
  gain.gain.setValueAtTime(0,at)
  gain.gain.linearRampToValueAtTime(volume,at+Math.min(.004,data.duration/3))
  gain.gain.setValueAtTime(volume,Math.max(at+data.duration/3,end-.012))
  gain.gain.linearRampToValueAtTime(0,end)
  const entry={node,gain,end}
  node.connect(gain).connect(master)
  node.onended=()=>{node.disconnect();gain.disconnect();active.delete(entry)}
  active.add(entry);node.start(at)
  return true
 }).finally(()=>queued--)
 tail=run.catch(()=>{})
 return run
}
export function vibrate(rule){
 if(!app?.settings.vibrate||!supportsVibration()||document.hidden||rule.vibration==='off')return false
 try{return navigator.vibrate(rule.vibration==='custom'?rule.pattern:patterns[rule.vibration][1])}catch{return false}
}
export function signal(key){
 if(!app||!Object.hasOwn(events,key))return
 const rule=eventRule(key,app.settings.audio)
 vibrate(rule)
 if(rule.sound!=='off')play(rule.sound,key).catch(()=>{})
}

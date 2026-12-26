import test from 'node:test'
import assert from 'node:assert/strict'
import {blank,fields,presets,validTheme,readTheme,resolve,contrast,validLook,defaultLook} from '../themes.js'
import {parseColor,formatColor} from '../picker.js'
import {events,validAudio,standard,eventRule,gainFor,toneNames,samples,validPattern} from '../signals.js'

test('Original has no paint overrides, all palettes round-trip and scoped tokens stay local',()=>{
 assert.deepEqual(resolve(presets.Original,'profile'),{})
 assert.equal(Object.keys(presets).length,10)
 for(const [name,theme] of Object.entries(presets)){
  const text=JSON.stringify({name,theme,format:'kgrv-theme',version:1})
  assert.deepEqual(readTheme(text),{name,theme})
 }
 for(const [k,[,v]] of Object.entries(fields)){
  const t={...blank(),sections:{chatgpt:{[k]:v}}}
  assert(validTheme(t))
  assert.equal(resolve(t,'chatgpt')[k],v)
  assert.deepEqual(resolve(t,'claude'),{})
 }
 assert.equal(contrast('#ffffff','#000000'),21)
 assert.equal(contrast('#ffffff00','#111111'),1)
})
test('untrusted themes and nested backup settings are rejected',()=>{
 for(const bad of [{bg:'url(x)'},{border:'red;display:none'},{css:'<style>'},{shine:2.1},{halo:101},{dock:-1},{constructor:'#ffffff'},JSON.parse('{"__proto__":"#FFFFFF"}')]){
  const theme={colors:bad,sections:{}}
  assert.throws(()=>readTheme(JSON.stringify({name:'X',theme,format:'kgrv-theme',version:1})))
  assert(!validLook({...defaultLook(),current:theme}))
 }
 assert(!validTheme({...blank(),sections:{unknown:{}}}))
 assert(!validLook({...defaultLook(),themes:[{name:'<img>',theme:blank()}]}))
})
test('picker round-trips opacity and rejects invalid input',()=>{
 for(const c of ['#ff692e','#01020380','#000000','#ffffff','#abcdef00']){
  for(const mode of ['HEX','RGB','RGBA','HSL'])assert.equal(parseColor(formatColor(c,mode)),c)
 }
 assert.equal(parseColor('hsl(120,100%,50%)'),'#00ff00')
 assert.equal(parseColor('#abcd'),'#aabbccdd')
 for(const x of ['#xxff00','url(a)','rgb(-1,0,0)','rgba(1,1,1,2)','hsl(20,300%,40%)'])assert(!parseColor(x))
})
test('12 distinct bounded, faded notification buffers',()=>{
 const waves=new Set()
 for(const n of toneNames){
  const w=samples(n,44100)
  assert(w.length<44100&&w.every(x=>Number.isFinite(x)&&Math.abs(x)<.65))
  assert(Math.abs(w[0])<.001&&Math.abs(w.at(-1))<.001)
  waves.add(w.slice(0,200).join(','))
 }
 assert.equal(waves.size,12)
})
test('13 independent events, legacy timer defaults, scaled gain and limited vibration patterns',()=>{
 const audio=standard(),id='audio_0000000000000000'
 assert.equal(Object.keys(events).length,13)
 for(const k of Object.keys(events))assert.equal(eventRule(k,audio).sound,['timer','restEnd'].includes(k)?'alert':'off')
 audio.files.push({id,name:'Сигнал',volume:50})
 audio.timers=80
 audio.events.timer={...eventRule('timer',audio),volume:50,sound:id}
 assert(validAudio(audio))
 assert.equal(gainFor({audio},'timer',id),.2)
 audio.events.timer.sound='unknown'
 assert(!validAudio(audio))
 assert(validPattern([60,80,40]))
 for(const v of [[-1],[],[1100],[1000,1000,900,900],Array(10).fill(10)])assert(!validPattern(v))
})

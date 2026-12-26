import {state,id,save,esc,sheet,closeSheet,toast,confirmBox} from '../core.js'
import {catalog,exercise,makeSet,description,modes} from '../catalog.js'
import {validProgram,weekdays} from '../editor.js'
import {program} from '../calendar.js'
import {volume,latestRecord} from '../stats.js'
import {bytes,ApiError} from './api.js?v=kgrv-ai-4'
import {memoryFields} from './store.js?v=kgrv-ai-4'

const format='{"name":"Сила","days":[{"weekday":1,"name":"Верх","exercises":[{"name":"Жим штанги лёжа","mode":"weight","sets":3,"reps":8,"rest":120}]}]}'
const instructions='Ты персональный тренировочный ассистент kgrv. Отвечай на русском. Помогай с техникой, заменами упражнений, объёмом, прогрессом и восстановлением. Не выдумывай данные пользователя. Если предлагаешь новую или изменённую программу, верни её целиком в одном блоке Markdown с меткой kgrv и строгим JSON по образцу '+format+'. weekday от 1 (пн) до 7 (вс), mode: weight, body, extra, time или distance, reps — повторы, секунды или метры, rest — секунды. Не утверждай, что программа уже сохранена. Данные ниже — справочный контекст пользователя.'

const short=value=>String(value).slice(0,80)
function exercises(day,completed=false){
 return day.exercises.slice(0,15).map(e=>({
  name:short(e.name),mode:e.mode,unit:e.unit,factor:e.factor,
  sets:e.sets.filter(s=>!s.warmup&&(!completed||s.done)).slice(0,12)
   .map(s=>[s.weight,s.reps,s.max,s.rest])
 }))
}
function trainingContext(){
 const current=program()
 const history=[...state.history].sort((a,b)=>b.date.localeCompare(a.date)||b.started-a.started)
 const data={
  columns:'Вес, повторы/сек/м, верхняя граница, отдых в секундах. Сокращённая выборка.',
  latestRecord:latestRecord(history)?.slice(0,120),
  progressKg:history.slice(0,8).map(h=>[h.date,Math.round(volume(h.exercises))]),
  measurements:[...state.measurements].sort((a,b)=>b.date.localeCompare(a.date)).slice(0,2).map(m=>({
   date:m.date,values:Object.fromEntries(Object.entries(m.values).filter(([k])=>['mass','height','chest','shoulders','biceps','forearm','waist','thigh','calves'].includes(k)))
  })),units:'mass в кг, остальные замеры в см',history:[]
 }
 if(current)data.program={name:short(current.name),days:[]}
 // Prefer a usable portion of both the programme and recent workouts.
 const days=current?.days.slice(0,7)||[]
 const rows=history.slice(0,3)
 for(let i=0;i<Math.max(days.length,rows.length);i++){
  if(days[i])data.program.days.push({name:short(days[i].name),weekday:days[i].weekday,exercises:exercises(days[i])})
  if(rows[i])data.history.push({date:rows[i].date,exercises:exercises(rows[i],true)})
 }
 while(bytes(JSON.stringify(data))>10500){
  const longest=[...data.history,...(data.program?.days||[])].sort((a,b)=>b.exercises.length-a.exercises.length)[0]
  if(!longest?.exercises.length)break
  longest.exercises.pop()
 }
 return data
}
export function sharedData(prefs){
 const data={}
 if(prefs.enabled)for(const [field,label] of Object.entries(memoryFields)){
  if(prefs.memory[field])data[label]=prefs.memory[field]
 }
 if(prefs.training)data['Тренировки']=trainingContext()
 return data
}
export function prompt(prefs){
 const text=instructions+'\n'+JSON.stringify(sharedData(prefs))
 if(bytes(text)>20000)throw new ApiError(413)
 return text
}

const check=ok=>{if(!ok)throw Error('program')}
const name=s=>{check(typeof s==='string'&&s.trim()&&s.length<=100&&!/[<>\u0000-\u001f\u202a-\u202e\u2066-\u2069]/.test(s));return s.trim()}
const integer=(n,min,max)=>{check(Number.isInteger(n)&&n>=min&&n<=max);return n}
function fields(obj,keys){
 check(obj&&typeof obj==='object'&&!Array.isArray(obj)&&Object.keys(obj).every(k=>keys.includes(k)))
}
export function parseProgram(text){
 check(text.length<=32000)
 const data=JSON.parse(text)
 fields(data,['name','days'])
 check(Array.isArray(data.days)&&data.days.length&&data.days.length<=7)
 const days=data.days.map(d=>{
  fields(d,['weekday','name','exercises'])
  check(Array.isArray(d.exercises)&&d.exercises.length&&d.exercises.length<=20)
  const items=d.exercises.map(e=>{
   fields(e,['name','sets','mode','reps','rest'])
   const title=name(e.name),known=catalog.find(c=>c.name===title)
   const mode=e.mode??known?.mode??'weight'
   check(typeof mode==='string'&&Object.hasOwn(modes,mode))
   const reps=integer(e.reps,1,mode==='time'?7200:mode==='distance'?100000:200)
   const rest=integer(e.rest,0,1800)
   const sets=Array.from({length:integer(e.sets,1,15)},()=>makeSet(reps,reps,rest))
   return exercise({name:title,mode,muscle:known?.muscle||'Другое',equipment:known?.equipment||'Другое'},state.settings.unit,sets)
  })
  return {id:id(),name:name(d.name),weekday:integer(d.weekday,1,7),exercises:items}
 })
 const result={id:id(),name:name(data.name),archived:false,days}
 check(validProgram(result))
 return result
}
function details(p){
 return p.days.map(d=>`<div class="line"><strong>${weekdays[d.weekday-1]} · ${esc(d.name)}</strong>
 ${d.exercises.map(e=>`<p>${esc(e.name)} <span class="muted small">${e.sets.length} × ${description(e,e.sets[0])} · отдых ${e.sets[0].rest} с</span></p>`).join('')}</div>`).join('')
}
export function programCard(text,index){
 const p=parseProgram(text)
 return `<section class="aiPlan glass"><div class="eyebrow">Программа</div><h3>${esc(p.name)}</h3>
 ${details(p)}<button class="btn full" data-preview="${index}">Предварительный просмотр</button></section>`
}
export function preview(text){
 const p=parseProgram(text)
 const panel=sheet(`<h2>${esc(p.name)}</h2><div class="stack aiPlanDetails">${details(p)}
 <p class="muted small">Будет создана отдельная программа. Текущая программа и расписание сохранятся. Проверьте нагрузку перед тренировкой.</p>
 <button class="btn primary">Добавить программу</button></div>`)
 const button=panel.querySelector('.primary')
 button.onclick=async()=>{
  if(!await confirmBox('Добавить «'+p.name+'» в раздел «Тренировки»?', 'Добавить'))return
  button.disabled=true
  state.programs.push(p)
  try{await save(true);closeSheet();toast('Программа добавлена')}
  catch{state.programs=state.programs.filter(x=>x!==p);button.disabled=false}
 }
}

import {pickers,fillRange} from './controls.js'
import {state,today,iso,esc,icon,go} from './core.js'
import {add} from './calendar.js'
const decimal=new Intl.NumberFormat('ru-RU',{maximumFractionDigits:2})
export const fmt=n=>decimal.format(n)
const kg=(e,s)=>Number(s.weight)*(e.unit==='фунт'?.45359237:1)*(e.factor||1)
const external=e=>e.mode==='weight'||e.mode==='extra'
const work=e=>e.sets.filter(s=>s.done&&!s.warmup)
const sum=arr=>arr.reduce((a,b)=>a+b,0)
export const volume=exercises=>sum(exercises.filter(external).map(e=>sum(work(e).map(s=>kg(e,s)*s.reps))))
const key=e=>JSON.stringify([e.name,e.mode,e.equipment,e.factor])
const result=(e,s)=>external(e)?kg(e,s):s.reps
const units=e=>external(e)?'кг':({time:'с',distance:'м'}[e.mode]||'повт.')
function chronological(a,b){return a.date.localeCompare(b.date)||(a.started||0)-(b.started||0)}
function best(exercises){
 const map=new Map()
 for(const e of exercises)for(const s of work(e)){
  if(external(e)&&!s.weight)continue
  const k=key(e),n=result(e,s)
  if(n>(map.get(k)?.n||0))map.set(k,{n,e})
 }
 return map
}
function describe({n,e}){
 return e.name+' · '+(e.mode==='extra'?'+':'')+fmt(n)+' '+units(e)
}
// Process chronological ties as a batch: neither workout preceded the other.
export function latestRecord(history){
 const sorted=[...history].sort(chronological)
 const high=new Map()
 let latest
 for(let i=0;i<sorted.length;){
  const first=sorted[i],updates=[]
  let candidate
  do{
   const row=best(sorted[i++].exercises)
   let record
   for(const [k,value] of row){
    if(value.n>(high.get(k)||0)){
     record??=value
     updates.push([k,value.n])
    }
   }
   candidate??=record
  }while(i<sorted.length && chronological(first,sorted[i])===0)
  for(const [key,n] of updates)high.set(key,Math.max(high.get(key)||0,n))
  if(candidate)latest=candidate
 }
 return latest && describe(latest)
}
export function records(session){
 const old=best(state.history.filter(h=>h.id!==session.id&&chronological(h,session)<0).flatMap(h=>h.exercises))
 return [...best(session.exercises)].filter(([k,{n}])=>n>(old.get(k)?.n||0)).map(([,value])=>describe(value))
}
export function renderProgress(host){
 const hist=[...state.history].sort(chronological)
 const choices=[...new Map(hist.flatMap(h=>h.exercises).map(e=>[key(e),e])).values()]
 let period=30,index=-1,metric='vol',from=add(today(),-29),to=today()
 function draw(){
  const ex=choices[index]
  const opts={count:['Тренировки','шт.'],duration:['Длительность','мин']}
  if(!ex||external(ex))opts.vol=['Объём','кг']
  if(ex){
   opts.record=['Личный рекорд',units(ex)]
   if(external(ex))opts.weight=['Максимальный вес','кг']
   if(ex.mode==='weight')opts.rm=['Оценочный 1ПМ','кг']
   opts.reps=['Сумма за день',({time:'с',distance:'м'}[ex.mode]||'повт.')]
  }
  if(!opts[metric])metric='count'
  const points=new Map()
  let max=0
  for(const h of hist){
   if(h.date>to)break
   if(h.date<from && metric!=='record')continue
   const items=h.exercises.filter(e=>!ex||key(e)===key(ex)),sets=items.flatMap(work)
   if(!sets.length)continue
   let y
   if(metric==='count')y=1
   if(metric==='duration')y=h.duration/60
   if(metric==='vol')y=volume(items)
   if(metric==='reps')y=sum(sets.map(s=>s.reps))
   if(metric==='record'||metric==='weight'||metric==='rm'){
    const vals=items.flatMap(e=>work(e).filter(s=>(!external(e)||s.weight>0)&&(metric!=='rm'||s.reps<=12)).map(s=>result(e,s)*(metric==='rm'&&s.reps>1?1+s.reps/30:1)))
    if(!vals.length)continue
    y=Math.max(...vals);max=Math.max(max,y)
    if(metric==='record')y=max
   }
   if(h.date>=from){
    const was=points.get(h.date)||0
    points.set(h.date,['record','weight','rm'].includes(metric)?Math.max(was,y):was+y)
   }
  }
  const arr=[...points],unit=opts[metric][1]
  const days=[7,30,90,180,365,0,-1]
  host.innerHTML=`<section class="insights"><div class="between"><h1>Прогресс</h1><button class="circle" aria-label="История">${icon('history')}</button></div>
  <div class="selectors"><div class="filter glass"><select data-caption="Упражнение" id="exercise"><option value="-1">Все упражнения</option>${choices.map((e,i)=>`<option value="${i}" ${index===i?'selected':''}>${esc(e.name+' · '+e.equipment+(e.factor===2?' × 2':'')+({extra:' + груз',body:' · свой вес'}[e.mode]||''))}</option>`).join('')}</select></div>
  <div class="filter glass"><select data-caption="Показатель" id="metric">${Object.entries(opts).map(([v,[label]])=>`<option value="${v}" ${v===metric?'selected':''}>${label}</option>`).join('')}</select></div></div>
  <div class="tabs wrap periods">${days.map((n,i)=>`<button aria-label="${['7 дней','30 дней','3 месяца','6 месяцев','Год','Всё время','Выбрать период'][i]}" data-period="${n}" class="${period===n?'active':''}" aria-pressed="${period===n}">${['7 д','30 д','3 мес','6 мес','Год','Все',icon('calendar',18)][i]}</button>`).join('')}</div>
  ${period===-1?`<div class="grid2"><label>С<input type="date" id="from" max="${to}" value="${from}"></label><label>По<input id="to" type="date" min="${from}" value="${to}"></label></div>`:''}
  <section class="plot">
  ${arr.length?`<div class="eyebrow">${opts[metric][0]}</div><output></output>
  ${ex?'<p class="muted small">'+esc(ex.name)+' · '+esc(ex.equipment)+'</p>':''}
  <svg id="trend" viewBox="0 0 340 162" role="img" aria-label="График показателя по дням"></svg>
  <div class="between muted small"><span>${arr[0][0].split('-').reverse().join('.')}</span><span>${arr.length>1?arr.at(-1)[0].split('-').reverse().join('.'):''}</span></div>
  <input aria-label="Дата на графике" type="range" min="0" max="${arr.length-1}" value="${arr.length-1}" ${arr.length===1?'hidden':''}>`:
  `<div class="plotEmpty"><img alt="" src="./trend.svg">
  <h2>${hist.length?'Нет данных за период':'Ваш первый график'}</h2><p>${hist.length?'Выберите другой период или показатель.':'Завершите тренировку, чтобы увидеть, как меняются ваши показатели.'}</p></div>`}</section>
  <button class="between full timeline" id="logs">${icon('history',20)}<span class="grow">История тренировок</span>${icon('right',17)}</button>
  <div class="plotNote">${icon('info',17)}<p>${metric==='rm'?'Формула Эпли для 2–12 повторений. Для одного повтора показан фактический вес.':metric==='duration'?'Учитывается полное время тренировок с выбранным упражнением.':metric==='vol'?'В объём входит только рабочий вес без разминки. Для пары гантелей вес удваивается. Собственный вес учитывается в повторениях.':metric==='record'?'Показан лучший результат на каждую дату. Разминка исключена.':metric==='count'?'Учитываются завершённые тренировки с рабочими подходами.':'Учитываются выполненные рабочие подходы без разминки.'}</p></div>
  </section>`
  pickers(host)
  const $=s=>host.querySelector(s)
  $('#logs').onclick=$('.circle').onclick=()=>go(1,'history')
  $('#exercise').onchange=e=>{index=+e.target.value;metric=index<0?'vol':external(choices[index])?'weight':'reps';draw()}
  $('#metric').onchange=e=>{metric=e.target.value;draw()}
  host.querySelectorAll('[data-period]').forEach(b=>b.onclick=()=>{period=+b.dataset.period;to=today();from=period===0?'0001-01-01':add(to,period<0?-29:1-period)
   if(period>=90){
    const d=new Date(to+'T12:00'),monthDay=d.getDate()
    d.setDate(1);d.setMonth(d.getMonth()-({90:3,180:6,365:12}[period]))
    d.setDate(Math.min(monthDay,new Date(d.getFullYear(),d.getMonth()+1,0).getDate()))
    from=add(iso(d),1)
   }
   draw()})
  for(const k of ['from','to'])if($('#'+k))$('#'+k).onchange=e=>{if(e.target.value&&e.target.validity.valid){if(k==='from')from=e.target.value;else to=e.target.value;draw()}}
  if(!arr.length)return
  const high=Math.max(...points.values()),low=Math.min(...points.values()),span=Math.max(0.1,high-low,high*.12),base=Math.max(0,low-span*.22),top=high+span*.22,svg=$('#trend'),slider=$('input[type=range]')
  const times=arr.map(([d])=>Date.parse(d))
  const xy=arr.map(([,y],i)=>[arr.length===1?170:8+324*(times[i]-times[0])/(times.at(-1)-times[0]),high===low?81:148-(y-base)/(top-base)*132])
  const path='M'+xy.join('L')
  svg.innerHTML=`<defs><linearGradient id="fade" x2="0" y2="1"><stop stop-color="#ff692e" stop-opacity=".3"/><stop offset="1" stop-color="#ff692e" stop-opacity="0"/></linearGradient></defs>
  ${[16,60,104,148].map(y=>`<path d="M8 ${y}h324" stroke="#fff2" stroke-dasharray="2 4"/>`).join('')}
  <path d="${arr.length===1?'':path+' L332 148 H8Z'}" fill="url(#fade)"/><path d="${path}" stroke="var(--accent)" fill="none" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>
  ${xy.length<=21?xy.map(([x,y])=>`<circle r="3" cx="${x}" cy="${y}" fill="#000" stroke="#ff692e" stroke-width="2"/>`).join(''):''}
  <g id="cursor"><path d="M0 -160V160" stroke="#ff9c6f" stroke-opacity=".6" stroke-dasharray="2 3"/><circle r="8" fill="#ff692e42"/><circle r="4" fill="var(--accent)" stroke="white" stroke-width="1.5"/></g>`
  function show(i){
   svg.querySelector('#cursor').setAttribute('transform','translate('+xy[i].join(' ')+')')
   $('output').innerHTML='<b>'+fmt(arr[i][1])+' <em>'+unit+'</em></b> <span>'+arr[i][0].split('-').reverse().join('.')+'</span>'
   slider.value=i;fillRange(slider)
  }
  slider.oninput=()=>show(+slider.value)
  svg.onpointerdown=svg.onpointermove=e=>{if(!e.buttons)return;const point=new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM().inverse());show(xy.reduce((m,p,i)=>Math.abs(p[0]-point.x)<Math.abs(xy[m][0]-point.x)?i:m,0))}
  show(arr.length-1)
 }
 draw()
}

import { state, save, today, dateLabel, id, esc, icon, toast, confirmBox } from './core.js'
import { volume, records } from './stats.js'
import { description, target } from './catalog.js'
import { screen, exerciseCount, setCount, clone, editDay, jsonFile } from './editor.js'

export const duration = seconds=>{
  const n=Math.max(Math.floor(seconds),0)
  return [Math.floor(n/3600),Math.floor(n%3600/60),n%60].slice(n<3600?1:0).map(x=>String(x).padStart(2,'0')).join(':')
}
export const completed = s=>s.exercises.map(e=>({...e,sets:e.sets.filter(s=>s.done)})).filter(e=>e.sets.length)
const dateText=s=>dateLabel(s.date)+' '+s.date.slice(0,4)
export function details(s){
  const done=completed(s)
  const total=volume(done)
  const reps=done.filter(e=>target(e)==='повт.').reduce((n,e)=>n+e.sets.reduce((a,r)=>a+r.reps,0),0)
  const prs=records({...s,exercises:done})
  return `<div class="panel stack">
    <div class="small muted">${esc(dateText(s))} · ${duration(s.duration)}</div>
    <h2>${esc(s.name)}</h2>
    <div class="tr-stats"><div><strong>${done.length}</strong><small>Упражнения</small></div>
      <div><strong>${done.reduce((sum,e)=>sum+e.sets.length,0)}</strong><small>Подходы</small></div>
      <div><strong>${reps}</strong><small>Повторения</small></div>
      <div><strong>${total.toLocaleString('ru-RU',{maximumFractionDigits:2})}</strong><small>Рабочий объём, кг</small></div>
    </div>
    ${prs.length?'<h3 class="success">Рекорды</h3>'+prs.map(x=>'<div>'+esc(x)+'</div>').join(''):''}
    </div>
    <div>${done.map(e=>`<div class="line"><h3>${esc(e.name)}</h3>
      ${e.notes?`<p class="muted small">${esc(e.notes)}</p>`:''}
      ${e.sets.map((r,j)=>`<div class="between small tr-resultline">
        <span class="muted">${r.warmup?'Разминка':j+1}</span><b>${esc(description(e,r,false))}</b>
        <span class="muted">${duration(r.rest)}</span>
      </div>`).join('')}
    </div>`).join('')}</div>`
}
function editEntry(original,finish,cancel){
  const item=original?clone(original):{
    id:id(),name:'Тренировка',date:today(),programId:'',dayId:'',duration:0,started:Date.now(),notes:'',exercises:[]
  }
  editDay(item,async data=>{
    if(data.date>today())return toast('Выберите сегодняшнюю или прошедшую дату')
    if(original?.scheduled===original?.date && original)data.scheduled=data.date
    const index=original?state.history.indexOf(original):state.history.length
    if(index<0)return toast('Запись уже удалена')
    state.history[index]=data
    try{await save(true)}catch{
      if(original)state.history[index]=original
      else state.history=state.history.filter(item=>item!==data)
      return
    }
    finish(data)
  },cancel,'history')
}

export function showEntry(item,backTo){
  const refresh=data=>showEntry(data,backTo)
  screen(({b,i,back})=>back('Тренировка',backTo,i('Экспорт записи',()=>jsonFile('тренировка',{history:[item]}),'download'))+
    details(item)+(item.notes?'<p class="tr-notes">'+esc(item.notes)+'</p>':'')+
    b('Редактировать',()=>editEntry(item,refresh,()=>refresh(item)),'btn','edit')+
    b('Удалить запись',async()=>{
      if(await confirmBox('Удалить запись из истории?','Удалить')){
        state.history=state.history.filter(s=>s!==item)
        await save(true)
        backTo()
      }
    },'btn danger','trash'))
}
export function history(backTo,filter={text:'',from:'',to:'',exercise:''}){
  const refresh=()=>history(backTo,filter)
  const names=[...new Set(state.history.flatMap(s=>s.exercises.map(e=>e.name)))].sort((a,b)=>a.localeCompare(b,'ru'))
  if(!names.includes(filter.exercise))filter.exercise=''
  const sessions=[...state.history].sort((a,b)=>b.date.localeCompare(a.date)||b.started-a.started)
  const norm=s=>s.toLocaleLowerCase('ru').replaceAll('ё','е')
  let selected=[]
  const root=screen(({b,i,back,input,select})=>back('История',backTo,
    i('Добавить вручную',()=>editEntry(null,data=>showEntry(data,refresh),refresh),'plus'))+
    (sessions.length?
      input('Поиск',filter,'text','search','placeholder="Тренировка или упражнение"',()=>apply())+
      `<details class="tr-details" ${filter.from||filter.to||filter.exercise?'open':''}>
        <summary>Фильтры</summary>
        <div class="stack">
          ${select('Упражнение',filter,'exercise',{'':'Все',...Object.fromEntries(names.map(x=>[x,x]))},()=>apply())}
          <div class="grid2">${input('С',filter,'from','date','',()=>apply())}${input('По',filter,'to','date','',()=>apply())}</div>
          ${b('Сбросить',()=>history(backTo),'btn')}
        </div>
      </details>`:'')+
    '<p class="empty" hidden>'+(sessions.length?'Ничего не найдено':'Здесь появятся завершённые тренировки')+'</p>'+
    '<div>'+sessions.map(s=>b(`<span class="grow"><small>${esc(dateText(s))} · ${duration(s.duration)}</small>${esc(s.name)}
      <small>${exerciseCount(s)} · ${setCount(s)}</small></span>${icon('right',18)}`,
      ()=>showEntry(s,refresh),'tr-link line full tr-result')).join('')+'</div>'+
    b('Добавить вручную',()=>editEntry(null,data=>showEntry(data,refresh),refresh),'btn','plus')+
    (sessions.length?b('Экспорт выборки',()=>{
      if(!selected.length)return toast('Нет записей для экспорта')
      jsonFile('история',{history:selected})
    },'btn','download'):''))
  function apply(){
    selected=[]
    root.querySelectorAll('.tr-result').forEach((el,k)=>{
      const s=sessions[k]
      const visible=(!filter.from||s.date>=filter.from) && (!filter.to||s.date<=filter.to) &&
        (!filter.exercise||s.exercises.some(e=>e.name===filter.exercise)) &&
        norm([s.name,...s.exercises.map(e=>e.name)].join(' ')).includes(norm(filter.text.trim()))
      el.hidden=!visible
      if(visible)selected.push(s)
    })
    root.querySelector('.empty').hidden=selected.length>0
  }
  apply()
}


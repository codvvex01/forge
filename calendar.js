import {state,save,today,iso,dateLabel,id,esc,icon,sheet,closeSheet,go,toast} from './core.js'
export const weekday=d=>new Date(d+'T12:00').getDay()||7
export const add=(date,n)=>{let d=new Date(date+'T12:00');d.setDate(d.getDate()+n);return iso(d)}
export const program=()=>state.programs.find(p=>p.id===state.activeId&&!p.archived)
export const doneAt=date=>state.history.filter(s=>s.date===date)
export function plan(date){
 const list=[]
 for(const day of program()?.days||[]){
  const moves=state.moves.filter(m=>m.day===day.id)
  if(day.weekday===weekday(date)&&!moves.some(m=>m.from===date))list.push({day,date,from:date})
  for(const move of moves.filter(m=>m.to===date))list.push({day,date,from:move.from,move})
 }
 return list.map(item=>({...item,done:state.history.some(h=>h.dayId===item.day.id&&(h.scheduled||h.date)===date)}))
}
export function upcoming(date){
 const list=[]
 if(!program()?.days.length)return list
 const horizon=14+7*(state.moves.length+state.history.filter(h=>h.scheduled>=date).length)
 for(let n=0;n<horizon&&list.length<3;n++)list.push(...plan(add(date,n)).filter(i=>!i.done))
 return list
}
export function week(start,count,selected,month=false){
 return Array.from({length:count},(_,i)=>{
 const d=add(start,i),list=plan(d),done=doneAt(d).length
 const mark=done||list.some(i=>i.done)?'Выполнено':list.length?(d<today()&&d>=state.created?'Пропущено':list.some(l=>l.move)?'Перенесено':'По плану'):'Отдых'
 return `<button data-date="${d}" aria-label="${dateLabel(d)}, ${mark}" class="${selected===d?'chosen':''} ${month&&d.slice(0,7)!==selected.slice(0,7)?'outside':''}"><span>${['Пн','Вт','Ср','Чт','Пт','Сб','Вс'][i%7]}</span><b>${+d.slice(-2)}</b><i data-mark="${mark}"></i></button>`
 }).join('')
}
export async function begin(item){
 if(state.session)return go(1)
 if(!item)return go(1,'programs')
 if(!item.day.exercises.length)return go(1,'programs')
 const {startWorkout}=await import('./training.js')
 closeSheet();await startWorkout(item.day,item.date,program().id)
}
export function calendar(date=today(),month=true){
 const first=month?date.slice(0,8)+'01':date,start=add(first,1-weekday(first))
 const list=plan(date),finished=doneAt(date)
 const moved=state.moves.filter(m=>m.from===date&&program()?.days.some(d=>d.id===m.day))
 const early=list.filter(i=>i.done).flatMap(i=>state.history.filter(h=>h.scheduled===date&&h.date!==date&&h.dayId===i.day.id))
 const d=sheet(`<h2>Календарь</h2><section class="stack schedule">
 <div class="tabs"><button class="${month?'':'active'}">Неделя</button><button class="${month?'active':''}">Месяц</button></div>
 <div class="between"><button class="circle" aria-label="Назад">${icon('chevronLeft')}</button><h3 style="text-transform:capitalize">${new Date(date+'T12:00').toLocaleDateString('ru-RU',{month:'long',year:'numeric'})}</h3><button class="circle" aria-label="Вперёд">${icon('right')}</button></div>
 <div class="week monthly">${week(start,month?42:7,date,month)}</div>
 <div class="between selectedDate"><h2>${dateLabel(date)}</h2><button id="now" class="muted">Сегодня</button></div>
 ${!list.length&&!finished.length?`<p class="row muted">${icon('moon',18)} День отдыха</p>`:''}
 ${early.map(s=>`<button class="between success" data-hist>${esc(s.name)} · Выполнено ${dateLabel(s.date)} ${icon('check')}</button>`).join('')}
 ${finished.map(s=>`<button class="between success" data-hist>${esc(s.name)} · Выполнено ${icon('check')}</button>`).join('')}
 ${moved.map(m=>`<p class="muted">${esc(program().days.find(d=>d.id===m.day).name)} · перенесено на ${dateLabel(m.to)}</p>`).join('')}
 ${list.map((i,n)=>i.done?'':`<section class="stack line"><h3>${esc(i.day.name)}</h3><span class="muted small">${date<today()&&date>=state.created?'Пропущено':i.move?'Перенесено с '+dateLabel(i.from):'По плану'}</span><div class="grid2"><button data-begin="${n}" class="btn primary">${state.session?'Продолжить':'Начать'}</button><button class="btn" data-move="${n}">Перенести</button></div></section>`).join('')}
 </section>`)
 d.querySelectorAll('.tabs button').forEach((b,i)=>b.onclick=()=>calendar(date,!!i))
 d.querySelectorAll('.between .circle').forEach((b,i)=>b.onclick=()=>{const v=i?1:-1;const t=new Date(first+'T12:00');t.setMonth(t.getMonth()+v);calendar(month?iso(t):add(date,v*7),month)})
 d.querySelector('#now').onclick=()=>calendar(today(),month)
 d.querySelectorAll('[data-date]').forEach(b=>b.onclick=()=>calendar(b.dataset.date,month))
 d.querySelectorAll('[data-begin]').forEach(b=>b.onclick=()=>begin(list[b.dataset.begin]))
 d.querySelectorAll('[data-hist]').forEach(b=>b.onclick=()=>go(1,'history'))
 d.querySelectorAll('[data-move]').forEach(b=>b.onclick=()=>{
  const item=list[b.dataset.move]
  const box=sheet(`<h2>Перенести тренировку</h2><form class="stack"><h3>${esc(item.day.name)}</h3><label>Новая дата<input type="date" value="${date}" required></label><p class="muted small">Расписание программы останется прежним.</p><button class="btn primary">Сохранить</button></form>`)
  box.querySelector('form').onsubmit=async e=>{
   e.preventDefault();const to=box.querySelector('input').value
   if(to!==date&&plan(to).some(i=>i.day.id===item.day.id))return toast('Эта тренировка уже есть в выбранный день')
   state.moves=state.moves.filter(m=>m.id!==item.move?.id)
   if(to!==item.from)state.moves.push({id:id(),from:item.from,to,day:item.day.id})
   await save(true);go(0)
  }
 })
}

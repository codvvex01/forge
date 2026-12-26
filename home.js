import {state,today,dateLabel,esc,icon,go,toast} from './core.js'
import {plan,week,weekday,add,calendar,begin,upcoming,program,doneAt} from './calendar.js'
import {exerciseCount,setCount} from './editor.js'
import {volume,latestRecord,fmt} from './stats.js'
import {timer,stopwatch,plates} from './tools.js'
const logo=`<svg width="35" height="31" viewBox="0 0 42 36" aria-hidden="true"><path fill="currentColor" d="M1 33 12 3h9L10 33zM19 17 31 3h11L27 19l6 14H22l-5-12z"/></svg>`
const headerDate=new Intl.DateTimeFormat('ru-RU',{weekday:'short',day:'numeric',month:'long'})
export function home(host){
 const now=today(),start=add(now,1-weekday(now)),p=program(),s=state.session,up=upcoming(now)
 const complete=plan(now).some(i=>i.done)
 const sameSession=i=>s && i.day.id===s.dayId && i.date===(s.scheduled||s.date)
 const item=up.find(i=>i.date===now)
 const focus=item?.day
 const next=up.find(i=>i!==item&&!sameSession(i))
 const scheduled=!!p?.days.length
 const rest=scheduled&&!item&&!complete
 const recent=state.history.filter(h=>h.date>=start&&h.date<=now)
 const record=latestRecord(state.history)
 const hour=new Date().getHours(),greeting=hour<5?'Доброй ночи':hour<12?'Доброе утро':hour<18?'Добрый день':'Добрый вечер'
 const title=focus?.name||(complete?'Тренировка завершена':rest?'День отдыха':p?'Нет тренировок':'Выберите программу')
 const tag=focus?'Сегодня':complete?'Выполнено':rest?'Восстановление':'Тренировки'
 const date=headerDate.format(new Date())
 const nums=[['Тренировки',recent.length],['Подходы',recent.reduce((a,h)=>a+h.exercises.reduce((v,e)=>v+e.sets.filter(r=>r.done&&!r.warmup).length,0),0)],['Объём, кг',fmt(recent.reduce((a,h)=>a+volume(h.exercises),0))]]
 const days=Array.from({length:7},(_,i)=>plan(add(start,i))).flat()
 const progress=days.length?days.filter(x=>x.done).length/days.length:0
 const [first,second]=title.split(/: (.*)/s)
 const status=(focus||rest)&&doneAt(now).length?'<span class="success">'+icon('check',16)+' Выполнено</span>':''
 const recovery=rest||(!focus&&complete)
 const label=next?(next.date===now?'Сегодня':next.date===add(now,1)?'Завтра':'Следующая')+' · '+dateLabel(next.date):''
 host.innerHTML=`<section class="home" data-date-local="${now}">
 <header class="between"><div class="homeIdentity"><div class="brand">${logo}kgrv</div><button id="date">${date}</button></div><div class="row"><button class="circle" aria-label="Календарь" id="cal">${icon('calendar',19)}</button>
 <button class="circle aiLaunch" data-ai="claude" aria-label="Claude"><img src="./ai/claude.svg" width="23" height="23" alt=""></button>
 <button class="circle aiLaunch" data-ai="chatgpt" aria-label="ChatGPT"><img src="./ai/openai.svg" width="22" height="22" alt=""></button></div></header>
 <div class="between greeting wrap"><h1>${greeting}${state.profile.name?', '+esc(state.profile.name):''}!</h1>${status}</div>
 <div class="week">${week(start,7,now)}</div>
 <div class="dashboard"><div class="focusCol">
 <article class="hero${recovery?' recovery':''}">
 <img class="heroArt" fetchpriority="high" decoding="async" src="./${recovery?'recovery':'chrome'}.webp" alt="">
 <div class="eyebrow">${recovery?icon(rest?'moon':'check',17):'<i></i>'}${tag}</div>
 <h2 class="${first.length>13?'is-long':''}">${rest?'День<br>отдыха':esc(first)}${second?'<br>'+esc(second):''}</h2>
 ${focus?`<p class="load"><span>${exerciseCount(focus)}</span><i>·</i><span>${setCount(focus)}</span></p>`:
 recovery?`<p>${rest?'Сегодня без силовой нагрузки.':'Время для восстановления.'}</p>`:'<p>Создайте своё расписание</p>'}
 ${!s&&!recovery?`<button class="btn primary" id="begin">${icon('play',16)}${focus?'Начать тренировку':'К программам'}</button>`:''}
 </article>
 ${s?`<button class="row full resumeSession" id="resume"><span class="resumeIcon">${icon('play',18)}</span><span class="grow"><small>${s.pausedAt?'На паузе':'Незавершённая тренировка'}</small><strong>Продолжить · ${esc(s.name)}</strong></span>${icon('right',17)}</button>`:''}
 ${next?`<button class="row full following" id="next"><span class="miniPlate"><img decoding="async" src="./forge.webp" alt=""></span><div class="grow"><div class="muted small">${label}</div><h3>${esc(next.day.name)}</h3></div>${icon('right',17)}</button>`:''}</div>
 <aside><div class="shortcuts glass">${[['hourglass','Таймер'],['timer','Секундомер'],['plates','Блины']].map(([key,v])=>`<button class="quick">${icon(key,25)}${v}</button>`).join('')}</div>
 <button class="between full statTitle" id="stats"><h2>За неделю</h2>${icon('arrowUpRight',20)}</button>
 <div class="sums"><div class="weekRing" aria-label="По плану выполнено ${days.filter(x=>x.done).length} из ${days.length}"><svg viewBox="0 0 80 80"><circle cx="40" cy="40" r="34" fill="none" stroke="#432014" stroke-width="8"/><circle cx="40" cy="40" r="34" fill="none" stroke="var(--accent)" stroke-width="8" pathLength="100" stroke-dasharray="${progress*100} 100" transform="rotate(-90 40 40)"/></svg>${icon('bolt',26)}</div>
 ${nums.map(([label,n])=>`<div><b>${n}</b><span>${label}</span></div>`).join('')}</div>
 <button class="row full latest" id="latest">${icon('cup',25)}<div class="grow"><div class="small muted">Последний рекорд</div>${esc(record||'Пока нет рекордов')}</div>${icon('right',18)}</button></aside></div></section>`
 const on=(sel,fn)=>host.querySelectorAll(sel).forEach((b,i)=>b.onclick=()=>fn(b,i))
 on('#date,#cal',()=>calendar());on('[data-date]',b=>calendar(b.dataset.date,false))
 on('[data-ai]',async b=>{
  try{const ai=await import('./ai/chat.js');if(b.isConnected)await ai.openAssistant(b.dataset.ai)}
  catch{toast('Не удалось открыть чат. Проверьте офлайн-файлы и доступ к хранилищу.')}
 })
 on('#resume',()=>go(1));on('#begin',()=>today()===now?begin(item):home(host));on('#next',()=>calendar(next.date,false))
 on('.quick',(_,i)=>[timer,stopwatch,plates][i]());on('#stats,#latest',()=>go(2))
}

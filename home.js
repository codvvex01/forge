import {state,today,dateLabel,esc,icon,go} from './core.js'
import {plan,week,weekday,add,calendar,begin,upcoming,program,doneAt} from './calendar.js'
import {exerciseCount,setCount} from './editor.js'
import {volume,records,fmt} from './stats.js'
import {timer,stopwatch,plates} from './tools.js'
const logo=`<svg width="35" height="31" viewBox="0 0 42 36" aria-hidden="true"><path fill="currentColor" d="M1 33 12 3h29l-5 8H18L10 33zm14 0 7-18h12l-5 8h-2l-4 10z"/></svg>`
export function home(host){
 const now=today(),start=add(now,1-weekday(now)),p=program(),s=state.session,up=upcoming(now)
 const item=up[0],focus=s||item?.day,done=doneAt(now),next=s?up.find(i=>i.day.id!==s.dayId||i.date!==s.date):up[1]
 const hist=[...state.history].sort((a,b)=>b.date.localeCompare(a.date)||b.started-a.started),recent=hist.filter(h=>h.date>=start&&h.date<=now)
 let record
 for(const row of hist){record=records(row)[0];if(record)break}
 const hour=new Date().getHours(),greeting=hour<5?'Доброй ночи':hour<12?'Доброе утро':hour<18?'Добрый день':'Добрый вечер'
 const title=focus?.name||(p?'Нет тренировок':'Выберите программу')
 const when=i=>i.date===now?'Сегодня':i.date===add(now,1)?'Завтра':dateLabel(i.date)
 const tag=s?(s.pausedAt?'На паузе':'Идёт тренировка'):item?item.date===now?'Сегодня':when(item):'Тренировки'
 const date=new Date().toLocaleDateString('ru-RU',{weekday:'short',day:'numeric',month:'long'})
 const nums=[['Тренировки',recent.length],['Подходы',recent.reduce((a,h)=>a+h.exercises.reduce((v,e)=>v+e.sets.filter(r=>r.done&&!r.warmup).length,0),0)],['Объём, кг',fmt(recent.reduce((a,h)=>a+volume(h.exercises),0))]]
 const days=Array.from({length:7},(_,i)=>plan(add(start,i))).flat()
 const progress=days.length?days.filter(x=>x.done).length/days.length:0
 const [first,second]=title.split(/: (.*)/s)
 const status=s?'':done.length?'<span class="success">'+icon('check',16)+' Выполнено</span>':item?.date!==now&&p?'<span>'+icon('moon',15)+' День отдыха</span>':''
 host.innerHTML=`<section class="home">
 <header class="between"><div class="brand">${logo}FORGE</div><div class="row"><button id="date">${date}</button><button class="circle" aria-label="Календарь" id="cal">${icon('calendar',19)}</button></div></header>
 <div class="between greeting wrap"><h1>${greeting}${state.profile.name?', '+esc(state.profile.name):''}!</h1>${status}</div>
 <div class="week">${week(start,7,now)}</div>
 <div class="dashboard"><div class="focusCol">
 <article class="hero">
 <img class="heroArt" fetchpriority="high" src="./assets/chrome.webp" alt="">
 <div class="eyebrow"><i></i>${esc(tag)}${item&&!s&&item.date!==now&&item.date===add(now,1)?' · '+dateLabel(item.date):''}</div>
 <h2 class="${first.length>13?'is-long':''}">${esc(first)}${second?'<br>'+esc(second):''}</h2>
 <p>${focus?exerciseCount(focus)+'<i>·</i>'+setCount(focus):'Создайте своё расписание'}</p>
 <button class="btn primary" id="begin">${icon('play',16)}${s?'Продолжить':focus?'Начать тренировку':'К программам'}</button>
 </article>
 ${next?`<button class="row full following" id="next"><span class="miniPlate"><img src="./assets/forge.webp" alt=""></span><div class="grow"><div class="muted small">Следующая · ${when(next)}</div><h3>${esc(next.day.name)}</h3></div>${icon('right',17)}</button>`:''}</div>
 <aside><div class="shortcuts glass">${[['hourglass','Таймер'],['timer','Секундомер'],['plates','Блины']].map(([key,v])=>`<button class="quick">${icon(key,25)}${v}</button>`).join('')}</div>
 <button class="between full statTitle" id="stats"><h2>За неделю</h2>${icon('arrowUpRight',20)}</button>
 <div class="sums"><div class="weekRing" aria-label="По плану выполнено ${days.filter(x=>x.done).length} из ${days.length}"><svg viewBox="0 0 80 80"><circle cx="40" cy="40" r="34" fill="none" stroke="#432014" stroke-width="8"/><circle cx="40" cy="40" r="34" fill="none" stroke="var(--accent)" stroke-width="8" pathLength="100" stroke-dasharray="${progress*100} 100" transform="rotate(-90 40 40)"/></svg>${icon('bolt',26)}</div>
 ${nums.map(([label,n])=>`<div><b>${n}</b><span>${label}</span></div>`).join('')}</div>
 <button class="row full latest" id="latest">${icon('cup',25)}<div class="grow"><div class="small muted">Последний рекорд</div>${esc(record||'Пока нет рекордов')}</div>${icon('right',18)}</button></aside></div></section>`
 const on=(sel,fn)=>host.querySelectorAll(sel).forEach((b,i)=>b.onclick=()=>fn(b,i))
 on('#date,#cal',()=>calendar());on('[data-date]',b=>calendar(b.dataset.date,false))
 on('#begin',()=>begin(item));on('#next',()=>calendar(next.date,false))
 on('.quick',(_,i)=>[timer,stopwatch,plates][i]());on('#stats,#latest',()=>go(2))
}

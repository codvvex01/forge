import {signal} from './signals.js'
import {records} from './stats.js'
import { state, save, today, dateLabel, id, esc, icon, toast, confirmBox, go } from './core.js'
import { startRest, tick } from './tools.js'
import { description, target, weighted, loadLabel, makeSet } from './catalog.js'
import { screen, bindHost, warmupSets, noun, exerciseCount, setCount, clone, editProgram, editDay, editExercise, programs, weekdays, chooseExercise } from './editor.js'
import { history, showEntry, details, completed, duration } from './history.js'

const entries=s=>s.exercises.flatMap((e,j)=>e.sets.map((set,k)=>({e,set,j,k})))
const pending=x=>!x.set.done && !x.set.skipped
const durationOf=s=>Math.max(0,Math.floor(((s.pausedAt||Date.now())-s.started-(s.pauseMs||0))/1000))
function focus(s,key){
  const rows=entries(s)
  s.current=(rows.find(x=>x.set.id===key)||rows.find(pending))?.set.id||''
}
function advance(s,current){
  const all=entries(s),n=all.findIndex(x=>x.set===current)
  focus(s,all.slice(n+1).find(pending)?.set.id)
}
export async function startWorkout(day,isoDate=today(),programId=''){
  if(state.session){go(1);return}
  if(!day?.exercises.some(e=>e.sets.length))return toast('Добавьте упражнение с подходами')
  const s={
    id:id(),name:day.name,date:today(),scheduled:isoDate,dayId:day.id||'',programId,
    exercises:clone(day.exercises),started:Date.now(),duration:0,pauseMs:0,pausedAt:0,notes:day.notes||''
  }
  for(const {set} of entries(s)){
    set.done=false
    delete set.skipped
    delete set.draft
    delete set.plan
  }
  focus(s)
  state.session=s
  try{await save()}catch{state.session=null;return}
  signal('start')
  go(1)
}

export function renderTraining(host,view='main'){
  bindHost(host)
  if(view==='history')return history(main)
  if(view==='programs')return programs(main)
  if(state.session)return session()
  main()
}
const ordinal=n=>String(n+1).padStart(2,'0')
function main(){
  const p=state.programs.find(p=>p.id===state.activeId)
  const day=(new Date().getDay()||7)
  const one=()=>editDay({name:'Разовая тренировка',exercises:[]},d=>startWorkout(d),main,'session')
  const all=p?.days.flatMap(d=>d.exercises)||[]
  screen(({b,i})=>
    `<header class="between tr-head"><h1>Тренировки</h1>${i('История',()=>history(main),'history')}</header>
    ${state.session?b('Продолжить тренировку',session,'btn primary','play'):''}
    <div class="tr-schedule">
      <section class="stack">
        ${p?`<div class="tr-program">
          <div class="tr-kicker">Активная программа</div>
          <div class="row"><h2 class="tr-display">${esc(p.name)}</h2>
          ${i('Редактировать программу',()=>editProgram(p,main),'edit','tr-icon')}</div>
        </div>
        <div class="tr-totals">
          <div><strong>${p.days.length}</strong><small>Тренировки</small></div>
          <div><strong>${all.length}</strong><small>Упражнения</small></div>
          <div><strong>${all.reduce((n,e)=>n+e.sets.length,0)}</strong><small>Подходы</small></div>
        </div>`:
        `<p class="empty">Выберите программу в списке или создайте новую.</p>${b('Новая программа',()=>editProgram(null,main),'btn primary','plus')}`}
        <div class="tr-tools">
          ${b('Программы',()=>programs(main),'btn','bar')}
          ${b('Разовая',()=>state.session?toast('Сначала завершите текущую тренировку'):one(),'btn','plus',state.session?'disabled':'')}
        </div>
      </section>
      <section>
        ${p?`<div class="tr-days">${p.days.map((d,n)=>b(
          `<span class="tr-daynum">${ordinal(n)}</span>
           <span class="grow"><small class="tr-kicker">${weekdays[d.weekday-1]}${day===d.weekday?' · сегодня':''}</small>
           <span class="tr-name">${esc(d.name)}</span><small>${exerciseCount(d)} · ${setCount(d)}</small></span>${icon('right',18)}`,
          ()=>preview(d,p),'tr-link full line '+(day===d.weekday?'tr-today':''),'',`aria-label="Открыть ${esc(d.name)}"`)).join('')}</div>
          ${p.days.length?'':b('Добавить дни',()=>editProgram(p,main),'btn full','plus')}`:''}
        ${b('История тренировок',()=>history(main),'btn full tr-archive','history')}
      </section>
    </div>`)
}

function preview(day,p){
  screen(({b,back,i})=>back(weekdays[day.weekday-1],main,i('Редактировать день',()=>
    editDay(day,async data=>{
      p.days[p.days.indexOf(day)]=data
      await save(true)
      preview(data,p)
    },()=>preview(day,p)),'edit'))+
    `<div class="tr-schedule">
      <div class="stack">
        <div class="tr-hero"><span class="tr-kicker">${esc(p.name)}</span>
        <h1 class="tr-display">${esc(day.name)}</h1>
        <p class="muted small">${exerciseCount(day)} · ${setCount(day)}</p></div>
        ${day.notes?`<p class="tr-notes">${esc(day.notes)}</p>`:''}
        ${state.session?b('Продолжить текущую тренировку',session,'btn primary','play'):
          b('Начать тренировку',()=>startWorkout(day,today(),p.id),'btn primary','play')}
      </div>
      <div>${day.exercises.map((e,j)=>`<div class="tr-ex line"><div class="tr-index">${ordinal(j)}</div><div>
        <h3>${esc(e.name)}</h3><small>${esc(e.muscle)} · ${esc(e.equipment)}</small>
        ${e.sets.map((s,k)=>`<div class="tr-resultline"><span>${s.warmup?'Разм.':ordinal(k)}</span>
        <b>${esc(description(e,s))}</b><span>${icon('timer',14)} ${duration(s.rest)}</span></div>`).join('')}
      </div></div>`).join('')}</div>
    </div>`)
}

// Comparable sets only. A bodyweight result cannot be reused as a load,
// nor can a total barbell weight silently become a single dumbbell weight.
function previous(e,set){
  const ordinal=e.sets.filter(s=>s.warmup===set.warmup).indexOf(set)
  const rows=[]
  for(const item of [...state.history].sort((a,b)=>b.date.localeCompare(a.date)||b.started-a.started)){
    const prev=item.exercises.find(x=>x.name===e.name && x.equipment===e.equipment && x.mode===e.mode && (!weighted(e)||x.factor===e.factor))
    const result=prev?.sets.filter(s=>s.done && s.warmup===set.warmup)[ordinal]
    if(!result)continue
    let weight=result.weight
    if(weight!=null && prev.unit!==e.unit)weight=+(weight*(prev.unit==='кг'?1/.45359237:.45359237)).toFixed(3)
    rows.push({date:item.date,weight,reps:result.reps})
    if(rows.length===4)break
  }
  return rows
}
function newDraft(e,set,prev){
  const auto=state.settings.autofill && !set.done
  const last=e.sets.slice(0,e.sets.indexOf(set)).reverse().find(s=>s.done && s.warmup===set.warmup)
  return {
    weight:set.weight??(auto?prev?.weight??last?.weight??null:null),
    reps:(auto?prev?.reps:null)??set.reps,rest:set.rest
  }
}
let clockWake
function refreshClock(root,s){
  clearTimeout(clockWake)
  const timer=root.querySelector('.tr-clock')
  if(!timer)return
  const update=()=>{
    if(!timer.isConnected || state.session!==s)return
    if(document.hidden){
      document.addEventListener('visibilitychange',update,{once:true})
      return
    }
    const text=duration(durationOf(s))
    if(timer.textContent!==text)timer.textContent=text
    if(!s.pausedAt)clockWake=setTimeout(update,1000-(Date.now()-s.started-s.pauseMs)%1000)
  }
  update()
}

async function applySession(s,updateTimer){
  if(updateTimer!=null)startRest(updateTimer,'rest',false)
  s.duration=durationOf(s)
  await save()
  if(state.session===s && document.querySelector('.tr-session'))session()
}

function session(){
  const s=state.session
  if(!s)return main()
  const rows=entries(s)
  const done=rows.filter(x=>x.set.done).length
  const cur=rows.find(x=>x.set.id===s.current)||rows.find(pending)
  const paused=!!s.pausedAt
  const pause=async()=>{
    if(paused){s.pauseMs+=Date.now()-s.pausedAt;s.pausedAt=0}
    else s.pausedAt=Date.now()
    await applySession(s)
  }
  const jump=async key=>{
    focus(s,key)
    await applySession(s)
  }
  const editSession=()=>editDay(s,async data=>{
    // Preserve clock and pause data even if the editor was open for a long time.
    s.exercises=data.exercises
    s.notes=data.notes
    s.name=data.name
    focus(s,s.current)
    await save()
    session()
  },session,'session')
  const add=()=>chooseExercise(session,e=>editExercise(e,async data=>{
    s.exercises.push(data)
    focus(s,data.sets[0].id);await save();session()
  },session,'session'))
  const discard=async()=>{
    if(!await confirmBox('Отменить тренировку и удалить её незаписанные результаты?','Отменить тренировку'))return
    const timer=state.rest
    state.session=null;startRest(0)
    try{await save(true)}catch{state.session=s;state.rest=timer;tick();return}
    main()
  }
  const root=screen(ui=>{
    const {b,i,notes,back}=ui
    return `<div class="tr-session">
        ${back(s.name,main,i(paused?'Продолжить тренировку':'Пауза',pause,paused?'play':'pause'))}
        <div class="between tr-sessionbar">
          <div><small class="tr-kicker">${paused?'Пауза':'Время'}</small><div class="tr-clock">${duration(durationOf(s))}</div></div>
          <div><small class="tr-kicker">Подходы</small><span class="tr-fraction"><b>${done}</b> / ${rows.length}</span></div>
        </div>
        <div class="tr-progress" role="progressbar" aria-label="Завершённые подходы" aria-valuenow="${done}" aria-valuemin="0" aria-valuemax="${rows.length||1}">
          ${rows.map(({set})=>`<i class="${set.done?'tr-done':set===cur?.set?'tr-now':set.skipped?'tr-skip':''}"></i>`).join('')}
        </div>
      </div>
      <div class="tr-live">
      <section class="stack">
      ${paused?`<p class="tr-hold">Тренировка на паузе</p>${b('Продолжить',pause,'btn primary','play')}`:
        cur?activeCard(ui,s,cur,jump):'<h2 class="tr-hold">План пройден</h2>'}
      ${done?b('Завершить тренировку',()=>review(s),'btn '+(!cur?'primary':''),'check'):''}
      </section>
      <section class="stack">
      <div class="between tr-section"><h2>План тренировки</h2>${i('Редактировать план',editSession,'edit')}</div>
      <div>${s.exercises.map((e,j)=>`
        <div class="tr-ex line">
          <span class="tr-index">${ordinal(j)}</span>
          <div><h3>${esc(e.name)}</h3>
          <div class="tr-setlist">${e.sets.map((set,k)=>{
            const isCurrent=cur?.set===set
            const status=set.done?'Выполнен':set.skipped?'Пропущен':isCurrent?'Текущий':'По плану'
            const glyph=set.done?'check':set.skipped?'skip':isCurrent?'play':'right'
            return b(`<span>${set.warmup?'Разм.':ordinal(k)}</span><b>${esc(description(e,set,!set.done))}</b>${icon(glyph,16)}`,
              ()=>jump(set.id),'tr-set '+(set.done?'success ':set.skipped?'tr-skipped ':'')+(isCurrent?'tr-current':''),
              '',`aria-label="Подход ${k+1} · ${esc(e.name)}" aria-description="${status}" aria-current="${isCurrent}"`)
          }).join('')}</div>
        </div></div>`).join('')}</div>
      ${b('Добавить упражнение',add,'btn','plus')}
      ${notes(s,()=>save())}
      ${b('Отменить тренировку',discard,'danger')}
      </section></div>`
  })
  refreshClock(root,s)
}

function activeCard({root,b,i,input,valid},s,{e,set,j,k},jump){
  const prev=previous(e,set)
  const d=set.draft??newDraft(e,set,prev[0])
  const difference=()=>{
    if(!prev.length)return ''
    const x=prev[0]
    const delta=n=>(n>0?'+':'')+Number(n.toFixed(3))
    const parts=[]
    if(weighted(e)&&d.weight!=null&&x.weight!=null)parts.push(delta(d.weight-x.weight)+' '+loadLabel(e))
    if(d.reps!=null)parts.push(delta(d.reps-x.reps)+' '+target(e))
    return parts.length?'Разница · '+parts.join(' · '):''
  }
  const digits=n=>Math.max(3,String(n??'').length)
  const persist=()=>{
    for(const key of ['weight','reps'])root.querySelector('.tr-'+key)?.style.setProperty('--digits',digits(d[key]))
    set.draft=d
    const output=root.querySelector('.tr-delta')
    if(output)output.textContent=difference()
    save().catch(()=>{})
  }
  const stepper=(key,label,step,min)=>{
    const adjust=sign=>{
      const field=root.querySelector('.tr-'+key+' input')
      d[key]=Math.max(min,+((d[key]||0)+sign*step).toFixed(4))
      field.value=d[key]
      persist()
    }
    return `<div class="tr-step tr-${key}" style="--digits:${digits(d[key])}">
      ${input(label,d,key,'number',`required min="${min}" step="${key==='reps'&&e.mode!=='distance'?1:'any'}" inputmode="decimal" placeholder="—"`,persist)}
      <div class="between">${i('Уменьшить '+label,()=>adjust(-1),'minus','tr-icon')}${i('Увеличить '+label,()=>adjust(1),'plus','tr-icon')}</div>
    </div>`
  }
  const finishSet=async()=>{
    if(!valid())return
    if(!d.reps||weighted(e)&&d.weight==null||d.rest==null)return toast('Проверьте значения подхода')
    if(![d.reps,d.weight??0,d.rest].every(n=>Number.isFinite(n)&&n>=0&&n<=Number.MAX_SAFE_INTEGER))return toast('Проверьте значения подхода')
    const before=clone(s),timer=state.rest
    const update=set.done
    set.plan??={weight:set.weight,reps:set.reps,max:set.max,rest:set.rest}
    set.done=true
    set.weight=weighted(e)?d.weight:null
    set.reps=d.reps
    set.max=d.reps
    set.rest=d.rest
    delete set.skipped
    delete set.draft
    advance(s,set)
    try{
      await applySession(s,!update && state.settings.autoRest?set.rest:null)
      if(!update){
        signal('set')
        if(e.sets.every(x=>x.done))signal('exercise')
        if(state.settings.autoRest&&set.rest)signal('restStart')
      }
    }catch{
      state.session=before
      state.rest=timer
      tick()
      session()
    }
  }
  const skip=async()=>{
    set.skipped=true;advance(s,set);await applySession(s)
  }
  const undo=async()=>{
    if(set.plan)Object.assign(set,set.plan)
    delete set.plan
    set.done=false
    set.draft=d
    await applySession(s,0)
  }
  const prepare=async()=>{
    if(!(d.weight>0))return toast('Сначала введите рабочий вес')
    const warm=warmupSets(d.weight)
    if(!warm.length)return toast('Уменьшите шаг веса в профиле')
    if(!await confirmBox('Добавить разминку? '+warm.map(r=>description(e,r,false)).join(', ')+'.','Добавить'))return
    e.sets.splice(k,0,...warm)
    await jump(warm[0].id)
  }
  const modify=()=>editExercise(e,async x=>{
    s.exercises[j]=x
    focus(s,set.id)
    await save()
    session()
  },session,'session')
  const addSet=async()=>{
    const r={...makeSet(d.reps||set.reps,d.reps||set.reps,d.rest??set.rest),weight:d.weight,warmup:set.warmup}
    e.sets.push(r);await jump(r.id)
  }
  return `<div class="tr-active stack">
    <div class="row tr-currentex"><div class="grow">
      <small class="tr-kicker">Упражнение ${ordinal(j)} / ${s.exercises.length} &nbsp; · &nbsp; ${set.warmup?'Разминка':'Подход'} ${k+1} / ${e.sets.length}</small>
      <h2>${esc(e.name)}</h2></div>${i('Изменить упражнение',modify,'edit')}
    </div>
    ${e.notes?`<p class="tr-notes small">${esc(e.notes)}</p>`:''}
    <div class="tr-plan small">
      <div class="tr-target"><span>План</span> <strong>${esc(description(e,set.plan||set))}</strong></div>
      ${prev.length?`<details class="tr-details"><summary>В прошлый раз · ${esc(description(e,prev[0],false))}</summary>
        ${prev.map(x=>`<div class="between"><span>${esc(dateLabel(x.date))}</span>
        ${b(esc(description(e,x,false)),()=>{set.draft={weight:x.weight,reps:x.reps,rest:d.rest};applySession(s)},'tr-text','refresh')}</div>`).join('')}
      </details><div class="tr-delta muted">${esc(difference())}</div>`:''}
    </div>
    <div class="tr-readouts ${weighted(e)?'grid2':''}">
      ${weighted(e)?stepper('weight','Вес, '+loadLabel(e),+state.settings.step||2.5,0):''}
      ${stepper('reps',e.mode==='time'?'Время, с':e.mode==='distance'?'Дистанция, м':'Повторения',1,1)}
    </div>
    <div class="row tr-rest">${icon('hourglass',18)}
      ${input('Отдых, с',d,'rest','number','required min="0" step="1" inputmode="numeric"',persist)}
      ${b('Начать отдых',()=>{if(d.rest>0){startRest(d.rest);save()}else toast('Укажите длительность отдыха')},'tr-text','play')}
    </div>
    ${b(set.done?'Сохранить подход':'Завершить подход',finishSet,'btn primary full','check')}
    <div class="tr-actions">
      ${set.done?b('Отменить подход',undo,'tr-text','refresh'):b('Пропустить',skip,'tr-text','skip')}
      ${weighted(e)&&state.settings.warmup&&!e.sets.some(r=>r.done||r.warmup)?b('Разминка',prepare,'tr-text'):''}
      ${b('Подход',addSet,'tr-text','plus')}
    </div>
  </div>`
}

function review(s){
  const wasPaused=!!s.pausedAt
  if(!wasPaused)s.pausedAt=Date.now()
  s.duration=durationOf(s)
  save().catch(()=>{})
  const resume=async()=>{
    if(!wasPaused){
      s.pauseMs+=Date.now()-s.pausedAt
      s.pausedAt=0
    }
    await save()
    session()
  }
  const result={...s,exercises:clone(completed(s))}
  const omitted=entries(s).length-entries(result).length
  const finish=async()=>{
    if(!result.exercises.length || state.session!==s)return
    result.notes=s.notes
    delete result.current
    delete result.pauseMs
    delete result.pausedAt
    result.exercises.forEach(e=>e.sets.forEach(r=>{delete r.draft}))
    const timer=state.rest
    state.history.push(result)
    state.session=null
    startRest(0)
    try{await save(true)}catch{
      state.history=state.history.filter(x=>x!==result)
      state.session=s;state.rest=timer;tick()
      return
    }
    signal('finish')
    if(records(result).length)signal('record')
    toast('Тренировка сохранена','workout')
    showEntry(result,main)
  }
  screen(({b,back,notes})=>back('Итоги',resume)+
    (omitted?`<p class="muted small">Незавершённые подходы (${omitted}) в историю не попадут.</p>`:'')+
    details(result)+notes(s,()=>save())+
    b('Сохранить тренировку',finish,'btn primary','check')+
    b('Вернуться к подходам',resume,'btn tr-resume','back'))
}


import { state, save, id, esc, icon, toast, confirmBox, download } from './core.js'
import { exercise, catalog, modes, muscles, gear, target, weighted, loadLabel, makeSet, description } from './catalog.js'

export const weekdays = ['Понедельник','Вторник','Среда','Четверг','Пятница','Суббота','Воскресенье']
export const clone = obj=>JSON.parse(JSON.stringify(obj))
export const noun = (n,words=['подход','подхода','подходов']) => n+' '+words[n%100>10&&n%100<20 ? 2 : n%10===1 ? 0 : n%10>=2&&n%10<=4 ? 1 : 2]
export const exerciseCount = d=>noun(d.exercises.length,['упражнение','упражнения','упражнений'])
export const setCount = d=>noun(d.exercises.reduce((n,e)=>n+e.sets.length,0))
export function jsonFile(name,data){
  download('FORGE-'+name+'.json',new Blob([JSON.stringify({format:'FORGE',version:1,...data},null,2)],{type:'application/json'}))
}

const string = v=>typeof v==='string' && v.trim().length>0
const notesOK = obj=>obj.notes===undefined || typeof obj.notes==='string'
const positive = v=>Number.isFinite(v) && v>=0 && v<=Number.MAX_SAFE_INTEGER
const items = arr=>Array.isArray(arr) && arr.every(x=>x && string(x.id)) && new Set(arr.map(x=>x.id)).size===arr.length
export function validExercise(e) {
  return !!(e && notesOK(e) && string(e.id) && string(e.name) && string(e.muscle) && string(e.equipment) &&
    Object.keys(modes).includes(e.mode) && ['кг','фунт'].includes(e.unit) && [1,2].includes(e.factor) &&
    items(e.sets) && e.sets.every(s=>
      (s.weight===null || positive(s.weight)) && positive(s.reps) && s.reps>0 && positive(s.max) &&
      (s.done || s.max>=s.reps) && positive(s.rest) && Number.isSafeInteger(s.rest) &&
      (e.mode==='distance'||Number.isSafeInteger(s.reps)&&Number.isSafeInteger(s.max)) &&
      typeof s.warmup==='boolean' && typeof s.done==='boolean' && (!s.done||!weighted(e)||s.weight!=null)))
}
export function validProgram(p){
  return !!(p && string(p.id) && string(p.name) && typeof p.archived==='boolean' && items(p.days) &&
    p.days.every(d=>notesOK(d) && string(d.name) && weekdays[d.weekday-1] && Number.isInteger(d.weekday) &&
      items(d.exercises) && d.exercises.every(e=>validExercise(e)&&e.sets.every(s=>!s.done))))
}

// Keep handlers scoped to one screen. No evaluated markup or inline JS in imported data.
let currentHost
export function bindHost(host){currentHost=host}
export function screen(render, keep=false, editor=false){
  const host=currentHost || document.getElementById('app')
  if(!host.isConnected)return document.createElement('section')
  const root=document.createElement('section')
  root.className='tr stack'
  if(editor)root.dataset.editor='open'
  const handlers=[]
  const event=(fn,type='click')=>{
    handlers.push([type,fn])
    return 'data-tr-'+type+'="'+(handlers.length-1)+'"'
  }
  const b=(name,fn,cls='btn',glyph='',attrs='')=>
    `<button type="button" class="${cls}" ${event(fn)} ${attrs}>${glyph?icon(glyph,20):''}${name}</button>`
  const i=(name,fn,glyph,cls='circle')=>b('',fn,cls,glyph,`aria-label="${esc(name)}" title="${esc(name)}"`)
  const input=(label,obj,key,type='text',attrs='',oninput=null)=>
    `<label>${label}<input type="${type}" value="${esc(obj[key]??'')}" ${attrs} ${event(ev=>{
      const el=ev.currentTarget
      obj[key]=type==='number'?(el.value===''?null:Number(el.value)):el.value
      oninput?.(el)
    },'input')}></label>`
  const select=(label,obj,key,entries,update=null)=>`<label>${label}<select ${event(ev=>{
    obj[key]=typeof obj[key]==='number'?Number(ev.target.value):ev.target.value
    update?.()
  },'change')}>${Object.entries(entries).map(([v,n])=>`<option value="${esc(v)}" ${String(obj[key])===v?'selected':''}>${esc(n)}</option>`).join('')}</select></label>`
  const notes=(obj,oninput=null)=>`<label>Заметки<textarea rows="2" placeholder="Добавить заметку" ${event(ev=>{
    obj.notes=ev.target.value;oninput?.()
  },'input')}>${esc(obj.notes||'')}</textarea></label>`
  const back=(name,fn,tools='')=>`<div class="row">${i('Назад',fn,'back')}<h2 class="grow">${esc(name)}</h2>${tools}</div>`
  const valid=()=>[...root.querySelectorAll('input,select,textarea')].every(e=>e.reportValidity())
  const reorders=[]
  const list=(arr,row,redraw)=> {
    reorders.push([arr,redraw])
    const move=(j,n)=>{ arr.splice(n,0,arr.splice(j,1)[0]);redraw() }
    return `<div class="tr-list" data-order="${reorders.length-1}">${arr.map((x,j)=>`
      <div class="tr-item">
        ${row(x,j)}
        ${arr.length>1?`<div class="tr-sort">
          <span class="tr-handle" aria-hidden="true">${icon('grip')}</span>
          ${j?i('Выше',()=>move(j,j-1),'up','tr-icon'):''}
          ${j<arr.length-1?i('Ниже',()=>move(j,j+1),'down','tr-icon'):''}
        </div>`:''}
      </div>`).join('')}</div>`
  }
  root.innerHTML=render({root,event,b,i,input,select,notes,back,valid,list})
  let writing=false
  for (const type of ['click','input','change']) for(const el of root.querySelectorAll('[data-tr-'+type+']')){
    const fn=handlers[el.getAttribute('data-tr-'+type)][1]
    el.addEventListener(type,async ev=>{
      if(!root.isConnected || writing && type==='click')return
      if(type==='click')writing=true
      try{
        await fn(ev)
      }catch(error){
        // Persistence errors are reported by core.save; keep the screen editable for retry.
        console.error(error)
      }finally{
        if(type==='click')writing=false
      }
    })
  }
  for(const listEl of root.querySelectorAll('.tr-list')) sortable(listEl,...reorders[listEl.dataset.order])
  host.replaceChildren(root)
  if(!keep)document.getElementById('app').scrollTop=0
  const title=root.querySelector('h1,h2')
  if(title && !keep){
    title.tabIndex=-1
    title.focus({preventScroll:true})
  }
  return root
}

function sortable(el,arr,redraw){
  el.addEventListener('pointerdown',ev=>{
    const grip=ev.target.closest('.tr-handle')
    if(!grip || !ev.isPrimary || ev.button!==0)return
    ev.preventDefault()
    const rows=[...el.children], row=grip.closest('.tr-item'), from=rows.indexOf(row)
    const boxes=rows.map(r=>r.getBoundingClientRect())
    const centers=boxes.map(box=>box.top+box.height/2)
    const pane=document.getElementById('app'),initial=pane.scrollTop,limit=pane.scrollHeight-pane.clientHeight
    let to=from,y=ev.clientY,frame
    grip.setPointerCapture(ev.pointerId)
    row.classList.add('tr-moving')
    const draw=()=>{
      frame=0
      const speed=y<58?-10:y>innerHeight-115?10:0
      const old=pane.scrollTop,next=Math.max(0,Math.min(limit,old+speed))
      if(speed&&old!==next){pane.scrollTop=next;frame=requestAnimationFrame(draw)}
      const dy=y-ev.clientY+next-initial
      const position=centers[from]+dy
      to=centers.reduce((prev,v,k)=>Math.abs(v-position)<Math.abs(centers[prev]-position)?k:prev,from)
      rows.forEach((r,k)=>{
        const shift=k===from?dy:k>=to && k<from?boxes[from].height:k>from && k<=to?-boxes[from].height:0
        r.style.transform='translateY('+shift+'px)'
      })
    }
    grip.onpointermove=e=>{y=e.clientY;if(!frame)frame=requestAnimationFrame(draw)}
    grip.onlostpointercapture=grip.onpointercancel=grip.onpointerup=e=>{
      cancelAnimationFrame(frame)
      if(e.type==='pointerup'){
        y=e.clientY
        draw()
        cancelAnimationFrame(frame)
      }
      grip.onpointermove=grip.onpointerup=grip.onpointercancel=grip.onlostpointercapture=null
      row.classList.remove('tr-moving')
      rows.forEach(r=>r.style.transform='')
      if(e.type==='pointerup' && to!==from){arr.splice(to,0,arr.splice(from,1)[0]);redraw()}
    }
  })
}

const choices=values=>Object.fromEntries(values.map(x=>[x,x]))
const norm=s=>s.toLocaleLowerCase('ru').replaceAll('ё','е')
export function chooseExercise(backTo,onPick,filter={text:'',muscle:'',equipment:''}){
  const data=[...state.custom,...catalog]
  const refresh=()=>chooseExercise(backTo,onPick,filter)
  const create=()=> {
    const x={name:filter.text.trim(),muscle:filter.muscle||muscles[0],equipment:filter.equipment||gear[0],mode:'weight'}
    screen(({b,input,back,select,valid})=>back('Своё упражнение',refresh)+input('Название',x,'name','text','required')+
      select('Группа мышц',x,'muscle',choices(muscles))+select('Оборудование',x,'equipment',choices(gear))+
      select('Нагрузка',x,'mode',modes)+b('Добавить',async()=>{
        if(!valid()||!string(x.name))return toast('Укажите название')
        x.name=x.name.trim()
        if(data.some(e=>norm(e.name)===norm(x.name)))return toast('Это название уже есть в каталоге')
        state.custom.push({...x,id:id()})
        await save()
        onPick(exercise(x,state.settings.unit))
      },'btn primary','plus'),false,true)
  }
  const root=screen(({b,i,back,input,select})=>back('Каталог',backTo,i('Своё упражнение',create,'plus'))+
    input('Поиск',filter,'text','search','placeholder="Название упражнения"',()=>apply())+
    '<div class="grid2">'+select('Мышцы',filter,'muscle',{'':'Все',...choices(muscles)},()=>apply())+
    select('Оборудование',filter,'equipment',{'':'Любое',...choices(gear)},()=>apply())+'</div>'+
    b('Своё упражнение',create,'btn','plus')+
    '<p class="empty" hidden>Ничего не найдено</p><div>'+data.map(x=>`
      <div class="tr-result row line">
        ${b(`<span class="grow">${esc(x.name)}<small>${esc(x.muscle)} · ${esc(x.equipment)}</small></span>${icon('right',18)}`,
          ()=>onPick(exercise(x,state.settings.unit)),'tr-link grow')}
        ${x.id?i('Удалить из каталога',async()=>{
          if(await confirmBox('Удалить упражнение из каталога? Программы и история сохранятся.','Удалить')){
            state.custom=state.custom.filter(y=>y!==x);await save(true);refresh()
          }
        },'trash','tr-icon danger'):''}
      </div>`).join('')+'</div>',false,true)
  function apply(){
    let count=0
    root.querySelectorAll('.tr-result').forEach((el,k)=>{
      const x=data[k]
      const show=(!filter.muscle||x.muscle===filter.muscle)&&(!filter.equipment||x.equipment===filter.equipment)&&
        norm(x.name).includes(norm(filter.text.trim()))
      el.hidden=!show
      if(show)count++
    })
    root.querySelector('.empty').hidden=count>0
  }
  apply()
}


export function warmupSets(weight){
  const step=Number(state.settings.step)||2.5
  return [.5,.75].map((share,k)=>({
    ...makeSet(k?5:8,k?5:8,60),warmup:true,
    weight:+(Math.round(weight*share/step)*step).toFixed(4)
  })).filter(s=>s.weight>0 && s.weight<weight)
}

export function editExercise(source,accept,cancel,kind='program'){
  const e=clone(source)
  const initial=JSON.stringify(e)
  const discard=async()=>{
    if(initial===JSON.stringify(e)||await confirmBox('Отменить изменения упражнения?','Выйти'))cancel()
  }
  let unit=e.unit
  const manual=kind==='history'
  if(manual)e.sets.forEach(s=>{s.done=true;s.max=s.reps})
  const addSet=(source=null)=>{
    const s=source?clone(source):makeSet()
    s.id=id()
    s.done=manual
    delete s.skipped
    delete s.plan
    e.sets.push(s)
    render(true)
  }
  const warmup=()=>{
    const first=e.sets.find(s=>!s.warmup && s.weight>0)
    if(!first)return toast('Введите рабочий вес в подходе')
    const sets=warmupSets(first.weight)
    if(!sets.length)return toast('Слишком крупный шаг веса для разминки')
    e.sets.unshift(...sets)
    render(true)
  }
  const render=(keep=false)=>screen(({b,i,back,input,select,notes,list,valid})=>{
    const redraw=()=>render(true)
    const commit=()=>{
      if(!valid())return
      e.name=e.name.trim()
      if(!e.name)return toast('Укажите название')
      if(!e.sets.length)return toast('Добавьте подход')
      for(const s of e.sets){
        if(!weighted(e))s.weight=null
        if(s.done || s.max==null)s.max=s.reps
        if(s.max<s.reps)return toast('Верхняя граница меньше нижней')
        if(s.done && weighted(e) && s.weight===null)return toast('Укажите фактический вес')
      }
      if(!validExercise(e))return toast('Проверьте параметры упражнения')
      if(kind==='session'){
        for(const s of e.sets){
          const old=source.sets.find(item=>item.id===s.id)
          if(!old)continue
          if(e.unit!==source.unit || e.mode!==source.mode || s.weight!==old.weight || s.reps!==old.reps || s.rest!==old.rest){
            delete s.draft
            if(!s.done)s.draft={weight:s.weight,reps:s.reps,rest:s.rest}
          }
        }
      }
      return accept(e)
    }
    const sets=list(e.sets,(s,j)=>{
      const actual=manual||s.done
      const step=e.mode==='distance'?'any':'1'
      return `<div class="grow stack">
        <div class="row wrap">
          <h3 class="grow">№ ${j+1}${s.done&&!manual?' ✓':''}</h3>
          ${i('Дублировать подход',()=>addSet(s),'copy','tr-icon')}
          ${i('Удалить подход',async()=>{
            if(!s.done || await confirmBox('Удалить выполненный подход?','Удалить')){
              e.sets.splice(j,1);redraw()
            }
          },'trash','tr-icon danger')}
        </div>
        <div class="tr-fields">
          ${select('Тип',s,'warmup',{'false':'Рабочий','true':'Разминка'},()=>{s.warmup=s.warmup==='true'})}
          ${weighted(e)?input('Вес, '+loadLabel(e),s,'weight','number','inputmode="decimal" min="0" step="any" placeholder="—" '+(actual?'required':'')):''}
          ${input(target(e)+(actual?'':' от'),s,'reps','number',`inputmode="numeric" min="${step==='any'?'.01':'1'}" step="${step}" required`)}
          ${actual?'':input(target(e)+' до',s,'max','number',`inputmode="numeric" min="${step==='any'?'.01':'1'}" step="${step}" placeholder="как от"`)}
          ${input('Отдых, с',s,'rest','number','inputmode="numeric" min="0" step="1" required')}
        </div>
      </div>`
    },redraw)
    return back('Упражнение',discard,i('Применить изменения',commit,'check'))+
      input('Название',e,'name','text','required')+
      '<div class="grid2">'+select('Мышцы',e,'muscle',choices([...muscles,e.muscle]))+
      select('Оборудование',e,'equipment',choices([...gear,e.equipment]))+'</div>'+
      select('Нагрузка',e,'mode',modes,redraw)+
      (weighted(e)?'<div class="grid2">'+select('Единицы',e,'unit',choices(['кг','фунт']),()=>{
        if(unit!==e.unit)for(const s of e.sets)if(s.weight!=null)
          s.weight=+(s.weight*(unit==='кг'?1/.45359237:.45359237)).toFixed(3)
        unit=e.unit
        redraw()
      })+select('Учёт веса',e,'factor',{1:'Общий',2:'За одну из двух'},redraw)+'</div>':'')+
      notes(e)+`<div class="between"><h2>Подходы</h2>${i('Добавить подход',()=>addSet(e.sets.at(-1)),'plus')}</div>`+
      (kind==='program'?'<p class="muted small">Для точного числа повторений оставьте поле «до» пустым или укажите одинаковые значения.</p>':'')+
      sets+b('Добавить подход',()=>addSet(e.sets.at(-1)),'btn','plus')+
      (weighted(e)&&state.settings.warmup&&!manual?b('Рассчитать разминку',warmup,'btn','bolt'):'')+
      b('Готово',commit,'btn primary','check')
  },keep,true)
  render()
}

// Reused by the template editor, the session and the independent history editor.
export function editDay(source,accept,cancel,kind='program'){
  const d=clone(source)
  const initial=JSON.stringify(d)
  const discard=async()=>{
    if(initial===JSON.stringify(d)||await confirmBox('Отменить изменения тренировки?','Выйти'))cancel()
  }
  const template=kind==='program'
  const manual=kind==='history'
  const render=(keep=false)=>screen(({b,i,back,input,notes,select,list,valid})=>{
    const redraw=()=>render(true)
    const commit=()=>{
      if(!valid())return
      d.name=d.name.trim()
      if(!d.name)return toast('Укажите название')
      if(!template && !d.exercises.length)return toast('Добавьте упражнение')
      if(manual && d.exercises.some(e=>!e.sets.length || !validExercise(e)))return toast('Проверьте подходы')
      return accept(d)
    }
    const add=()=>chooseExercise(render,e=>editExercise(e,newE=>{
      d.exercises.push(newE);redraw()
    },add,kind))
    const exercises=list(d.exercises,(e,j)=>`
      <div class="grow stack">
        ${b(`<span class="grow">${esc(e.name)}<small>${noun(e.sets.length)} · ${esc(modes[e.mode])}</small></span>${icon('edit',18)}`,
          ()=>editExercise(e,newE=>{d.exercises[j]=newE;redraw()},redraw,kind),'tr-link')}
        <div class="tr-tags">${e.sets.map(s=>`<span>${s.warmup?'Р · ':''}${esc(description(e,s))}${s.done?' ✓':''}</span>`).join('')}</div>
        <div class="row">
          ${i('Заменить упражнение',()=>chooseExercise(redraw,newE=>editExercise(newE,replacement=>{
            d.exercises[j]=replacement;redraw()
          },redraw,kind)),'swap','tr-icon')}
          ${i('Дублировать упражнение',()=>{
            const copy=clone(e)
            copy.id=id()
            copy.sets.forEach(s=>{s.id=id();s.done=manual;delete s.skipped;delete s.plan})
            d.exercises.splice(j+1,0,copy);redraw()
          },'copy','tr-icon')}
          ${i('Удалить упражнение',async()=>{
            if(await confirmBox('Удалить «'+e.name+'» из этой тренировки?','Удалить')){
              d.exercises.splice(j,1);redraw()
            }
          },'trash','tr-icon danger')}
        </div>
      </div>`,redraw)
    return back(manual?'Запись в истории':template?'День программы':'План тренировки',discard,i('Применить изменения',commit,'check'))+
      input('Название',d,'name','text','required')+
      (template?select('День недели',d,'weekday',Object.fromEntries(weekdays.map((name,j)=>[j+1,name]))):'')+
      (manual?input('Дата',d,'date','date','required')+input('Длительность, с',d,'duration','number','required min="0" step="1" inputmode="numeric"'):'')+
      notes(d)+
      '<div class="between"><h2>Упражнения</h2>'+i('Добавить упражнение',add,'plus')+'</div>'+
      exercises+b('Добавить упражнение',add,'btn','plus')+b(manual?'Сохранить запись':!template&&!d.id?'Начать тренировку':'Готово',commit,'btn primary','check')
  },keep,true)
  render()
}

function duplicate(p){
  const copy=clone(p)
  copy.id=id();copy.archived=false
  for(const d of copy.days){
    d.id=id()
    for(const e of d.exercises){
      e.id=id()
      for(const s of e.sets){s.id=id();s.done=false}
    }
  }
  return copy
}
export function editProgram(source,finish){
  const p=source?clone(source):{id:id(),name:'',days:[],archived:false}
  const initial=JSON.stringify(p)
  const cancel=async()=>{
    if(initial===JSON.stringify(p) || await confirmBox('Выйти без сохранения изменений?','Выйти'))finish()
  }
  const render=(keep=false)=>screen(({b,i,input,list,back,valid})=>{
    const redraw=()=>render(true)
    const add=()=>editDay({
      id:id(),name:'Тренировка '+(p.days.length+1),weekday:(p.days.at(-1)?.weekday||0)%7+1,exercises:[]
    },d=>{p.days.push(d);redraw()},redraw)
    const commit=async()=>{
      p.name=p.name.trim()
      if(!valid()||!validProgram(p))return toast('Проверьте название и параметры программы')
      if(!source){
        if(!state.programs.includes(p))state.programs.push(p)
        if(!state.activeId)state.activeId=p.id
      }else {
        const removed=new Set(source.days.filter(day=>!p.days.some(d=>d.id===day.id)).map(day=>day.id))
        state.moves=state.moves.filter(m=>!removed.has(m.day))
        const index=state.programs.findIndex(item=>item.id===source.id)
        if(index<0)return toast('Программа уже удалена')
        state.programs[index]=p
      }
      await save(true)
      finish()
    }
    return back(source?'Редактор':'Новая программа',cancel,i('Применить изменения',commit,'check'))+
      input('Название программы',p,'name','text','required placeholder="Введите название"')+
      '<div class="between"><h2>Дни</h2>'+i('Добавить день',add,'plus')+'</div>'+
      list(p.days,(d,j)=>`<div class="grow">
        ${b(`<span class="grow"><small>${weekdays[d.weekday-1]}</small>${esc(d.name)}<small>${exerciseCount(d)} · ${setCount(d)}</small></span>${icon('edit',18)}`,
          ()=>editDay(d,newD=>{p.days[j]=newD;redraw()},redraw),'tr-link full')}
        <div class="row">
        ${i('Дублировать день',()=>{p.days.splice(j+1,0,duplicate({days:[d]}).days[0]);redraw()},'copy','tr-icon')}
        ${i('Удалить день',async()=>{
          if(await confirmBox('Удалить день программы?','Удалить')){p.days.splice(j,1);redraw()}
        },'trash','tr-icon danger')}
        </div></div>`,redraw)+
      b('Добавить день',add,'btn','plus')+b('Сохранить программу',commit,'btn primary','check')
  },keep,true)
  render()
}

// The stored order may predate pinning (including restored backups).
// Sort a copy so opening the list never writes to the user's data.
function programList(){
  const rank=p=>p.archived?2:p.id===state.activeId?0:1
  return [...state.programs].sort((a,b)=>rank(a)-rank(b))
}

function pinProgram(root,card){
  const pane=document.getElementById('app')
  const previous=root.querySelector('.panel .success')?.closest('.panel')
  const duration=matchMedia('(prefers-reduced-motion: reduce)').matches?0:465*state.settings.motion
  // Capture viewport positions, including any scroll and unfinished movement.
  const rows=duration && card.animate?[...root.children].filter(el=>!el.hidden):[]
  const first=rows.map(el=>el.getBoundingClientRect())
  for(const a of root.getAnimations?.({subtree:true})||[])if(a.id==='program-pin')a.cancel()
  function mark(el,active){
    const label=el.querySelector('.small')
    label.className='small '+(active?'success':'muted')
    label.firstElementChild.textContent=active?'Активная':'Программа'
    el.querySelector(':scope > .btn').hidden=active
  }
  if(previous)mark(previous,false)
  mark(card,true)
  root.insertBefore(card,root.querySelector('.panel'))
  pane.scrollTop=0
  if(!rows.length)return
  const last=rows.map(el=>el.getBoundingClientRect())
  const radius=getComputedStyle(card).borderRadius
  const timing={id:'program-pin',duration,easing:'cubic-bezier(.35,.1,.23,1)'}
  const slide=y=>'translate3d(0,'+y+'px,0)'
  const pins=[]
  function animate(el,frames){
    const animation=el.animate(frames,timing)
    animation.pause()
    pins.push(animation)
  }
  rows.forEach((el,i)=>{
    const dy=first[i].top-last[i].top,dh=first[i].height-last[i].height
    if(!dy&&!dh)return
    const start={transform:slide(dy)},end={transform:slide(0)}
    if(el===card)start.zIndex=end.zIndex=1
    // Reveal the button row without scaling text or changing layout each frame.
    if(dh && (el===card || el===previous)){
      const crop=n=>'inset(0 0 '+n+'px round '+radius+')'
      if(dh>0){
        start.height=end.height=first[i].height+'px'
        start.marginBottom=end.marginBottom=-dh+'px'
        start.alignContent=end.alignContent='start'
      }
      start.clipPath=crop(Math.max(0,-dh))
      end.clipPath=crop(Math.max(0,dh))
      animate(el.querySelector('.tr-actions'),[{transform:slide(dh)},{transform:slide(0)}])
      if(el===previous)animate(el.querySelector(':scope > .btn'),[{opacity:0},{opacity:0,offset:.3},{opacity:1}])
    }
    animate(el,[start,end])
  })
  // Let the browser paint the starting positions before advancing the timeline.
  requestAnimationFrame(()=>requestAnimationFrame(()=>{
    if(root.isConnected)for(const a of pins)if(a.playState==='paused')a.play()
  }))
}

export function programs(backTo){
  const refresh=()=>programs(backTo)
  async function activate(p,button){
    const old=state.programs,oldId=state.activeId
    // Promote from the visible order, so repeated switches keep all other
    // cards in order even when the previous active program was stored last.
    state.programs=[p,...programList().filter(other=>other!==p)]
    state.activeId=p.id
    try{await save()}catch(error){
      state.programs=old
      state.activeId=oldId
      throw error
    }
    if(button.isConnected)pinProgram(button.closest('.tr'),button.closest('.panel'))
  }
  async function importProgram(ev){
    const file=ev.target.files[0]
    ev.target.value=''
    if(!file)return
    let program
    try{
      const data=JSON.parse(await file.text(),(key,value)=>{
        if(['__proto__','constructor','prototype'].includes(key))throw Error()
        return value
      })
      if(data.format!=='FORGE'||data.version!==1||!validProgram(data.program))throw Error()
      program=duplicate(data.program)
      for(const day of program.days)for(const e of day.exercises)for(const s of e.sets){
        delete s.draft
        delete s.plan
        delete s.skipped
      }
    }catch{return toast('Файл программы повреждён или имеет другой формат')}
    if(!await confirmBox('Добавить «'+program.name+'»? Дней в программе — '+program.days.length+'.','Импортировать'))return
    state.programs.push(program)
    await save(true)
    refresh()
  }
  screen(({b,i,back,event,root})=>{
    const programs=programList()
    return back('Программы',backTo,i('Новая программа',()=>editProgram(null,refresh),'plus'))+
      programs.map(p=>{
        const active=!p.archived&&state.activeId===p.id
        return `<div class="panel stack">
          <div class="between"><div><div class="small ${active?'success':'muted'}"><span>${active?'Активная':p.archived?'В архиве':'Программа'}</span> · ${noun(p.days.length,['день','дня','дней'])}</div><h2>${esc(p.name)}</h2></div>
          ${i('Редактировать',()=>editProgram(p,refresh),'edit')}</div>
          ${!p.archived?b('Сделать активной',ev=>activate(p,ev.currentTarget),'btn','check',active?'hidden':''):''}
          <div class="tr-actions">
          ${i('Дублировать',async()=>{
            const copy=duplicate(p)
            copy.name+=' · копия'
            state.programs.push(copy)
            await save();refresh()
          },'copy')}
          ${i('Экспорт программы',()=>jsonFile('программа',{program:p}),'download')}
          ${i(p.archived?'Извлечь из архива':'Архивировать',async()=>{
            p.archived=!p.archived
            if(state.activeId===p.id)state.activeId=''
            await save(true);refresh()
          },p.archived?'refresh':'archive')}
          ${i('Удалить программу',async()=>{
            if(!await confirmBox('Удалить «'+p.name+'»? История и текущая тренировка сохранятся.','Удалить'))return
            state.programs=state.programs.filter(x=>x!==p)
            const ids=new Set(p.days.map(day=>day.id))
            state.moves=state.moves.filter(m=>!ids.has(m.day))
            if(state.activeId===p.id)state.activeId=''
            await save(true)
            refresh()
          },'trash','circle danger')}
          </div></div>`
      }).join('')+
      b('Новая программа',()=>editProgram(null,refresh),'btn primary','plus')+
      b('Импорт программы',()=>root.querySelector('input').click(),'btn','upload')+
      `<input hidden type="file" accept=".json,application/json" ${event(importProgram,'change')}>`
  })
}


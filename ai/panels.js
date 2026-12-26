import {lastProgramChange,sheet,closeSheet,confirmBox,icon,esc,download,today,toast} from '../core.js'
import {assistants,models,modelFor,levels} from './models.js'
import {active} from './api.js?v=kgrv-2-2-1'
import {sharedData,permissions,changed} from './workout.js?v=kgrv-2-2-1'
import * as db from './store.js?v=kgrv-2-2-1'

export const date=time=>new Date(time).toLocaleString('ru-RU',{dateStyle:'short',timeStyle:'short'})
export function subscription(status){
 if(!active(status))return status?'Подписка неактивна':'Доступ не подключён'
 const lines=[status.expires_at===null?'Бессрочная подписка':'Доступ до '+date(status.expires_at)]
 if(Number.isFinite(status.requests_today))lines.push('Запросов сегодня — '+status.requests_today)
 const limits=status.limits||{}
 const daily=limits.requests_per_day??limits.daily_requests??limits.max_requests_per_day
 const left=limits.remaining_requests??limits.requests_remaining??status.requests_remaining
 if(Number.isFinite(left))lines.push('Осталось запросов — '+left)
 else if(Number.isFinite(daily)&&Number.isFinite(status.requests_today))
  lines.push('Осталось запросов сегодня — '+Math.max(0,daily-status.requests_today))
 const tokens=limits.remaining_tokens??limits.tokens_remaining??status.tokens_remaining
 if(Number.isFinite(tokens))lines.push('Осталось токенов — '+tokens)
 return lines.join(' · ')
}

const textButton=(name,title,glyph,cls='')=>`<button type="button" data-do="${name}" class="btn ${cls}">${icon(glyph,17)}${title}</button>`
function panel(title,content){
 const root=sheet(`<h2>${esc(title)}</h2><div class="stack aiPanel">${content}</div>`)
 return root.querySelector('.aiPanel')
}
export function localError(e){
 toast(e.message==='conflict'?'Чат изменён в другой вкладке. Откройте его заново.':'Не удалось сохранить данные чата. Проверьте свободное место.')
}
function bind(root,handlers){
 root.onclick=async event=>{
  const button=event.target.closest('button[data-do]')
  if(!button||button.disabled)return
  button.disabled=true
  try{await handlers[button.dataset.do](button)}
  catch(e){localError(e)}
  finally{button.disabled=false}
 }
}
export function modelList(access,key){
 const known=active(access.status)
 return models[key].map(([id,label,cost])=>`<div class="between small line"><span>${label}${known&&!access.models.has(id)?' · недоступна':''}</span><b>×${cost}</b></div>`).join('')
}
export const disclaimer='Названия и коэффициенты указаны поставщиком triklz27.ru. kgrv — независимое приложение.'
export function chooseModel(view){
 const {key,chat,access}=view
 const known=active(access.status)
 const el=panel('Модель',`<p class="muted small">${known?'По данным сервера.':'Доступность будет проверена после подключения.'} ${disclaimer}</p>
 <div>${models[key].map(([id,label,cost])=>`<button class="full line between" data-do="model" data-id="${id}" ${known&&!access.models.has(id)?'disabled':''}>
 <span>${label}</span><span class="muted">×${cost} ${chat.model===id?icon('check',16):''}</span></button>`).join('')}</div>`)
 bind(el,{model:async b=>{
  const id=b.dataset.id
  if(!modelFor(key,id))return
  await view.select(id,id===chat.model&&access.models.get(id)?.includes(chat.effort)?chat.effort:'')
  closeSheet()
 }})
}
export function chooseEffort(view){
 const {chat,access}=view
 const allowed=access.models.get(chat.model)||[]
 const el=panel('Уровень мышления',['',...allowed].map(value=>`<button data-do="effort" data-value="${value}" class="between line">${levels[value]||'По умолчанию'} ${chat.effort===value?icon('check'):''}</button>`).join(''))
 bind(el,{effort:async b=>{await view.select(chat.model,b.dataset.value);closeSheet()}})
}

async function exportFile(view,chat){
 const data=await db.exportData(view.key,chat)
 download('kgrv-'+view.key+'-'+today()+'.json',new Blob([JSON.stringify(data)],{type:'application/json'}))
}
function timeGroup(c){
 if(c.pinned)return 'Закреплённые'
 const d=new Date(c.updated),day=new Date()
 day.setHours(0,0,0,0)
 if(d>=day)return 'Сегодня'
 day.setDate(day.getDate()-1)
 if(d>=day)return 'Вчера'
 day.setDate(day.getDate()-6)
 if(d>=day)return 'Последние 7 дней'
 return d.toLocaleDateString('ru',{month:'long',year:'numeric'})
}
export async function historyPanel(view,archive=false,query='',asc=false,selected=new Map()){
 await view.flush()
 if(!view.dialog.open)return
 const el=panel('Чаты · '+assistants[view.key],`<input type="search" aria-label="Поиск" placeholder="Поиск по чатам и сообщениям" value="${esc(query)}">
 <div class="tabs"><button data-do="main" class="${archive?'':'active'}">Все чаты</button><button data-do="archive" class="${archive?'active':''}">Архив</button></div>
 <div class="between"><button class="aiLink" data-do="sort">${asc?'Сначала старые':'Сначала новые'}</button>
 <button class="aiLink" data-do="select">${selected.size?'Отменить выбор':'Выбрать'}</button></div>
 <button class="btn danger" data-do="remove" hidden></button>
 <div class="aiResults"></div><button data-do="next" class="aiLink" hidden>Показать ещё</button>
 <div class="row wrap">${textButton('export','Экспорт всех','download','grow')}${textButton('import','Импорт','upload','grow')}</div>
 <input type="file" accept=".json,application/json" hidden><p class="small muted">Экспорт содержит текст переписки и черновиков ${assistants[view.key]} без вложений. Храните его в безопасном месте.</p>
 ${textButton('clearHistory','Удалить всю историю '+assistants[view.key],'trash','danger')}`)
 const input=el.querySelector('input'),out=el.querySelector('.aiResults'),file=el.querySelector('[type=file]')
 const btn=name=>el.querySelector('[data-do='+name+']')
 let seq=0,rows=[],timer,next,selecting=selected.size>0
 function selection(){
  btn('remove').hidden=!selected.size
  btn('remove').textContent='Удалить выбранные ('+selected.size+')'
  btn('select').textContent=selecting?'Отменить выбор':'Выбрать'
  for(const b of out.querySelectorAll('[data-do=open]')){
   b.querySelector('input').hidden=!selecting
   b.querySelector('input').checked=selected.has(rows[b.dataset.n].id)
   b.nextElementSibling.hidden=selecting
  }
 }
 async function draw(more=false){
  const n=++seq
  const current=()=>el.isConnected&&n===seq
  const page=await db.historyPage(view.key,archive,input.value.trim().toLocaleLowerCase('ru'),asc,current,more?next:null)
  if(!current())return
  if(!more){rows=[];out.replaceChildren()}
  next=page.next
  btn('next').hidden=!next
  let group=rows.length&&timeGroup(rows.at(-1))
  const html=page.rows.map(c=>{
   const i=rows.push(c)-1,label=timeGroup(c),heading=group===label?'':'<h3>'+esc(label)+'</h3>'
   group=label
   return `${heading}<div class="row line"><button class="grow row" data-do="open" data-n="${i}">
    <input type="checkbox" tabindex="-1" aria-hidden="true" hidden>
    <span class="grow"><strong>${c.pinned?icon('star',15):''} ${esc(db.titleOf(c))}</strong>
    <small>${esc(c.preview||c.files?.[0]?.name||c.draft)}</small>
    <small>${c.draft||c.files?.length?'Черновик · ':''}${date(c.last||c.updated)}</small></span>
   </button><button data-do="more" data-n="${i}" aria-label="Действия с чатом">${icon('more')}</button></div>`
  }).join('')
  out.insertAdjacentHTML('beforeend',html||(!rows.length?'<p class="empty">Чатов нет</p>':''))
  selection()
 }
 input.oninput=()=>{seq++;clearTimeout(timer);timer=setTimeout(()=>draw().catch(localError),180)}
 const reload=()=>historyPanel(view,archive,input.value,asc,selected)
 const actions=b=>chatActions(view,rows[b.dataset.n],reload,selected)
 let hold
 out.onpointerdown=e=>{
  const b=e.target.closest('[data-do=open]')
  if(!b||selecting||e.button!==0)return
  const {clientX:x,clientY:y}=e
  clearTimeout(hold)
  hold=setTimeout(()=>{if(b.isConnected)actions(b)},500)
  out.onpointermove=p=>{if(Math.hypot(p.clientX-x,p.clientY-y)>9)clearTimeout(hold)}
 }
 out.onpointercancel=out.onpointerup=out.onpointerleave=()=>clearTimeout(hold)
 out.oncontextmenu=e=>{
  const b=e.target.closest('[data-do=open]')
  if(!b||selecting)return
  e.preventDefault();clearTimeout(hold);actions(b)
 }
 const remove=async all=>{
  const targets=all?await db.historySelection(view.key):[...selected.values()]
  if(!targets.length)return toast('Чатов нет')
  if(!await confirmBox(`Удалить ${all?'всю историю, включая архив':'выбранные чаты'} ${assistants[view.key]}? Чатов — ${targets.length}. Вложения и черновики этих чатов будут удалены.`,'Удалить'))return
  await db.removeChats(view.key,targets)
  if(targets.some(t=>t.id===view.chat?.id))await view.showChat(db.newChat(view.key,view.prefs))
  selected.clear()
  await reload()
 }
 bind(el,{
  main:()=>historyPanel(view,false,input.value,asc,selected),archive:()=>historyPanel(view,true,input.value,asc,selected),
  sort:()=>{asc=!asc;btn('sort').textContent=asc?'Сначала старые':'Сначала новые';return draw()},
  next:()=>draw(true),remove:()=>remove(false),clearHistory:()=>remove(true),
  select:()=>{selecting=!selecting;selected.clear();selection()},
  open:b=>{
   const c=rows[b.dataset.n]
   if(!selecting){closeSheet();return view.showChat(c)}
   if(selected.has(c.id))selected.delete(c.id)
   else selected.set(c.id,c)
   selection()
  },
  more:actions,export:()=>exportFile(view),import:()=>file.click()
 })
 file.onchange=async()=>{
  const selected=file.files[0];file.value=''
  if(!selected)return
  let records
  try{
   if(selected.size>32*1024*1024)throw Error()
   records=db.parseData(view.key,await selected.text())
  }catch{return toast('Проверьте формат, ассистента и размер файла (до 32 МБ).')}
  if(!await confirmBox('Добавить чаты из файла ('+records.length+')? Существующие чаты сохранятся.', 'Импортировать'))return
  try{await db.importChats(view.key,records);await draw();toast('Чаты импортированы','success')}
  catch(e){localError(e)}
 }
 await draw()
}
function chatActions(view,c,back,selected){
 const el=panel('Действия с чатом',`<p class="small muted aiContext">Создан ${date(c.created)}<br>Последнее сообщение · ${c.last?date(c.last):'ещё нет'}</p>
 <label>Название<input maxlength="150" value="${esc(db.titleOf(c))}"></label>
 ${textButton('rename','Переименовать','edit')}
 ${textButton('pin',c.pinned?'Открепить':'Закрепить','star')}
 ${textButton('archive',c.archived?'Из архива':'В архив','archive')}
 ${textButton('select','Выбрать','check')}
 ${textButton('export','Экспорт чата','download')}
 ${textButton('delete','Удалить чат','trash','danger')}
 ${textButton('back','К истории','back')}`)
 const update=async changes=>{
  Object.assign(c,changes)
  await db.saveChat(c)
  if(view.chat?.id===c.id)Object.assign(view.chat,c)
  await back()
 }
 bind(el,{
  back,select:()=>{selected.set(c.id,c);return back()},rename:()=>{const title=el.querySelector('input').value.trim();return title?update({title}):toast('Введите название')},
  pin:()=>update({pinned:!c.pinned}),archive:()=>update({archived:!c.archived}),
  export:()=>exportFile(view,c),delete:async()=>{
   if(!await confirmBox('Удалить чат «'+db.titleOf(c)+'» вместе с черновиком и вложениями?', 'Удалить'))return
   await db.removeChats(view.key,[c])
   if(view.chat?.id===c.id)await view.showChat(db.newChat(view.key,view.prefs))
   await back()
  }
 })
}
const toggle=(field,label,value)=>`<label class="between line"><span>${label}</span><input type="checkbox" role="switch" name="${field}" ${value?'checked':''}></label>`
export function settings(view){
 const {prefs,key,access}=view
 const el=panel('Настройки · '+assistants[key],`<h3>kgrv AI</h3>
 <p class="muted small" data-subscription>${view.checking?'Проверяем доступ…':esc(subscription(access.status))}</p>
 ${textButton('access',active(access.status)?'Обновить подписку':'Подключить доступ','shield')}
 ${view.hasSession?textButton('logout','Выйти из обоих ассистентов','back'):''}
 <h3>Конфиденциальность</h3>
 <p class="muted small">Сообщение и недавнюю переписку обрабатывает сторонний поставщик triklz27.ru. Текст файлов и сжатые фото передаются с вашего подтверждения. Вложения хранятся на устройстве.</p>
 <h3>Тренировки</h3>
 <p class="muted small">Разрешения действуют только для ${assistants[key]}. По теме запроса triklz27.ru получит выборку из разрешённых разделов. Программы включают сохранённые планы, рабочие веса и настройки тренировок. Фото, заметки и профиль исключены.</p>
 ${Object.entries(permissions).map(([field,label])=>toggle(field,label,prefs[field])).join('')}
 <p class="muted small">Для редактирования включите программы и предложения. Изменения сохраняются только после вашего подтверждения. Новая программа с нуля не требует доступа к существующим.</p>
 <button class="aiLink" data-do="undoPlan" hidden>Отменить последнее изменение программы</button>
 ${toggle('enabled','Использовать память',prefs.enabled)}
 <p class="muted small">Заполняйте вручную. При включении эти записи также передаются с каждым запросом. Фрагменты прошлых ответов могут содержать эти данные. Для чистого контекста начните новый чат.</p>
 ${Object.entries(db.memoryFields).map(([field,label])=>`<label>${label}<textarea rows="2" maxlength="700" name="${field}">${esc(prefs.memory[field])}</textarea></label>`).join('')}
 <details><summary>Посмотреть дополнительные данные</summary><pre></pre></details>
 ${textButton('save','Сохранить настройки','check','primary')}
 ${textButton('clear','Очистить память','trash')}
 ${textButton('wipe','Удалить данные '+assistants[key],'trash','danger')}`)
 const input=name=>el.querySelector('[name="'+name+'"]')
 const read=()=>({library:input('training').checked,enabled:input('enabled').checked,
  ...Object.fromEntries(Object.keys(permissions).map(k=>[k,input(k).checked])),
  memory:Object.fromEntries(Object.keys(db.memoryFields).map(k=>[k,input(k).value.trim()]).filter(([,v])=>v))})
 const preview=()=>{if(el.querySelector('details').open)el.querySelector('pre').textContent=JSON.stringify(sharedData(read(),view.chat?.draft||undefined),null,2)}
 el.querySelector('details').ontoggle=preview
 el.oninput=preview
 const commit=async patch=>{
  await db.savePrefs(key,patch)
  view.prefs=await db.preferences(key)
  view.sync();closeSheet()
 }
 bind(el,{
  save:async()=>{
   const next=read()
   const saved=await db.preferences(key)
   if(changed(saved,prefs)){
    view.prefs=saved;view.sync();settings(view)
    return toast('Настройки изменились в другой вкладке. Проверьте их ещё раз.')
   }
   const extra=Object.keys(permissions).filter(k=>next[k]&&!prefs[k]).map(k=>permissions[k])
   if(next.library&&!prefs.library&&prefs.training)extra.push('Другие сохранённые программы')
   if(next.enabled&&!prefs.enabled)extra.push('Память')
   if(extra.length&&!await confirmBox('Разрешить '+assistants[key]+' — '+extra.join(', ')+'. Выбранные данные будут передаваться triklz27.ru по запросу.', 'Разрешить'))return
   await commit(next)
  },
  undoPlan:async()=>{
   const {undoLast}=await import('./proposal.js')
   if(await undoLast(key))closeSheet()
  },
  clear:async()=>{if(await confirmBox('Удалить все записи памяти '+assistants[key]+'?', 'Очистить'))await commit({memory:{},enabled:false})},
  wipe:async()=>{
   if(!await confirmBox('Удалить все локальные чаты, черновики, память и настройки '+assistants[key]+'? Подписка и тренировки сохранятся.', 'Удалить'))return
   await db.clearAssistant(key);closeSheet();view.prefs=await db.preferences(key)
   await view.showChat(db.newChat(key))
  },
  access:()=>{closeSheet();return view.connect()},
  logout:async()=>{
   if(!await confirmBox('Завершить общую сессию? Для возврата понадобится действующий промокод. Локальные чаты сохранятся.', 'Выйти'))return
   closeSheet();await view.signOut()
  }
 })
 const undoButton=el.querySelector('[data-do=undoPlan]')
 lastProgramChange().then(last=>{
  if(last?.key===key&&last.after&&!last.undone)undoButton.hidden=false
 }).catch(()=>{})
 el.querySelector('[data-do=access]').disabled=!!view.checking
 return el
}

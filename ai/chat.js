import {signal} from '../signals.js'
import {icon,esc,toast,confirmBox} from '../core.js'
import {assistants,mark,modelFor,models,levels} from './models.js'
import * as db from './store.js?v=kgrv-2-2-1'
import * as api from './api.js?v=kgrv-2-2-1'
import {workoutRequest,receiveProposal,changed} from './workout.js?v=kgrv-2-2-1'
import {action,layout} from './shell.js?v=kgrv-2-2-1'
import {pick,prepareMessage,attachHistory,showFiles,refreshFiles} from './attachments.js'
import {copy} from './clipboard.js'
import {settings,historyPanel,chooseModel,chooseEffort,subscription,modelList,disclaimer,localError} from './panels.js?v=kgrv-2-2-1'

const emptyAccess=()=>({status:null,models:new Map()})
const reduced=matchMedia('(prefers-reduced-motion: reduce)')
const pageSize=20
export async function start(key,dialog){
 const view=new Workspace(key,dialog)
 try{await view.start()}catch(e){
  if(dialog.open){
   view.close()
   toast('Не удалось открыть хранилище чатов. Проверьте доступ к данным сайта.')
  }
 }
}

class Workspace{
 constructor(key,dialog){
  this.key=key
  this.name=assistants[key]
  this.dialog=dialog
  this.$=s=>this.dialog.querySelector(s)
  this.body=this.$('.aiBody')
  this.access=emptyAccess()
  this.events=new AbortController()
  this.page=0
  this.follow=true
  this.dirty=false
  this.copies=new WeakMap()
  this.pendingRender=[]
 }
 async start(){
  const d=this.dialog
  d.oncancel=e=>{e.preventDefault();this.close()}
  d.onclick=event=>{
   const b=event.target.closest('button[data-action]')
   if(b&&!b.disabled)this.handle(b.dataset.action,b).catch(localError)
  }
  const opts={signal:this.events.signal}
  const viewport=window.visualViewport
  const fit=()=>{
   if(!viewport||viewport.scale!==1)return
   d.style.height=viewport.height+'px'
   d.style.top=viewport.offsetTop+'px'
   if(this.follow)this.bottom()
  }
  const queueFit=()=>{
   if(!this.fitFrame)this.fitFrame=requestAnimationFrame(()=>{this.fitFrame=0;fit()})
  }
  fit()
  viewport?.addEventListener('resize',queueFit,opts)
  viewport?.addEventListener('scroll',queueFit,opts)
  window.addEventListener('offline',()=>{this.task?.abort();this.sync()},opts)
  window.addEventListener('online',()=>{
   this.sync()
   if(this.chat&&this.hasSession&&!this.task&&!this.checking)this.refresh()
  },opts)
  window.addEventListener('pagehide',()=>this.flush().catch(localError),opts)
  document.addEventListener('visibilitychange',()=>{
   if(document.hidden)this.flush().catch(localError)
   else this.sync()
  },opts)
  const {prefs,bearer}=await db.startup(this.key)
  if(!d.open)return
  this.prefs=prefs
  this.hasSession=!!bearer
  if(!bearer)return this.gate()
  // The local chat is usable while the server is checking access.
  const check=navigator.onLine?this.refresh(bearer):null
  await this.resume()
  const reason=await check
  if(reason&&d.open&&!this.interacted&&!this.dirty)this.gate(reason)
 }
 close(){
  cancelAnimationFrame(this.fitFrame)
  cancelAnimationFrame(this.resizeFrame)
  cancelAnimationFrame(this.renderFrame)
  this.flush().catch(localError)
  this.processing?.abort()
  this.events.abort()
  this.refreshTask?.abort()
  this.task?.abort()
  clearTimeout(this.expiry)
  const notice=this.$('#notice')
  if(notice)document.body.append(notice)
  this.dialog.close()
  this.dialog.remove()
 }
 async handle(act,button){
  if(act==='back')return this.close()
  this.interacted=true
  if(act==='stop')return this.task?.abort()
  if(act==='bottom')return this.bottom(true)
  if(act==='older')return this.older()
  if(act==='copy')return copy(this.copies.get(button.closest('article')))
  if(this.task||this.processing||this.switching)return
  switch(act){
   case 'attach':return pick(this)
   case 'local':return this.resume()
   case 'connect':return this.connect()
   case 'settings':
    await this.flush()
    this.prefs=await db.preferences(this.key)
    this.sync()
    if(this.dialog.open){
     this.panel=settings(this)
     if(this.usageChanged&&navigator.onLine&&!this.checking){
      await this.refresh(null,true)
     }
    }
    return
   case 'model':return chooseModel(this)
   case 'effort':return chooseEffort(this)
   case 'history':return historyPanel(this)
   case 'new':return this.showChat(db.newChat(this.key,this.prefs))
   case 'send':return this.send()
   case 'suggest':{
    const input=this.$('textarea')
    if(input.value.trim()&&!await confirmBox('Заменить текущий черновик подсказкой?', 'Заменить'))return
    input.value=button.dataset.prompt
    input.dispatchEvent(new Event('input'));input.focus()
    break
   }
   case 'edit':case 'retry':case 'again':return this.branch(act,+button.closest('article').dataset.index)
  }
 }
 async refresh(bearer,statusOnly=false){
  if(this.refreshTask)return
  const controller=this.refreshTask=new AbortController()
  const timer=setTimeout(()=>controller.abort(),15000)
  this.checking=!statusOnly
  this.sync()
  try{
   const next=statusOnly
    ?{...this.access,status:await api.readStatus(controller.signal)}
    :await api.checkAccess(controller.signal,bearer)
   if(controller.signal.aborted)return
   this.setAccess(next)
   this.usageChanged=false
   this.hasSession=!!next.status
   if(!api.active(next.status))return 'Подписка истекла или отозвана.'
  }catch(e){
   if(!controller.signal.aborted&&(e.status===401||e.status===403)){
    this.setAccess(emptyAccess())
    if(e.status===401)this.hasSession=false
    return api.errorText(e)
   }
  }finally{
   clearTimeout(timer)
   if(this.refreshTask===controller){
    this.refreshTask=null
    this.checking=false
    if(this.dialog.open)this.sync()
    if(this.panel?.isConnected){
     this.panel.querySelector('[data-subscription]').textContent=subscription(this.access.status)
     const access=this.panel.querySelector('[data-do=access]')
     access.disabled=false
     access.lastChild.textContent=api.active(this.access.status)?'Обновить подписку':'Подключить доступ'
    }
   }
  }
 }
 begin(timeout){
  this.refreshTask?.abort()
  this.refreshTask=null
  this.checking=false
  const task=this.task=new AbortController()
  this.timeout=setTimeout(()=>{task.timedOut=true;task.abort()},timeout)
  this.dialog.setAttribute('aria-busy','true')
  this.sync()
  return task
 }
 finish(){
  clearTimeout(this.timeout)
  this.task=null
  this.dialog.removeAttribute('aria-busy')
  this.sync()
 }
 setAccess(access){
  this.access=access
  clearTimeout(this.expiry)
  const expires=access.status?.expires_at
  if(api.active(access.status)&&expires){
   const check=()=>{
    if(!this.dialog.open)return
    if(Date.now()>=expires){this.task?.abort();this.sync()}
    else this.expiry=setTimeout(check,Math.min(expires-Date.now(),2_000_000_000))
   }
   check()
  }
 }
 gate(message=''){
  this.page++
  this.chat=null
  this.body.innerHTML=`<section class="aiGate"><div class="aiOffer">
   <div class="aiEmblem glass">${mark(this.key)}</div>
   <h1>kgrv <span>AI</span></h1>
   <p>Одна подписка для Claude и ChatGPT.<br>Разбирайте тренировки, следите за прогрессом и составляйте программы.</p>
   <div class="aiPrice between"><div><strong>30 дней</strong><small>Оплата вручную</small></div><b>$10</b></div>
   <form autocomplete="off" class="stack">
    <label>Промокод<input name="promo" type="password" maxlength="256" placeholder="Введите код доступа" autocapitalize="off" spellcheck="false" autocomplete="off" required></label>
    <button class="btn primary">Активировать ${icon('arrow',18)}</button>
   </form>
   <p class="aiStatus small" role="status">${esc(message)}</p>
   ${this.hasSession?'<button class="aiLink" data-action="connect">Проверить подписку</button>':''}
   <button class="aiLink" data-action="local">История и черновики ${icon('right',16)}</button>
   <details><summary>Каталог моделей · 17</summary>
   <p class="muted small">Доступность уточняется после подключения. ${disclaimer}</p>
   ${modelList(this.access,'claude')}${modelList(this.access,'chatgpt')}</details>
   <p class="muted small">Промокод выдаётся после ручной оплаты. Срок и лимиты определяет подписка.</p>
  </div></section>`
  const form=this.$('form')
  form.onsubmit=e=>{
   e.preventDefault()
   if(this.task||!form.elements.promo.value.trim())return
   const code=form.elements.promo.value
   form.reset()
   this.connect(code).catch(localError)
  }
  this.sync()
 }
 async connect(code){
  if(this.task||this.checking)return
  await this.flush()
  if(!this.dialog.open||this.task)return
  if(!navigator.onLine){this.gate(api.offline);return}
  const task=this.begin(20000)
  this.gate(code?'Активируем доступ…':'Проверяем подписку…')
  let message=''
  try{
   if(code)await api.activate(code,task.signal)
   this.setAccess(await api.checkAccess(task.signal))
   if(this.access.status&&!api.active(this.access.status))message='Подписка истекла или отозвана.'
  }catch(e){
   this.setAccess(emptyAccess())
   message=task.timedOut?'Сервер не ответил. Повторите проверку.':api.errorText(e)
  }finally{this.finish()}
  if(!this.dialog.open)return
  this.hasSession=!!this.access.status||!!await db.token()
  if(!api.active(this.access.status))return this.gate(message)
  await this.resume()
  if(code)toast(subscription(this.access.status),'success')
 }
 async signOut(){
  const task=this.begin(15000)
  try{
   await api.logout(task.signal)
   this.hasSession=false
   this.setAccess(emptyAccess())
   this.gate('Сессия завершена.')
  }catch(e){toast(api.errorText(e))}
  finally{this.finish()}
 }
 async resume(){
  const latest=await db.latest(this.key)
  await this.showChat(latest||db.newChat(this.key,this.prefs))
 }
 async select(model,effort){
  this.chat.model=model;this.chat.effort=effort
  Object.assign(this.prefs,{model,effort})
  await db.savePrefs(this.key,{model,effort})
  await db.saveChat(this.chat)
  this.sync()
 }
 async flush(){
  clearTimeout(this.debounce)
  if(this.dirty&&this.chat){
   const chat=this.chat
   this.dirty=false
   this.saving=db.saveChat(chat).catch(e=>{
    if(chat===this.chat)this.dirty=true
    throw e
   })
  }
  const pending=this.saving
  try{await pending}
  finally{if(pending===this.saving)this.saving=null}
 }
 async showChat(chat){
  // While a draft is committing, the previous editor must not accept input
  // intended for the next chat. Restore it if the transaction fails.
  const previous=this.$('.aiComposer textarea')
  if(previous&&(this.dirty||this.saving)){
   this.switching=true
   previous.disabled=true
   try{await this.flush()}
   catch(e){previous.disabled=false;throw e}
   finally{this.switching=false}
  }
  if(!this.dialog.open)return
  this.$('.aiFileMenu')?.hideMenu?.()
  const page=++this.page
  this.chat=chat
  this.$('.aiName').title=db.titleOf(chat)
  this.follow=true
  if(page!==1)this.body.innerHTML=layout(this.name)
  const input=this.$('textarea'),scroll=this.$('.aiScroll')
  input.maxLength=db.draftLimit
  input.disabled=false
  input.onfocus=()=>{this.interacted=true}
  input.value=chat.draft
  input.oninput=()=>{
   chat.draft=input.value
   this.dirty=true
   clearTimeout(this.debounce)
   this.debounce=setTimeout(()=>this.flush().catch(localError),220)
   this.interacted=true
   this.syncSend()
   if(!this.resizeFrame)this.resizeFrame=requestAnimationFrame(()=>{
    this.resizeFrame=0
    if(input.isConnected)this.resize()
   })
  }
  input.onblur=()=>this.flush().catch(localError)
  input.onkeydown=e=>{
   if(e.key==='Enter'&&!e.isComposing&&!e.shiftKey&&(e.ctrlKey||e.metaKey||matchMedia('(pointer:fine)').matches)){
    e.preventDefault()
    if(!this.task&&!this.$('[data-action=send]').disabled)this.send().catch(localError)
   }
  }
  scroll.onscroll=()=>{
   this.follow=scroll.scrollHeight-scroll.scrollTop-scroll.clientHeight<70
   if(scroll.isConnected)this.$('.aiJump').hidden=this.follow
  }
  showFiles(this)
  if(chat.draft)this.resize()
  this.sync()
  const box=this.$('.aiMessages')
  this.first=Math.max(0,chat.count-pageSize)
  if(chat.count){
   const rows=await db.messages(chat,this.first,chat.count-1)
   if(this.page!==page||!box.isConnected)return
   const fragment=document.createDocumentFragment()
   if(this.first)fragment.append(this.moreButton())
   rows.forEach((row,i)=>fragment.append(this.article(row,this.first+i)))
   box.prepend(fragment)
  }else{
   const suggestions=[
    ['bar','Составить программу','Составь программу тренировок. Сначала уточни мои цели, опыт и доступное оборудование.'],
    ['chart','Разобрать прогресс','Помоги оценить прогресс в тренировках. Какие данные тебе нужны?'],
    ['moon','Спланировать отдых','Как спланировать восстановление между силовыми тренировками?']
   ]
   box.innerHTML=`<section class="aiStart"><div class="aiEmblem glass">${mark(this.key)}</div>
    <h2>С чего начнём?</h2>
    ${suggestions.map(([glyph,title,text])=>`<button data-action="suggest" data-prompt="${text}">${icon(glyph,19)} ${title} ${icon('arrowUpRight',15)}</button>`).join('')}
   </section>`
  }
  if(chat.count)this.bottom()
 }
 resize(){
  const input=this.$('textarea')
  input.style.height='auto'
  input.style.height=input.scrollHeight+'px'
  if(this.follow)this.bottom()
 }
 sync(){
  const busy=!!this.task||!!this.processing
  if(!this.chat&&!this.$('form'))return
  for(const b of this.dialog.querySelectorAll('.aiHeader button:not([data-action=back]),.aiChoices button,[data-action=connect],[data-action=local]'))b.disabled=busy
  const form=this.$('form')
  if(form){
   form.querySelector('button').disabled=busy||!navigator.onLine
   form.elements.promo.disabled=busy
   const line=this.$('.aiStatus')
   if(!navigator.onLine)line.textContent=api.offline
   else if(line.textContent===api.offline)line.textContent=''
   return
  }
  const {model,effort}=this.chat,{status,models:allowed}=this.access
  const valid=api.active(status)
  const options=valid&&allowed.get(model)
  const pick=this.$('[data-action=model]'),level=this.$('[data-action=effort]')
  pick.disabled=level.disabled=busy||!!this.checking
  pick.innerHTML=(modelFor(this.key,model)?.[1]||'Выберите модель')+' '+icon('down',14)
  level.hidden=!options?.length
  level.innerHTML=(levels[effort]||'Мышление')+' '+icon('down',14)
  const line=this.$('.aiConnection')
  if(!navigator.onLine)line.textContent=api.offline
  else if(this.checking)line.textContent='Проверяем доступ…'
  else if(!valid)line.innerHTML=`<button data-action="connect" ${busy?'disabled':''}>${status?'Подписка неактивна':'Проверить доступ'} · kgrv AI ${icon('right',14)}</button>`
  else if(!models[this.key].some(([id])=>allowed.has(id)))line.textContent='Для этого ассистента нет доступных моделей.'
  else if(model&&!options)line.textContent='Эта модель недоступна. Выберите другую.'
  else if(effort&&!options?.includes(effort))line.textContent='Уровень недоступен. Выберите модель или уровень заново.'
  else line.textContent=''
  this.$('[data-action=stop]').hidden=!this.task
  this.$('[data-action=send]').hidden=!!this.task
  refreshFiles(this)
  this.syncSend()
  this.$('.aiJump').hidden=this.follow
 }
 syncSend(){
  const {model,effort,draft,files=[]}=this.chat
  const allowed=this.access.models.get(model)
  this.$('[data-action=send]').disabled=!!this.task||!!this.checking||!navigator.onLine||
   !api.active(this.access.status)||!!this.processing||(!draft.trim()&&!files.length)||
   !!(model&&files.some(f=>f.image)&&!this.access.vision?.has(model))||!!(model&&!allowed)||!!(effort&&!allowed?.includes(effort))
 }
 bottom(smooth=false){
  const scroll=this.$('.aiScroll')
  if(!scroll)return
  this.follow=true
  this.$('.aiJump').hidden=true
  scroll.scrollTo({top:scroll.scrollHeight,behavior:smooth&&!reduced.matches?'smooth':'instant'})
 }
 moreButton(){
  const b=document.createElement('button')
  b.className='full aiLink';b.textContent='Показать предыдущие сообщения';b.dataset.action='older'
  return b
 }
 async older(){
  const scroll=this.$('.aiScroll'),button=this.$('[data-action=older]')
  button.disabled=true
  const start=Math.max(0,this.first-pageSize)
  const rows=await db.messages(this.chat,start,this.first-1)
  if(!scroll.isConnected)return
  const height=scroll.scrollHeight
  this.first=start
  button.after(...rows.map((row,i)=>this.article(row,start+i)))
  if(!start)button.remove()
  else button.disabled=false
  scroll.scrollTop+=scroll.scrollHeight-height
 }
 article(row,index){
  const el=document.createElement('article')
  el.dataset.index=index
  this.copies.set(el,row.content)
  const user=row.role==='user'
  el.className=user?'aiUser':'aiReply'
  el.innerHTML=`${user?'':`<div class="aiByline">${mark(this.key)}${modelFor(this.key,row.model)?.[1]||this.name}</div>`}
   <div class="aiText"></div>
   ${row.interrupted?'<p class="small muted">Ответ прерван</p>':''}
   <div class="aiActions">${action('copy','copy','Копировать сообщение')}
   ${user?action('edit','edit','Редактировать сообщение'):action('again','refresh','Сгенерировать заново')}
   ${user&&index===this.chat.count-1?'<button data-action="retry">Повторить отправку</button>':''}</div>`
  const text=el.querySelector('.aiText')
  text.textContent=row.content
  if(user)attachHistory(this,el,row.files)
  if(!user&&!row.interrupted){
   if(row.proposal){
    const chat=this.chat
    import('./proposal.js').then(m=>m.mountProposal(text,row.proposal,chat,index)).then(()=>{
     if(text.isConnected&&this.follow)this.bottom()
    }).catch(()=>{text.textContent='Предложение недоступно. Запросите новое.'})
   }else this.formatLater(text,row.content)
  }
  return el
 }
 // Show plain text immediately. Format recent replies first and yield
 // between batches instead of forcing a layout for every message.
 formatLater(node,content){
  this.pendingRender.push({node,content})
  if(this.renderFrame||this.loadingRenderer)return
  this.loadingRenderer=true
  import('./render.js?v=kgrv-2-2-1').then(({render})=>{
   this.loadingRenderer=false
   const batch=()=>{
    this.renderFrame=0
    const scroll=this.$('.aiScroll')
    if(!this.dialog.open||!scroll){this.pendingRender.length=0;return}
    const edge=!this.follow&&scroll.getBoundingClientRect().top
    const anchor=!this.follow&&[...scroll.querySelectorAll('article')].find(el=>
     el.getBoundingClientRect().bottom>=edge)
    const top=anchor&&anchor.getBoundingClientRect().top
    const deadline=performance.now()+5
    do{
     const item=this.pendingRender.pop()
     if(item.node.isConnected)render(item.node,item.content)
    }while(this.pendingRender.length&&performance.now()<deadline)
    if(this.follow)this.bottom()
    else if(anchor)scroll.scrollTop+=anchor.getBoundingClientRect().top-top
    if(this.pendingRender.length)this.renderFrame=requestAnimationFrame(batch)
   }
   if(this.dialog.open)this.renderFrame=requestAnimationFrame(batch)
  }).catch(()=>{
   this.loadingRenderer=false
   this.pendingRender.length=0
  })
 }
 async branch(act,index){
  const chat=this.chat
  if(act==='retry'&&index===chat.count-1)return this.send(true)
  const end=act==='again'?index-1:index
  if(end<0)return
  const rows=await db.messages(chat,Math.max(0,end-16),end)
  const source=rows.pop()
  // Copies retain conversational text, never an actionable capability.
  for(const row of rows)delete row.proposal
  if(source?.role!=='user')return toast('Исходное сообщение не найдено')
  const edit=act==='edit'
  if(!await confirmBox('Создать новый чат с этим вопросом и последними сообщениями перед ним? Исходный чат сохранится.',edit?'Редактировать':'Создать и повторить'))return
  const next=db.newChat(this.key,chat)
  next.count=rows.length
  next.last=rows.at(-1)?.time||0
  next.draft=source.content
  next.files=source.files||[]
  await db.saveChat(next,rows.map((row,i)=>[i,row]),{source:chat})
  await this.showChat(next)
  if(edit)this.$('textarea').focus()
  else await this.send()
 }
 async send(retry=false){
  if(this.task||this.checking)return
  const chat=this.chat,{model,effort}=chat
  if(!navigator.onLine)return toast(api.offline)
  if(!api.active(this.access.status))return this.connect()
  if(!model)return chooseModel(this)
  try{api.validateSelection(this.access,this.key,model,effort)}
  catch(e){return toast(api.errorText(e))}
  const files=chat.files||[]
  const content=chat.draft.trim()||(files.length?'Проанализируй вложения.':'')
  if(!retry&&!content)return
  const task=this.begin(150000)
  const input=this.$('textarea'),box=this.$('.aiMessages')
  let answer='',pending,frame,queued='',error='',sent=false,scope,received
  const paint=()=>{
   frame=0
   if(!queued||!pending?.isConnected)return
   pending.classList.remove('waiting')
   pending.querySelector('.aiText').append(document.createTextNode(queued))
   queued=''
   if(this.follow)this.bottom()
  }
  const append=text=>{
   answer+=text
   if(scope?.requested)return
   queued+=text
   if(!frame)frame=requestAnimationFrame(paint)
  }
  try{
   input.readOnly=true
   await this.flush()
   const previous=await db.messages(chat,Math.max(0,chat.count-18))
   const question=retry?previous.pop():{role:'user',content,time:Date.now(),model,files}
   if(question?.role!=='user')return
   const payload=await prepareMessage(this,question,task.signal)
   if(!payload||task.signal.aborted)return
   const saved=await db.preferences(this.key)
   if(changed(saved,this.prefs)){
    this.prefs=saved
    return toast('Настройки передачи данных изменились. Проверьте их перед отправкой.')
   }
   const request=workoutRequest(saved,question,previous,payload.text)
   scope=request.scope
   // Exclude whole pairs after revocation, keeping the original pairing intact.
   const safe=previous.map(row=>row.role==='assistant'&&(row.proposal||row.shared?.some(k=>!saved[k]))
    ?{...row,interrupted:true}:row)
   const messages=api.context(request.system,safe,payload.text)
   if(task.signal.aborted)return
   const now=question.time
   if(!retry){
    const changes={...chat,count:chat.count+1,draft:'',files:[],last:now,title:chat.title||(chat.draft.trim()||files[0]?.name||content).replace(/\s+/g,' ').slice(0,65)}
    await db.saveChat(changes,[[chat.count,question]])
    Object.assign(chat,changes)
    input.value=''
    showFiles(this)
    this.resize()
    box.querySelector('.aiStart')?.remove()
    box.append(this.article(question,chat.count-1))
   }
   sent=true
   input.readOnly=false
   box.querySelectorAll('.aiFailure,[data-action=retry]').forEach(n=>n.remove())
   pending=document.createElement('article')
   pending.className='aiReply waiting'
   pending.innerHTML=`<div class="aiByline">${mark(this.key)}${modelFor(this.key,model)[1]}</div><div class="aiText"></div><span role="status">Готовлю ответ…</span>`
   if(question.files?.length)pending.querySelector('[role=status]').textContent='Отправляю вложения…'
   box.append(pending);this.bottom()
   if(scope.canEdit)pending.querySelector('[role=status]').textContent='Проверяю программу…'
   await api.generate({key:this.key,model,effort,messages,images:payload.images,signal:task.signal,append,onAccess:a=>this.setAccess(a)})
   if(!task.signal.aborted)received=await receiveProposal(scope,answer,this.key)
  }catch(e){
   if(e.status===401||e.status===403){this.setAccess(emptyAccess());this.hasSession=!!await db.token()}
   if(e.name==='QuotaExceededError'||e.message==='conflict')localError(e)
   else error=!navigator.onLine?api.offline:task.timedOut?'Истекло время ожидания.':task.signal.aborted?'Генерация остановлена.':api.errorText(e)
  }finally{
   cancelAnimationFrame(frame)
   input.readOnly=false
   pending?.remove()
   if(answer){
    const row={role:'assistant',content:received?.message||answer,time:Date.now(),model,interrupted:!!error}
    if(received?.proposal&&!error&&!task.signal.aborted)row.proposal=received.proposal
    if(scope?.shared?.length)row.shared=scope.shared
    const index=chat.count++
    chat.last=row.time
    try{await db.saveChat(chat,[[index,row]])}
    catch(e){delete row.proposal;localError(e)}
    box.append(this.article(row,index))
   }
   if(error&&sent){
    const failure=document.createElement('div')
    failure.className='aiFailure small'
    failure.setAttribute('role','status')
    failure.textContent=error
    if(!answer){
     const retryButton=document.createElement('button')
     retryButton.textContent='Повторить отправку'
     retryButton.dataset.action='retry'
     box.querySelector('article:last-of-type .aiActions')?.append(retryButton)
    }
    box.append(failure)
   }else if(error&&this.dialog.open)toast(error)
   // Bound the live DOM in long-running conversations as well as on reopen.
   if(this.follow&&chat.count-this.first>pageSize*2){
    const remove=chat.count-this.first-pageSize
    for(const node of [...box.querySelectorAll('article')].slice(0,remove))node.remove()
    this.first+=remove
    if(!box.querySelector('[data-action=older]'))box.prepend(this.moreButton())
   }
   if(this.follow)this.bottom()
   this.finish()
   if(answer&&!error&&!task.signal.aborted)signal(this.key)
   if(error&&sent&&!task.signal.aborted)signal('error')
   if(answer)this.usageChanged=true
  }
 }
}

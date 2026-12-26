import {signal} from '../signals.js'
import {state,programRevision,commitProgram,lastProgramChange,esc,confirmBox,go,toast} from '../core.js'
import {description} from '../catalog.js'
import {validProgram,weekdays,noun} from '../editor.js'
import {preferences,proposalStatus} from './store.js?v=kgrv-2-2-1'
import {check,planChange,PlanError} from './commands.js'

const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b)
const labels={edit:'Изменение программы',rebuild:'Переработка программы',create:'Новая программа',copy:'Копия программы',deload:'Облегчённая неделя'}
const busy=new Set()
const conflict='Программа или данные изменились. Запросите новое предложение.'
const failed=e=>e instanceof PlanError?e.message:e.message==='conflict'||e.message.startsWith('Данные')?conflict:'Не удалось сохранить. Проверьте свободное место и повторите.'
const work=e=>e.sets.filter(s=>!s.warmup)
const count=p=>p?.days.reduce((n,d)=>n+d.exercises.reduce((m,e)=>m+work(e).length,0),0)||0
const dayName=d=>weekdays[d.weekday-1]+' · '+d.name
function prescription(e){
 const parts=[]
 for(const s of e.sets){
  const text=(s.warmup?'Разминка · ':'')+description(e,s)+' · отдых '+s.rest+' с'
  if(parts.at(-1)?.text===text)parts.at(-1).n++
  else parts.push({text,n:1})
 }
 return parts.map(({n,text})=>n+' × '+text).join(' / ')
}
function differences(before,after){
 const groups=[]
 for(const d of after.days){
  const old=before?.days.find(day=>day.id===d.id)
  const title=!old?'Добавлен день · '+dayName(d):dayName(old)!==dayName(d)?dayName(old)+' → '+dayName(d):dayName(d)
  const rows=[]
  for(const [i,e] of d.exercises.entries()){
   const j=old?.exercises.findIndex(x=>x.id===e.id)??-1
   const prev=old?.exercises[j]
   if(prev&&i===j&&same(prev,e))continue
   const name=!prev?'Добавлено · '+e.name:prev.name!==e.name?'Замена · '+prev.name+' → '+e.name:
    i!==j?e.name+' · № '+(j+1)+' → '+(i+1):e.name
   rows.push({name,from:prev&&prescription(prev),to:prescription(e)})
  }
  for(const e of old?.exercises||[])if(!d.exercises.some(x=>x.id===e.id))
   rows.push({name:'Удалено · '+e.name,from:prescription(e)})
  if(!old||dayName(old)!==dayName(d)||rows.length)groups.push({title,rows})
 }
 for(const d of before?.days||[])if(!after.days.some(x=>x.id===d.id))
  groups.push({title:'Удалён день · '+dayName(d),rows:d.exercises.map(e=>({name:'Удалено · '+e.name,from:prescription(e)}))})
 return groups
}
function details(groups){
 return groups.map(g=>`<section class="aiDayDiff"><strong>${esc(g.title)}</strong>${g.rows.map(r=>
  `<div class="aiExerciseDiff"><b>${esc(r.name)}</b>${r.from?'<small>Было · '+esc(r.from)+'</small>':''}${r.to?'<small>Стало · '+esc(r.to)+'</small>':''}</div>`).join('')}</section>`).join('')
}
function summary(plan,{local,command}){
 const {original,next,adding,kind,activate,moves}=plan
 const groups=differences(adding?null:original,next)
 const old=count(original),total=count(next)
 const warnings=[]
 if(old&&total>old*1.3)warnings.push('Количество рабочих подходов выросло больше чем на 30%. Проверьте нагрузку.')
 if(next.days.some(d=>d.exercises.some(e=>work(e).some(s=>s.rest<30))))warnings.push('Есть интервалы отдыха меньше 30 секунд.')
 if(next.days.some(d=>d.exercises.some(e=>work(e).some(s=>s.weight>300))))warnings.push('Проверьте большие рабочие веса и единицы измерения.')
 if(new Set(next.days.map(d=>d.weekday)).size<next.days.length)warnings.push('На один день недели приходится несколько тренировок.')
 if(state.moves.length!==moves.length)warnings.push('Связанные переносы удаляемых дней также будут отменены.')
 if(!adding&&original.days.some(d=>!next.days.some(n=>n.id===d.id))&&kind!=='rebuild')warnings.push('Удаляемые дни исчезнут из расписания вместе с упражнениями.')
 if(kind==='rebuild')warnings.push('Все дни и упражнения будут заменены. История сохранится.')
 if(kind==='deload')warnings.push('Создаётся отдельная программа. После недели переключитесь на исходную вручную.')
 if(state.session)warnings.push('Начатая тренировка останется без изменений.')
 const heading=original&&original.name!==next.name?original.name+' → '+next.name:next.name
 const rows=groups.reduce((n,g)=>n+g.rows.length,0)
 const op=command.ops[0]
 const uniform=command.ops.length===1&&op.op==='set'&&op.sets&&!op.day&&Object.keys(op).length===2
 const change=uniform?'Во всех упражнениях по '+noun(op.sets,['рабочему подходу','рабочих подхода','рабочих подходов']):activate?'Станет активной · '+next.name:adding?'Добавится в список программ':'Редактирование без создания копии'
 return `<div class="eyebrow">${labels[kind]}${local?' · По вашему запросу':''}</div>
 <h3>${esc(heading)}</h3><p>${esc(change)}</p>
 ${groups.length?`<p class="aiPlanCount">Рабочие подходы · ${original?old+' → ':''}${total}</p>
 <p class="muted small">${groups.map(g=>esc(g.title)).join('<br>')}</p>`:''}
 ${warnings.map(w=>'<p class="aiPlanWarning small">'+esc(w)+'</p>').join('')}
 <button class="aiLink" data-preview aria-expanded="false">Подробнее${rows?' · '+noun(rows,['упражнение','упражнения','упражнений']):''}</button>
 <div class="aiPlanDetails" hidden></div>
 <div class="aiPlanButtons"><button class="btn primary" data-apply>Применить изменения</button><button class="btn" data-cancel>Отмена</button></div>
 <p role="status" class="small"></p>`
}
function refresh(){
 // The assistant opens over Home. Re-read state on return; the Training tab
 // always constructs its view from state.programs when selected.
 if(document.querySelector('#content .home'))go(0)
}
export async function applyProposal(plan,proposal,chat,index){
 const {id,key,rev,targetId}=proposal
 check(rev===programRevision()&&key===chat.key,conflict)
 const prefs=await preferences(key)
 check(prefs.changes===true&&(!targetId||prefs.training===true),'Доступ отключён. Проверьте разрешения в настройках ассистента.')
 if(targetId&&targetId!==state.activeId)check(prefs.library===true,'Доступ к другим программам отключён.')
 check(await proposalStatus(chat,index,id)==='pending','Это предложение уже закрыто.')
 const {original,next,adding,activeId,moves}=plan
 check(validProgram(next)&&(!original||same(original,state.programs.find(p=>p.id===targetId))),conflict)
 const programs=adding?[...state.programs,next]:state.programs.map(p=>p.id===targetId?next:p)
 check(new Set(programs.map(p=>p.id)).size===programs.length,conflict)
 const receipt={id,key,before:adding?null:original,after:next,previousActive:state.activeId,activeId,
  previousMoves:state.moves,moves}
 await commitProgram(rev,{programs,activeId,moves},receipt)
 // The atomic receipt remains authoritative even if the chat is deleted.
 await proposalStatus(chat,index,id,'applied').catch(()=>{})
 refresh()
}
export async function undoProgram(receipt){
 const rev=programRevision()
 const {before,after,id,key,previousActive,previousMoves}=receipt
 check(after&&(!before||validProgram(before))&&same(state.programs.find(p=>p.id===after.id),after)&&
  state.activeId===receipt.activeId&&same(state.moves,receipt.moves),conflict)
 const latest=await lastProgramChange()
 check(latest?.id===id&&!latest.undone,'Доступна отмена только последнего изменения.')
 const programs=before?state.programs.map(p=>p.id===before.id?before:p):state.programs.filter(p=>p.id!==after.id)
 check(!previousActive||programs.some(p=>p.id===previousActive&&!p.archived),conflict)
 await commitProgram(rev,{programs,activeId:previousActive,moves:previousMoves},{id,key,undone:true})
 refresh()
}
export async function undoLast(key,expected){
 try{
  const receipt=await lastProgramChange()
  check((!expected||receipt?.id===expected)&&receipt?.key===key&&receipt.after&&!receipt.undone,'Нет доступных изменений этого ассистента.')
  if(!await confirmBox('Отменить последнее изменение «'+receipt.after.name+'»? История тренировок сохранится.','Восстановить'))return false
  await undoProgram(receipt)
  toast('Предыдущее состояние восстановлено','success')
  return true
 }catch(e){toast(failed(e));return false}
}
export async function mountProposal(node,proposal,chat,index){
 const {id,key,rev}=proposal
 if(!node.isConnected||key!==chat.key)return
 const card=document.createElement('section')
 card.className='aiPlan glass'
 node.replaceChildren(card)
 const show=(text,undo=false)=>{
  card.innerHTML='<small class="eyebrow">Программа</small><p role="status">'+esc(text)+'</p>'
  if(!undo)return
  const b=document.createElement('button')
  b.className='aiLink';b.textContent='Отменить изменения';b.dataset.undo=''
  b.onclick=async()=>{
   b.disabled=true
   if(await undoLast(key,id)){
    await proposalStatus(chat,index,id,'undone').catch(()=>{})
    show('Предыдущее состояние восстановлено.')
   }else b.disabled=false
  }
  card.append(b)
 }
 const applied=name=>show('Изменения сохранены · '+name,true)
 if(proposal.status==='cancelled')return show('Предложение отменено.')
 if(proposal.status==='undone')return show('Изменения отменены.')
 if(rev!==programRevision()||proposal.status==='applied'){
  const last=await lastProgramChange()
  if(last?.id===id)return last.undone?show('Изменения отменены.'):applied(last.after.name)
  return show(proposal.status==='applied'?'Предложение уже применено.':conflict)
 }
 let plan
 try{plan=planChange(proposal.command,proposal.targetId)}
 catch(e){return show(failed(e))}
 card.innerHTML=summary(plan,proposal)
 const preview=card.querySelector('[data-preview]'),body=card.querySelector('.aiPlanDetails')
 preview.onclick=()=>{
  if(!body.childNodes.length){
   const {original,next,adding}=plan
   body.innerHTML=details(differences(adding?null:original,next))||'<p>'+esc(next.name)+'</p>'
  }
  body.hidden=!body.hidden
  preview.setAttribute('aria-expanded',String(!body.hidden))
 }
 const action=async apply=>{
  if(busy.has(id))return
  busy.add(id)
  const buttons=card.querySelectorAll('.aiPlanButtons button')
  buttons.forEach(b=>b.disabled=true)
  try{
   if(!apply){
    await proposalStatus(chat,index,id,'cancelled')
    return show('Предложение отменено.')
   }
   if(!await confirmBox('Применить изменения программы «'+plan.next.name+'»? Предыдущую версию можно восстановить.','Применить'))return
   if(!card.isConnected)return
   await applyProposal(plan,proposal,chat,index)
   signal('success')
   applied(plan.next.name)
  }catch(e){
   card.querySelector('[role=status]').textContent=failed(e)
  }finally{busy.delete(id);buttons.forEach(b=>b.disabled=false)}
 }
 card.querySelector('[data-apply]').onclick=()=>action(true)
 card.querySelector('[data-cancel]').onclick=()=>action(false)
}

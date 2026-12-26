import {id,state} from '../core.js'
import {catalog,modes,weighted,exercise,makeSet} from '../catalog.js'
import {validProgram} from '../editor.js'

// All indexes address the original snapshot, never a shifting array.
export class PlanError extends Error{constructor(message){super(message);this.name='PlanError'}}
export function check(value,message='Неверный формат команды. Попросите ассистента уточнить предложение.'){
 if(!value)throw new PlanError(message)
}
const own=(o,k)=>Object.hasOwn(o,k)
function fields(o,keys){
 check(o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).every(k=>keys.includes(k)))
}
function title(value){
 check(typeof value==='string'&&value.trim()&&value.length<=100&&!/[<>\x00-\x1f\u202a-\u202e\u2066-\u2069]/.test(value),'Проверьте название программы, дня или упражнения.')
 return value.trim()
}
function number(n,min,max,integer=true){
 check(Number.isFinite(n)&&(!integer||Number.isSafeInteger(n))&&n>=min&&n<=max,'Значение вне допустимого диапазона.')
 return n
}
const at=(items,n)=>items[number(n,1,items.length)-1]
function array(a,max){
 check(Array.isArray(a)&&a.length&&a.length<=max)
 return a
}
const spec=['sets','reps','max','weight','rest']
function patch(e,op){
 const changed=spec.filter(k=>own(op,k))
 check(changed.length&&!(own(op,'set')&&own(op,'sets')))
 let work=e.sets.filter(s=>!s.warmup)
 check(work.length,'В упражнении нет рабочих подходов.')
 if(own(op,'sets')){
  const count=number(op.sets,1,15)
  let n=0
  e.sets=e.sets.filter(s=>s.warmup||++n<=count)
  const last=work.at(-1)
  for(let i=work.length;i<count;i++)e.sets.push({...last,id:id()})
  work=e.sets.filter(s=>!s.warmup)
 }
 const limit=e.mode==='time'?7200:e.mode==='distance'?100000:200
 for(const s of own(op,'set')?[at(work,op.set)]:work){
  if(own(op,'weight')){
   check(weighted(e),'У этого упражнения нет рабочего веса.')
   s.weight=op.weight===null?null:number(op.weight,0,2000,false)
  }
  if(own(op,'reps'))s.reps=s.max=number(op.reps,1,limit,e.mode!=='distance')
  if(own(op,'max'))s.max=number(op.max,s.reps,limit,e.mode!=='distance')
  if(own(op,'rest'))s.rest=number(op.rest,0,1800)
 }
}
function buildExercise(o,unit){
 fields(o,['name','mode','unit','muscle','equipment',...spec])
 const name=title(o.name),known=catalog.find(c=>c.name===name)
 const mode=own(o,'mode')?o.mode:known?.mode||'weight'
 check(typeof mode==='string'&&own(modes,mode))
 if(own(o,'unit'))check(['кг','фунт'].includes(o.unit))
 const e=exercise({name,mode,muscle:own(o,'muscle')?title(o.muscle):known?.muscle||'Другое',
  equipment:own(o,'equipment')?title(o.equipment):known?.equipment||'Другое'},o.unit||unit,[makeSet()])
 check(['sets','reps','rest'].every(k=>own(o,k)))
 patch(e,o)
 return e
}
function buildDay(o,unit){
 fields(o,['name','weekday','exercises'])
 return {id:id(),name:title(o.name),weekday:number(o.weekday,1,7),
  exercises:array(o.exercises,20).map(e=>buildExercise(e,unit))}
}
function create(o,unit){
 fields(o,['name','days'])
 const p={id:id(),name:title(o.name),archived:false,days:array(o.days,7).map(d=>buildDay(d,unit))}
 check(validProgram(p))
 return p
}
export function parseProgram(text){
 check(typeof text==='string'&&text.length<=32000)
 return create(JSON.parse(text),state.settings.unit)
}
function duplicate(p,name){
 p.id=id();p.archived=false;p.name=title(name)
 for(const d of p.days){
  d.id=id()
  for(const e of d.exercises){
   e.id=id()
   for(const set of e.sets)set.id=id()
  }
 }
}
function insert(items,value,position){
 const i=position===undefined?items.length:number(position,1,items.length+1)-1
 items.splice(i,0,value)
}
function reduceLoad(p,o){
 const percent=number(o.percent,5,80)
 for(const d of p.days)for(const e of d.exercises){
  const count=e.sets.filter(s=>!s.warmup).length
  if(count>1)patch(e,{sets:Math.max(1,Math.floor(count*(100-percent)/100))})
  for(const s of e.sets){
   if(s.warmup)continue
   if(weighted(e)&&s.weight>0)s.weight=+(s.weight*(100-percent)/100).toFixed(2)
   else if(count===1)s.reps=s.max=Math.max(1,Math.floor(s.reps*(100-percent)/100))
  }
 }
}

// No dynamic property paths, state references or IDs supplied by the model.
export function planChange(command,targetId,source=state){
 fields(command,['target','ops'])
 check(typeof command.target==='string'&&/^(active|new|p[1-9]\d*)$/.test(command.target))
 const ops=array(command.ops,50),unit=source.settings.unit
 const fresh=command.target==='new'
 const original=fresh?null:source.programs.find(p=>p.id===targetId)
 check(fresh?!targetId:original&&validProgram(original),'Программа недоступна или её данные изменились.')
 if(command.target==='active')check(original.id===source.activeId&&!original.archived,'Активная программа изменилась.')
 let next=original&&structuredClone(original),kind=fresh?'create':'edit',activate=false
 const days=next?.days.slice(),items=days?.map(d=>d.exercises.slice())
 function findDay(n){
  const d=at(days,n)
  check(next.days.includes(d),'День уже удалён.')
  return d
 }
 function findExercise(o){
  const d=findDay(o.day),e=at(items[o.day-1],o.exercise)
  check(d.exercises.includes(e),'Упражнение уже заменено, удалено или перенесено.')
  return [d,e,d.exercises.indexOf(e)]
 }
 for(const [i,o] of ops.entries()){
  check(o&&typeof o.op==='string')
  if(fresh&&i===0)check(o.op==='create')
  if(['create','copy','deload','rebuild'].includes(ops[0].op)&&i>0)check(o.op==='activate')
  switch(o.op){
   case 'create':
    fields(o,['op','name','days']);check(fresh&&i===0)
    next=create({name:o.name,days:o.days},unit)
    break
   case 'copy':case 'deload':
    fields(o,o.op==='copy'?['op','name']:['op','name','percent'])
    check(i===0&&!fresh)
    duplicate(next,o.name)
    if(o.op==='deload')reduceLoad(next,o)
    kind=o.op
    break
   case 'activate':
    fields(o,['op']);check(!next.archived&&!activate&&i===ops.length-1)
    activate=true
    break
   case 'rename':
    fields(o,['op','name']);next.name=title(o.name)
    break
   case 'rebuild':
    fields(o,['op','days','name']);check(i===0&&!fresh)
    next.days=array(o.days,7).map(d=>buildDay(d,unit))
    if(own(o,'name'))next.name=title(o.name)
    kind='rebuild'
    break
   case 'day':{
    fields(o,['op','day','name','weekday'])
    const d=findDay(o.day)
    check(own(o,'name')||own(o,'weekday'))
    if(own(o,'name'))d.name=title(o.name)
    if(own(o,'weekday'))d.weekday=number(o.weekday,1,7)
    break
   }
   case 'addDay':
    fields(o,['op','value','position'])
    insert(next.days,buildDay(o.value,unit),o.position)
    break
   case 'restDay':
    fields(o,['op','weekday'])
    number(o.weekday,1,7)
    check(next.days.some(d=>d.weekday===o.weekday),'Этот день уже свободен.')
    next.days=next.days.filter(d=>d.weekday!==o.weekday)
    break
   case 'removeDay':{
    fields(o,['op','day'])
    const d=findDay(o.day)
    next.days.splice(next.days.indexOf(d),1)
    break
   }
   case 'add':
    fields(o,['op','day','value','position'])
    insert(findDay(o.day).exercises,buildExercise(o.value,unit),o.position)
    break
   case 'remove':case 'replace':case 'move':{
    const extra=o.op==='replace'?['value']:o.op==='move'?['toDay','position']:[]
    fields(o,['op','day','exercise',...extra])
    const [d,e,index]=findExercise(o)
    d.exercises.splice(index,1)
    if(o.op==='replace'){
     const replacement=buildExercise(o.value,unit)
     replacement.id=e.id
     d.exercises.splice(index,0,replacement)
    }
    if(o.op==='move'){
     check(own(o,'position'))
     insert(own(o,'toDay')?findDay(o.toDay).exercises:d.exercises,e,o.position)
    }
    break
   }
   case 'set':{
    fields(o,['op','day','exercise','set',...spec])
    if(own(o,'exercise'))patch(findExercise(o)[1],o)
    else{
     check(!own(o,'set'))
     const list=own(o,'day')?[findDay(o.day)]:next.days
     for(const d of list)for(const e of d.exercises)patch(e,o)
    }
    break
   }
   default:throw new PlanError('Неизвестная операция. Изменения не применены.')
  }
 }
 check(validProgram(next)&&next.days.length&&next.days.length<=Math.max(7,original?.days.length||0),'Нужен хотя бы один тренировочный день. Новая программа допускает до семи дней.')
 for(const d of next.days){
  const old=original?.days.find(x=>x.id===d.id)
  check(d.exercises.length&&d.exercises.length<=Math.max(20,old?.exercises.length||0),'В каждом дне нужно от 1 до 20 упражнений.')
 }
 const adding=next.id!==original?.id
 const activeId=activate||!source.activeId&&!next.archived?next.id:source.activeId
 const removed=new Set(adding?[]:original.days.filter(d=>!next.days.some(n=>n.id===d.id)).map(d=>d.id))
 const moves=source.moves.filter(m=>!removed.has(m.day))
 check(adding||JSON.stringify(next)!==JSON.stringify(original)||activeId!==source.activeId,'Программа уже соответствует предложению. Изменений нет.')
 return {original,next,adding,kind,activeId,moves,activate:activeId!==source.activeId}
}

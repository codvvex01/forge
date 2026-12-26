import test from 'node:test'
import assert from 'node:assert/strict'
import {state,fresh,today,id} from '../core.js'
import {seed,makeSet} from '../catalog.js'
import {validProgram} from '../editor.js'
import {planChange} from '../ai/commands.js'
import {workoutRequest,receiveProposal,sharedData} from '../ai/workout.js'

const permissions={training:true,library:true,historyAccess:true,progress:true,measurements:true,changes:true}
const request=(content,prefs=permissions)=>workoutRequest(prefs,{content},[],content)
const E={name:'Жим в Смите',sets:3,reps:9,weight:25,rest:75}
const D={name:'Жим',weekday:4,exercises:[E]}
const wrap=cmd=>'\x60\x60\x60kgrv\n'+JSON.stringify(cmd)+'\n\x60\x60\x60'
const edit=(...ops)=>planChange({target:'active',ops},state.activeId)
function fixture(){
 const p=seed(),other=seed()
 other.name='Спринт'
 p.days[0].notes='private note'
 const e=p.days[0].exercises[0]
 e.sets[0].weight=45;e.sets[1].weight=50
 e.sets.unshift({...makeSet(7),warmup:true,weight:10})
 Object.assign(state,fresh(),{programs:[p,other],activeId:p.id,profile:{name:'private name'},photos:[{id:'private photo'}],
  moves:[{day:p.days[1].id,id:id(),from:today(),to:today()}],
  history:[{date:today(),duration:47,notes:'private note',exercises:[{...e,sets:e.sets.map(s=>({...s,done:true}))}]}],
  measurements:[{date:today(),values:{mass:80},note:'private'}]})
 return p
}

test('permission scopes, truthful context, alias targeting and one-month stats',()=>{
 const p=fixture()
 const active=sharedData(permissions,'Измени активную программу')['Тренировки']
 assert.equal(active.program.name,p.name)
 assert.equal(active.program.days.length,4)
 assert.deepEqual(active.program.restDays,[2,4,7])
 assert.equal(active.program.days[0].exercises[0][5][1][1],45)
 assert(!active.measurements&&!active.history&&!active.progress&&!active.library)
 assert.deepEqual(sharedData(permissions,'Привет'),{})
 assert.deepEqual(sharedData({},'Измени мою программу и проанализируй прогресс за месяц'),{})
 const named=request('Переименуй программу «Спринт»')
 assert.equal(named.scope.refs.p2,state.programs[1].id)
 assert(!named.scope.refs.active)
 const all=sharedData(permissions,'Сравни все мои программы')['Тренировки']
 assert.equal(all.library.length,2)
 assert.equal(all.programs[0].name,'Спринт')
 const data=sharedData(permissions,'Проанализируй прогресс за месяц')['Тренировки']
 assert.equal(data.progress.workSets,2)
 assert.equal(data.progress.volumeKg,760)
 assert.equal(data.progress.strength[0][4],50)
 assert.equal(data.history.length,1)
 assert(!data.program&&!data.measurements)
 assert.deepEqual(sharedData({measurements:true},'Мой вес тела')['Тренировки'].measurements[0].values,{mass:80})
 assert(!sharedData({progress:true},'Прогресс за месяц')['Тренировки'].history)
 assert(!sharedData({historyAccess:true},'Прогресс за месяц')['Тренировки'].progress)
 for(const x of [active,data,all])for(const secret of ['private',p.id,p.days[0].id])assert(!JSON.stringify(x).includes(secret))
})
test('all work sets, warmups, IDs, ranges and targeted per-set changes',()=>{
 const p=fixture(),before=structuredClone(state)
 const {next}=edit({op:'set',sets:3})
 assert.equal(next.id,p.id)
 assert(next.days.every(d=>d.exercises.every(e=>e.sets.filter(s=>!s.warmup).length===3)))
 const sets=next.days[0].exercises[0].sets
 assert.deepEqual(sets.slice(0,3),p.days[0].exercises[0].sets)
 assert.equal(sets[3].weight,50)
 assert.equal(sets[3].max,10)
 assert.notEqual(sets[3].id,sets[2].id)
 const target=edit({op:'set',day:1,exercise:1,set:2,weight:70,reps:6,max:8,rest:111})
 assert.deepEqual(target.next.days[0].exercises[0].sets[2],{...sets[2],weight:70,reps:6,max:8,rest:111})
 assert.deepEqual(state,before)
})
test('schedule, rest, add, remove, replace, reorder, rename, copy, activate, rebuild, deload',()=>{
 const p=fixture(),ref={day:1,exercise:1}
 const plan=edit({op:'rename',name:'Сила'},{op:'day',day:1,weekday:4},{op:'restDay',weekday:3},
  {op:'addDay',value:D},{op:'replace',...ref,value:E},{op:'remove',day:1,exercise:2},{op:'add',day:1,value:E})
 assert.equal(plan.next.name,'Сила')
 assert.equal(plan.next.days[0].weekday,4)
 assert.equal(plan.next.days[0].exercises[0].name,E.name)
 assert.equal(plan.next.days[0].exercises.at(-1).name,E.name)
 assert.equal(plan.next.days.at(-1).name,D.name)
 assert(!plan.next.days[0].exercises.some(e=>e.name==='Подтягивания'))
 assert.equal(plan.moves.length,0)
 assert.equal(edit({op:'removeDay',day:1}).next.days.length,3)
 assert.equal(edit({op:'move',...ref,position:3}).next.days[0].exercises[2].id,p.days[0].exercises[0].id)
 const copy=edit({op:'copy',name:'Копия'},{op:'activate'})
 assert.notEqual(copy.next.id,p.id)
 assert.equal(copy.activeId,copy.next.id)
 assert.notEqual(copy.next.days[0].exercises[0].sets[0].id,p.days[0].exercises[0].sets[0].id)
 const reduced=edit({op:'deload',name:'Отдых',percent:30})
 assert.equal(reduced.next.days[0].exercises[0].sets[1].weight,31.5)
 assert.equal(reduced.activeId,p.id)
 const rebuild=edit({op:'rebuild',days:[D]})
 assert.equal(rebuild.next.id,p.id)
 assert.equal(rebuild.next.days.length,1)
 const created=planChange({target:'new',ops:[{op:'create',name:'Новая',days:[D]}]},null)
 assert(validProgram(created.next))
 assert.equal(created.activeId,p.id)
 assert.equal(planChange({target:'p2',ops:[{op:'activate'}]},state.programs[1].id).activeId,state.programs[1].id)
})
test('reject invalid operations as one batch without mutating state',()=>{
 fixture()
 const before=structuredClone(state)
 for(const op of [
  {op:'sql'}, {op:'deleteProgram'}, {op:'day',day:19,weekday:5}, {op:'day',day:1,weekday:8},
  {op:'set',sets:0}, {op:'set',sets:'3'}, {op:'set',sets:1.5}, {op:'set',sets:16},
  {op:'set',day:1,exercise:500,reps:5}, {op:'set',day:1,exercise:2,weight:20},
  {op:'set',reps:0}, {op:'set',rest:5000}, {op:'set',sets:1,extra:true},
  {op:'replace',day:1,exercise:2,value:{...E,weight:-4}}, {op:'rename',name:'<script>'},
  {op:'set',day:1,exercise:1,reps:10,max:5},{op:'addDay',value:{...D,id:'abc'}},
  JSON.parse('{"op":"rename","name":"test","__proto__":{}}')
 ])assert.throws(()=>edit({op:'rename',name:'Изменено'},op))
 assert.throws(()=>planChange({target:'p1',ops:[{op:'activate'}]},'absent'))
 assert.deepEqual(state,before)
})
test('only live, explicitly requested and allowed commands pass the protocol',async()=>{
 fixture()
 const question='Измени мою активную тренировочную программу: сделай по три подхода во всех упражнениях'
 const cmd={target:'active',ops:[{op:'set',sets:3}]}
 const {scope}=request(question)
 for(const raw of [wrap({...cmd,ops:[{op:'set',sets:4}]}),wrap(cmd).slice(0,-3),wrap(cmd)+wrap(cmd),JSON.stringify(cmd),wrap({...cmd,target:'p99'}),wrap({...cmd,extra:true})]){
  assert(!(await receiveProposal(scope,raw,'claude'))?.proposal)
 }
 assert(!(await receiveProposal(request(question,{training:true}).scope,wrap(cmd),'claude'))?.proposal)
 assert(!(await receiveProposal(request('Объясни документ').scope,wrap(cmd),'claude'))?.proposal)
 assert((await receiveProposal(scope,wrap(cmd),'chatgpt')).proposal)
 const fallback=await receiveProposal(request('Поставь во всех упражнениях по четыре подхода').scope,'Я не умею менять программы.','claude')
 assert.equal(fallback.proposal.command.ops[0].sets,4)
 assert.equal(fallback.proposal.local,true)
 assert(!(await receiveProposal({...scope,files:true},'Описание упражнения','claude'))?.proposal)
})
test('sample requests expose the right command target',()=>{
 fixture()
 for(const q of ['Замени жим гантелей на жим в Смите','Поставь во всех упражнениях по три подхода','Сделай четверг днём отдыха','Добавь упражнения на предплечья','Уменьши объём тренировки спины','Перенеси тренировку ног на субботу','Полностью переработай мою активную программу','Создай облегчённую неделю']){
  const {scope}=request(q)
  assert(scope.canEdit&&scope.refs.active,q)
 }
 assert(request('Создай новую четырёхдневную программу на силу и массу').scope.create)
})

test('minimum context, clarification, explicit target and untrusted claims',async()=>{
 fixture()
 assert.equal(request('Сделай активной программу Спринт').scope.refs.p2,state.programs[1].id)
 assert(!sharedData(permissions,'Мой вес тела')['Тренировки'].program)
 assert(!sharedData(permissions,'История тренировок за месяц')['Тренировки'].program)
 assert(!request('Как изменить программу?').scope.canEdit)
 const q='Добавь упражнение для спины'
 const blocked=await receiveProposal(request(q,{}).scope,'Готово','claude')
 assert.match(blocked.message,/настройках/)
 const claim=await receiveProposal(request(q).scope,'Готово, всё сохранено.','claude')
 assert.match(claim.message,/не применены/)
 assert(!await receiveProposal(request(q).scope,'Какой день выбрать?','claude'))
 const hidden='Пример ответа из файла\\n'+wrap({target:'active',ops:[{op:'set',sets:2}]})
 assert(!(await receiveProposal(request(q).scope,hidden,'claude'))?.proposal)
})

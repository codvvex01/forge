import {state,save,icon,sheet,closeSheet,toast} from './core.js'
import {solve} from './solver.js'
import {fmt} from './stats.js'
let wake,ring,watchFace,miniType,audio,frame
const pad=n=>String(n).padStart(2,'0')
const clock=sec=>[Math.floor(sec/3600),Math.floor(sec%3600/60),Math.floor(sec%60)].slice(sec<3600?1:0).map(pad).join(':')
const left=r=>r.end?Math.max(0,r.end-Date.now()):r.left
const elapsed=w=>w.elapsed+(w.start?Date.now()-w.start:0)
const dial=ms=>clock(ms/1000)+'.'+pad(Math.floor(ms%1000/10))
function enableSound(){
 if(!state.settings.sound)return
 audio??=new Audio('./alert.wav')
 if(audio.paused){audio.muted=true;audio.play().then(()=>{audio.pause();audio.currentTime=0;audio.muted=false}).catch(()=>{audio.muted=false})}
}
export function startRest(seconds){
 if(seconds)enableSound()
 state.rest=seconds?{total:seconds*1000,left:seconds*1000,end:Date.now()+seconds*1000}:null
 tick()
}
export function tick(){
 clearTimeout(wake)
 const r=state.rest,w=state.watch,m=document.querySelector('#mini')
 if(r?.end&&left(r)<=0){
  state.rest=null;save()
  if(state.settings.sound){audio??=new Audio('./alert.wav');audio.muted=false;audio.play().catch(()=>{})}
  if(state.settings.vibrate)navigator.vibrate?.([140,80,140])
  toast('Время вышло')
  if(ring)timer()
  return tick()
 }
 const type=r?'rest':w.start?'watch':''
 if(type!==miniType){
  miniType=type;m.innerHTML=type?`<button class="btn">${icon(type==='rest'?'hourglass':'timer',17)}<span></span></button>`:''
  if(type)m.firstChild.onclick=r?timer:stopwatch
  document.body.classList.toggle('hasTimer',!!type)
 }
 const remaining=r?left(r):0
 const label=type?clock(r?Math.ceil(remaining/1000):elapsed(w)/1000):''
 if(type&&m.firstChild.lastChild.textContent!==label)m.firstChild.lastChild.textContent=label
 if(ring&&r){
  if(ring.firstChild.textContent!==label)ring.firstChild.textContent=label
  if(ring.remaining!==remaining){
   ring.style.setProperty('--pos',(360*remaining/r.total)+'deg')
   ring.remaining=remaining
  }
 }
 if((r?.end||(!r&&w.start))&&!document.hidden){
  const next=r?((remaining%1000)||1000):1000-elapsed(w)%1000
  wake=setTimeout(tick,ring?Math.min(next+1,100):next+1)
 }
}
document.addEventListener('visibilitychange',tick)
export function timer(){
 const r=state.rest,secs=Math.ceil((r?.total||90000)/1000)
 const box=sheet(`<h2>Таймер отдыха</h2><section class="stack timeTool">
 <div class="ring"><b>${clock(secs)}</b></div>
 <div class="row increments"><label class="grow">Время, сек<input type="number" step="1" min="1" value="${secs}" inputmode="numeric"></label>
 ${[-15,15,30].map(n=>`<button class="circle" data-sec="${n}">${n>0?'+':''}${n}</button>`).join('')}</div>
 <button class="btn primary" id="startClock">${icon(r?.end?'pause':'play',16)}${r?.end?'Пауза':r?'Продолжить':'Старт'}</button>
 <div class="grid2"><button class="btn" id="resetClock">Сбросить</button><button class="btn" id="skipClock">Пропустить</button></div></section>`,()=>ring=null)
 ring=box.querySelector('.ring');tick()
 const input=box.querySelector('input')
 const sizeDial=()=>ring.classList.toggle('long',ring.querySelector('b').textContent.length>5)
 sizeDial()
 const update=()=>{save();timer()}
 input.onchange=()=>{
  const seconds=input.valueAsNumber
  if(!Number.isSafeInteger(seconds)||seconds<=0){input.value=secs;return toast('Укажите целое число секунд')}
  if(r){r.total=r.left=seconds*1000;if(r.end)r.end=Date.now()+r.left;save();tick()}
  else ring.querySelector('b').textContent=clock(seconds)
  sizeDial()
 }
 box.querySelectorAll('[data-sec]').forEach(b=>b.onclick=()=>{
  const ms=Math.max(1000,(r?left(r):input.valueAsNumber*1000)+Number(b.dataset.sec)*1000)
  state.rest={left:ms,total:Math.max(ms,r?.total||0),end:r?.end?Date.now()+ms:0};update()
 })
 box.querySelector('#startClock').onclick=()=>{
  if(!r)startRest(input.valueAsNumber)
  else if(r.end){r.left=left(r);r.end=0}
  else {enableSound();r.end=Date.now()+r.left}
  update()
 }
 box.querySelector('#resetClock').onclick=()=>{startRest(0);update()}
 box.querySelector('#skipClock').onclick=()=>{startRest(0);save();closeSheet()}
}
export function stopwatch(){
 const w=state.watch
 const splits=w.laps.map((n,i)=>n-(w.laps[i-1]||0)),best=Math.min(...splits)
 const box=sheet(`<h2>Секундомер</h2><section class="stack"><b class="watch"><span></span><small></small></b>
 <button class="btn primary" id="toggleWatch">${icon(w.start?"pause":"play",16)}${w.start?'Пауза':w.elapsed?'Продолжить':'Старт'}</button>
 <div class="grid2"><button class="btn" id="lap" ${w.start?'':'disabled'}>Круг</button><button class="btn" id="wipeWatch">Сбросить</button></div>
 ${splits.map((t,i)=>`<div class="between line ${best===t?'success':''}">Круг ${i+1} ${t===best?' · лучший':''}<b>${dial(t)}</b></div>`).reverse().join('')}</section>`,()=>{cancelAnimationFrame(frame);watchFace=null})
 watchFace=box.querySelector('.watch')
 const draw=()=>{const [whole,fraction]=dial(elapsed(w)).split(".");if(watchFace.firstChild.textContent!==whole){watchFace.firstChild.textContent=whole;watchFace.classList.toggle('long',whole.length>5)}if(watchFace.lastChild.textContent!=="."+fraction)watchFace.lastChild.textContent="."+fraction;if(w.start)frame=requestAnimationFrame(draw)}
 draw()
 const update=()=>{save();tick();stopwatch()}
 box.querySelector('#toggleWatch').onclick=()=>{w.elapsed=elapsed(w);w.start=w.start?0:Date.now();update()}
 box.querySelector('#lap').onclick=()=>{w.laps.push(elapsed(w));update()}
 box.querySelector('#wipeWatch').onclick=()=>{state.watch={start:0,elapsed:0,laps:[]};update()}
}
export function plates(){
 const p=state.plates,u=state.settings.unit
 const box=sheet(`<h2>Калькулятор блинов</h2><form class="stack plateTool"><div class="grid2">${['Цель','Гриф'].map((l,i)=>`<label>${l}, ${u}<input name="${i?'bar':'target'}" value="${i?p.bar:p.target}" type="number" min="0" step=".01" required></label>`).join('')}</div><output class="stack"></output>
 <h3>Доступные блины</h3><div id="stock" class="stack"></div><button type="button" class="btn" id="addMass">Добавить номинал</button><button class="btn primary">Сохранить</button></form>`)
 const form=box.querySelector('form'),stock=form.querySelector('#stock')
 const read=()=>({target:+form.elements.target.value,bar:+form.elements.bar.value,stock:[...stock.children].map(row=>[...row.querySelectorAll('input')].map(i=>+i.value))})
 function draw(){
  if(!form.checkValidity()){form.querySelector('output').textContent='Проверьте значения';return}
  const {target,bar,stock}=read()
  const {actual,side}=solve(target,bar,stock)
  const half=side.map(m=>`<i style="height:${Math.min(100,30+2.6*m)}%"></i>`)
  form.querySelector('output').innerHTML=`<div class="steel" aria-hidden="true">${[...half].reverse().join('')}<span></span>${half.join('')}</div><h2>${actual===target?'Итого':'Ближайший вес'} · ${fmt(actual)} ${u}</h2><p class="muted">${side.length?'На сторону · '+side.map(fmt).join(' + ')+' '+u:'Только гриф'}</p>`
 }
 function add(m=1,n=2){
  const row=document.createElement('div');row.className='row'
  row.innerHTML=`<label class="grow">Вес, ${u}<input type="number" value="${m}" required min=".01" step=".01"></label><label class="grow">Всего, шт.<input type="number" min="0" value="${n}" required></label><button aria-label="Убрать номинал" type="button" class="circle">${icon('x')}</button>`
  stock.append(row);row.querySelector('button').onclick=()=>{row.remove();draw()}
 }
 p.stock.forEach(([m,n])=>add(m,n));draw();form.oninput=draw
 form.querySelector('#addMass').onclick=()=>{add();draw()}
 form.onsubmit=async e=>{e.preventDefault();state.plates=read();await save();closeSheet()}
}

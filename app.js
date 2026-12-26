import {initSound} from './signals.js'
import {applyTheme} from './themes.js'
import {today,state,media,initDB,closeSheet,toast,esc,confirmBox} from './core.js'
import {seed} from './catalog.js'
import {initNav} from './nav.js'
import {apply} from './appearance.js'
import {home} from './home.js?v=kgrv-2-2-1'
import {renderProgress} from './stats.js'
import {tick} from './tools.js'
const pane=document.querySelector('#app'),host=document.querySelector('#content')
const motion=matchMedia('(prefers-reduced-motion: reduce)')
const viewport=window.visualViewport
// With interactive-widget=resizes-content the layout viewport already shrinks.
// In overlay browsers compensate for the keyboard only, never scroll motion.
if(viewport){
 let frame=0,inset=0
 function measure(){
  frame=0
  const editing=document.activeElement?.matches('input,textarea,[contenteditable=true]')
  const gap=editing && viewport.scale===1?document.documentElement.clientHeight-viewport.height-viewport.offsetTop:0
  const next=gap>100?Math.round(gap):0
  if(next!==inset){
   inset=next
   document.documentElement.style.setProperty('--keyboard',next+'px')
  }
 }
 function queue(){if(!frame)frame=requestAnimationFrame(measure)}
 viewport.addEventListener('resize',queue)
 viewport.addEventListener('scroll',()=>{if(inset)queue()})
 document.addEventListener('focusin',queue)
 document.addEventListener('focusout',queue)
}
// Refresh only a visible home screen after local midnight or timezone changes.
let rollover
function checkDate(){
 clearTimeout(rollover)
 if(document.hidden)return
 const page=host.querySelector('.home')
 if(page && page.dataset.dateLocal!==today())home(page.parentElement)
 const midnight=new Date()
 midnight.setHours(24,0,0,50)
 rollover=setTimeout(checkDate,Math.max(50,midnight-Date.now()))
}
const sections=[null,()=>import('./training.js'),null,()=>import('./diary.js'),()=>import('./profile.js?v=kgrv-2-2-1')]
const warm=new Map()
function load(index){
 if(!warm.has(index))warm.set(index,sections[index]().catch(error=>{warm.delete(index);throw error}))
 return warm.get(index)
}

// Decode the small static illustrations once during idle time. No user
// photos or exercise records are retained by the shell.
const art=[]
function prepareArt(){
 const names=['trend.svg','diary-tape.svg','forge.webp']
 for(const name of names){
  const img=new Image()
  img.decoding='async'
  img.src='./'+name
  art.push(img)
  img.decode?.().catch(()=>{})
 }
}
let select,cleanup,seq=0
async function route(i,view){
 const token=++seq
 closeSheet();cleanup?.();cleanup=null;select(i)
 const root=document.createElement('div')
 let draw
 try{
  if(i===0)draw=home
  if(i===1)draw=(await load(i)).renderTraining
  if(i===2)draw=renderProgress
  if(i===3){const diary=await load(i);draw=diary.renderDiary;if(token===seq)cleanup=diary.cleanupDiary}
  if(i===4)draw=(await load(i)).profile
  if(token!==seq)return
  applyTheme(undefined,['home','training','progress','diary','profile'][i])
  pane.scrollTop=0;host.replaceChildren(root)
  draw(root,view)
  if(i!==1&&!motion.matches&&state.settings.motion)root.animate([{opacity:.55,transform:'translateY(4px)'},{opacity:1,transform:'none'}],{duration:220*state.settings.motion,easing:'ease-out'})
 }catch(e){console.error(e);toast('Не удалось открыть раздел. Проверьте подключение и повторите.')}
}
try{
 await initDB(seed)
 initSound(state,media)
 apply();select=initNav(document.querySelector('#nav'),async i=>{
  if(host.querySelector('[data-editor]')){
   select(1)
   if(!await confirmBox('Выйти из редактора? Неподтверждённые изменения будут потеряны.','Выйти'))return
  }
  route(i)
 })
 window.addEventListener('forgego',e=>route(e.detail.index,e.detail.view))
 tick()
 await route(state.session?1:0)
 checkDate()
 document.addEventListener('visibilitychange',checkDate)
 window.addEventListener('pageshow',checkDate)
 window.addEventListener('focus',checkDate)
 const idle=window.requestIdleCallback||((fn)=>setTimeout(fn,120))
 idle(()=>{for(const i of [1,3,4])load(i).catch(()=>{});prepareArt()})
 if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).catch(()=>toast('Не удалось включить офлайн-режим'))
}catch(e){console.error(e);host.innerHTML='<h1>kgrv</h1><p class="empty">Не удалось открыть локальное хранилище. Проверьте доступ к данным сайта и свободное место.<br>'+esc(e.message)+'</p><button class="btn full">Повторить</button>';host.querySelector('button').onclick=()=>location.reload()}

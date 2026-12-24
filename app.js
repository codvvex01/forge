import {state,initDB,closeSheet,toast,esc,confirmBox} from './core.js'
import {seed} from './catalog.js'
import {initNav} from './nav.js'
import {home} from './home.js'
import {renderProgress} from './stats.js'
import {tick} from './tools.js'
const host=document.querySelector('#app')
let select,cleanup,seq=0
export function apply(){
 const s=state.settings,r=document.documentElement
 for(const k of ['glass','opacity','motion'])r.style.setProperty('--'+k,s[k])
 r.style.fontSize=s.font+'px';r.dataset.quality=s.quality
}
async function route(i,view){
 const token=++seq
 closeSheet();cleanup?.();cleanup=null;select(i)
 const root=document.createElement('div')
 let draw
 try{
  if(i===0)draw=home
  if(i===1)draw=(await import('./training.js')).renderTraining
  if(i===2)draw=renderProgress
  if(i===3){const diary=await import('./diary.js');draw=diary.renderDiary;if(token===seq)cleanup=diary.cleanupDiary}
  if(i===4)draw=(await import('./profile.js')).profile
  if(token!==seq)return
  host.replaceChildren(root);window.scrollTo(0,0)
  await draw(root,view)
  if(!matchMedia('(prefers-reduced-motion: reduce)').matches&&state.settings.motion)root.animate([{opacity:.55,transform:'translateY(4px)'},{opacity:1,transform:'none'}],{duration:220*state.settings.motion,easing:'ease-out'})
 }catch(e){console.error(e);toast('Не удалось открыть раздел. Проверьте подключение и повторите.')}
}
try{
 await initDB(seed)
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
 if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>toast('Не удалось включить офлайн-режим'))
}catch(e){console.error(e);host.innerHTML='<h1>FORGE</h1><p class="empty">Не удалось открыть локальное хранилище. Проверьте доступ к данным сайта и свободное место.<br>'+esc(e.message)+'</p><button class="btn full">Повторить</button>';host.querySelector('button').onclick=()=>location.reload()}

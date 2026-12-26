import {assistantTheme} from '../themes.js'
import {icon,toast} from '../core.js'
import {assistants,mark} from './models.js'

export const action=(act,glyph,title,cls='')=>`<button type="button" class="${cls}" data-action="${act}" aria-label="${title}" title="${title}">${icon(glyph,20)}</button>`

// Keep first paint independent of the database, chat modules and network.
export function layout(name){
 return `<div class="aiChoices">
  <button class="glass" data-action="model" disabled>Выберите модель ${icon('down',14)}</button>
  <button class="glass" data-action="effort" hidden></button></div>
  <div class="aiScroll"><div class="aiMessages"></div></div>
  <div class="aiFooter">
   ${action('bottom','down','К последнему сообщению','circle aiJump')}
   <div class="aiConnection small" role="status"></div>
   <div class="aiProcessing between small" role="status" hidden><span>Обработка…</span><button class="aiLink">Отменить</button></div>
   <div class="aiDraftFiles aiFiles"></div><div class="aiFileNote small" role="status"></div>
   <div class="aiFileMenu glass" hidden></div>
   <div class="aiComposer glass">${action('attach','plus','Добавить вложение','circle')}<textarea rows="1" disabled aria-label="Сообщение" placeholder="Написать ${name}…"></textarea>
   ${action('send','up','Отправить','circle')}${action('stop','stop','Остановить генерацию','circle')}</div>
  </div>`
}
let module
const load=()=>module??=import('./chat.js?v=kgrv-2-2-1').catch(e=>{module=null;throw e})
const idle=window.requestIdleCallback||((fn)=>setTimeout(fn,120))
idle(()=>load().catch(()=>{}))

export async function openAssistant(key){
 if(document.getElementById('aiSpace')||!Object.hasOwn(assistants,key))return
 const d=document.createElement('dialog')
 d.id='aiSpace'
 d.dataset.assistant=key
 d.setAttribute('aria-label',assistants[key])
 d.innerHTML=`<div class="aiShell">
  <header class="aiHeader">
   ${action('back','back','Вернуться в kgrv','circle')}
   <div class="aiName grow">${mark(key)}${assistants[key]}</div>
   ${action('history','history','История чатов')}
   ${action('new','plus','Новый чат')}
   ${action('settings','settings','Настройки')}
  </header>
  <div class="aiBody">${layout(assistants[key])}</div></div>`
 for(const b of d.querySelectorAll('.aiHeader button:not([data-action=back]),[data-action=send],[data-action=attach]'))b.disabled=true
 d.querySelector('.aiJump').hidden=true
 d.querySelector('[data-action=stop]').hidden=true
 const close=()=>{d.close();d.remove()}
 d.onclick=e=>{if(e.target.closest('[data-action=back]'))close()}
 d.oncancel=e=>{e.preventDefault();close()}
 assistantTheme(key)
 d.addEventListener('close',()=>{if(!document.querySelector('#aiSpace[open]'))assistantTheme()},{once:true})
 document.body.append(d)
 d.showModal()
 try{
  const chat=await load()
  if(d.open)await chat.start(key,d)
 }catch{
  if(d.open){
   close()
   toast('Не удалось открыть чат. Проверьте офлайн-файлы и доступ к хранилищу.')
  }
 }
}

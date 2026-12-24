import {sheet,closeSheet,esc,icon} from './core.js'

// Retain the form value and existing change handlers. The visible control is a
// button with an accessible modal choice list, also usable by keyboard.
export function pickers(root){
 for(const select of root.querySelectorAll('select[data-caption]')){
  const name=select.dataset.caption
  const button=document.createElement('button')
  button.type='button';button.className='pick'
  button.setAttribute('aria-haspopup','dialog')
  select.before(button)
  function sync(){
   const value=select.selectedOptions[0]?.textContent||'—'
   button.innerHTML='<span>'+esc(value)+'</span>'+icon('down',16)
   button.setAttribute('aria-label',name+', '+value)
  }
  sync()
  select.setAttribute('aria-hidden','true');select.tabIndex=-1
  select.addEventListener('change',sync)
  button.onclick=()=>{
   const dialog=sheet(`<h2>${esc(name)}</h2><div class="choices" role="group" aria-label="${esc(name)}">
    ${[...select.options].map((o,i)=>`<button class="line" type="button" aria-pressed="${o.selected}" ${o.disabled?'disabled':''} data-index="${i}">${esc(o.textContent)}${o.selected?icon('check',19):''}</button>`).join('')}</div>`)
   const valid=[...dialog.querySelectorAll('[data-index]:enabled')]
   for(const [i,b] of valid.entries()){
    b.onclick=()=>{
     const index=Number(b.dataset.index)
     closeSheet()
     if(index===select.selectedIndex)return
     select.selectedIndex=index
     select.dispatchEvent(new Event('input',{bubbles:true}))
     select.dispatchEvent(new Event('change',{bubbles:true}))
     root.querySelector('[data-caption="'+name+'"]')?.previousElementSibling?.focus({preventScroll:true})
    }
    b.onkeydown=e=>{
     const target={ArrowUp:(i+valid.length-1)%valid.length,ArrowDown:(i+1)%valid.length,Home:0,End:valid.length-1}[e.key]
     if(target!==undefined){e.preventDefault();valid[target].focus()}
    }
   }
   dialog.querySelector('[aria-pressed=true]')?.focus()
  }
 }
}
export function fillRange(el){
 const value=100*(+el.value-Number(el.min))/(Number(el.max)-Number(el.min)||1)
 el.style.setProperty('--value',value+'%')
}

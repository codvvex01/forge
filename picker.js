import {alpha,rgb,colorOK} from './themes.js'

const hex=n=>Math.round(n).toString(16).padStart(2,'0')
const encode=(channels,a)=>'#'+channels.map(hex).join('')+(a<1?hex(a*255):'')
const clamp=v=>Math.min(1,Math.max(0,v))
const round=x=>+x.toFixed(3)
function hsv(value){
 const channels=rgb(value).map(x=>x/255)
 const [r,g,b]=channels,v=Math.max(...channels),d=v-Math.min(...channels)
 const hue=!d?0:v===r?(g-b)/d:v===g?(b-r)/d+2:(r-g)/d+4
 return [(360+60*hue)%360,v?d/v:0,v,alpha(value)]
}
function toHex(h,s,v,a){
 const f=n=>{
  const k=(n+h/60)%6
  return 255*(v-v*s*Math.max(0,Math.min(k,4-k,1)))
 }
 return encode([f(5),f(3),f(1)],a)
}
export function parseColor(raw){
 const value=raw.trim().toLowerCase()
 if(colorOK(value))return value
 if(/^#[\da-f]{3,4}$/.test(value))return '#'+[...value.slice(1)].map(c=>c+c).join('')
 const m=/^(rgba?|hsla?)\(([^()]+)\)$/.exec(value)
 if(!m)return
 const parts=m[2].trim().split(/\s*[,/]\s*|\s+/)
 if(![3,4].includes(parts.length)||!parts.every(p=>/^(?:\d+|\d*\.\d+)%?$/.test(p)))return
 const n=parts.map(parseFloat)
 const a=parts.length===4?n[3]/(parts[3].endsWith('%')?100:1):1
 if(a>1)return
 if(m[1].startsWith('rgb')){
  const channels=n.slice(0,3).map((v,i)=>parts[i].endsWith('%')?v*255/100:v)
  if(channels.every(v=>v<=255))return encode(channels,a)
 }else if(!parts[0].endsWith('%')&&parts[1].endsWith('%')&&parts[2].endsWith('%')&&n[0]<=360&&n[1]<=100&&n[2]<=100){
  const l=n[2]/100,v=l+n[1]/100*Math.min(l,1-l)
  return toHex(n[0],v?2*(1-l/v):0,v,a)
 }
}
export function formatColor(color,mode){
 const [h,s,v,a]=hsv(color)
 const l=v*(1-s/2),sat=l===0||l===1?0:(v-l)/Math.min(l,1-l)
 if(mode==='HSL')return (a===1?'hsl(':'hsla(')+[round(h),round(sat*100)+'%',round(l*100)+'%',...(a===1?[]:[round(a)])].join(', ')+')'
 if(mode==='RGBA'||mode==='RGB'&&a<1)return 'rgba('+[...rgb(color),round(a)].join(', ')+')'
 if(mode==='RGB')return 'rgb('+rgb(color).join(', ')+')'
 return color.toUpperCase()
}
export function picker(host,initial,look,onColor,onFavorite,tell){
 let [h,s,v,a]=hsv(initial),value=initial.toLowerCase(),frame
 host.innerHTML=`<div class="plane"><i></i></div>
 <div class="channels">${['Оттенок','Насыщенность','Яркость','Прозрачность'].map((label,i)=>`<label class="channel"><span>${label}</span><input type="range" min="0" max="${i?100:360}" step="1"><output></output></label>`).join('')}</div>
 <div class="paletteTools"><select aria-label="Формат кода">${['HEX','RGB','HSL','RGBA'].map(k=>'<option>'+k+'</option>').join('')}</select>
 <input aria-label="Цветовой код" autocomplete="off" spellcheck="false" maxlength="64">
 <button data-star aria-label="Избранное"></button></div>
 <div class="commands"><button data-copy>Копировать</button><button data-paste>Вставить</button><button data-clear>Сбросить цвет</button></div>
 <div class="chips"></div>`
 const $=q=>host.querySelector(q),area=$('.plane'),format=$('select'),input=$('.paletteTools input'),star=$('[data-star]')
 const sliders=[...host.querySelectorAll('input[type=range]')]
 function chips(){
  $('.chips').innerHTML=[['Избранное',look.favorites],['Недавние',look.recent]].map(([label,list])=>list.length?
   `<h4>${label}</h4><div class="swatches">${list.map(c=>`<button aria-label="${c}" data-color="${c}" style="--chip:${c}"></button>`).join('')}</div>`:'').join('')
 }
 function draw(typing=false){
  host.style.setProperty('--h',h)
  host.style.setProperty('--sample',value.slice(0,7))
  area.firstChild.style.left=s*100+'%'
  area.firstChild.style.top=(1-v)*100+'%'
  const values=[h,s*100,v*100,(1-a)*100]
  sliders.forEach((slider,i)=>{
   slider.value=Math.round(values[i])
   slider.style.setProperty('--value',100*slider.value/slider.max+'%')
   slider.nextElementSibling.textContent=slider.value+(i?'%':'°')
  })
  if(!typing)input.value=formatColor(value,format.value)
  input.removeAttribute('aria-invalid')
  star.textContent=look.favorites.includes(value)?'★':'☆'
  star.setAttribute('aria-pressed',String(look.favorites.includes(value)))
 }
 function change(){
  value=toHex(h,s,v,a)
  draw()
  onColor(value)
 }
 function parse(raw,typing=false){
  const c=parseColor(raw)
  if(!c){input.setAttribute('aria-invalid','true');return false}
  value=c
  ;[h,s,v,a]=hsv(value)
  draw(typing)
  onColor(value)
  return true
 }
 sliders.forEach((slider,i)=>slider.oninput=()=>{
  const n=slider.valueAsNumber
  if(i===0)h=n
  if(i===1)s=n/100
  if(i===2)v=n/100
  if(i===3)a=1-n/100
  change()
 })
 function point(e){
  const r=area.getBoundingClientRect()
  s=clamp((e.clientX-r.left)/r.width)
  v=1-clamp((e.clientY-r.top)/r.height)
  if(!frame)frame=requestAnimationFrame(()=>{frame=0;if(host.isConnected)change()})
 }
 area.onpointerdown=e=>{area.setPointerCapture(e.pointerId);point(e)}
 area.onpointermove=e=>{if(area.hasPointerCapture(e.pointerId))point(e)}
 format.onchange=()=>draw()
 input.oninput=()=>parse(input.value,true)
 input.onchange=()=>{if(!parse(input.value))tell('Проверьте код цвета. Пример — #FF692E')}
 $('[data-copy]').onclick=async()=>{
  try{await navigator.clipboard.writeText(formatColor(value,format.value));tell('Код скопирован')}
  catch{input.select();tell('Скопируйте выделенный код')}
 }
 $('[data-paste]').onclick=async()=>{
  try{if(!parse(await navigator.clipboard.readText()))tell('В буфере обмена нет кода цвета')}
  catch{input.focus();input.select();tell('Вставьте код в поле вручную')}
 }
 star.onclick=()=>{
  if(look.favorites.includes(value))look.favorites.splice(look.favorites.indexOf(value),1)
  else if(look.favorites.length>=48)return tell('В избранном уже 48 цветов')
  else look.favorites.unshift(value)
  onFavorite();chips();draw()
 }
 $('.chips').onclick=e=>{if(e.target.dataset.color)parse(e.target.dataset.color)}
 draw();chips()
}

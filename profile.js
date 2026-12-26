import {supportsVibration,updateVolume} from './signals.js'
import {state,save,saveMedia,id,media,esc,icon,sheet,toast,go} from './core.js'
import {apply} from './appearance.js'
import {resizePhoto} from './diary.js'
import {exportBackup,importBackup,rollback,wipe} from './backup.js'
import {pickers,fillRange} from './controls.js'
export function profile(host){
 const s=state.settings,p=state.profile
 const options=(label,k,items)=>`<div class="setting">${label}<select data-caption="${label}" data-pref="${k}">${Object.entries(items).map(([v,n])=>`<option value="${v}" ${s[k]===v?'selected':''}>${n}</option>`).join('')}</select></div>`
 const range=(label,k,min=0,max=1,step=.05)=>`<label class="tune">${label}<input type="range" min="${min}" max="${max}" step="${step}" value="${s[k]}" data-pref="${k}"></label>`
 const toggle=(k,label,glyph)=>`<label class="setting pref">${icon(glyph,19)}<span class="grow">${label}</span><input type="checkbox" role="switch" data-pref="${k}" ${s[k]?'checked':''}></label>`
 const link=(key,title,glyph)=>`<button id="${key}" class="setting full ${key==='wipe'?'danger':''}">${icon(glyph,19)}<span class="grow">${title}</span>${icon('right',15)}</button>`
 host.innerHTML=`<section class="preferences">
 <h1>Профиль</h1>
 <div class="identity row"><button id="avatar" aria-label="Фото профиля">${icon('user',34)}</button><input id="pic" type="file" accept="image/*" hidden>
 <div class="grow"><h2>${esc(p.name||'Мой профиль')}</h2><p class="small muted">С ${state.created.split('-').reverse().join('.')} · Тренировок — ${state.history.length}</p></div><button id="edit" aria-label="Изменить профиль" class="circle">${icon('edit',18)}</button></div>
 <div class="prefColumns">
 <section><h2>Тренировки</h2><div class="group">
 ${options('Вес','unit',{'кг':'Килограммы','фунт':'Фунты'})}
 <label class="setting">Шаг веса<input type="number" step="any" min=".001" data-pref="step" required value="${s.step}"></label></div>
 <p>Вес и шаг применяются к новым упражнениям и калькулятору. Сохранённые упражнения не изменятся.</p>
 <div class="group">${toggle('autoRest','Автостарт отдыха','hourglass')}${toggle('autofill','Прошлые результаты','history')}${toggle('warmup','Расчёт разминки','bolt')}${toggle('sound','Звуки','audio')}${supportsVibration()?toggle('vibrate','Вибрация','phone'):''}</div>
 <p>При блокировке экрана браузер может отключить сигнал или вибрацию.</p></section>
 <section><h2>Внешний вид</h2><div class="group">${options('Качество графики','quality',{auto:'Автоматически',high:'Максимальное',balanced:'Сбалансированное',low:'Облегчённое'})}
 ${range('Интенсивность стекла','glass')}${range('Плотность фона','opacity')}${range('Анимации','motion')}${range('Размер текста','font',14,21,1)}
 ${link('colors','Темы и цвета','settings')}</div>
 <h2 class="soundTitle">Звуки и уведомления</h2><div class="group">${link('sounds','Сигналы и громкость','audio')}</div></section>
 <section><h2>Управление данными</h2>
 <div class="group">${link('backup','Полная копия с фото','download')}${link('lite','Копия без фотографий','copy')}${link('import','Импорт копии','upload')}<input type="file" id="file" accept=".json,application/json" hidden>${link('undo','Локальный снимок','history')}</div>
 <p>Данные хранятся на устройстве. Браузер может очистить хранилище. Регулярно сохраняйте копию отдельным файлом.</p>
 <div class="group">${link('wipe','Очистить данные','trash')}</div></section>
 </div></section>`
 pickers(host)
 const $=q=>host.querySelector(q)
 if(p.avatar)media(p.avatar).then(b=>{
  if(!b||!host.isConnected)return
  const i=new Image(),url=URL.createObjectURL(b)
  i.onload=i.onerror=()=>URL.revokeObjectURL(url);i.style='width:76px;height:76px;object-fit:cover';i.src=url;i.alt='Фото профиля';$('#avatar').replaceChildren(i)
 })
 $('#avatar').onclick=()=>$('#pic').click()
 $('#pic').onchange=async e=>{
  if(!e.target.files[0])return
  const old=p.avatar
  try{
   const blob=await resizePhoto(e.target.files[0],400)
   p.avatar=id();await saveMedia({put:[[p.avatar,blob]],del:old?[old]:[]},true);profile(host)
  }catch{p.avatar=old;toast('Фото не сохранено. Проверьте формат и свободное место.')}
 }
 $('#edit').onclick=()=>{
  const d=sheet(`<h2>Мой профиль</h2><form class="stack"><label>Имя<input value="${esc(p.name)}"></label><button class="btn primary">Сохранить</button><button type="button" class="btn" id="change">Выбрать фото</button>${p.avatar?'<button type="button" id="remove" class="btn danger">Удалить фото</button>':''}</form>`)
  d.querySelector('form').onsubmit=async e=>{e.preventDefault();p.name=d.querySelector('input').value.trim();await save();go(4)}
  d.querySelector('#change').onclick=()=>{$('#pic').click();d.close()}
  if(p.avatar)d.querySelector('#remove').onclick=async()=>{const old=p.avatar;p.avatar=null;await saveMedia({del:[old]},true);go(4)}
 }
 host.querySelectorAll('[data-pref]').forEach(input=>{
  const k=input.dataset.pref
  const set=()=>{s[k]=input.type==='checkbox'?input.checked:input.tagName==='SELECT'?input.value:input.valueAsNumber;apply()}
  if(input.type==='range'){fillRange(input);input.oninput=()=>{fillRange(input);set()}}
  input.onchange=()=>{if(!input.checkValidity()){input.value=s[k];return toast('Укажите положительный шаг веса')}set();if(k==='sound')updateVolume();save()}
 })
 const openStudio=async mode=>{
  try{
   const {openStudio}=await import('./studio.js')
   if(host.isConnected)await openStudio(mode,()=>{for(const n of host.querySelectorAll('[data-pref][type=checkbox]'))n.checked=s[n.dataset.pref]})
  }catch{toast('Не удалось открыть настройки. Проверьте обновление приложения.')}
 }
 $('#colors').onclick=()=>openStudio('colors')
 $('#sounds').onclick=()=>openStudio('sounds')
 $('#backup').onclick=()=>exportBackup(true);$('#lite').onclick=()=>exportBackup(false)
 $('#import').onclick=()=>$('#file').click()
 $('#file').onchange=e=>{importBackup(e.target.files[0]);e.target.value=''}
 $('#undo').onclick=rollback;$('#wipe').onclick=wipe
}

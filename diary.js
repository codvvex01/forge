import {state, save, saveMedia, media, id, today, esc, icon, confirmBox, sheet, closeSheet, download} from './core.js'
// Decode locally. Drawing to a fresh canvas drops camera metadata (including GPS).
export async function resizePhoto(file, max=2048) {
  if (!file?.size || (file.type && !/^image\/(?:png|jpeg|webp|heic|heif|avif|gif|bmp)$/i.test(file.type))) {
    throw Error('Выберите растровое изображение')
  }
  const url = URL.createObjectURL(file)
  const image = new Image()
  const canvas = document.createElement('canvas')
  try {
    image.src = url
    await image.decode()
    const { naturalWidth:w, naturalHeight:h } = image
    if (!w || !h) throw Error()
    const scale = Math.min(max/w, max/h, 1)
    canvas.width = Math.max(1, Math.round(w * scale))
    canvas.height = Math.max(1, Math.round(h * scale))
    const ctx = canvas.getContext('2d', { alpha:false })
    ctx.imageSmoothingQuality='high'
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
    return await new Promise((ok,fail) => canvas.toBlob(b => b ? ok(b) : fail(), 'image/jpeg', 0.9))
  } catch {
    throw Error('Не удалось открыть фото. Попробуйте снимок в формате JPEG или PNG.')
  } finally {
    URL.revokeObjectURL(url)
    image.removeAttribute('src')
    canvas.width = canvas.height = 0
  }
}

const angles = ['Спереди', 'Сбоку', 'Сзади', 'Другой']
const dateLabel = value => new Date(value + 'T12:00:00').toLocaleDateString('ru', {
  day:'numeric', month:'long', year:'numeric'
})
const shortDate = value => /^\d{4,}-\d{2}-\d{2}$/.test(value) ? value.split('-').reverse().join('.') : '—'
const num = n => Number(n).toLocaleString('ru', { maximumFractionDigits:4 })
const byDate = entries => [...entries].reverse().sort((a,b) => b.date.localeCompare(a.date))

// Each image owns one URL. Release both replaced images and images whose view is closed.
const previews = new WeakMap()
function release(img) {
  const url = previews.get(img)
  if (url) URL.revokeObjectURL(url)
  previews.delete(img)
  img.removeAttribute('src')
}
function display(img, blob) {
  release(img)
  const url = URL.createObjectURL(blob)
  previews.set(img, url)
  img.src = url
}

const builtins = Object.entries({
  mass:'Масса тела',height:'Рост',chest:'Грудь',shoulders:'Плечи',biceps:'Бицепс',
  forearm:'Предплечье',waist:'Талия',thigh:'Бедро',calves:'Икры'
}).map(([id,name]) => ({id, name, unit:id==='mass' ? 'кг' : 'см'}))
const metrics = () => [...builtins, ...state.metrics]
const pounds = m => m.id==='mass' && state.settings.unit==='фунт'
const unit = m => pounds(m) ? 'фунт' : esc(m.unit)
const factor = m => pounds(m) ? 1/0.45359237 : 1
const read = (item,m) => item.values[m.id]*factor(m)
const valid = (item,m) => Number.isFinite(item.values[m.id])
let host, photos=false, metric='mass', lazy, viewer

export function cleanupDiary() {
  lazy?.disconnect()
  host?.querySelectorAll('.dj-tile img').forEach(release)
  viewer?.close()
  host=null
}

export function renderDiary(root) {
  cleanupDiary()
  host=root
  host.classList.add('diary')
  host.innerHTML = `<header class="between"><h1>Дневник</h1></header>
    <div class="tabs dj-tabs">
      <button class="${!photos?'active':''}" aria-pressed="${!photos}">${icon('scale',18)} Замеры</button>
      <button class="${photos?'active':''}" aria-pressed="${photos}">${icon('camera',18)} Фото</button>
    </div><section class="dj-main"></section>`
  host.querySelectorAll('.dj-tabs button').forEach((el,i) => el.onclick=()=>{
    photos=!!i
    renderDiary(host)
  })
  const box=host.querySelector('.dj-main')
  if (photos) gallery(box)
  else measurements(box)
}

function empty(symbol,title,text) {
  return `<div class="dj-empty"><img class="dj-art" src="./diary-${symbol==='camera'?'photos':'tape'}.svg" alt=""><h2>${title}</h2><p class="muted">${text}</p></div>`
}
function measurements(box) {
  const history=byDate(state.measurements)
  const available=metrics().filter(m=>history.some(x=>valid(x,m)))
  if (!available.some(m=>m.id===metric)) metric=available[0]?.id || 'mass'
  box.innerHTML=`
    ${!history.length ? empty('chart','Первый замер','Выберите, что отслеживать. Остальные поля можно оставить пустыми.') : ''}
    <button class="btn ${history.length?'':'primary'} full dj-add">${icon('plus')}Добавить замер</button>
    ${available.length ? `<section class="dj-plot">
      <select aria-label="Показатель">${available.map((m,i)=>`<option value="${i}" ${metric===m.id?'selected':''}>${esc(m.name)}</option>`).join('')}</select>
      <div></div></section>` : ''}
    ${history.length ? '<h2>История замеров</h2>' : ''}
    ${history.map((item,i)=>`<button class="dj-entry line full" data-index="${i}">
      <span class="row between"><b>${dateLabel(item.date)}</b>${icon('edit',18)}</span>
      <span class="dj-values">${metrics().filter(m=>valid(item,m)).map(m=>`<span>${esc(m.name)} <b>${num(read(item,m))} ${unit(m)}</b></span>`).join('')}</span>
      ${item.note?`<span class="dj-note muted">${esc(item.note)}</span>`:''}</button>`).join('')}`
  box.querySelector('.dj-add').onclick=()=>editMeasure()
  box.querySelectorAll('.dj-entry').forEach(el=>el.onclick=()=>editMeasure(history[el.dataset.index]))
  const select=box.querySelector('select')
  if (select) {
    select.onchange=()=>{
      const current=available[select.value]
      metric=current.id
      plot(select.nextElementSibling, current, history.filter(x=>valid(x,current)).reverse())
    }
    select.onchange()
  }
}

// Keep native pickers, while showing the complete date and value on narrow displays.
function showChoice(select,primary,detail) {
  let display=select.previousElementSibling
  if(!display) {
    display=document.createElement('span')
    display.className='dj-selection'
    display.setAttribute('aria-hidden','true')
    select.before(display)
  }
  display.innerHTML=`<span>${esc(primary)}<small>${esc(detail)}</small></span>${icon('down',15)}`
}

function plot(target,m,items) {
  const y=items.map(x=>read(x,m)), times=items.map(x=>Date.parse(x.date))
  let a=y.length-1, b=0
  const options=items.map((item,i)=>`<option value="${i}">${shortDate(item.date)} · ${num(y[i])}</option>`).join('')
  target.innerHTML=`<div class="row between wrap dj-stat"></div>${a ? `
    <svg viewBox="0 0 300 128" class="dj-graph" aria-label="График замеров" role="img"></svg>
    <div class="row between small muted"><span>${shortDate(items[0].date)}</span><span>${shortDate(items[a].date)}</span></div>
    <div class="grid2 dj-choice"><label>Замер<select>${options}</select></label><label>Сравнить с<select>${options}</select></label></div>` :
    '<div class="small muted">График появится после второго замера.</div>'}`
  const summary=target.querySelector('.dj-stat'), svg=target.querySelector('svg')
  const min=y.reduce((a,b)=>Math.min(a,b)), max=y.reduce((a,b)=>Math.max(a,b))
  const span=times.at(-1)-times[0]
  const points=y.map((v,i)=>[6+288*(span?(times[i]-times[0])/span:i/(y.length-1||1)),max>min?116-(v-min)/(max-min)*104:64])
  if (svg) {
    const path='M'+points.map(p=>p.join(',')).join(' L')
    svg.innerHTML=`<defs><linearGradient id="dj-shade" x2="0" y2="1">
      <stop stop-color="#ff692e" stop-opacity=".31"/><stop offset="1" stop-color="#D7DCE3" stop-opacity="0"/>
      </linearGradient></defs>
      <path d="M6 12H294M6 64H294M6 116H294" stroke="#ffffff22" stroke-dasharray="3 5"/>
      <path d="${path} L294 126 L6 126Z" fill="url(#dj-shade)"/>
      <path d="${path}" fill="none" stroke="#ff692e" stroke-width="2.3" stroke-linejoin="round"/>
      <g></g>`
    const [current,base]=target.querySelectorAll('select')
    current.value=String(a)
    current.onchange=()=>{a=+current.value; update()}
    base.onchange=()=>{b=+base.value; update()}
    svg.onclick=e=>{
      const r=svg.getBoundingClientRect()
      const x=(e.clientX-r.left)*300/r.width, y=(e.clientY-r.top)*128/r.height
      const d=points.map(p=>Math.hypot(p[0]-x,p[1]-y))
      current.value=String(d.indexOf(d.reduce((a,b)=>Math.min(a,b))))
      current.onchange()
    }
  }
  function update(){
    const diff=y[a]-y[b]
    summary.innerHTML=`<div><div class="small muted">${dateLabel(items[a].date)}</div>
      <strong>${num(y[a])}</strong> ${unit(m)}</div>
      ${svg?`<div class="muted"><div class="small">Изменение</div>${diff>0?'+':''}${num(diff)} ${unit(m)}</div>`:''}`
    if(svg) target.querySelectorAll('select').forEach((choice,n)=>{
      const i=n?b:a
      showChoice(choice,shortDate(items[i].date),num(y[i]))
    })
    if(svg) svg.querySelector('g').innerHTML=[b,a].map((i,n)=>`<circle cx="${points[i][0]}" cy="${points[i][1]}" r="4" stroke="white" stroke-width="2" fill="${n?'#ff692e':'#000'}"/>`).join('')
  }
  update()
}

function common(entry,title) {
  return `<h2>${title}</h2><label>Дата<input type="date" name="date" required value="${esc(entry?.date || today())}"></label>`
}
function actions(entry) {
  return `<label>Заметки<textarea rows="2" name="note" placeholder="По желанию">${esc(entry?.note || '')}</textarea></label>
    <div role="alert" class="danger small dj-error"></div>
    <button class="btn primary full" type="submit">Сохранить</button>
    ${entry?`<button type="button" class="btn danger full dj-delete">${icon('trash',19)}Удалить</button>`:''}`
}

// Revert the in-memory draft if the database transaction failed.
async function commit(form,patch,files,important) {
  if(form.dataset.saving) return
  const old=Object.fromEntries(Object.keys(patch).map(k=>[k,state[k]]))
  form.dataset.saving='1'
  form.querySelectorAll('button').forEach(el=>el.disabled=true)
  Object.assign(state,patch)
  try {
    if (files) await saveMedia(files,important)
    else await save(important)
  } catch {
    Object.assign(state,old)
    form.querySelector('.dj-error').textContent='Не удалось сохранить данные. Проверьте свободное место.'
    delete form.dataset.saving
    form.querySelectorAll('button').forEach(el=>el.disabled=false)
    return
  }
  if(form.isConnected) closeSheet()
  if(host) renderDiary(host)
}

function enableDelete(form,entry,kind) {
  if(!entry) return
  const photo=kind==='photos'
  form.querySelector('.dj-delete').onclick=async()=>{
    if(!await confirmBox(photo?'Удалить фотографию и заметки к ней?':'Удалить замер и заметки к нему?', 'Удалить')) return
    const list=state[kind].filter(x=>x.id!==entry.id)
    await commit(form,{[kind]:list},photo ? {put:[],del:[entry.id,entry.thumb]} : null,true)
  }
}
function editMeasure(entry) {
  const all=metrics()
  const labels=all.map(m=>`<label>${esc(m.name)}${unit(m)?', '+unit(m):''}
    <input inputmode="decimal" placeholder="—" name="${esc(m.id)}" value="${entry && valid(entry,m)?num(read(entry,m)).replace(/\s/g,''):''}"></label>`).join('')
  const form=sheet(`<form class="stack dj-form">
    ${common(entry,entry?'Изменить замер':'Новый замер')}
    <h3 class="eyebrow">Показатели</h3><div class="grid2 dj-fields">${labels}</div>
    <div class="stack dj-more"></div>
    <button type="button" class="btn dj-extra">${icon('plus')}Свой показатель</button>
    ${actions(entry)}</form>`).querySelector('.dj-form')
  const error=form.querySelector('.dj-error')
  form.querySelector('.dj-extra').onclick=()=>{
    const row=document.createElement('div')
    row.className='stack panel'
    row.innerHTML=`<div class="row"><label class="grow">Показатель<input required placeholder="Название"></label>
      <button type="button" class="circle" aria-label="Убрать показатель">${icon('x')}</button></div>
      <div class="grid2"><label>Единица<input placeholder="Например, %"></label><label>Значение<input required inputmode="decimal"></label></div>`
    row.querySelector('button').onclick=()=>row.remove()
    form.querySelector('.dj-more').append(row)
    row.querySelector('input').focus()
  }
  enableDelete(form,entry,'measurements')
  form.onsubmit=e=>{
    e.preventDefault()
    const values=Object.create(null), f=new FormData(form), custom=[]
    const note=String(f.get('note')).trim()
    const add=(m,raw,isCustom)=>{
      if(!raw.trim()) return
      const n=Number(raw.replace(',','.'))
      if (!/^[+-]?(?:\d+[.,]?\d*|[.,]\d+)$/.test(raw.trim()) || !Number.isFinite(n) || (!isCustom && n<=0))
        throw Error('Проверьте значение для «'+m.name+'»')
      values[m.id]=entry && valid(entry,m) && n===Number(read(entry,m).toFixed(4)) ? entry.values[m.id] : n/factor(m)
    }
    try {
      all.forEach(m=>add(m,f.get(m.id),!builtins.includes(m)))
      form.querySelectorAll('.dj-more > div').forEach(row=>{
        const [name,unit,raw]=[...row.querySelectorAll('input')].map(el=>el.value.trim())
        if (!name || !raw) throw Error('Укажите название и значение показателя')
        if([...all,...custom].some(m=>m.name.toLowerCase()===name.toLowerCase())) throw Error('Такой показатель уже есть')
        const m={id:id(),name,unit}
        custom.push(m)
        add(m,raw,true)
      })
      if(!Object.keys(values).length && !note) throw Error('Введите хотя бы один замер или заметку')
    } catch (e) {
      error.textContent=e.message
      error.scrollIntoView({block:'center'})
      return
    }
    const next={id:entry?.id||id(),date:f.get('date'),note,values}
    const list=entry?state.measurements.map(x=>x.id===entry.id?next:x):[...state.measurements,next]
    metric=Object.hasOwn(values,metric)?metric:Object.keys(values)[0]
    commit(form,{metrics:[...state.metrics,...custom],measurements:list},null,!!entry)
  }
}

const loads=new WeakMap()
async function loadImage(img,key) {
  const request=Symbol()
  loads.set(img,request)
  release(img)
  try {
    const blob=await media(key)
    if (!img.isConnected || loads.get(img)!==request) return
    if (!blob) throw Error()
    display(img,blob)
    await img.decode()
  } catch {
    if (loads.get(img)===request) {
      release(img)
      img.alt='Фото недоступно'
    }
  }
}

function gallery(box) {
  const list=byDate(state.photos)
  let current=''
  const groups=list.map((photo,i)=>{
    const start=photo.date!==current
    current=photo.date
    return `${start?`${i?'</div>':''}<h3>${dateLabel(photo.date)}</h3><div class="dj-grid">`:''}
      <button class="dj-tile" data-index="${i}" aria-label="Открыть фото №${i+1}, ${esc(photo.angle)}, ${dateLabel(photo.date)}">
        <img alt="${esc(photo.angle)}" decoding="async">
        <span>${esc(photo.angle)}</span></button>`
  }).join('')+(list.length?'</div>':'')
  box.innerHTML=`
    ${!list.length?empty('camera','Фотодневник','Сравнивайте снимки по датам и ракурсам. Фото остаются на устройстве.'):''}
    <div class="grid2 dj-import">
      <button class="btn primary dj-pick">${icon('photo',20)}Выбрать</button>
      <button class="btn dj-camera">${icon('camera',20)}Камера</button>
      <input type="file" accept="image/*" hidden aria-label="Выбрать снимок">
      <input type="file" accept="image/*" capture="environment" hidden aria-label="Сделать снимок">
    </div>
    ${list.length>1?`<button class="btn full dj-compare">${icon('swap',20)}Сравнить фото</button>`:''}
    <p class="dj-status muted small" role="status"></p>
    ${groups}`
  const controls=box.querySelectorAll('.dj-import button')
  box.querySelectorAll('input').forEach((input,i)=>{
    controls[i].onclick=()=>input.click()
    input.onchange=async()=>{
      const file=input.files[0]
      if (!file) return
      input.value=''
      const status=box.querySelector('.dj-status')
      status.textContent='Подготовка снимка…'
      controls.forEach(b=>b.disabled=true)
      try {
        const original=await resizePhoto(file)
        const thumb=await resizePhoto(original,360)
        if (!status.isConnected) return
        status.textContent=''
        editPhoto(null,original,thumb)
      } catch(e) {
        status.textContent=e.message || 'Ошибка при чтении снимка'
      } finally {
        controls.forEach(b=>b.disabled=false)
      }
    }
  })
  if(list.length>1) box.querySelector('.dj-compare').onclick=()=>compare(list)
  // Delay both I/O and decoding; native lazy loading can reject decode() in WebKit.
  lazy=new IntersectionObserver(entries=>{
    for(const entry of entries){
      const img=entry.target
      if(!img.isConnected) continue
      if(entry.isIntersecting) loadImage(img,list[img.parentElement.dataset.index].thumb)
      else {
        loads.delete(img)
        release(img)
      }
    }
  },{root:box.closest('#app'),rootMargin:'320px'})
  box.querySelectorAll('.dj-tile').forEach(el=>{
    el.onclick=()=>openPicture(list,+el.dataset.index)
    lazy.observe(el.querySelector('img'))
  })
}

function editPhoto(entry,original,thumb) {
  let img
  const form=sheet(`<form class="stack dj-form">
    ${common(entry,entry?'Изменить фото':'Новое фото')}
    <img class="dj-preview" alt="Предпросмотр снимка">
    <label>Ракурс<select name="angle">${angles.map(a=>`<option ${a===entry?.angle?'selected':''}>${a}</option>`).join('')}</select></label>
    ${actions(entry)}</form>`,()=>{ if (img) {loads.delete(img);release(img)} }).querySelector('.dj-form')
  img=form.querySelector('img')
  if(entry) loadImage(img,entry.thumb)
  else display(img,thumb)
  enableDelete(form,entry,'photos')
  form.onsubmit=e=>{
    e.preventDefault()
    const f=new FormData(form), key=entry?.id||id()
    const next={id:key,thumb:entry?.thumb||key+'-small',angle:f.get('angle'),date:f.get('date'),note:String(f.get('note')).trim()}
    const list=entry?state.photos.map(x=>x.id===key?next:x):[...state.photos,next]
    const files=entry?null:{put:[[key,original],[next.thumb,thumb]],del:[]}
    commit(form,{photos:list},files,!!entry)
  }
}

const round=(name,label,css)=>`<button class="circle ${css}" aria-label="${label}" title="${label}">${icon(name,21)}</button>`
function fullscreen(title,html) {
  const modal=document.createElement('dialog')
  modal.className='dj-view'
  modal.setAttribute('aria-label',title)
  modal.innerHTML=`<div class="dj-head row between"><h2>${title}</h2>${round('x','Закрыть','dj-close')}</div>${html}`
  modal.querySelector('.dj-close').onclick=()=>modal.close()
  modal.addEventListener('close',()=>{
    modal.querySelectorAll('img').forEach(img=>{loads.delete(img);release(img)})
    modal.remove()
    if(viewer===modal) viewer=null
  },{once:true})
  document.body.append(modal)
  modal.showModal()
  viewer=modal
  return modal
}

function openPicture(list,index) {
  const modal=fullscreen('Фотодневник',`
    <div class="dj-stage" tabindex="0" aria-label="Фото. Двойное нажатие меняет масштаб">
      <img alt="" draggable="false">
    </div>
    <div class="row between dj-meta">
      ${round('chevronLeft','Предыдущее фото','dj-prev')}
      <div class="grow" aria-live="polite"></div>
      ${round('right','Следующее фото','dj-next')}
    </div>
    <div class="dj-note muted small"></div>
    <div class="row dj-tools glass">
      ${round('minus','Уменьшить','dj-minus')}<output>100 %</output>${round('plus','Увеличить','dj-plus')}
      <div class="grow"></div>
      ${round('download','Скачать фото','dj-export')}
      ${round('edit','Изменить фото','dj-edit')}
    </div>
    <div role="alert" class="danger small dj-error"></div>`)
  const $=s=>modal.querySelector(s)
  const stage=$('.dj-stage'), img=$('img')
  let zoom=1, touch=null
  function scale(value) {
    zoom=Math.min(5,Math.max(1,value))
    stage.style.setProperty('--dj-zoom',zoom)
    $('output').textContent=zoom*100+' %'
    $('.dj-minus').disabled=zoom===1
    $('.dj-plus').disabled=zoom===5
    stage.scrollLeft=(stage.scrollWidth-stage.clientWidth)/2
    stage.scrollTop=(stage.scrollHeight-stage.clientHeight)/2
  }
  function show(i) {
    index=(i+list.length)%list.length
    const item=list[index]
    img.alt=item.angle+' · '+dateLabel(item.date)
    $('.dj-meta .grow').innerHTML=`<b>${dateLabel(item.date)}</b><div class="muted small">${esc(item.angle)} · ${index+1} / ${list.length}</div>`
    $('.dj-note').textContent=item.note
    $('.dj-error').textContent=''
    $('.dj-prev').disabled=$('.dj-next').disabled=list.length===1
    loadImage(img,item.id)
    scale(1)
  }
  $('.dj-plus').onclick=()=>scale(zoom+1)
  $('.dj-minus').onclick=()=>scale(zoom-1)
  stage.ondblclick=()=>scale(zoom>1 ? 1:2)
  $('.dj-prev').onclick=()=>show(index-1)
  $('.dj-next').onclick=()=>show(index+1)
  modal.onkeydown=e=>{
    if(zoom!==1) return
    if(e.key==='ArrowRight') show(index+1)
    if(e.key==='ArrowLeft') show(index-1)
  }
  stage.addEventListener('touchstart',e=>{
    touch=e.touches.length===1 && zoom===1?e.touches[0]:null
  },{passive:true})
  stage.addEventListener('touchend',e=>{
    if(!touch) return
    const dx=e.changedTouches[0].clientX-touch.clientX, dy=e.changedTouches[0].clientY-touch.clientY
    if (Math.abs(dx)>48 && Math.abs(dx)>Math.abs(dy)*1.5) show(index-Math.sign(dx))
    touch=null
  },{passive:true})
  $('.dj-edit').onclick=()=>{modal.close(); editPhoto(list[index])}
  $('.dj-export').onclick=async()=>{
    const item=list[index]
    try {
      const file=await media(item.id)
      if(!file) throw Error()
      download(`FORGE-${item.date}-${item.angle}.jpg`,file)
    } catch { $('.dj-error').textContent='Не удалось экспортировать фото.' }
  }
  show(index)
}

function compare(list) {
  const options=list.map((x,i)=>`<option value="${i}">${shortDate(x.date)} · ${esc(x.angle)} · №${list.length-i}</option>`).join('')
  const modal=fullscreen('Сравнение',`
    <div class="tabs">
      <button class="active" aria-pressed="true">Рядом</button>
      <button aria-pressed="false">Разделитель</button>
    </div>
    <div class="dj-pair">
      <img alt="До"><img alt="После">
      <div class="dj-split"><span>‹ ›</span></div>
      <input type="range" min="0" max="100" value="50" aria-label="Разделитель до и после">
    </div>
    <div class="grid2 dj-choice">
      <label>До<select>${options}</select></label>
      <label>После<select>${options}</select></label>
    </div>`)
  const pair=modal.querySelector('.dj-pair')
  const imgs=pair.querySelectorAll('img')
  const choices=modal.querySelectorAll('select')
  function show(i,index){
    choices[i].value=String(index)
    const item=list[index]
    showChoice(choices[i],shortDate(item.date),item.angle+' · №'+(list.length-index))
    imgs[i].alt=item.angle+' · '+dateLabel(item.date)
    loadImage(imgs[i],item.id)
  }
  // Prefer the same angle when the gallery contains multiple poses.
  const first=list.map(x=>x.angle).lastIndexOf(list[0].angle)
  show(0,first>0?first:list.length-1)
  show(1,0)
  choices.forEach((select,i)=>select.onchange=()=>{
    const index=+select.value
    if (choices[1-i].value===select.value) show(1-i, +imgs[i].dataset.index)
    show(i,index)
    imgs.forEach((img,j)=>img.dataset.index=choices[j].value)
  })
  imgs.forEach((img,j)=>img.dataset.index=choices[j].value)
  const tabs=modal.querySelectorAll('.tabs button')
  tabs.forEach((button,i)=>button.onclick=()=>{
    tabs.forEach(tab=>{
      tab.classList.toggle('active',tab===button)
      tab.setAttribute('aria-pressed',String(tab===button))
    })
    pair.classList.toggle('dj-overlay',!!i)
  })
  const slider=pair.querySelector('input')
  slider.oninput=()=>pair.style.setProperty('--dj-x',slider.value+'%')
}

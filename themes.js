// Only typed values from this catalogue can reach a CSS property.
export const sections={global:'Всё приложение',home:'Главная',training:'Тренировки',progress:'Прогресс',diary:'Дневник',profile:'Профиль',claude:'Claude',chatgpt:'ChatGPT'}
export const groups={
 'Фоны':{
  bg:['Основной фон','#000000'],secondary:['Вторичный фон','#111114'],card:['Карточки','#0d0d0f'],modal:['Модальные окна','#0b0b0df7'],menu:['Меню','#151518'],field:['Поля ввода','#ffffff08'],gym:['Фон тренировок','#000000'],chat:['Фон чатов','#000000'],bubble:['Сообщение пользователя','#ffffff12']},
 'Акценты и управление':{
  accent:['Основной акцент','#ff692e'],accent2:['Вторичный акцент','#ff8753'],active:['Активные элементы','#ff692e'],inactive:['Неактивные элементы','#a1a1aa'],button:['Основные кнопки','#ff692e'],toggle:['Переключатели','#ff692e'],slider:['Ползунки','#ff692e'],progress:['Индикаторы прогресса','#ff692e'],selected:['Выделение','#ffffff14']},
 'Текст и значки':{
  text:['Основной текст','#f8f8fa'],muted:['Вторичный текст','#a1a1aa'],hint:['Вспомогательный текст','#8e8f96'],heading:['Заголовки','#f8f8fa'],number:['Цифры','#f8f8fa'],icon:['Иконки','#e1e1e4'],onButton:['Текст основных кнопок','#110700'],link:['Ссылки','#ff8753']},
 'Детали и показатели':{
  border:['Границы','#ffffff20'],line:['Разделители','#f4f7ff1c'],shadow:['Тени','#00000055'],glow:['Свечение','#ff692e55'],chart:['Графики','#ff692e'],stats:['Статистика','#f8f8fa'],record:['Личные рекорды','#73e8a5'],timer:['Таймеры','#ff8753'],watch:['Секундомер','#ff692e'],success:['Успешные действия','#73e8a5'],warning:['Предупреждения','#ffb695'],error:['Ошибки','#ff746b']},
 'Liquid Glass':{
  glassTint:['Оттенок стекла','#ffffff'],glassAlpha:['Прозрачность стекла',95],gleam:['Блики','#ffffff'],shine:['Интенсивность бликов',73],rim:['Границы стекла','#ffffff55'],halo:['Интенсивность свечения',0],lens:['Активная капсула','#ffffff14'],dock:['Прозрачность нижней панели',90]}
}
export const fields=Object.assign({},...Object.values(groups))
export const basic=['bg','accent','text','card']
export const blank=()=>({colors:{},sections:{}})
export const defaultLook=()=>({mode:0,current:blank(),selected:'Original',themes:[],recent:[],favorites:[]})
export const colorOK=s=>typeof s==='string'&&/^#[a-f\d]{6}([a-f\d]{2})?$/i.test(s)
export const percent=n=>Number.isInteger(n)&&n>=0&&n<=100
export const labelOK=s=>typeof s==='string'&&s.trim().length>0&&s.length<=48&&!/[<>\x00-\x1f\u202a-\u202e\u2066-\u2069]/.test(s)
export const object=x=>!!x&&typeof x==='object'&&!Array.isArray(x)&&Object.getPrototypeOf(x)===Object.prototype
export const keysOnly=(x,keys)=>object(x)&&Object.keys(x).every(k=>keys.includes(k))
const validColors=x=>object(x)&&Object.entries(x).every(([k,v])=>Object.hasOwn(fields,k)&&(typeof fields[k][1]==='number'?percent(v):colorOK(v)))
export const validTheme=t=>keysOnly(t,['colors','sections'])&&validColors(t.colors)&&object(t.sections)&&
 Object.entries(t.sections).every(([k,v])=>k!=='global'&&Object.hasOwn(sections,k)&&validColors(v))
export function validLook(l){
 return keysOnly(l,['mode','current','selected','themes','recent','favorites'])&&[0,1,2].includes(l.mode)&&validTheme(l.current)&&
  (l.selected===''||labelOK(l.selected))&&[l.recent,l.favorites].every(a=>Array.isArray(a)&&a.length<=48&&a.every(colorOK))&&
  Array.isArray(l.themes)&&l.themes.length<=80&&new Set(l.themes.map(t=>t?.name)).size===l.themes.length&&
  l.themes.every(t=>keysOnly(t,['name','theme'])&&labelOK(t.name)&&!Object.hasOwn(presets,t.name)&&validTheme(t.theme))
}
export function readTheme(text){
 if(typeof text!=='string'||text.length>32768)throw Error()
 const x=JSON.parse(text)
 if(!keysOnly(x,['format','version','name','theme'])||x.format!=='kgrv-theme'||x.version!==1||!labelOK(x.name)||!validTheme(x.theme))throw Error()
 return {name:x.name,theme:x.theme}
}
const dark=(bg,card,accent,text='#f6f7fb')=>({
 colors:{bg,card,accent,text,secondary:card,menu:card,modal:card,muted:'#b3b6c0',field:'#ffffff0c'},sections:{}
})
export const presets={
 Original:blank(),AMOLED:dark('#000000','#000000','#ff753f','#ffffff'),
 Arctic:dark('#08121b','#14242f','#97e7ff','#effaff'),
 Crimson:dark('#110507','#230e15','#ff5366'),Ocean:dark('#030e1e','#101f38','#54acff'),
 Emerald:dark('#02100b','#0b221a','#4de3a1'),Violet:dark('#0e091a','#211731','#bd9aff'),
 Silver:dark('#0b0c0f','#191b20','#d2d7e2'),Gold:dark('#100d06','#211d12','#f6c766'),
 Light:{colors:{bg:'#f3f5f8',card:'#ffffff',secondary:'#e4e9f1',modal:'#ffffff',menu:'#ffffff',text:'#111621',heading:'#090d16',muted:'#515e70',hint:'#606978',
  accent:'#ad3800',field:'#111b2d0b',line:'#141e3024',border:'#141e3033',bubble:'#dfe5ef',shadow:'#0b142013',
  glassTint:'#ffffff',glassAlpha:58,dock:29,success:'#086341',error:'#b21829',warning:'#924400'},sections:{}}
}
const parents={gym:'bg',chat:'bg',modal:'card',menu:'card',secondary:'card',heading:'text',number:'text',icon:'text',stats:'number',record:'success',inactive:'muted',hint:'muted',accent2:'accent',active:'accent',button:'accent',toggle:'accent',slider:'accent',progress:'accent',chart:'accent',timer:'accent2',watch:'accent',link:'accent2'}
// Early Light copies stored the preset tint as a pair of literal overrides.
// Resolve that exact preset signature without rewriting any saved theme.
export function baseColors(colors){
 const c={...colors}
 if(c.rim==='#8791a755'&&c.field==='#111b2d0b'&&c.shadow==='#0b142013'){
  if(c.lens==='#ad380023')delete c.lens
  if(c.selected==='#ad38001c')delete c.selected
  delete c.rim
  if(c.onButton==='#ffffff')delete c.onButton
 }
 return c
}
const hex=channels=>'#'+channels.map(n=>Math.round(n).toString(16).padStart(2,'0')).join('')
const opacity=(color,a)=>color.slice(0,7)+Math.round(alpha(color)*a*255).toString(16).padStart(2,'0')
const over=(color,bg)=>hex(blend(color,rgb(bg)))
const surface=(v,section)=>(section==='training'?v.gym:['claude','chatgpt'].includes(section)?v.chat:null)||v.bg||'#000000'
const ink=bg=>luminance(rgb(bg))>.179?'#000000':'#ffffff'
// Preserve the hue of a control while making its label legible on its surface.
function readable(color,bg,ratio=4.5){
 const painted=over(color,bg)
 if(contrast(painted,bg)>=ratio)return painted
 const fallback=ink(bg)
 for(let i=1;i<10;i++){
  const candidate=over(opacity(fallback,i/10),painted)
  if(contrast(candidate,bg)>=ratio)return candidate
 }
 return fallback
}
export function resolve(t,section){
 const values={...baseColors(t.colors),...t.sections[section]}
 if(!Object.keys(values).length)return values
 const bg=over(surface(values,section),'#000000'),neutral=ink(bg)
 const accent=values.accent
 if(values.bg||values.chat||values.gym){
  values.text??=neutral
  if(!values.card){
   const subtle=over(opacity(neutral,.065),bg)
   values.card=contrast(neutral,subtle)>=4.5?subtle:bg
  }
  values.muted??=readable(opacity(values.text,.68),bg)
  values.border??=opacity(neutral,.25)
  values.line??=opacity(neutral,.16)
  values.field??=opacity(neutral,.055)
  values.success??=readable('#29b578',bg)
  values.warning??=readable('#ca881b',bg)
  values.error??=readable('#de3952',bg)
 }
 if(accent){
  values.lens??=opacity(accent,.14)
  values.selected??=opacity(accent,.105)
  values.accent2??=readable(accent,bg)
  values.watch??=readable(accent,bg)
 }
 function get(k){return values[k]??(parents[k]?get(parents[k]):undefined)}
 for(const k in parents)if(get(k)!==undefined)values[k]=get(k)
 if(values.button)values.onButton??=ink(over(values.button,bg))
 return values
}

// Derived, non-exportable control colours. Resolve once per theme change,
// never from the animation loop or a pointer event on the moving lens.
export function controls(v,section){
 if(!Object.keys(v).length)return {}
 const bg=over(surface(v,section),'#000000'),light=ink(bg)==='#000000'
 const accent=v.accent||fields.accent[1],card=over(v.card||fields.card[1],bg)
 const editor=over(v.bg||v.modal||fields.modal[1],bg)
 const button=over(v.button||accent,editor),text=v.text||fields.text[1]
 const dock=over(opacity(v.glassTint||bg,.32),bg)
 const lens=v.lens||opacity(accent,.14)
 const selected=over(lens,dock)
 const tint=lens.slice(0,7)
 const active=v.active||accent,track=v.slider||accent
 const onCard=readable(text,card)
 return {
  toggleInk:ink(over(v.toggle||accent,card)),successInk:ink(over(v.success||fields.success[1],bg)),
  errorInk:ink(over(v.error||fields.error[1],bg)),
  activeInk:ink(over(active,bg)),activeLabel:readable(active,bg),
  bg,card,editor,ink:readable(text,editor),heading:readable(v.heading||text,editor),
  muted:readable(v.muted||opacity(text,.68),editor),icon:readable(v.icon||text,editor,3),
  action:readable(accent,editor),button,buttonInk:readable(v.onButton||text,button),
  onCard,track:readable(track,card,3),editorTrack:readable(track,editor,3),
  warning:readable(v.warning||'#ffbc83',editor),error:readable(v.error||'#ff746b',editor),
  selected:over(v.selected||opacity(accent,.12),editor),
  selectionInk:readable(active,over(v.selected||opacity(accent,.12),editor)),
  dock,nav:readable(v.inactive||v.muted||text,dock),navIcon:readable(v.icon||text,dock,3),
  active:readable(active,selected),lens,tint,highlight:v.gleam||over(opacity('#ffffff',.72),tint),
  rim:v.rim||opacity(tint,light ? .32 : .48),glow:v.glow||opacity(tint,.21),
  tintRGB:rgb(accent).join(','),scheme:light?'light':'dark'
 }
}

export function rgb(hex){return [1,3,5].map(i=>parseInt(hex.slice(i,i+2),16))}
export const alpha=s=>s.length===9?parseInt(s.slice(7),16)/255:1
const blend=(s,base)=>rgb(s).map((v,i)=>v*alpha(s)+base[i]*(1-alpha(s)))
const luminance=arr=>arr.reduce((sum,v,i)=>{
 const n=v/255
 return sum+[.2126,.7152,.0722][i]*(n<=.04045?n/12.92:((n+.055)/1.055)**2.4)
},0)
export function contrast(fg,bg,under='#000000'){
 const b=blend(bg,blend(under,[0,0,0])),x=luminance(b),y=luminance(blend(fg,b))
 return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)
}
export function paint(element,t,section){
 const values=resolve(t,section)
 const old=(element.dataset.paint||'').split(' ').filter(Boolean)
 const set=(k,v)=>{
  const name='--p-'+k
  if(v==null)element.style.removeProperty(name)
  else if(element.style.getPropertyValue(name)!==String(v))element.style.setProperty(name,v)
 }
 for(const k of old)if(!(k in values))set(k,null)
 for(const [k,v] of Object.entries(values))set(k,typeof v==='number'?v/100:v)
 const keys=Object.keys(values).join(' ')
 if(!keys)delete element.dataset.paint
 else if(keys!==element.dataset.paint)element.dataset.paint=keys
 element.toggleAttribute('data-light',ink(over(surface(values,section),'#000000'))==='#000000')
 if(element.dataset.zone!==section)element.dataset.zone=section
 return values
}
let currentControls={}
export function glassLight(){
 const c=currentControls
 return c.highlight?[...rgb(c.highlight).map(n=>n/255),alpha(c.highlight)]:[1,1,1,0]
}
let current,tab='home',assistant
export function applyTheme(theme=current,section=tab){
 current=theme;tab=section
 const root=document.documentElement
 const zone=assistant||tab
 const v=paint(root,theme||blank(),zone)
 const ui=controls(v,zone)
 const previous=currentControls
 for(const [k,val] of Object.entries(ui))if(previous[k]!==val)root.style.setProperty('--ui-'+k,val)
 if(!ui.bg)for(const k in previous)root.style.removeProperty('--ui-'+k)
 currentControls=ui
 if(previous.highlight!==ui.highlight||previous.tint!==ui.tint){
  document.dispatchEvent(new CustomEvent('kgrv-glass-color',{detail:glassLight()}))
 }
 const bg=(assistant?v.chat:tab==='training'?v.gym:null)||v.bg||'#000000'
 const text=v.text||'#f8f8fa'
 root.toggleAttribute('data-rescue',!!root.dataset.paint&&Math.min(contrast(text,bg),contrast(text,v.card||'#0d0d0f',bg),
  contrast(v.inactive||'#a1a1aa',bg),contrast(v.icon||'#e1e1e4',bg))<2.5)
 const meta=document.querySelector('meta[name=theme-color]')
 if(meta.content!==bg.slice(0,7))meta.content=bg.slice(0,7)
}
export function assistantTheme(key){
 assistant=key
 if(current)applyTheme()
}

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
const dark=(bg,card,accent,text='#f6f7fb',onButton='#090b10')=>({
 colors:{bg,card,accent,text,onButton,secondary:card,menu:card,modal:card,muted:'#b3b6c0',field:'#ffffff0c'},sections:{}
})
export const presets={
 Original:blank(),AMOLED:dark('#000000','#000000','#ff753f','#ffffff'),
 Arctic:dark('#08121b','#14242f','#97e7ff','#effaff'),
 Crimson:dark('#110507','#230e15','#ff5366'),Ocean:dark('#030e1e','#101f38','#54acff'),
 Emerald:dark('#02100b','#0b221a','#4de3a1'),Violet:dark('#0e091a','#211731','#bd9aff'),
 Silver:dark('#0b0c0f','#191b20','#d2d7e2'),Gold:dark('#100d06','#211d12','#f6c766'),
 Light:{colors:{bg:'#f3f5f8',card:'#ffffff',secondary:'#e4e9f1',modal:'#ffffff',menu:'#ffffff',text:'#111621',heading:'#090d16',muted:'#515e70',hint:'#606978',
  accent:'#ad3800',onButton:'#ffffff',field:'#111b2d0b',selected:'#ad38001c',line:'#141e3024',border:'#141e3033',bubble:'#dfe5ef',shadow:'#0b142013',
  glassTint:'#ffffff',glassAlpha:58,dock:29,rim:'#8791a755',lens:'#ad380023',success:'#086341',error:'#b21829',warning:'#924400'},sections:{}}
}
const parents={gym:'bg',chat:'bg',modal:'card',menu:'card',secondary:'card',heading:'text',number:'text',icon:'text',stats:'number',record:'success',inactive:'muted',hint:'muted',accent2:'accent',active:'accent',button:'accent',toggle:'accent',slider:'accent',progress:'accent',chart:'accent',timer:'accent2',watch:'accent',link:'accent2'}
export function resolve(t,section){
 const values={...t.colors,...t.sections[section]}
 function get(k){return values[k]??(parents[k]?get(parents[k]):undefined)}
 for(const k in parents)if(get(k)!==undefined)values[k]=get(k)
 return values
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
 const surface=(section==='training'?values.gym:['claude','chatgpt'].includes(section)?values.chat:null)||values.bg
 element.toggleAttribute('data-light',!!surface&&luminance(blend(surface,[0,0,0]))>.4)
 if(element.dataset.zone!==section)element.dataset.zone=section
 return values
}
let current,tab='home',assistant
export function applyTheme(theme=current,section=tab){
 current=theme;tab=section
 const root=document.documentElement
 const v=paint(root,theme||blank(),assistant||tab)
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

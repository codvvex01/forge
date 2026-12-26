import {id} from '../core.js'

const office='application/vnd.openxmlformats-officedocument.'
const mime={
 jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp',heic:'image/heic image/heif',heif:'image/heif image/heic',
 pdf:'application/pdf',docx:office+'wordprocessingml.document',xlsx:office+'spreadsheetml.sheet',pptx:office+'presentationml.presentation',
 txt:'text/plain',md:'text/markdown text/x-markdown',json:'application/json text/json',csv:'text/csv application/vnd.ms-excel text/comma-separated-values',
 xml:'application/xml text/xml',html:'text/html',css:'text/css',js:'application/javascript text/javascript',
 ts:'application/typescript text/typescript video/mp2t',py:'text/x-python text/x-python-script application/x-python-code'
}
const fail=s=>{throw new Error(s)}
const invalid=()=>fail('Содержимое не соответствует формату файла.')
const MB=1024**2
function sizeCheck(w,h){
 if(!w||!h)invalid()
 if(w*h>50000000||Math.max(w,h)>16384)fail('Слишком большое разрешение фотографии.')
}
function checkImage(data,ext){
 const v=new DataView(data.buffer)
 const chars=i=>String.fromCharCode(...data.slice(i,i+4))
 if(data.length<32)invalid()
 if(ext==='png'){
  if(v.getUint32(0)!==0x89504e47||v.getUint32(4)!==0x0d0a1a0a||chars(12)!=='IHDR')invalid()
  return sizeCheck(v.getUint32(16),v.getUint32(20))
 }
 if(ext==='webp'){
  if(chars(0)!=='RIFF'||chars(8)!=='WEBP')invalid()
  if(chars(12)==='VP8X')return sizeCheck(1+(v.getUint32(24,true)&0xffffff),1+(v.getUint32(27,true)&0xffffff))
  if(chars(12)==='VP8 ')return sizeCheck(v.getUint16(26,true)&16383,v.getUint16(28,true)&16383)
  if(chars(12)==='VP8L')return sizeCheck(1+(v.getUint32(21,true)&16383),1+((v.getUint32(21,true)>>14)&16383))
  invalid()
 }
 if(ext==='heic'||ext==='heif'){
  if(chars(4)!=='ftyp'||!['heic','heix','hevc','hevx','mif1','msf1'].includes(chars(8)))invalid()
  return
 }
 if(v.getUint16(0)!==0xffd8)invalid()
 for(let p=2;p+9<data.length;){
  if(data[p]!==255)invalid()
  if([192,193,194].includes(data[p+1]))return sizeCheck(v.getUint16(p+5),v.getUint16(p+7))
  const len=v.getUint16(p+2)
  if(len<2)invalid()
  p+=2+len
 }
 invalid()
}
export async function photo(file,signal){
 const background=typeof document==='undefined'
 const surface=()=>background?new OffscreenCanvas(1,1):document.createElement('canvas')
 const encode=(canvas,quality)=>background?canvas.convertToBlob({type:'image/jpeg',quality}):
  new Promise(ok=>canvas.toBlob(ok,'image/jpeg',quality))
 let source,url
 try{
  try{source=await createImageBitmap(file,{imageOrientation:'from-image'})}
  catch{
   if(background)return null
   source=new Image()
   source.src=url=URL.createObjectURL(file)
   await source.decode()
  }
  sizeCheck(source.width,source.height)
  for(const [max,quality] of [[2048,.9],[1920,.8],[1600,.77],[1280,.74],[1024,.72]]){
   signal.throwIfAborted()
   const scale=Math.min(1,max/Math.max(source.width,source.height))
   const w=Math.max(1,Math.round(source.width*scale)),h=Math.max(1,Math.round(source.height*scale))
   const canvas=surface()
   canvas.width=w;canvas.height=h
   const ctx=canvas.getContext('2d',{alpha:false})
   ctx.fillStyle='white';ctx.fillRect(0,0,w,h)
   ctx.imageSmoothingQuality='high'
   ctx.drawImage(source,0,0,w,h)
   const jpeg=await encode(canvas,quality)
   canvas.width=canvas.height=0
   if(!jpeg||jpeg.type!=='image/jpeg')throw Error()
   if(jpeg.size<=768*1024) {
    const thumb=surface()
    const factor=Math.min(1,144/Math.max(w,h))
    thumb.width=Math.max(1,Math.round(w*factor));thumb.height=Math.max(1,Math.round(h*factor))
    thumb.getContext('2d').drawImage(source,0,0,thumb.width,thumb.height)
    return {blob:jpeg,thumb:await encode(thumb,.78)}
   }
  }
 }catch{fail('Не удалось декодировать фото. Выберите JPG, PNG или WEBP.')}
 finally{source?.close?.();if(url)URL.revokeObjectURL(url)}
 fail('Фото не помещается в лимит. Уменьшите разрешение.')
}
function extract(file,ext,signal,image=false){
 return new Promise((ok,no)=>{
  const worker=new Worker(new URL('./documents.js',import.meta.url),{type:'module'})
  const stop=()=>finish('Обработка прервана.')
  const timer=setTimeout(()=>finish('Превышено время обработки. Проверьте файл.'),20000)
  function finish(error,text){
   worker.terminate()
   signal.removeEventListener('abort',stop)
   clearTimeout(timer)
   if(error)no(Error(error))
   else ok(text)
  }
  signal.addEventListener('abort',stop,{once:true})
  worker.onmessage=e=>finish(e.data.error,e.data.result)
  worker.onerror=()=>finish('Не удалось загрузить обработчик. Проверьте соединение и формат.')
  worker.postMessage({file,ext,image})
 })
}
async function pdf(file,signal){
 const {getDocument,GlobalWorkerOptions}=await import('./vendor/pdf.js')
 signal.throwIfAborted()
 GlobalWorkerOptions.workerSrc=new URL('./vendor/pdf.worker.js',import.meta.url).href
 const data=await file.arrayBuffer()
 signal.throwIfAborted()
 const task=getDocument({data,isEvalSupported:false,useWasm:false,
  useWorkerFetch:false,disableFontFace:true,stopAtErrors:true,verbosity:0})
 const stop=()=>task.destroy().catch(()=>{})
 const timer=setTimeout(stop,30000)
 signal.addEventListener('abort',stop,{once:true})
 try{
  const doc=await task.promise
  if(doc.numPages>100)fail('Выберите PDF до 100 страниц.')
  let text=''
  for(let n=1;n<=doc.numPages;n++){
   signal.throwIfAborted()
   const page=await doc.getPage(n)
   const reader=page.streamTextContent().getReader()
   let line='',prev
   while(true){
    const {value,done}=await reader.read()
    if(done)break
    for(const item of value.items){
     if(!item.str)continue
     const [, , , ,x,y]=item.transform
     if(prev)line+=Math.abs(y-prev.y)>Math.max(3,item.height*.6)?'\n':x-prev.right>item.height?'\t':' '
     line+=item.str
     prev=item.hasEOL?null:{right:x+item.width,y}
     if(item.hasEOL)line+='\n'
     if(line.length+text.length>200000)fail('Слишком много текста в PDF.')
    }
   }
   page.cleanup()
   if(!line.trim()||line.includes('\uFFFD'))fail('Страница '+n+' без читаемого текста. Распознавание сканов недоступно.')
   text+='Страница '+n+'\n'+line.trim()+'\n\n'
  }
  return text
 }finally{clearTimeout(timer);signal.removeEventListener('abort',stop);stop()}
}
export async function prepare(file,signal){
 const name=file.name.replace(/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/g,'').slice(-180)
 const ext=name.split('.').pop().toLowerCase()
 if(!name.includes('.')||!Object.hasOwn(mime,ext))fail('Формат файла не поддерживается.')
 if(!file.size||file.size>12*MB)fail('Нужен непустой файл до 12 МБ.')
 const image=mime[ext].startsWith('image/'),zip=['docx','xlsx','pptx'].includes(ext)
 const types=['','application/octet-stream',...mime[ext].split(' ')]
 if(zip)types.push('application/zip','application/x-zip-compressed')
 else if(!image&&ext!=='pdf')types.push('text/plain')
 if(!types.includes(file.type.toLowerCase().split(';')[0]))fail('Тип файла не соответствует расширению.')
 const head=new Uint8Array(await file.slice(0,512*1024).arrayBuffer())
 signal.throwIfAborted()
 const meta={id:id(),name,ext,image,size:file.size}
 if(image){
  checkImage(head,ext)
  const background=typeof OffscreenCanvas!=='undefined'&&OffscreenCanvas.prototype.convertToBlob
  const result=background&&await extract(file,ext,signal,true)
  signal.throwIfAborted()
  const {blob,thumb}=result||await photo(file,signal)
  return {meta,record:{id:meta.id,blob,thumb}}
 }
 if(zip&&(head[0]!==80||head[1]!==75||head[2]!==3||head[3]!==4))invalid()
 if(ext==='pdf'&&new TextDecoder().decode(head.slice(0,5))!=='%PDF-')invalid()
 if(!zip&&ext!=='pdf'&&file.size>800000)fail('Слишком большой текстовый файл.')
 const text=ext==='pdf'?await pdf(file,signal).catch(e=>{
  if(e.name==='PasswordException')fail('PDF защищён паролем.')
  if(e.name==='Error'&&/^[А-Я]/.test(e.message))throw e
  fail('Не удалось прочитать PDF. Проверьте файл и подключение при первом открытии.')
 }):await extract(file,ext,signal)
 if(zip||ext==='pdf')meta.note='Извлечён только текст. Изображения, сканы и часть оформления не передаются. Проверьте результат.'
 return {meta,record:{id:meta.id,blob:file,text}}
}

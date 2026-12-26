// Runs in a disposable module worker. Never mount document markup or load links.
const limit=200000
const fail=message=>{throw new RangeError(message)}
const tooBig=()=>fail('Документ слишком объёмный. Выберите меньший файл.')
const decode=data=>new TextDecoder('utf-8',{fatal:true}).decode(data)
function check(text){
 if(text.length>limit)tooBig()
 if(!text.trim()||/[\0-\x08\x0e-\x1f]/.test(text))throw Error()
 return text
}

const table=Uint32Array.from({length:256},(_,c)=>{
 for(let i=0;i<8;i++)c=c&1?0xedb88320^(c>>>1):c>>>1
 return c
})
function unpack(data,Unzip,Inflate){
 // Check the central directory, then enforce limits again on actual output.
 const v=new DataView(data.buffer),u16=p=>v.getUint16(p,true),u32=p=>v.getUint32(p,true)
 let end=data.length-22
 while(end>=0&&end>=data.length-65557&&u32(end)!==0x06054b50)end--
 if(end<0||u32(end)!==0x06054b50||u16(end+20)+end+22!==data.length)throw Error()
 const directory=new Map(),parts=new Map(),total=u16(end+10)
 if(total>1200)tooBig()
 let pos=u32(end+16),size=0
 for(let i=0;i<total;i++){
  if(u32(pos)!==0x02014b50||u16(pos+8)&1)throw Error()
  const n=u16(pos+28),path=decode(data.subarray(pos+46,pos+46+n))
  if(directory.has(path)||path.includes('..')||/vbaProject\.bin$/i.test(path))throw Error()
  const bytes=u32(pos+24)
  size+=bytes
  if(size>32*1024*1024)tooBig()
  directory.set(path,{bytes,crc:u32(pos+16)})
  pos+=46+n+u16(pos+30)+u16(pos+32)
 }
 if(pos!==end||!directory.has('[Content_Types].xml'))throw Error()
 const archive=new Unzip(entry=>{
  const meta=directory.get(entry.name)
  if(!meta||meta.started)throw Error()
  meta.started=true
  if(!/^(?:word\/document\.xml|xl\/(?:workbook\.xml|sharedStrings\.xml|worksheets\/sheet\d+\.xml|_rels\/workbook\.xml\.rels)|ppt\/(?:presentation\.xml|_rels\/presentation\.xml\.rels|slides\/slide\d+\.xml))$/.test(entry.name))return
  if(meta.bytes>8*1024*1024)tooBig()
  const buffer=new Uint8Array(meta.bytes)
  let written=0,crc=-1
  entry.ondata=(err,bytes,last)=>{
   if(err||written+bytes.length>buffer.length)throw Error()
   buffer.set(bytes,written);written+=bytes.length
   for(const b of bytes)crc=table[(crc^b)&255]^(crc>>>8)
   if(last){
    if(written!==meta.bytes||((~crc)>>>0)!==meta.crc)throw Error()
    parts.set(entry.name,decode(buffer))
   }
  }
  entry.start()
 })
 archive.register(Inflate)
 for(let i=0;i<data.length;i+=2048)archive.push(data.subarray(i,i+2048),i+2048>=data.length)
 for(const [name,meta] of directory)if(!meta.started||!parts.has(name)&&/^(word\/document|xl\/worksheets\/sheet\d+|ppt\/slides\/slide\d+)\.xml$/.test(name))throw Error()
 return parts
}
async function documentText(data,ext){
 const {Unzip,UnzipInflate,SaxesParser}=await import('./vendor/office.js')
 function parse(xml,{open,close,text}={}){
  if(!xml)throw Error()
  const parser=new SaxesParser()
  let depth=0
  parser.on('doctype',()=>{throw Error()})
  parser.on('opentag',node=>{
   if(++depth>128)tooBig()
   open?.(node.name.split(':').pop(),node.attributes)
  })
  parser.on('closetag',node=>{depth--;close?.(node.name.split(':').pop())})
  parser.on('text',s=>text?.(s))
  parser.write(xml).close()
 }
 if(ext==='xml'){const xml=decode(data);parse(xml);return check(xml)}
 const parts=unpack(data,Unzip,UnzipInflate)
 let output=''
 function add(s){output+=s;if(output.length>limit)tooBig()}
 function paragraphs(path){
  let inside=false,inCell=false
  parse(parts.get(path),{
   open(n,a){
    if(n==='t')inside=true
    if(n==='tab')add('\t')
    if(n==='br')add('\n')
    if(n==='tc')inCell=true
    if(n==='pStyle'&&/^(heading|заголовок)/i.test(a['w:val']))add('# ')
   },
   text(s){if(inside)add(s)},
   close(n){
    if(n==='t')inside=false
    if(n==='p')add(inCell?' ':'\n')
    if(n==='tc'){inCell=false;add('\t')}
    if(n==='tr')add('\n')
   }
  })
 }
 if(ext==='docx'){paragraphs('word/document.xml');return check(output)}
 const ppt=ext==='pptx',root=ppt?'ppt':'xl',base=ppt?'presentation.xml':'workbook.xml'
 const links=new Map(),pages=[]
 parse(parts.get(root+'/_rels/'+base+'.rels'),{open(n,a){
  if(n==='Relationship'&&a.TargetMode!=='External')links.set(a.Id,a.Target.startsWith('/')?a.Target.slice(1):root+'/'+a.Target)
 }})
 parse(parts.get(root+'/'+base),{open(n,a){
  if(n===(ppt?'sldId':'sheet'))pages.push([a.name,links.get(a['r:id'])])
 }})
 if(!pages.length||pages.length>200)tooBig()
 if(ppt){
  for(const [i,[,path]] of pages.entries()){
   const prev=output.length
   paragraphs(path)
   const slide=output.slice(prev).trim()
   if(!slide)fail('Слайд '+(i+1)+' без текста. Распознавание изображений недоступно.')
   output=output.slice(0,prev)
   add('Слайд '+(i+1)+'\n'+slide+'\n\n')
  }
 }else{
  const strings=[]
  let s='',inside=false
  if(parts.has('xl/sharedStrings.xml'))parse(parts.get('xl/sharedStrings.xml'),{
   open(n){if(n==='si')s='';if(n==='t')inside=true},
   text(t){if(inside)s+=t},
   close(n){if(n==='t')inside=false;if(n==='si')strings.push(s)}
  })
  for(const [label,path] of pages){
   add('Лист «'+label+'»\n')
   let col=0,cell,field
   const start=output.length
   parse(parts.get(path),{
    open(n,a){
     if(n==='row'){col=0;add((a.r||'')+'\t')}
     if(n==='c'){
      const letters=a.r?.match(/^[A-Z]{1,3}/)?.[0]
      const target=letters?[...letters].reduce((i,c)=>i*26+c.charCodeAt(0)-64,0):col+1
      if(target>16384||target<=col)throw Error()
      add('\t'.repeat(target-col-1));col=target
      cell={type:a.t,v:'',f:'',t:''}
     }
     if(cell&&['v','f','t'].includes(n))field=n
    },
    text(t){if(field)cell[field]+=t},
    close(n){
     if(n===field)field=null
     if(n==='c'){
      const value=cell.type==='s'?strings[Number(cell.v)]:cell.t||cell.v
      if(value===undefined)throw Error()
      add((cell.f?'='+cell.f+(value?' → ':''):'')+value+'\t');cell=null
     }
     if(n==='row')add('\n')
    }
   })
   if(!output.slice(start).trim())fail('Лист «'+label+'» не содержит читаемых ячеек.')
  }
 }
 return check(output)
}

self.onmessage=async({data:{file,ext,image}})=>{
 try{
  if(image){
   const {photo}=await import('./files.js')
   const result=await photo(file,new AbortController().signal)
   return self.postMessage({result})
  }
  const data=new Uint8Array(await file.arrayBuffer())
  let text
  if(['docx','pptx','xlsx','xml'].includes(ext))text=await documentText(data,ext)
  else{
   text=check(decode(data))
   if(ext==='json')JSON.parse(text)
  }
  self.postMessage({result:text})
 }catch(e){self.postMessage({error:image?'Не удалось обработать фото. Проверьте формат и размер.':e instanceof RangeError&&/^[А-Я]/.test(e.message)?e.message:'Файл повреждён, пуст или имеет неверный формат. Для текста нужен UTF-8.'})}
}

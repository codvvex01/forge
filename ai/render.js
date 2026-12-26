import {Markdown,katex,hljs} from './vendor/text.js'
import {copy} from './clipboard.js'
import {esc,icon} from '../core.js'
import {programCard,preview} from './workout.js?v=kgrv-ai-4'

const md=new Markdown({html:false,linkify:false,breaks:true,maxNesting:20})
md.disable('image')
md.validateLink=url=>/^https?:\/\/[^\s]+$/i.test(url)
md.renderer.rules.link_open=(tokens,i,options,env,self)=>{
 tokens[i].attrSet('target','_blank')
 tokens[i].attrSet('rel','noopener noreferrer nofollow')
 return self.renderToken(tokens,i,options)
}
md.inline.ruler.before('escape','math',(state,silent)=>{
 const src=state.src,pos=state.pos
 if(!['$','\\'].includes(src[pos]))return false
 const open=src.startsWith('$$',pos)?'$$':src[pos]==='$'?'$':src.slice(pos,pos+2)
 const close={'$':'$','$$':'$$','\\(':'\\)','\\[':'\\]'}[open]
 if(!close)return false
 const start=pos+open.length,end=src.indexOf(close,start)
 if(end<=start||end-start>2048||open==='$'&&/\s/.test(src[start]))return false
 if(!silent){
  const token=state.push('math','',0)
  token.content=src.slice(start,end)
  token.block=open==='$$'||open==='\\['
 }
 state.pos=end+close.length
 return true
})
md.renderer.rules.math=(tokens,i,_,env)=>{
 const t=tokens[i]
 if(++env.formulas>60)return esc(t.content)
 try{
  return katex.renderToString(t.content,{output:'mathml',displayMode:t.block,trust:false,strict:'error',throwOnError:true,maxSize:20,maxExpand:150})
 }catch{return `<code>${esc(t.content)}</code>`}
}
md.renderer.rules.fence=(tokens,i,_,env)=>{
 const {content,info}=tokens[i],lang=info.trim().split(/\s+/)[0].toLowerCase()
 if(lang==='kgrv'&&env.plans.length<4){
  try{
   const card=programCard(content,env.plans.length)
   env.plans.push(content)
   return card
  }catch{/* An invalid proposal remains inert text. */}
 }
 let code=esc(content)
 if(content.length<=24000&&/^[a-z0-9+#-]{1,20}$/.test(lang)&&hljs.getLanguage(lang)){
  try{code=hljs.highlight(content,{language:lang,ignoreIllegals:true}).value}catch{}
 }
 return `<div class="aiCode"><div class="between"><span>${esc(lang.slice(0,20))||'Код'}</span>
 <button data-copy-code>${icon('copy',15)} Копировать</button></div><pre><code>${code}</code></pre></div>`
}
md.renderer.rules.table_open=()=>'<div class="aiTable"><table>'
md.renderer.rules.table_close=()=>'</table></div>'
export function render(node,content){
 const env={plans:[],formulas:0}
 try{node.innerHTML=md.render(content,env)}
 catch{node.textContent=content}
 node.onclick=e=>{
  const button=e.target.closest('button')
  if(!button)return
  if(button.hasAttribute('data-copy-code'))copy(button.closest('.aiCode').querySelector('code').textContent)
  if(button.hasAttribute('data-preview'))preview(env.plans[+button.dataset.preview])
 }
}

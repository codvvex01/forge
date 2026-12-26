import {build} from 'esbuild'
import {readFileSync as read, writeFileSync as write, readdirSync as ls} from 'node:fs'
const root=process.argv[2]+'/'
if(!process.argv[2])throw Error('Укажите путь к каталогу ai')
const languages=['javascript','typescript','python','bash','json','css','xml','sql','java','cpp','c','go','rust']
const contents=`
export {default as Markdown} from 'markdown-it'
export {default as katex} from 'katex'
import hljs from 'highlight.js/lib/core'
${languages.map(lang=>`import ${lang} from 'highlight.js/lib/languages/${lang}'
hljs.registerLanguage('${lang}',${lang})`).join('\n')}
export {hljs}
`
const result=await build({stdin:{contents,resolveDir:process.cwd()},bundle:true,format:'esm',target:'es2021',minify:true,metafile:true,outfile:root+'vendor/text.js'})
const packages=new Set(Object.keys(result.metafile.inputs).filter(k=>k.startsWith('node_modules/')).map(k=>k.split('/')[1]))
let licenses=''
for(const pkg of packages){
 const dir='node_modules/'+pkg+'/'
 const file=ls(dir).find(f=>/^(?:copyright|licen[cs]e(-MIT)?)(\.\w+)?$/i.test(f))
 console.log(pkg,file)
 licenses+=pkg+' '+JSON.parse(read(dir+'package.json')).version+'\n'+read(dir+file,'utf8').trimEnd()+'\n\n'
}
write(root+'vendor/LICENSES.txt',licenses.trimEnd()+'\n')
for(const [name,color] of [['openai','#ffffff'],['claude','#D97757']]){
 write(root+name+'.svg',read('node_modules/simple-icons/icons/'+name+'.svg','utf8').replace('<path ','<path fill="'+color+'" '))
}

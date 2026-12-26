export const assistants={claude:'Claude',chatgpt:'ChatGPT'}
export const mark=key=>`<img src="./ai/${key==='claude'?'claude':'openai'}.svg" alt="" width="24" height="24">`

export const models={
 claude:[
  ['claude-fable-5','Claude Fable 5',12],
  ['claude-haiku-4-5','Claude Haiku 4.5',0.9],
  ['claude-opus-4-6','Claude Opus 4.6',6],
  ['claude-opus-4-7','Claude Opus 4.7',6],
  ['claude-opus-4-8','Claude Opus 4.8',6],
  ['claude-opus-5','Claude Opus 5',6],
  ['claude-sonnet-4-6','Claude Sonnet 4.6',3],
  ['claude-sonnet-5','Claude Sonnet 5',3]
 ],
 chatgpt:[
  ['gpt-5.6-luna','GPT-5.6 Luna',0.6],
  ['gpt-6-astra','GPT-6 Astra',8],
  ['gpt-6-luna','GPT-6 Luna',0.3],
  ['gpt-6-sol','GPT-6 Sol',2],
  ['gpt-6.1-sol','GPT-6.1 Sol',2],
  ['gpt-6.1-terra','GPT-6.1 Terra',1],
  ['gpt-6.2-astra','GPT-6.2 Astra',8],
  ['gpt-6.2-sol','GPT-6.2 Sol',3],
  ['gpt-6.3-astra','GPT-6.3 Astra',6]
 ]
}
export const modelFor=(key,id)=>models[key].find(row=>row[0]===id)
export const levels={instant:'Мгновенно',low:'Низкий',medium:'Средний',high:'Высокий',xhigh:'Очень высокий',extra_high:'Очень высокий'}
export function available(data){
 if(!Array.isArray(data))throw Error()
 const ids=new Set(data.map(row=>typeof row==='string'?row:row?.id))
 return new Set(Object.values(models).flat().map(([id])=>id).filter(id=>ids.has(id)))
}

// Minimum number of pairs for each attainable load up to the nearest heavier candidate.
export function solve(target,bar,stock){
 const units=n=>Math.round(n*100)
 const goal=units(target)-units(bar)
 const rows=stock.filter(([v,n])=>v>0&&n>=2).sort((a,b)=>b[0]-a[0])
 const states=new Map([[0,[]]])
 let limit=Infinity
 for(const [mass,count] of rows){
  const step=2*units(mass)
  if(!step)continue
  for(const [start,base] of [...states]){
   for(let n=1;n<=Math.floor(count/2);n++){
    const total=start+n*step
    if(total>limit)break
    if(!states.has(total)||states.get(total).length>base.length+n)states.set(total,base.concat(Array(n).fill(mass)))
    if(total>=goal){limit=total;break}
   }
  }
 }
 const load=[...states.keys()].reduce((a,b)=>Math.abs(a-goal)<Math.abs(b-goal)?a:Math.abs(a-goal)===Math.abs(b-goal)?Math.min(a,b):b)
 return {actual:(units(bar)+load)/100,side:states.get(load)}
}

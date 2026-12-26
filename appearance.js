import {state} from './core.js'

export function apply(){
 const s=state.settings,r=document.documentElement
 for(const k of ['glass','opacity','motion'])r.style.setProperty('--'+k,s[k])
 r.style.fontSize=s.font+'px';r.dataset.quality=s.quality
}

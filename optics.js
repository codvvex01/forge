// Thickness and Snell refraction are precomputed only when dimensions change.
export function installMap(element,id,bezel=9,depth=10,lateral=1){
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
 svg.setAttribute('width',0);svg.setAttribute('height',0);svg.style.cssText='position:fixed;pointer-events:none';svg.setAttribute('aria-hidden','true')
 svg.innerHTML=`<defs><filter id="${id}" color-interpolation-filters="sRGB" x="0%" y="0%" width="100%" height="100%"><feImage x="0" y="0" result="map" preserveAspectRatio="none"/><feDisplacementMap in="SourceGraphic" in2="map" xChannelSelector="R" yChannelSelector="G" scale="${depth*2}"/></filter></defs>`
 document.body.append(svg)
 const c=document.createElement('canvas'),ctx=c.getContext('2d')
 const resize=([{contentRect:{width,height}}])=>{
  // Explicit CSS lengths keep the map aligned. Percentages also include
  // Chromium's filter padding and create a seam along the right/bottom edge.
  const image=svg.querySelector('feImage'),ratio=Math.min(2,devicePixelRatio)
  const w=Math.round(width*ratio),h=Math.round(height*ratio)
  if(!ctx||!w||!h||!element.isConnected)return
  image.setAttribute('width',width);image.setAttribute('height',height)
  if(w===c.width&&h===c.height&&image.hasAttribute('href'))return
  c.width=w;c.height=h
  const pixels=ctx.createImageData(w,h),r=Math.min(w,h)/2
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   const dx=x+.5-Math.max(r,Math.min(x+.5,w-r)),dy=y+.5-Math.max(r,Math.min(y+.5,h-r)),len=Math.hypot(dx,dy)
   const i=(y*w+x)*4
   if(len<=r-bezel*ratio){
    pixels.data[i]=pixels.data[i+1]=128;pixels.data[i+3]=255
    continue
   }
   const z=Math.min(1,1-(r-len)/(bezel*ratio))
   // A finite shoulder avoids a jump in sampled pixels at the sides.
   const angle=Math.asin(lateral===1 ? z*.994 : z*z*(2-z)*.965)
   const k=Math.tan(angle-Math.asin(Math.sin(angle)/1.46))*(.55+.45*Math.cos(angle))/Math.max(len,.01)
   pixels.data[i]=128-127*k*dx*lateral;pixels.data[i+1]=128-127*k*dy;pixels.data[i+3]=255
  }
  ctx.putImageData(pixels,0,0)
  image.setAttribute('href',c.toDataURL())
  element.style.setProperty('--map','url(#'+id+')')
 }
 const ro=new ResizeObserver(resize);ro.observe(element)
 return ()=>{ro.disconnect();svg.remove();element.style.removeProperty('--map')}
}

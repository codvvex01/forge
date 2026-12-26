import {installMap} from './optics.js';

const tabs = [
  ['Главная', 'M13.55 2 3.8 13.25h6.92L9.8 22l10.4-12H13z'],
  ['Тренировки', 'M1.5 10v4m21-4v4M3.5 7v10M20.5 7v10M7 4.5q1 0 1 1v13q0 1-1 1h-.5q-1 0-1-1v-13q0-1 1-1ZM17 4.5q-1 0-1 1v13q0 1 1 1h.5q1 0 1-1v-13q0-1-1-1ZM8 12h8'],
  ['Прогресс', 'M3.5 20v-4.25M9.2 20v-8.5M14.8 20V7.25M20.5 20V3'],
  ['Дневник', 'M19.5 21H7a2.5 2.5 0 0 1 0-5h12.5V4.5A1.5 1.5 0 0 0 18 3H7a2.5 2.5 0 0 0-2.5 2.5v13M18.5 16v5M9 7.5h6'],
  ['Профиль', 'M16.15 7a4.15 4.15 0 1 1-8.3 0 4.15 4.15 0 0 1 8.3 0ZM3.75 21c0-4.65 3.45-7 8.25-7s8.25 2.35 8.25 7']
];

const bound = x => Math.max(0,Math.min(4,x));
const motionQuery = matchMedia('(prefers-reduced-motion: reduce)');
// CSS.supports(url) alone also succeeds where the SVG filter is ignored.
// Use the prefixed fallback on WebKit, which retains blur but ignores the map.
const mapsAvailable = CSS.supports('backdrop-filter','url(#map)') &&
  CSS.supports('selector(::-webkit-scrollbar)') && !CSS.supports('-webkit-backdrop-filter','blur(1px)');

// Exact damped spring solution. x is measured in tabs, velocity in tabs/second.
// Restarting a spring with its current position and velocity preserves momentum.
function spring(body, goal, dt, frequency, damping) {
  const offset=body.x-goal;
  const w=Math.sqrt(frequency*frequency-damping*damping);
  const a=Math.exp(-damping*dt), c=Math.cos(w*dt), s=Math.sin(w*dt)/w;
  body.x=goal+a*(offset*c+(body.v+damping*offset)*s);
  body.v=a*(body.v*c-(frequency*frequency*offset+damping*body.v)*s);
  if(Math.abs(body.x-goal)<.0008 && Math.abs(body.v)<.02) {
    body.x=goal;
    body.v=0;
    return false;
  }
  return true;
}

export function initNav(element,onChange) {
  element.setAttribute('aria-label','Основная навигация');
  element.innerHTML=`<div class="nav-shell"></div><div class="nav-captions"></div><div class="nav-rail">
    <div aria-hidden="true" class="nav-lens"><canvas></canvas></div>
    ${tabs.map(([title,path],i)=>`<button type="button" data-tab="${i}"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="${path}"/></svg><span>${title}</span></button>`).join('')}
  </div>`;
  const rail=element.querySelector('.nav-rail');
  const body=element.querySelector('.nav-shell');
  const captions=element.querySelector('.nav-captions');
  const lens=rail.querySelector('.nav-lens');
  const buttons=[...rail.querySelectorAll('button')];
  const center={x:0,v:0}, elastic={x:0,v:0};
  let selected=0, hover=-1, drag=null, frame=0, previous=0;
  let amount=1, quality, loading=false, optics=null, removeMaps=null;
  function schedule() {
    if(!frame) frame=requestAnimationFrame(draw);
  }
  function draw(now) {
    frame=0;
    const dt=previous ? Math.min(.05,Math.max(.001,(now-previous)/1000)) : .012;
    previous=now;
    let moving=false;
    if(drag?.moving) {
      // Direct manipulation has no positional lag. Only the shape trails.
      center.v=Math.min(8,Math.max(-8,(drag.to-center.x)/dt));
      center.x=drag.to;
      const i=Math.round(center.x);
      if(hover!==i) {
        if(hover!==-1)buttons[hover].removeAttribute('data-hover');
        buttons[i].setAttribute('data-hover','');
        rail.setAttribute('data-dragging','');
        hover=i;
      }
    } else if(amount) {
      moving=spring(center,selected,dt/Math.max(.35,amount),26,20);
    } else {
      center.x=selected;
      center.v=0;
    }
    const stretch=Math.min(.08,Math.abs(center.v)*.009);
    const shaping=spring(elastic,stretch+(drag?.held ? .035 : drag ? .018:0),dt,38,24);
    if(amount && (moving || shaping)) schedule();
    else previous=0;
    const x=Math.max(-.027,Math.min(4.027,center.x));
    const wide=Math.max(0,1-Math.abs(x-1))*.16;
    const sx=1+wide+amount*elastic.x;
    const sy=1+amount*((drag?.held ? .06:drag ? .035:0)-elastic.x*.48);
    lens.style.transform=`translate3d(${100*x}%,0,0) scale(${sx},${sy})`;
    // Exclude the exact transformed outline from the stationary filter.
    // Reuse cached, unscaled sizes. No layout reads or new texture on drag.
    if(shellWidth && lensWidth) {
      const cx=shellWidth/2+(x-2)*lensWidth, cy=shellHeight/2;
      const r=Math.min(lensWidth,lensHeight)/2;
      const rx=r*sx, ry=r*sy, dx=(lensWidth-2*r)*sx, dy=(lensHeight-2*r)*sy;
      const arc=`a${rx} ${ry} 0 0 1`;
      const outline=`h${dx}`+
        `${arc} ${rx} ${ry}v${dy}${arc} ${-rx} ${ry}h${-dx}`+
        `${arc} ${-rx} ${-ry}v${-dy}${arc} ${rx} ${-ry}Z`;
      const frame=`path(evenodd,"M0 0H${shellWidth}V${shellHeight}H0ZM`;
      const h=ry+dy/2;
      body.style.clipPath=`${frame}${cx-dx/2} ${cy-h}${outline}")`;
      // The caption filter starts halfway down the rail, one pixel in.
      captions.style.clipPath=`${frame}${(x+.5)*lensWidth-1-dx/2} ${-h}${outline}")`;
    }
    optics?.render(x,!!drag,dt);
  }
  function select(index) {
    if(!buttons[index]) return;
    if(drag) {
      const id=drag.id;
      clearTimeout(drag.hold);
      drag=null;
      if(element.hasPointerCapture(id)) element.releasePointerCapture(id);
    }
    lens.removeAttribute('data-pressed');
    rail.removeAttribute('data-dragging');
    if(hover!==-1) buttons[hover].removeAttribute('data-hover');
    hover=-1;
    if(index!==selected || !buttons[index].hasAttribute('aria-current')){
      buttons[selected].removeAttribute('aria-current');
      selected=index;
      buttons[index].setAttribute('aria-current','page');
    }
    schedule();
  }
  function activate(i) {
    select(i);
    onChange(i);
  }
  function position(clientX){
    return bound((clientX-drag.left)/drag.step-.5);
  }
  function cancel() {
    if(drag) select(selected);
  }
  // Pointerup commits once. Native keyboard and accessibility clicks can
  // activate a button without a pointer sequence. Ignore the compatibility
  // click following a physical release (including a cancelled drag).
  let suppressClick=false;
  element.addEventListener('pointerdown', e=>{
    if(!e.isPrimary || e.button!==0) return;
    if(drag)cancel();
    suppressClick=false;
    const box=rail.getBoundingClientRect();
    const button=e.target.closest('button');
    const startTab=button ? +button.dataset.tab : bound(Math.floor((e.clientX-box.left)*5/box.width));
    const input=drag={id:e.pointerId,left:box.left,step:box.width/5,start:e.clientX,tab:startTab,to:startTab,held:false,moving:false};
    input.hold=setTimeout(()=>{
      if(drag===input){input.held=true;schedule()}
    },160);
    lens.setAttribute('data-pressed','');
    schedule();
  });
  // Leave native taps on the original button. Transfer capture to the
  // panel only after a deliberate horizontal movement.
  function move(e) {
    if(e.pointerId!==drag?.id)return;
    const dx=e.clientX-drag.start;
    if(!drag.moving){
      if(Math.abs(dx)<(drag.held?4:8))return;
      drag.moving=true;
      if(e.type==='pointermove' && !element.hasPointerCapture(e.pointerId)){
        try{element.setPointerCapture(e.pointerId)}catch{/* window still receives in-page events */}
      }
    }
    drag.to=position(e.clientX);
    schedule();
  }
  window.addEventListener('pointermove',move,{passive:true,capture:true});
  window.addEventListener('pointerup',e=>{
    if(e.pointerId!==drag?.id)return;
    move(e);
    const target=drag.moving?Math.round(drag.to):drag.tab;
    suppressClick=true;
    if((drag.held||drag.moving) && target===selected)cancel();
    else activate(target);
  },true);
  window.addEventListener('pointercancel',e=>{
    if(e.pointerId===drag?.id){suppressClick=true;cancel()}
  },true);
  element.addEventListener('lostpointercapture',e=>{
    // Touch starts with implicit capture on a child. That child loses
    // capture when we promote a tap to a drag, which is not cancellation.
    if(e.target===element && e.pointerId===drag?.id){suppressClick=true;cancel()}
  });
  element.addEventListener('contextmenu', e=>e.preventDefault());
  element.addEventListener('click', e=>{
    const button=e.target.closest('button');
    if(suppressClick && e.detail){suppressClick=false;return}
    if(button && !drag)activate(+button.dataset.tab);
  });
  element.addEventListener('keydown', e=>{
    if(e.key==='Escape' && drag){suppressClick=true;cancel()}
    if(e.key==='ArrowRight' || e.key==='ArrowLeft') {
      e.preventDefault();
      buttons[(+e.target.dataset.tab+(e.key==='ArrowRight'?1:4))%5].focus();
    }
  });
  window.addEventListener('blur',cancel);
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden) cancel();
    else schedule();
  });
  const root=document.documentElement;
  let lensWidth=0,lensHeight=0,shellWidth=0,shellHeight=0;
  const sizes=new ResizeObserver(entries=>{
    for(const {target,contentRect:{width,height}} of entries){
      if(target===body){shellWidth=width;shellHeight=height}
      else{
        lensWidth=width;lensHeight=height;
        optics?.resize(quality,width,height);
      }
    }
    schedule();
  });
  sizes.observe(body);
  sizes.observe(lens);
  async function settings(){
    amount=motionQuery.matches ? 0 : Number(getComputedStyle(root).getPropertyValue('--motion').trim() || 1);
    quality=root.dataset.quality || 'auto';
    if(mapsAvailable && quality!=='low' && !removeMaps) {
      const clearBody=installMap(body,'forge-nav-body',6,8);
      const clearLens=installMap(lens,'forge-nav-lens',16,18,1.42);
      const timer=document.getElementById('mini')
      const clearTimer=timer&&installMap(timer,'forge-mini',6,7)
      removeMaps=()=>{
        clearBody();
        clearLens();
        clearTimer?.();
      };
    } else if(quality==='low' && removeMaps) {
      removeMaps();
      removeMaps=null;
    }
    if(!optics && !loading && quality!=='low') {
      loading=true;
      try {
        const {glass}=await import('./glass.js');
        optics=glass(lens,schedule);
      } catch {
        // The CSS rim and refraction maps do not depend on WebGL.
      }
    }
    optics?.resize(quality,lensWidth,lensHeight);
    schedule();
  }
  new MutationObserver(()=>{
    if(quality!==root.dataset.quality)settings();
    else{
      amount=motionQuery.matches ? 0 : Number(root.style.getPropertyValue('--motion')||1);
      schedule();
    }
  }).observe(root,{attributes:true,attributeFilter:['data-quality','style']});
  let railWidth;
  new ResizeObserver(([entry])=>{
    const width=entry.contentRect.width;
    if(railWidth!=null && Math.abs(railWidth-width)>1)cancel();
    railWidth=width;
    schedule();
  }).observe(rail);
  motionQuery.addEventListener('change',settings);

  settings();
  select(0);
  return select;
}

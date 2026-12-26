import {glassLight} from './themes.js'
// The backdrop is composited by CSS. The shader traces the shell's analytic
// lighting, never the DOM, so there is no recursive read or text ghosting.
const vertex = `#version 300 es
void main(){
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(p*2.-1.,0.,1.);
}`;

const fragment = `#version 300 es
precision highp float;
uniform vec2 size;
uniform vec4 reflection;
uniform float center, press;
out vec4 outPixel;
float field(vec2 uv) {
  float stripe = uv.y + uv.x * .58;
  float top = exp(-24.*pow(abs(stripe-1.),2.));
  float low = exp(-32.*pow(abs(stripe-.58),2.));
  return .73*top+.27*low;
}
void main() {
  vec2 p = gl_FragCoord.xy-size*.5;
  float radius = min(size.x,size.y)*.5;
  vec2 offset = max(size*.5-radius, vec2(0.));
  vec2 dv = p-clamp(p,-offset,offset);
  float len = length(dv);
  float inset = radius-len;
  float mask = smoothstep(-.4,.65,inset);
  if(mask == 0.) {outPixel=vec4(0.);return;}

  // Radial surface slope of the convex edge, tangent to the central pane.
  float bend = 1.-clamp(inset/(radius*(.29+press*.09)),0.,1.);
  vec3 normal = vec3(dv/max(.1,len)*bend,sqrt(max(0.,1.-bend*bend)));
  vec3 ray = refract(vec3(0.,0.,-1.),normal,1./1.48);
  vec2 uv = gl_FragCoord.xy/size;
  uv.x=(uv.x+center)*.2;
  vec2 shift = ray.xy*vec2(.14,.72);
  vec3 bands = vec3(field(uv+.94*shift),field(uv+shift),field(uv+1.06*shift));

  float edge = exp(-inset*54./radius);
  float fresnel = .04+.96*pow(1.-normal.z,5.);
  float light = dot(normal.xy,normalize(vec2(-.97+center*.19,.82)));
  float glint = pow(abs(light),7.);
  vec3 tint = mix(vec3(.96,.98,1.),vec3(1.),glint);
  tint = mix(tint,reflection.rgb,reflection.a*(.46-.21*glint));
  float alpha = min(.94,.004+edge*(.17+.65*abs(light))+fresnel*.19+glint*.54
                        +bands.g*(.005+press*.004+bend*.155));
  vec3 rgb = tint + (bands-bands.g)*.55;
  outPixel = vec4(clamp(rgb,0.,1.)*alpha,alpha)*mask;
}`;

export function glass(lens, invalidate) {
  const canvas=lens.querySelector('canvas');
  const gl=canvas.getContext('webgl2',{
    alpha:true,premultipliedAlpha:true,antialias:false,depth:false,stencil:false,
    powerPreference:'low-power',failIfMajorPerformanceCaveat:true
  });
  if(!gl) return null;
  let cssWidth=0,cssHeight=0;
  let program, size, center, press, mode, lost, slow=0, degraded=false, lastX, lastPress;
  function compile(kind,source) {
    const shader=gl.createShader(kind);
    gl.shaderSource(shader,source);
    gl.compileShader(shader);
    gl.attachShader(program,shader);
    gl.deleteShader(shader);
  }
  let reflection
  function reflect(color) {
    if(!program||lost)return
    gl.uniform4fv(reflection,color)
    lastX=undefined
  }
  document.addEventListener('kgrv-glass-color',event=>{
    reflect(event.detail)
    invalidate()
  })
  function setup() {
    program=gl.createProgram();
    compile(gl.VERTEX_SHADER,vertex);
    compile(gl.FRAGMENT_SHADER,fragment);
    gl.linkProgram(program);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS)) {
      gl.deleteProgram(program);
      program=null;
      return;
    }
    gl.useProgram(program);
    reflection=gl.getUniformLocation(program,'reflection')
    reflect(glassLight())
    size=gl.getUniformLocation(program,'size');
    center=gl.getUniformLocation(program,'center');
    press=gl.getUniformLocation(program,'press');
  }
  function resize(quality,width=cssWidth,height=cssHeight) {
    cssWidth=width;cssHeight=height;
    mode=quality;
    lastX=undefined;
    const enabled=!!program && !lost && mode!=='low' && width>0 && height>0;
    canvas.style.display=enabled?'block':'none';
    lens.toggleAttribute('data-live',enabled);
    if(!enabled) return;
    const ratio=Math.min(devicePixelRatio, mode==='high'?3:mode==='balanced'?1.5:degraded?1.25:2);
    const w=Math.round(width*ratio);
    const h=Math.round(height*ratio);
    if(w!==canvas.width || h!==canvas.height) {
      canvas.width=w;
      canvas.height=h;
    }
    gl.viewport(0,0,w,h);
    gl.uniform2f(size,w,h);
  }
  function render(x,down,dt) {
    if(!program || lost || mode==='low' || !cssWidth) return;
    if(mode==='auto' && !degraded) {
      // Only consecutive animation frames count, not the gap between taps.
      slow=dt>.025?slow+1:Math.max(0,slow-.5);
      if(slow>=6){
        degraded=true;
        resize(mode);
      }
    }
    // Illumination changes slowly. Compositing the transform is independent.
    if(lastPress===down && Math.abs(lastX-x)<(mode==='high' ? .035 : degraded&&mode==='auto' ? .16 : .085)) return;
    lastX=x;
    lastPress=down;
    gl.uniform1f(center,x);
    gl.uniform1f(press,down?1:0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLES,0,3);
  }
  canvas.addEventListener('webglcontextlost',event=>{
    event.preventDefault();
    lost=true;
    resize(mode);
  });
  canvas.addEventListener('webglcontextrestored',()=>{
    lost=false;
    setup();
    resize(mode);
    invalidate();
  });
  setup();
  return {resize,render};
}

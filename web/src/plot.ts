import { END, channels, type Channel, type Observation, type Pair } from './protocol';

type Point = readonly [number,number];
type Stroke = { path: Point[], color: string, width: number, dashed?: boolean };
type Dot = { at: Point, color:string, radius:number };
const green = '#007766', purple = '#7656b7', orange = '#cd5b23';
const shader = `
struct Vertex { @builtin(position) position: vec4f, @location(0) rgb: vec3f }
@vertex fn vs(@location(0) p: vec2f, @location(1) rgb: vec3f) -> Vertex {
  return Vertex(vec4f(p,0,1), rgb);
}
@fragment fn fs(in: Vertex) -> @location(0) vec4f { return vec4f(in.rgb,1); }
`;

// Same geometry drives the native browser renderer and the SVG fallback.
// Clip-space vertices are presentation data only.
function tessellate(width:number,height:number, lines:Stroke[], dots:Dot[]) {
  const vertices: number[] = [];
  const ink = (color: string) => {
    const rgb = [1,3,5].map(i => parseInt(color.slice(i,i+2),16)/255);
    return (x:number,y:number) => vertices.push(x/width*2-1,1-y/height*2,...rgb);
  };
  for (const {path,color,width,dashed} of lines) {
    const vertex = ink(color);
    for (let i=1; i<path.length; i++) {
      const [x,y] = path[i-1]!, [a,b] = path[i]!;
      if (dashed && x%12 > 7) continue;
      const length = Math.hypot(a-x,b-y);
      if (!length) continue;
      const dx = (y-b)*width/(2*length), dy = (a-x)*width/(2*length);
      vertex(x+dx,y+dy); vertex(x-dx,y-dy); vertex(a+dx,b+dy);
      vertex(x-dx,y-dy); vertex(a-dx,b-dy); vertex(a+dx,b+dy);
    }
  }
  for (const {at:[x,y],color,radius} of dots) {
    const vertex = ink(color);
    const rim = (i:number) => vertex(x+radius*Math.cos(i*Math.PI/10),y+radius*Math.sin(i*Math.PI/10));
    for (let i=0;i<20;i++) { vertex(x,y); rim(i); rim(i+1); }
  }
  return new Float32Array(vertices);
}

class GpuPlot {
  private busy = false;
  private pending?: () => void;
  private buffer: GPUBuffer;
  private constructor(private canvas: HTMLCanvasElement, private display: ImageBitmapRenderingContext,
    private surface:OffscreenCanvas, private context:GPUCanvasContext,
    private device: GPUDevice, private pipeline:GPURenderPipeline) {
    this.buffer = device.createBuffer({size:512*1024,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.VERTEX});
  }
  static async open(canvas:HTMLCanvasElement, failed:(reason:string)=>void) {
    const adapter = await navigator.gpu?.requestAdapter();
    if (!adapter) throw new Error('No WebGPU adapter');
    const device = await adapter.requestDevice();
    const format = navigator.gpu.getPreferredCanvasFormat();
    const surface = new OffscreenCanvas(1,1);
    const context = surface.getContext('webgpu');
    const display = canvas.getContext('bitmaprenderer');
    if (!context || !display) throw new Error('No canvas context');
    const module = device.createShaderModule({code:shader});
    const pipeline = await device.createRenderPipelineAsync({
      layout:'auto', vertex:{module,entryPoint:'vs',buffers:[{arrayStride:20,attributes:[
        {shaderLocation:0,offset:0,format:'float32x2'}, {shaderLocation:1,offset:8,format:'float32x3'},
      ]}]}, fragment:{module,entryPoint:'fs',targets:[{format}]},
    });
    context.configure({device,format,alphaMode:'premultiplied'});
    void device.lost.then(info => failed(info.message || info.reason));
    device.onuncapturederror = event => failed(event.error.message);
    return new GpuPlot(canvas,display,surface,context,device,pipeline);
  }
  draw(width:number,height:number,lines:Stroke[],dots:Dot[],retry:()=>void) {
    if (this.busy) { this.pending = retry; return false; }
    const data = tessellate(width,height,lines,dots);
    const scale = Math.min(2,devicePixelRatio,this.device.limits.maxTextureDimension2D/Math.max(width,height));
    const w=Math.ceil(width*scale),h=Math.ceil(height*scale);
    if (this.canvas.width!==w || this.canvas.height!==h) {
      this.canvas.width=this.surface.width=w; this.canvas.height=this.surface.height=h;
    }
    this.device.queue.writeBuffer(this.buffer,0,data);
    const encoder = this.device.createCommandEncoder();
    const pass = encoder.beginRenderPass({colorAttachments:[{
      view:this.context.getCurrentTexture().createView(), loadOp:'clear',
      clearValue:[0,0,0,0], storeOp:'store',
    }]});
    pass.setPipeline(this.pipeline);
    pass.setVertexBuffer(0,this.buffer);
    if (data.length) pass.draw(data.length/5);
    pass.end();
    this.device.queue.submit([encoder.finish()]);
    this.display.transferFromImageBitmap(this.surface.transferToImageBitmap());
    this.busy = true;
    const done = () => { this.busy = false; const retry = this.pending; this.pending = undefined; retry?.(); };
    void this.device.queue.onSubmittedWorkDone().then(done,done);
    return true;
  }
}

export function plot(root: HTMLElement,backend: HTMLElement,recordFrame: () => void) {
  const axis = root.querySelector<SVGSVGElement>('#axis')!;
  const gpu = root.querySelector('canvas')!;
  const svg = root.querySelector<SVGSVGElement>('#traces')!;
  const tooltip = root.querySelector('output')!;
  let device: GpuPlot|undefined, attempt = 0;
  let field:Channel = 'atp', history:Pair[] = [], measured:Observation[] = [];
  let current: number | undefined;
  let scheduled = false;
  const left=40, right=16;
  function request() {
    if (!scheduled) { scheduled = true; requestAnimationFrame(draw); }
  }
  function fallback(reason:string) {
    device = undefined;
    gpu.hidden = true;
    svg.style.display = "";
    backend.textContent = 'CPU · SVG';
    backend.title = reason;
    request();
  }
  async function connect() {
    const id = ++attempt;
    try {
      const renderer = await GpuPlot.open(gpu,reason => {
        if (attempt !== id) return;
        fallback('DeviceLost · '+reason);
        if (attempt < 2) void connect();
      });
      if (id === attempt) { device=renderer; backend.textContent='CPU · WebGPU'; request(); }
    } catch(e) { fallback(String(e)); }
  }
  function draw() {
    scheduled = false;
    const width=root.clientWidth, height=root.clientHeight;
    if (width<=left+right || height<80) return;
    const max = Math.max(0.1,...history.flatMap(r=>[r.interruption[field], r.control[field]]),
      ...measured.map(r=>r[field]));
    const limit = field === 'energy_charge' ? 1 : Math.ceil(max*1.05/2)*2;
    const x = (t:number) => left + t/END * (width-left-right);
    const y = (v:number) => height-42 - v/limit * (height-70);
    const ticks = width > 470 ? [0,60,120,180,240,300,360,420,480,540] : [0,120,240,360,540];
    const grid = Array.from({length:5},(_,i) => i*limit/4);
    root.setAttribute('aria-label',channels[field]+' over 540 seconds. Numeric values in the sample table.');
    axis.innerHTML = `
      <rect x="${left}" y="23" width="${x(120)-left}" height="${y(0)-23}" fill="#edf6f3"/>
      ${grid.map(v=>`<text text-anchor="end" x="${left-9}" y="${y(v)+4}">${v}</text>
        <path d="M${left} ${y(v)}H${x(END)}" stroke="#dbe4e3"/>`).join('')}
      ${ticks.map(t=>`<text text-anchor="middle" x="${x(t)}" y="${height-22}">${t}</text>`).join('')}
      <text text-anchor="middle" x="${x(270)}" y="${height-3}">Time (s)</text>
      <path d="M${x(120)} 20V${y(0)}" stroke="#86a69e" stroke-dasharray="4 3"/>
      <text x="${x(120)}" y="13">Feed resumes</text>`;
    const lines:Stroke[] = [
      {path:history.map(({interruption:s})=>[x(s.seconds),y(s[field])]),width:2.7,color:green},
      {path:history.map(({control:s})=>[x(s.seconds),y(s[field])]),width:1.9,color:purple,dashed:true},
    ];
    const dots:Dot[] = measured.flatMap(r => {
      const at:Point=[x(r.seconds),y(r[field])];
      return [{at,radius:5,color:'#ffffff'}, {at,radius:3.7,color:orange}];
    });
    const last = history.at(-1);
    if (last && current!==undefined) {
      const time = x(last.interruption.seconds);
      lines.push({path:[[time,24],[time,y(0)]],color:'#a3bab4',width:1});
      dots.push({at:[time,y(current)],color:green,radius:4});
    }
    if (device) {
      try {
        if (!device.draw(width,height,lines,dots,request)) return;
        gpu.hidden=false; svg.style.display='none';
        recordFrame();
        return;
      } catch(e) { fallback(String(e)); }
    }
    svg.style.display='';
    svg.innerHTML = lines.map(l=>`<polyline fill="none" stroke="${l.color}" stroke-width="${l.width}"
      stroke-dasharray="${l.dashed?'7 5':'none'}" points="${l.path.join(' ')}"/>`).join('')+
      dots.map(d=>`<circle cx="${d.at[0]}" cy="${d.at[1]}" r="${d.radius}" fill="${d.color}"/>`).join('');
    recordFrame();
  }
  root.onpointermove = e => {
    const w = root.clientWidth, px=e.clientX-root.getBoundingClientRect().left;
    const t=Math.round((px-left)/(w-right-left)*END);
    if (t<0 || t>END) {tooltip.hidden=true;return;}
    const obs=measured.find(s=>Math.abs(s.seconds-t) <= 3);
    const time=obs?.seconds ?? t;
    const data=history.find(r=>r.control.seconds===time);
    tooltip.textContent=channels[field]+' · '+time+' s'+
      (data?'\nInterrupted  '+data.interruption[field].toFixed(3)+'\nControl      '+data.control[field].toFixed(3):'')+
      (obs?'\nObserved     '+obs[field].toFixed(3):'');
    tooltip.hidden=false;
    tooltip.style.left=Math.max(0,Math.min(px+12,w-tooltip.offsetWidth))+'px';
    tooltip.style.top='42%';
  };
  root.onpointerleave=()=>{tooltip.hidden=true;};
  new ResizeObserver(request).observe(root);
  void connect();
  return (key:Channel,pairs:Pair[],obs:Observation[],marker?:number) => {
    field=key; history=pairs; measured=obs; current=marker; request();
  };
}

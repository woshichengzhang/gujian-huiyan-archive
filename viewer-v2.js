"use strict";

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
const scene = window.HallScene;
const stage = $("#stage");
const photo = $("#reference");
const canvas = $("#model");
const referenceContext = photo.getContext("2d");
const assetSheets = {
  building: ["building-reference.png",1448,1086,2,2,3],
  beam: ["beam-reference.jpg",1080,720,3,2,1],
  wall: ["thermal-reference.png",2172,724,3,1,0],
};
const crops = {
  hallRender:["building",3], hallCut:["building",2], hallCloud:["building",1],
  beamVisual:["beam",0], beamRaw:["beam",1], beamCloud:["beam",2],
  beamSection:["beam",3], beamWire:["beam",4], beamBim:["beam",5],
  wallVisual:["wall",0], wallHeat:["wall",1], wallBim:["wall",2],
};
const images = new Map();
function cropBox(key) {
  const [sheet,tile] = crops[key];
  const [file,width,height,cols,rows,inset] = assetSheets[sheet];
  const w = width/cols, h = height/rows;
  return {file,x:(tile%cols)*w+inset,y:Math.floor(tile/cols)*h+inset,w:w-inset*2,h:h-inset*2};
}
function fetchImage(file) {
  if (!images.has(file)) {
    const img = new Image();
    img.onload = schedule;
    img.onerror = schedule;
    img.src = "./"+file;
    images.set(file,img);
  }
  return images.get(file);
}
function showCrop(element,key,wide=false) {
  const crop = cropBox(key);
  const sheet = fetchImage(crop.file);
  const definition = assetSheets[crops[key][0]];
  const height = wide ? crop.w/2.55 : crop.h;
  const top = crop.y + (crop.h-height)*(crops[key][0] === "wall" ? .64 : .35);
  const widthPercent = definition[1]/crop.w*100;
  const heightPercent = definition[2]/height*100;
  const x = crop.x/(definition[1]-crop.w)*100;
  const y = top/(definition[2]-height)*100;
  element.style.backgroundImage = 'url("./'+crop.file+'")';
  element.style.backgroundSize = widthPercent+"% "+heightPercent+"%";
  element.style.backgroundPosition = x+"% "+(Number.isFinite(y) ? y : 0)+"%";
  return sheet;
}

const modes = {
  overall: {crop:"hallRender",description:"灰瓦曲顶、木构抬梁与右侧阶梯砖墙",file:"GH001-v2-overall.ifc",pins:{wood:[.52,.44],wall:[.84,.695]}},
  cut: {crop:"hallCut",description:"局部揭瓦，查看檩、椽、梁架及柱头搭接",file:"GH001-v2-cutaway.ifc",pins:{wood:[.63,.505],wall:[.805,.745]}},
  cloud: {crop:"hallCloud",description:"青蓝瓦面与琥珀木构，同视角查看几何轮廓",file:"GH001-v2-cloud.ply",pins:{wood:[.60,.48],wall:[.83,.74]}},
  thermal: {crop:"wallHeat",description:"右侧外墙模拟红外伪彩与异常区域定位",pins:{wall:[.77,.63]}},
};
const findings = {
  wood: {title:"S-01 木梁表面伤痕",element:"B-01 · 大梁",zoom:[.43,.43],tabs:[
    ["beamVisual","木梁外观","参考图中的模拟伤痕位于梁端外侧，靠近柱头。"],
    ["beamRaw","配准前","琥珀和青蓝代表两组演示点云。柱边与梁底可见偏移。"],
    ["beamCloud","配准后","按梁柱共同边缘对齐，复核伤痕坐标。"],
    ["beamSection","切片","用剖切平面定位梁侧表面异常，复核其和柱头的相对位置。"],
    ["beamWire","构件线框","通过线框检查梁柱交接与伤痕落位。"],
    ["beamBim","BIM 标记","将 S-01 和范围标记关联到 B-01 大梁，供下次复查。"],
  ]},
  wall: {title:"IR-02 外墙红外异常",element:"W-02 · 右侧阶梯砖墙",zoom:[.75,.64],tabs:[
    ["wallVisual","可见光","观察右侧阶梯外墙的砖缝、墙脚与柱础，用于与热像对照。"],
    ["wallHeat","红外伪彩","砖墙下段的橙黄色区域为模拟相对热斑。复查宜记录拍摄距离、光照与环境条件。"],
    ["wallBim","BIM 落位","以柱础、墙脚与砖缝为参照，将异常轮廓挂接到 W-02。"],
  ]},
};
const pinByRecord = {wood:$("#pin"),wall:$("#wallPin")};
const home = [0,2.99,.19];
const view={mode:"overall",display:"reference",yaw:.64,pitch:.34,zoom:1,focus:home,record:null};
const pointers=new Map();
let scheduled=false;
let renderer;
let rendererError=false;

function schedule() {
  if (scheduled) return;
  scheduled=true;
  requestAnimationFrame(()=>{scheduled=false; draw();});
}
function camera(w,h) {
  const sx=Math.sin(view.yaw),cx=Math.cos(view.yaw),sp=Math.sin(view.pitch),cp=Math.cos(view.pitch);
  const scale=Math.min(w/13.5,h/9.15)*view.zoom;
  const matrix=new Float32Array([cx,-sp*sx,cp*sx,0,cp,sp,-sx,-sp*cx,cp*cx]);
  return {
    matrix,scale,
    project(point) {
      const [x,y,z]=point.map((value,i)=>value-view.focus[i]);
      const depth=matrix[2]*x+matrix[5]*y+matrix[8]*z;
      const perspect=1-depth/26;
      return [
        w/2+(matrix[0]*x+matrix[6]*z)*scale/perspect,
        h/2-(matrix[1]*x+matrix[4]*y+matrix[7]*z)*scale/perspect,
      ];
    }
  };
}
function pinAt(key,position,w,h) {
  const el=pinByRecord[key];
  el.hidden=!position || position[0]<12 || position[0]>w-39 || position[1]<15 || position[1]>h-22;
  if (!el.hidden) {
    el.style.left=position[0]+"px";
    el.style.top=position[1]+"px";
  }
}
function draw() {
  const active=view.display==="reference" ? photo : canvas;
  const w=active.clientWidth,h=active.clientHeight;
  if (!w || !h) return;
  const dpr=Math.min(window.devicePixelRatio||1,1.8);
  const dw=Math.round(w*dpr),dh=Math.round(h*dpr);
  if (active.width!==dw || active.height!==dh) {
    active.width=dw;
    active.height=dh;
  }
  if (view.display==="reference") {
    const ctx=referenceContext;
    ctx.setTransform(dpr,0,0,dpr,0,0);
    ctx.clearRect(0,0,w,h);
    const mode=modes[view.mode];
    const crop=cropBox(mode.crop);
    const image=fetchImage(crop.file);
    if (!image.complete || !image.naturalWidth) {
      pinAt("wood",null,w,h); pinAt("wall",null,w,h);
      if (image.complete) {
        ctx.font="15px sans-serif";
        ctx.fillStyle=view.mode==="cloud"||view.mode==="thermal" ? "#eee6da" : "#3a2a22";
        ctx.fillText("参考图加载失败，请切换交互模型",17,37);
      }
      return;
    }
    const size=Math.min(w/crop.w,h/crop.h);
    const left=(w-crop.w*size)/2, top=(h-crop.h*size)/2;
    ctx.drawImage(image,crop.x,crop.y,crop.w,crop.h,left,top,crop.w*size,crop.h*size);
    for (const key of Object.keys(pinByRecord)) {
      const point=mode.pins[key];
      pinAt(key,point && [left+point[0]*crop.w*size,top+point[1]*crop.h*size],w,h);
    }
    return;
  }
  const cam=camera(w,h);
  const item=renderer || initializeRenderer();
  if (!item) return;
  item.draw(cam,w,h,dpr);
  const front=Math.cos(view.yaw)>.09;
  const right=Math.sin(view.yaw)>.08;
  pinAt("wood",view.mode!=="thermal" && front && view.record!=="wall" ? cam.project(scene.anchors.wood) : null,w,h);
  pinAt("wall",right && view.record!=="wood" ? cam.project(scene.anchors.wall) : null,w,h);
}

function initializeRenderer() {
  if (rendererError) return null;
  try {
    renderer=createRenderer(canvas,scene);
    return renderer;
  } catch (error) {
    rendererError=true;
    console.warn(error);
    const button=$('[data-display="orbit"]');
    button.disabled=true;
    setDisplay("reference");
    $("#view-hint").textContent="此设备可查看 PPT 对照";
    return null;
  }
}

function createRenderer(target,data) {
  const gl=target.getContext("webgl",{alpha:false,antialias:true});
  if (!gl) throw new Error("WebGL unavailable");
  const vertex=`
    attribute vec3 aPosition;
    attribute vec3 aColor;
    attribute vec3 aNormal;
    attribute float aMaterial;
    uniform mat3 uCamera;
    uniform vec3 uFocus;
    uniform vec2 uScale;
    uniform float uPoint;
    varying vec3 vWorld;
    varying vec3 vColor;
    varying vec3 vNormal;
    varying float vMaterial;
    void main(){
      vec3 p=uCamera*(aPosition-uFocus);
      float distance=1.0-p.z/26.0;
      gl_Position=vec4(p.xy*uScale,-p.z/15.0,distance);
      gl_PointSize=uPoint;
      vWorld=aPosition;
      vColor=aColor;
      vNormal=aNormal;
      vMaterial=aMaterial;
    }`;
  const fragment=`
    precision mediump float;
    uniform int uMode;
    uniform int uPrimitive;
    varying vec3 vWorld;
    varying vec3 vColor;
    varying vec3 vNormal;
    varying float vMaterial;
    float random(vec3 p){return fract(sin(dot(p,vec3(17.37,41.73,13.17)))*1167.53);}
    vec3 thermal(float n){
      vec3 low=mix(vec3(.11,.035,.27),vec3(.50,.038,.57),smoothstep(.05,.46,n));
      vec3 high=mix(vec3(.68,.06,.50),vec3(1.0,.54,.085),smoothstep(.45,.79,n));
      return mix(mix(low,high,smoothstep(.38,.66,n)),
                 vec3(1.,.85,.32),smoothstep(.77,1.,n));
    }
    void main(){
      if(uPrimitive==1){
        if(length(gl_PointCoord-.5)>.53) discard;
        gl_FragColor=vec4(vColor,.90);
        return;
      }
      vec3 n=normalize(vNormal);
      float key=.56+.44*max(0.,dot(n,normalize(vec3(-.38,.85,.58))));
      vec3 light=vColor*key;
      float grain=random(floor(vWorld*88.))-.5;
      if(vMaterial==1. || vMaterial==2.){
        vec2 p=vMaterial==1.?vWorld.xz:vec2(vWorld.y+vWorld.z*.17,vWorld.z+vWorld.y*.04);
        float z=sin(p.x*146.+sin(p.y*6.)*1.6+sin(p.x*48.)*.6);
        light*=1.+z*.093+grain*.09;
      }
      if(vMaterial==3. || vMaterial==4.){
        float coord=abs(n.x)>.55?vWorld.z:vWorld.x;
        float row=floor(vWorld.y*11.);
        vec2 uv=fract(vec2(coord*3.5+mod(row,2.)*.5,vWorld.y*11.));
        float grout=1.-step(.033,min(uv.x,uv.y));
        light*=.94+random(vec3(floor(coord*3.5+mod(row,2.)*.5),row,2.))*.17+grain*.10;
        if(vMaterial==4. || abs(n.y)<.65) light=mix(light,light*.63,grout*.66);
      }
      if(vMaterial==5.) light*=1.+grain*.09;
      if(vMaterial==6.) light=uMode==1?vec3(.98,.56,.19):vec3(.15,.057,.025);
      if(uMode==1 && vMaterial!=6.){
        vec3 tone=vMaterial==1. || vMaterial==2.?vec3(.31,.17,.08):vec3(.065,.22,.28);
        light=mix(light,tone,.63);
      }
      if(uMode==3){
        float hot=.15+.19*key+.07*grain;
        if(vMaterial==4. && vWorld.x>4.45){
          vec2 p=vec2((vWorld.z-.10)/.86,(vWorld.y-.77-(vWorld.z-.10)*.14)/.215);
          hot+=.64*exp(-dot(p,p)*.84);
        }
        if(vMaterial==1.) hot+=.29;
        light=thermal(hot)*(.78+.22*key);
        if(vMaterial==7.) light=vec3(1.,.53,.18);
      }
      if(uPrimitive==2){
        light=vMaterial==7.?vec3(1.,.54,.16):(vMaterial<3.?vec3(.92,.57,.26):vec3(.35,.73,.77));
      }
      gl_FragColor=vec4(light,uPrimitive==2?.60:1.);
    }`;
  function shader(type,source) {
    const object=gl.createShader(type);
    gl.shaderSource(object,source);
    gl.compileShader(object);
    if (!gl.getShaderParameter(object,gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(object));
    return object;
  }
  const program=gl.createProgram();
  gl.attachShader(program,shader(gl.VERTEX_SHADER,vertex));
  gl.attachShader(program,shader(gl.FRAGMENT_SHADER,fragment));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const attrs=["aPosition","aColor","aNormal","aMaterial"].map(name=>gl.getAttribLocation(program,name));
  const u=Object.fromEntries(["Camera","Focus","Scale","Point","Mode","Primitive"].map(name=>[name,gl.getUniformLocation(program,"u"+name)]));
  const [position,color,normal,material]=attrs;
  const categories={column:1,beam:2,wood:2,"joinery-detail":2,base:3,wall:4,roof:5,tile:5};
  const normalOf=(a,b,c)=>{
    const [x,y,z]=b.map((n,i)=>n-a[i]),[q,r,s]=c.map((n,i)=>n-a[i]);
    const v=[y*s-z*r,z*q-x*s,x*r-y*q];
    const magnitude=Math.hypot(...v);
    return magnitude ? v.map(n=>n/magnitude) : [0,1,0];
  };
  const buffer=(values)=>{
    const handle=gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER,handle);
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(values),gl.STATIC_DRAW);
    return {handle,count:values.length/10};
  };
  function modelBuffers(cut){
    const mesh=[],edges=[];
    for (const [vertices,faces,hex,category,removed] of data.parts) {
      if(cut && removed) continue;
      const rgb=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255);
      const type=categories[category];
      for(const face of faces) {
        const loop=face.map(i=>vertices[i]);
        for(let i=1;i<loop.length-1;i++) {
          const tri=[loop[0],loop[i],loop[i+1]];
          // Pick the outward normal by facing away from the part centroid.
          let n=normalOf(...tri);
          if(n.reduce((sum,k,j)=>sum+k*(tri[0][j]*vertices.length-vertices.reduce((a,v)=>a+v[j],0)),0)<0) n=n.map(k=>-k);
          for(const xyz of tri) mesh.push(...xyz,...rgb,...n,type);
        }
        if(cut && ["beam","column","roof"].includes(category)) {
          for(let i=0;i<loop.length;i++) {
            for(const xyz of [loop[i],loop[(i+1)%loop.length]]) edges.push(...xyz,1,1,1,0,1,0,type);
          }
        }
      }
    }
    for(let i=1;i<data.scar.length-1;i++){
      for(const xyz of [data.scar[0],data.scar[i],data.scar[i+1]]) mesh.push(...xyz,.6,.3,.1,0,0,1,6);
    }
    return {mesh:buffer(mesh),edges:buffer(edges)};
  }
  const thermalOutline=[];
  for(let i=0;i<data.thermal.length;i++) {
    for(const xyz of [data.thermal[i],data.thermal[(i+1)%data.thermal.length]]) thermalOutline.push(...xyz,1,.5,.09,1,0,0,7);
  }
  const edgeBuffer=buffer(thermalOutline);
  const overall=modelBuffers(false), cutaway=modelBuffers(true);
  const packed=Uint8Array.from(atob(data.cloud),(char)=>char.charCodeAt(0));
  const bytes=new DataView(packed.buffer);
  const cloudValues=new Float32Array(packed.length/9*10);
  for(let i=0,k=0;i<packed.length;i+=9,k+=10){
    cloudValues.set([bytes.getInt16(i,true)/1000,bytes.getInt16(i+2,true)/1000,bytes.getInt16(i+4,true)/1000,
      packed[i+6]/255,packed[i+7]/255,packed[i+8]/255,0,1,0,0],k);
  }
  const points=buffer(cloudValues);
  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
  function render(item,type,kind) {
    if(!item.count) return;
    gl.bindBuffer(gl.ARRAY_BUFFER,item.handle);
    for(const [location,size,offset] of [[position,3,0],[color,3,12],[normal,3,24],[material,1,36]]) {
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location,size,gl.FLOAT,false,40,offset);
    }
    gl.uniform1i(u.Primitive,kind);
    gl.drawArrays(type,0,item.count);
  }
  return {draw(cam,w,h,dpr) {
    const mode={overall:0,cut:1,cloud:2,thermal:3}[view.mode];
    const bg=[[.85,.77,.64],[.038,.071,.10],[.027,.056,.083],[.09,.036,.143]][mode];
    gl.viewport(0,0,target.width,target.height);
    gl.clearColor(...bg,1);
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.uniformMatrix3fv(u.Camera,false,cam.matrix);
    gl.uniform3fv(u.Focus,view.focus);
    gl.uniform2f(u.Scale,2*cam.scale/w,2*cam.scale/h);
    gl.uniform1f(u.Point,Math.max(1.0,(w<490?.99:1.09)*dpr*Math.min(1.6,Math.sqrt(view.zoom))));
    gl.uniform1i(u.Mode,mode);
    if(mode===2){render(points,gl.POINTS,1);return;}
    const mesh=mode===1?cutaway:overall;
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(1,1);
    render(mesh.mesh,gl.TRIANGLES,0);
    gl.disable(gl.POLYGON_OFFSET_FILL);
    if(mode===1) render(mesh.edges,gl.LINES,2);
    if(mode===3) render(edgeBuffer,gl.LINES,2);
  }};
}

function resetCamera() {
  Object.assign(view,{yaw:view.mode==="thermal"?1.17:.66,pitch:view.mode==="thermal"?.11:.37,
    zoom:view.mode==="thermal"?2.85:.93,focus:view.mode==="thermal"?[4.1,1.6,.20]:home,record:null});
  schedule();
}
function setDisplay(display) {
  view.display=display;
  canvas.hidden=display!=="orbit";
  photo.hidden=display!=="reference";
  $(".controls").hidden=display!=="orbit";
  stage.classList.toggle("is-orbit",display==="orbit");
  for(const button of $$("[data-display]")) button.setAttribute("aria-pressed",String(button.dataset.display===display));
  $("#modeProjection").textContent=display==="orbit"?"可旋转的三维模型":"PPT 同图对照";
  $("#view-hint").textContent=display==="orbit"?"拖动旋转 · 双指缩放":"点击标记查看局部";
  schedule();
}
function setMode(mode) {
  view.mode=mode;
  const details=modes[mode];
  for(const option of Object.keys(modes)) stage.classList.toggle(option,mode===option);
  for(const button of $$("[data-mode]")) button.setAttribute("aria-pressed",String(button.dataset.mode===mode));
  $("#view-desc").textContent=details.description;
  const link=$("#downloadModel");
  link.hidden=!details.file;
  if(details.file) {
    link.href="./"+details.file;
    link.textContent=mode==="cloud"?"下载 PLY":"下载 IFC";
  }
  resetCamera();
}
for(const button of $$("[data-display]")) button.onclick=()=>setDisplay(button.dataset.display);
for(const button of $$("[data-mode]")) button.onclick=()=>setMode(button.dataset.mode);
const zoom=(factor)=>{view.zoom=Math.max(.5,Math.min(6.5,view.zoom*factor));schedule();};
const pitch=(value)=>{view.pitch=Math.min(1.10,Math.max(-.29,value));};
canvas.addEventListener("pointerdown",event=>{
  pointers.set(event.pointerId,[event.clientX,event.clientY]);
  canvas.setPointerCapture(event.pointerId);
});
canvas.addEventListener("pointermove",event=>{
  const last=pointers.get(event.pointerId);
  if(!last)return;
  const current=[event.clientX,event.clientY];
  if(pointers.size===2){
    const other=[...pointers.entries()].find(([id])=>id!==event.pointerId)[1];
    const distance=(v)=>Math.hypot(v[0]-other[0],v[1]-other[1]);
    if(distance(last)>3) zoom(distance(current)/distance(last));
  } else {
    view.yaw-=(current[0]-last[0])*.008;
    pitch(view.pitch+(current[1]-last[1])*.006);
  }
  pointers.set(event.pointerId,current);
  schedule();
});
for(const event of ["pointerup","pointercancel","lostpointercapture"]) {
  canvas.addEventListener(event,input=>pointers.delete(input.pointerId));
}
canvas.addEventListener("wheel",event=>{
  if(document.activeElement!==canvas && !event.ctrlKey && !event.metaKey) return;
  event.preventDefault();
  zoom(Math.exp(-event.deltaY*.001));
},{passive:false});
canvas.addEventListener("keydown",event=>{
  const actions={ArrowLeft:()=>view.yaw+=.12,ArrowRight:()=>view.yaw-=.12,ArrowUp:()=>pitch(view.pitch+.10),
    ArrowDown:()=>pitch(view.pitch-.10),Home:resetCamera,"+":()=>zoom(1.15),"-":()=>zoom(1/1.15)};
  if(actions[event.key]){
    event.preventDefault();
    actions[event.key]();
    schedule();
  }
});
$("#zoomIn").onclick=()=>zoom(1.2);
$("#zoomOut").onclick=()=>zoom(1/1.2);
$("#reset").onclick=resetCamera;

const detail=$("#detail"), detailPhoto=$("#largePhoto"), magnify=$("#magnify");
function setMagnify(enabled) {
  detailPhoto.parentElement.classList.toggle("is-zoom",enabled);
  magnify.setAttribute("aria-pressed",String(enabled));
  magnify.textContent=enabled?"还原图片":"再放大";
}
function openFinding(key,tabIndex) {
  const finding=findings[key];
  $("#detail-title").textContent=finding.title;
  $("#detail-element").textContent=finding.element;
  const tabs=finding.tabs.map(([crop,label,description],index)=>{
    const tab=document.createElement("button");
    tab.type="button";
    tab.textContent=label;
    tab.onclick=()=>{
      for(const item of tabs) item.setAttribute("aria-pressed",String(item===tab));
      showCrop(detailPhoto,crop);
      detailPhoto.setAttribute("aria-label",finding.title+" · "+label);
      $("#detail-caption").textContent=description;
      setMagnify(false);
    };
    return tab;
  });
  $("#detail-tabs").replaceChildren(...tabs);
  detailPhoto.style.setProperty("--zoom-x",finding.zoom[0]*100+"%");
  detailPhoto.style.setProperty("--zoom-y",finding.zoom[1]*100+"%");
  tabs[tabIndex].onclick();
  detail.showModal();
}
for(const key of Object.keys(pinByRecord)) {
  pinByRecord[key].onclick=()=>openFinding(key,key==="wall"?1:view.mode==="cloud"?2:view.mode==="cut"?5:0);
}
for(const button of $$("[data-open]")) {
  button.onclick=()=>openFinding(button.dataset.open,button.dataset.open==="wall"?1:0);
}
for(const button of $$("[data-locate]")) {
  button.onclick=()=>{
    const key=button.dataset.locate;
    setMode(key==="wood"?"cut":"thermal");
    setDisplay("orbit");
    const anchor=scene.anchors[key];
    const camera=(key==="wood"?{yaw:.45,pitch:.12,zoom:4.1,focus:[anchor[0]-.12,anchor[1]-.08,anchor[2]]}
      :{yaw:1.17,pitch:.12,zoom:3.45,focus:[anchor[0]-.16,anchor[1]+.31,anchor[2]]});
    Object.assign(view,camera,{record:key});
    stage.scrollIntoView({block:"nearest"});
    schedule();
  };
}
magnify.onclick=()=>setMagnify(magnify.getAttribute("aria-pressed")!=="true");
for(const crop of $$("[data-crop]")) showCrop(crop,crop.dataset.crop,true);

const sharing=$("#sharing");
const shareButton=$("#share");
shareButton.hidden=location.protocol==="file:";
shareButton.onclick=()=>{
  $("#copyStatus").textContent="";
  $("#shareLink").textContent="https://woshichengzhang.github.io/gujian-huiyan-archive/";
  $("#qrImage").hidden=false;
  $("#qrImage").src="./gujian-public-qr.png";
  sharing.showModal();
};
$("#copyLink").onclick=async()=>{
  try{
    await navigator.clipboard.writeText($("#shareLink").textContent);
    $("#copyStatus").textContent="访问链接已复制";
  }catch{
    $("#copyStatus").textContent="请长按上方链接复制";
  }
};
for(const button of $$("[data-close]")) button.onclick=()=>button.closest("dialog").close();
for(const dialog of [detail,sharing]) dialog.addEventListener("click",event=>{if(event.target===dialog)dialog.close();});
new ResizeObserver(schedule).observe(stage);
setMode("overall");
setDisplay("reference");

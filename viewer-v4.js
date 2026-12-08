"use strict";

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
const scene = window.HallScene;
const stage = $("#stage");
const photo = $("#reference");
const canvas = $("#model");
const referenceContext = photo.getContext("2d");
const assetSheets = {
  woodPhotoreal: ["S01-angled-exterior.png",1448,1086,1,1,0],
  hallExterior: ["hall-exterior-photoreal.png",1448,1086,1,1,0],
  bimPreview: ["bim-preview.png",680,480,1,1,0],
  building: ["building-reference.png",1448,1086,2,2,3],
  beamRaw: ["beamRaw-S01.png",608,456,1,1,0],
  beamCloud: ["beamCloud-S01.png",608,456,1,1,0],
  beamSection: ["beamSection-S01.png",608,456,1,1,0],
  beamWire: ["beamWire-S01.png",608,456,1,1,0],
  beamBim: ["beamBim-S01.png",608,456,1,1,0],
  wall: ["thermal-reference.png",2172,724,3,1,0],
};
const crops = {
  hallRender:["hallExterior",0], hallCut:["building",2], hallCloud:["building",1], hallBim:["bimPreview",0],
  beamVisual:["woodPhotoreal",0], beamRaw:["beamRaw",0], beamCloud:["beamCloud",0],
  beamSection:["beamSection",0], beamWire:["beamWire",0], beamBim:["beamBim",0],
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
function showCrop(element,key,ratio=null) {
  const crop = cropBox(key);
  const sheet = fetchImage(crop.file);
  const definition = assetSheets[crops[key][0]];
  const targetRatio=ratio===true?2.55:ratio;
  const height=targetRatio?Math.min(crop.h,crop.w/targetRatio):crop.h;
  const top = crop.y + (crop.h-height)*({wall:.64,woodPhotoreal:.54}[crops[key][0]] ?? .35);
  const widthPercent = definition[1]/crop.w*100;
  const heightPercent = definition[2]/height*100;
  const x = crop.x/(definition[1]-crop.w)*100;
  const y = top/(definition[2]-height)*100;
  element.style.backgroundImage = 'url("./'+crop.file+'")';
  element.style.backgroundSize = widthPercent+"% "+heightPercent+"%";
  element.style.backgroundPosition = (Number.isFinite(x) ? x : 0)+"% "+(Number.isFinite(y) ? y : 0)+"%";
  return sheet;
}

const modes = {
  overall: {crop:"hallRender",description:"灰瓦曲顶、木构抬梁与右侧阶梯砖墙",file:"GH001-v3-overall.ifc",pins:{wood:[.63,.411],wall:[.853,.655]}},
  cut: {crop:"hallCut",description:"右侧揭瓦并剖去上部砖墙，露出檩、椽与抬梁",file:"GH001-v3-cutaway.ifc"},
  cloud: {crop:"hallCloud",description:"彩色点云｜按模型表面模拟多视角采样",file:"GH001-v3-cloud.ply"},
  bim: {crop:"hallBim",description:"BIM 构件｜查看梁柱与屋架的构造关系",file:"GH001-v3-cutaway.ifc"},
  thermal: {crop:"wallHeat",pins:{wall:[.75,.65]},description:"W-02 右墙｜模拟相对热响应与异常边界",file:"GH001-v3-thermal-wall.glb"},
};
const findings = {
  wood: {title:"S-01 木梁表面伤痕",element:"B-01 · 大梁",zoom:[.57,.53],tabs:[
    ["beamVisual","木梁外观","依据 BIM 构件生成的外观示意。S-01 位于 B-01 大梁外侧，靠近柱头。"],
    ["beamRaw","配准前","同一局部的两组模拟点云采用青蓝与琥珀区分。柱边和梁底显示预设偏移。"],
    ["beamCloud","配准后","配准后在同一镜头下复核梁下缘、柱边及 S-01 标记。"],
    ["beamSection","切片","剖切面垂直于梁轴，穿过模拟伤痕位置。金线标出梁的截面轮廓。"],
    ["beamWire","构件线框","局部线框显示 B-01 大梁、柱头与伤痕的相对位置。"],
    ["beamBim","BIM 标记","将 S-01 和范围标记关联到 B-01 大梁，供下次复查。"],
  ]},
  wall: {title:"IR-02 外墙红外异常",element:"W-02 · 右侧阶梯砖墙",zoom:[.75,.64],tabs:[
    ["wallVisual","可见光","观察右侧阶梯外墙的砖缝、墙脚与柱础，用于与热像对照。"],
    ["wallHeat","红外伪彩","W-02 墙面上的橙黄色区域为模拟相对热响应。与 BIM 落位使用同一视角。"],
    ["wallBim","BIM 落位","切换到 W-02 的材质视图后，异常轮廓仍锚定在同一墙面坐标。"],
  ]},
};
const pinByRecord = {wood:$("#pin"),wall:$("#wallPin")};
const home = [0,3.08,.23];
const view={mode:"overall",display:"reference",yaw:.64,pitch:.34,zoom:1,focus:home,record:null,showHeat:true};
const pointers=new Map();
let scheduled=false;
let renderer;
let rendererError=false;
const modelSurface=()=>view.display==="orbit" && !rendererError;

function schedule() {
  if (scheduled) return;
  scheduled=true;
  requestAnimationFrame(()=>{scheduled=false; draw();});
}
function camera(w,h,state=view) {
  const sx=Math.sin(state.yaw),cx=Math.cos(state.yaw),sp=Math.sin(state.pitch),cp=Math.cos(state.pitch);
  const scale=Math.min(w/13.5,h/9.15)*state.zoom;
  const matrix=new Float32Array([cx,-sp*sx,cp*sx,0,cp,sp,-sx,-sp*cx,cp*cx]);
  if (state.roll) {
    const r=Math.sin(state.roll),q=Math.cos(state.roll);
    for(let i=0;i<9;i+=3){
      const x=matrix[i],y=matrix[i+1];
      matrix[i]=q*x-r*y;
      matrix[i+1]=r*x+q*y;
    }
  }
  return {
    matrix,scale,
    project(point) {
      const [x,y,z]=point.map((value,i)=>value-state.focus[i]);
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
  const active=modelSurface() ? canvas : photo;
  const w=active.clientWidth,h=active.clientHeight;
  if (!w || !h) return;
  const dpr=Math.min(window.devicePixelRatio||1,1.8);
  const dw=Math.round(w*dpr),dh=Math.round(h*dpr);
  if (active.width!==dw || active.height!==dh) {
    active.width=dw;
    active.height=dh;
  }
  if (active===photo) {
    const ctx=referenceContext;
    ctx.setTransform(dpr,0,0,dpr,0,0);
    ctx.clearRect(0,0,w,h);
    const mode=modes[view.mode];
    if (!mode.crop) {
      pinAt("wood",null,w,h); pinAt("wall",null,w,h);
      ctx.font="15px sans-serif";
      ctx.fillStyle="#fff4de";
      ctx.fillText("此设备无法运行三维视图，可从下方查看病害对照图。",16,34);
      return;
    }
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
      const point=mode.pins?.[key];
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
    $("#view-hint").textContent="此设备可查看渲染效果";
    return null;
  }
}

let cloudCache;
function readModelCloud(data) {
  if (!cloudCache) {
    const raw=Uint8Array.from(atob(data.cloud),(c)=>c.charCodeAt(0));
    cloudCache={raw,bytes:new DataView(raw.buffer)};
  }
  return cloudCache;
}

function createRenderer(target,data,local=false) {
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
    uniform mediump int uPrimitive;
    varying vec3 vWorld;
    varying vec3 vColor;
    varying vec3 vNormal;
    varying float vMaterial;
    void main(){
      vec3 p=uCamera*(aPosition-uFocus);
      float distance=1.0-p.z/26.0;
      gl_Position=vec4(p.xy*uScale,-p.z/15.0,distance);
      if(uPrimitive==1) gl_Position.z-=.00145*distance;
      gl_PointSize=uPoint;
      vWorld=aPosition;
      vColor=aColor;
      vNormal=aNormal;
      vMaterial=aMaterial;
    }`;
  const fragment=`
    precision mediump float;
    uniform int uMode;
    uniform mediump int uPrimitive;
    uniform vec4 uHeat;
    uniform vec2 uSpread;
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
        gl_FragColor=vec4(pow(max(vColor,vec3(.0)),vec3(.72))*.98,.96);
        return;
      }
      if(uPrimitive==3){
        gl_FragColor=vec4(.94,.64,.25,.18);
        return;
      }
      vec3 n=normalize(vNormal);
      float key=.46+.53*max(0.,dot(n,normalize(vec3(-.32,.88,.64))));
      vec3 light=vColor*key;
      float grain=random(floor(vWorld*88.))-.5;
      float masonryLine=0.;
      if(vMaterial==1. || vMaterial==2.){
        vec2 p=vMaterial==1.?vWorld.xz:vec2(vWorld.y+vWorld.z*.17,vWorld.z+vWorld.y*.04);
        float z=sin(p.x*146.+sin(p.y*6.)*1.6+sin(p.x*48.)*.6);
        float fibers=sin(p.x*231.+sin(p.y*3.5)*2.2)*.030;
        light*=1.+z*.087+grain*.10+fibers;
      }
      if(vMaterial==3. || vMaterial==4.){
        float coord=abs(n.x)>.55?vWorld.z:vWorld.x;
        float row=floor(vWorld.y*11.4);
        vec2 uv=fract(vec2(coord*3.9+mod(row,2.)*.5,vWorld.y*11.4));
        float grout=1.-step(.069,min(uv.x,uv.y));
        masonryLine=grout;
        light*=.94+random(vec3(floor(coord*3.9+mod(row,2.)*.5),row,2.))*.17+grain*.10;
        if(vMaterial==4. || abs(n.y)<.65) light=mix(light,light*.63,grout*.66);
      }
      if(vMaterial==5.){
        float course=fract(abs(vWorld.z)/.36);
        light*=1.+grain*.10-.15*smoothstep(.88,1.,course);
      }
      if(vMaterial==6.) light=uMode==1?vec3(.98,.56,.19):vec3(.15,.057,.025);
      if(uMode==1 && vMaterial!=6.){
        vec3 tone=vMaterial==1. || vMaterial==2.?vec3(.53,.35,.21):vec3(.55,.53,.47);
        light=mix(light,tone,.10);
      }
      if(uMode==3){
        float hot=.225+.20*key+.085*grain;
        if(vMaterial==4. && vWorld.x>uHeat.x-.015 && n.x>.7){
          float dz=vWorld.z-uHeat.z;
          vec2 p=vec2(dz/uSpread.y,(vWorld.y-uHeat.y-dz*uHeat.w)/uSpread.x);
          hot+=.67*exp(-dot(p,p)*.84);
        }
        if(vMaterial==1.) hot+=.29;
        light=thermal(hot)*(.81+.19*key)*(1.0-.30*masonryLine);
        if(vMaterial==7.) light=vec3(1.,.53,.18);
      }
      if(uMode==4){
        vec3 material=vMaterial==1. || vMaterial==2.?vec3(.66,.73,.68):vec3(.79,.82,.76);
        light=material*(.63+.38*key);
        if(vMaterial==6.) light=vec3(.70,.40,.17);
      }
      if(uPrimitive==2){
        light=uMode==4?vec3(.255,.355,.312):(vMaterial==7.?vec3(1.,.66,.24):vec3(.85,.66,.38));
      }
      gl_FragColor=vec4(light,uPrimitive==2?.87:1.);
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
  const u=Object.fromEntries(["Camera","Focus","Scale","Point","Mode","Primitive","Heat","Spread"].map(name=>[name,gl.getUniformLocation(program,"u"+name)]));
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
  const selectedLines=[];
  // Detail and whole-building views read the same scene; the detail viewport streams a small neighborhood.
  const detailParts=local?data.parts.filter(([vertices])=>
    Math.max(...vertices.map(v=>v[0]))>1.1 &&
    Math.max(...vertices.map(v=>v[2]))>-1.4 &&
    Math.min(...vertices.map(v=>v[1]))<4.98):data.parts;
  function modelBuffers(cut){
    const mesh=[],edges=[];
    for (const [vertices,faces,hex,category,removed,id] of detailParts) {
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
        if(local && cut && (id==="B-01" || id==="C-10")){
          for(let i=0;i<loop.length;i++){
            for(const xyz of [loop[i],loop[(i+1)%loop.length]]) selectedLines.push(...xyz,1,.6,.16,1,0,0,7);
          }
        }
        if(cut && category==="beam" && vertices[0][0]>2.03 && vertices[0][1]>4.25) {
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
  const cutBoundary=buffer(data.cutLines.flatMap(segment=>segment.flatMap(xyz=>[...xyz,1,.5,.09,1,0,0,7])));
  const overall=modelBuffers(false), cutaway=modelBuffers(true);
  const packed=readModelCloud(data);
  const {bytes,raw}=packed;
  const cloudValues=local?[]:new Float32Array(raw.length/9*10);
  const offsetPoints=[];
  const z0=data.anchors.wood[2];
  const x0=data.anchors.wood[0];
  for(let i=0,k=0;i<raw.length;i+=9,k+=10){
    const x=bytes.getInt16(i,true)/1000,y=bytes.getInt16(i+2,true)/1000,z=bytes.getInt16(i+4,true)/1000;
    if(local && (x<x0-1.6 || x>x0+1.17 || y<2.48 || y>4.65 || z<z0-.92 || z>z0+.32)) continue;
    const rgb=[raw[i+6]/255,raw[i+7]/255,raw[i+8]/255];
    if(local){
      const tint=rgb[0]>rgb[2]*1.65?[.91,.55,.24]:[.34,.69,.75];
      const colored=rgb.map((v,j)=>.30*v+.70*tint[j]);
      cloudValues.push(x,y,z,...colored,0,1,0,0);
      // Show two synthetic registration passes through the same small patch.
      if(k%20===0) offsetPoints.push(x,y,z,.26,.66,.75,0,1,0,0);
      else offsetPoints.push(x+.075,y+.035,z+.041,.91,.54,.21,0,1,0,0);
    } else cloudValues.set([x,y,z,...rgb,0,1,0,0],k);
  }
  if(local){
    let randomSeed=52;
    const random=()=>{randomSeed=(Math.imul(1664525,randomSeed)+1013904223)>>>0; return randomSeed/4294967296;};
    const addSample=(x,y,z,color)=>{
      cloudValues.push(x,y,z,...color,0,1,0,0);
      const good=random()<.5;
      const rgb=good?[.28,.68,.75]:[.94,.52,.18];
      const d=good?0:1;
      offsetPoints.push(x+d*.075,y+d*.035,z+d*.041,...rgb,0,1,0,0);
    };
    const containsScarPoint=(x,y)=>{
      let inside=false;
      for(let i=0,j=data.scar.length-1;i<data.scar.length;j=i++){
        const a=data.scar[i],b=data.scar[j];
        if((a[1]>y)!==(b[1]>y) && x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0]) inside=!inside;
      }
      return inside;
    };
    for (const [vertices,faces,,, ,id] of detailParts) {
      if(id!=="B-01" && id!=="C-10") continue;
      for (const face of faces) {
        for(let j=1;j<face.length-1;j++){
          const a=vertices[face[0]],b=vertices[face[j]],c=vertices[face[j+1]];
          const [lx,ly,lz]=b.map((v,k)=>v-a[k]),[mx,my,mz]=c.map((v,k)=>v-a[k]);
          const area=Math.hypot(ly*mz-lz*my,lz*mx-lx*mz,lx*my-ly*mx)*.5;
          const count=Math.min(5000,Math.round(area*4000));
          for(let n=0;n<count;n++){
            let u=random(),v=random();
            if(u+v>1){u=1-u;v=1-v;}
            const x=a[0]+u*lx+v*mx,y=a[1]+u*ly+v*my,z=a[2]+u*lz+v*mz;
            if(x<x0-1.55 || y<2.58 || z<z0-.91 || (z>z0-.04 && containsScarPoint(x,y))) continue;
            const jitter=.62+.31*random();
            addSample(x,y,z,[.24*jitter,.61*jitter,.69*jitter]);
          }
        }
      }
    }
    for(let i=0;i<data.scar.length;i++){
      const a=data.scar[i],b=data.scar[(i+1)%data.scar.length];
      for(let j=0;j<27;j++){
        const k=j/27;
        addSample(a[0]+(b[0]-a[0])*k,a[1]+(b[1]-a[1])*k,a[2]+.004,[.98,.57,.19]);
      }
    }
  }
  const points=buffer(cloudValues);
  const rawPoints=local?buffer(offsetPoints):null;
  const outlineBuffer=local?buffer(selectedLines):null;
  function makeLineBuffer(vertices,closed){
    const values=[];
    for(let j=0;j<vertices.length-(closed?0:1);j++){
      for(const xyz of [vertices[j],vertices[(j+1)%vertices.length]]) values.push(...xyz,1,.6,.16,1,0,0,7);
    }
    return buffer(values);
  }
  const scarLines=local?makeLineBuffer(data.scar.map(([x,y,z])=>[x,y,z+.008]),true):null;
  const sectionX=data.anchors.wood[0];
  const sectionFace=[[sectionX,2.62,2.34],[sectionX,4.44,2.34],[sectionX,4.44,3.55],[sectionX,2.62,3.55]];
  const sectionPanel=local?buffer([0,1,2,0,2,3].flatMap(j=>[...sectionFace[j],1,.6,.16,1,0,0,7])):null;
  const sectionBorder=local?makeLineBuffer(sectionFace,true):null;
  const beam=data.parts.find(q=>q[5]==="B-01");
  const sectionMark=local?makeLineBuffer(beam[0].filter((_,i)=>[0,3,7,4].includes(i))
    .map(([,y,z])=>[sectionX-.01,y,z]),true):null;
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
  return {draw(cam,w,h,dpr,state=view) {
    const mode={overall:0,cut:1,bim:4,cloud:2,thermal:3}[state.mode];
    const shadeMode=mode===3 && !state.showHeat ? 0 : mode;
    const bg=state.evidence==="beamWire"?[.066,.085,.095]:
      [[.78,.76,.70],[.88,.856,.805],[.035,.058,.069],[.103,.051,.151],[.91,.934,.904]][shadeMode];
    gl.viewport(0,0,target.width,target.height);
    gl.clearColor(...bg,1);
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.uniformMatrix3fv(u.Camera,false,cam.matrix);
    gl.uniform3fv(u.Focus,state.focus);
    gl.uniform2f(u.Scale,2*cam.scale/w,2*cam.scale/h);
    gl.uniform1f(u.Point,Math.max(1.0,(w<490?.99:1.09)*dpr*Math.min(1.6,Math.sqrt(state.zoom))));
    const heat=data.heat;
    gl.uniform4f(u.Heat,heat.x,heat.height,heat.z,heat.tilt);
    gl.uniform2f(u.Spread,heat.heightSpread,heat.zSpread);
    gl.uniform1i(u.Mode,shadeMode);
    if(mode===2){
      // Mesh depth suppresses points on back faces without painting solid faces.
      gl.colorMask(false,false,false,false);
      render(overall.mesh,gl.TRIANGLES,0);
      gl.colorMask(true,true,true,true);
      gl.depthMask(false);
      const rawView=state.evidence==="beamRaw";
      if(rawView) gl.disable(gl.DEPTH_TEST);
      render(rawView?rawPoints:points,gl.POINTS,1);
      if(rawView) gl.enable(gl.DEPTH_TEST);
      if(state.evidence==="beamCloud") render(scarLines,gl.LINES,2);
      gl.depthMask(true);
      return;
    }
    const mesh=mode===1||mode===4?cutaway:overall;
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(1,1);
    if(state.evidence==="beamWire") gl.colorMask(false,false,false,false);
    render(mesh.mesh,gl.TRIANGLES,0);
    gl.colorMask(true,true,true,true);
    gl.disable(gl.POLYGON_OFFSET_FILL);
    if((mode===1 || mode===4) && !local) {
      render(mesh.edges,gl.LINES,2);
      if (mode===1) render(cutBoundary,gl.LINES,2);
    }
    if(local && state.evidence.startsWith("beam")){
      if(state.evidence==="beamWire" || state.evidence==="beamBim") render(outlineBuffer,gl.LINES,2);
      render(scarLines,gl.LINES,2);
      if(state.evidence==="beamSection"){
        gl.depthMask(false);
        render(sectionPanel,gl.TRIANGLES,3);
        render(sectionBorder,gl.LINES,2);
        render(sectionMark,gl.LINES,2);
        gl.depthMask(true);
      }
    }
    if(mode===3 && (state.showHeat || state.evidence==="wallBim")) render(edgeBuffer,gl.LINES,2);
  }};
}

function resetCamera() {
  const presets={
    overall:{yaw:.52,pitch:.17,zoom:.91,focus:home},
    cut:{yaw:.65,pitch:.36,zoom:.93,focus:home},
    bim:{yaw:.7,pitch:.26,zoom:.97,focus:home},
    cloud:{yaw:.55,pitch:.25,zoom:.945,focus:home},
    thermal:{yaw:1.17,pitch:.105,zoom:2.21,focus:[4.32,1.84,1.40]},
  };
  Object.assign(view,presets[view.mode],{record:null});
  schedule();
}
function refreshViewControls() {
  const orbit=view.display==="orbit";
  const gpu=modelSurface();
  canvas.hidden=!gpu;
  canvas.tabIndex=orbit && gpu?0:-1;
  canvas.setAttribute("aria-label",orbit?"使用方向键旋转和加减键缩放的三维模型":modes[view.mode].description);
  photo.hidden=gpu;
  $(".controls").hidden=!gpu;
  stage.classList.toggle("is-orbit",orbit);
  for(const button of $$("[data-display]")) button.setAttribute("aria-pressed",String(button.dataset.display===view.display));
  const compare=$("#thermalCompare");
  compare.hidden=view.mode!=="thermal" || !gpu;
  compare.setAttribute("aria-pressed",String(view.showHeat));
  compare.textContent=view.showHeat?"显示模型原色":"显示红外伪彩";
  $("#thermalLegend").hidden=view.mode!=="thermal" || (gpu && !view.showHeat);
  $("#modeProjection").textContent=gpu?"可旋转 · 放大 · 复位":"固定视角示意";
  $("#view-hint").textContent=gpu?"拖动旋转 · 双指缩放":modes[view.mode].pins?"点击标记查看局部":"切换交互模型查看构件";
}
function setDisplay(display) {
  view.display=rendererError?"reference":display;
  if (display==="reference") resetCamera();
  refreshViewControls();
  schedule();
}
$("#thermalCompare").onclick=()=>{
  view.showHeat=!view.showHeat;
  refreshViewControls();
  schedule();
};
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
    link.textContent={cloud:"下载 PLY",thermal:"下载红外模型 GLB"}[mode] || "下载 IFC";
  }
  refreshViewControls();
  resetCamera();
}
for(const button of $$("[data-display]")) button.onclick=()=>setDisplay(button.dataset.display);
for(const button of $$("[data-mode]")) button.onclick=()=>setMode(button.dataset.mode);
const zoom=(factor)=>{view.zoom=Math.max(.5,Math.min(6.5,view.zoom*factor));schedule();};
const pitch=(value)=>{view.pitch=Math.min(1.10,Math.max(-.29,value));};
canvas.addEventListener("pointerdown",event=>{
  if(view.display!=="orbit") return;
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
  if(view.display!=="orbit") return;
  if(document.activeElement!==canvas && !event.ctrlKey && !event.metaKey) return;
  event.preventDefault();
  zoom(Math.exp(-event.deltaY*.001));
},{passive:false});
canvas.addEventListener("keydown",event=>{
  if(view.display!=="orbit") return;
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
const evidenceCanvas=$("#detailModel"), evidenceTag=$("#evidenceTag");
const evidenceFrame=detailPhoto.parentElement;
const evidenceComparison=$("#evidenceComparison"), comparisonSplit=$("#comparisonSplit");
const comparisonLayers={
  beamRaw:["beamRaw","beamCloud","配准前","配准后"],
  beamCloud:["beamVisual","beamCloud","外观","点云"],
  wallHeat:["wallVisual","wallHeat","可见光","热成像"],
  wallBim:["wallVisual","wallBim","可见光","BIM"],
};
const woodGroups=[
  {name:"外观",layers:["beamVisual"]},
  {name:"点云对照",layers:["beamCloud","beamRaw"]},
  {name:"切片与 BIM",layers:["beamSection","beamWire","beamBim"]},
];
function updateComparisonSplit() {
  evidenceComparison.style.setProperty("--split",comparisonSplit.value+"%");
  comparisonSplit.setAttribute("aria-valuetext",comparisonSplit.value+"% 为"+$("#comparisonLeft").textContent);
}
comparisonSplit.addEventListener("input",updateComparisonSplit);

// The synthetic photo and model use the same relative crop scale; align on the scar center.
function showRegisteredBeam(element,key,originX,originY) {
  const {file}=cropBox(key);
  const scale=.82;
  element.style.backgroundImage='url("./'+file+'")';
  element.style.backgroundSize=(100/scale)+"% "+(100/scale)+"%";
  element.style.backgroundPosition=(100*originX/(1-scale))+"% "+(100*originY/(1-scale))+"%";
}

function showComparison(crop) {
  const [left,right,leftLabel,rightLabel]=comparisonLayers[crop];
  if(crop==="beamCloud") {
    showRegisteredBeam($("#comparisonOverlay"),left,.078,.021);
    showRegisteredBeam($("#comparisonBase"),right,.088,.100);
  } else {
    showCrop($("#comparisonBase"),right,4/3);
    showCrop($("#comparisonOverlay"),left,4/3);
  }
  $("#comparisonLeft").textContent=leftLabel;
  $("#comparisonRight").textContent=rightLabel;
  evidenceComparison.setAttribute("role","group");
  evidenceComparison.setAttribute("aria-label",leftLabel+"与"+rightLabel+"同位对照");
  updateComparisonSplit();
}
const evidenceModes={beamVisual:"cut",wallVisual:"thermal",beamRaw:"cloud",beamCloud:"cloud",beamSection:"cut",
  beamWire:"cut",beamBim:"cut",wallHeat:"thermal",wallBim:"thermal"};
let detailRenderer,detailState,evidenceSelection;
let evidenceDisplay="reference";
function drawEvidence() {
  if(detail.hidden || !detailState || evidenceCanvas.hidden) return;
  const w=evidenceCanvas.clientWidth,h=evidenceCanvas.clientHeight;
  if(!w || !h) return;
  const state=detailState;
  try {
    detailRenderer ??= createRenderer(evidenceCanvas,scene,true);
    const dpr=Math.min(window.devicePixelRatio||1,1.7);
    evidenceCanvas.width=Math.round(w*dpr);
    evidenceCanvas.height=Math.round(h*dpr);
    const cam=camera(w,h,state);
    detailRenderer.draw(cam,w,h,dpr,state);
    const anchor=cam.project(scene.anchors[state.key]);
    evidenceTag.style.left=anchor[0]/w*100+"%";
    evidenceTag.style.top=anchor[1]/h*100+"%";
    evidenceTag.textContent=state.key==="wood"?"S-01":"IR-02";
    evidenceTag.hidden=false;
    const transformX=anchor[0]/w*100+"%";
    const transformY=anchor[1]/h*100+"%";
    evidenceFrame.style.setProperty("--zoom-x",transformX);
    evidenceFrame.style.setProperty("--zoom-y",transformY);
  } catch(error) {
    evidenceCanvas.hidden=true;
    detailState=null;
    evidenceTag.hidden=true;
    detailPhoto.hidden=false;
    showCrop(detailPhoto,state.evidence);
    $("#detail-caption").textContent=state.copy+" 当前设备显示对照参考图。";
    console.warn(error);
  }
}
function showEvidence(key,crop,label,copy) {
  const compare=evidenceDisplay==="compare";
  const mode=evidenceDisplay==="model"?evidenceModes[crop]:null;
  const title=findings[key].title+" · "+label;
  detailPhoto.setAttribute("aria-label",title);
  evidenceCanvas.setAttribute("aria-label",title);
  evidenceTag.hidden=true;
  evidenceCanvas.hidden=!mode;
  detailPhoto.hidden=Boolean(mode)||compare;
  evidenceComparison.hidden=!compare;
  const {w,h}=cropBox(crop);
  evidenceFrame.style.aspectRatio=mode||compare?"4 / 3":w+" / "+h;
  if(compare) {
    detailState=null;
    showComparison(crop);
    $("#detail-caption").textContent=key==="wall"
      ?"同一墙段对照 · 红外为模拟热响应。"
      :crop==="beamRaw"?"比较配准前后的梁下缘与柱边。":"同一构件 · 滑动查看伤痕在点云中的位置。";
    return;
  }
  $("#detail-caption").textContent=copy;
  if(!mode) {
    detailState=null;
    showCrop(detailPhoto,crop);
    return;
  }
  const anchor=scene.anchors[key];
  const framing=key==="wood"?
    {yaw:.18,pitch:-.17,roll:-.20,zoom:6.1,focus:[anchor[0]-.04,anchor[1]-.045,anchor[2]-.05]}:
    {yaw:1.31,pitch:.04,zoom:4.2,focus:[anchor[0]-.08,anchor[1]+.26,anchor[2]-.22]};
  detailState={...framing,mode:crop==="beamBim"?"bim":mode,key,evidence:crop,showHeat:crop==="wallHeat",copy};
  requestAnimationFrame(drawEvidence);
}
new ResizeObserver(drawEvidence).observe(evidenceFrame);

function setMagnify(enabled) {
  detailPhoto.parentElement.classList.toggle("is-zoom",enabled);
  magnify.setAttribute("aria-pressed",String(enabled));
  magnify.textContent=enabled?"还原图片":"再放大";
}
function selectEvidence(key,crop,display) {
  const finding=findings[key];
  const layer=finding.tabs.find(item=>item[0]===crop) || finding.tabs[0];
  if (display) evidenceDisplay=display;
  else if (evidenceSelection?.layer[0]!==layer[0] && evidenceDisplay!=="model") {
    evidenceDisplay=comparisonLayers[layer[0]]?"compare":"reference";
  }
  if (evidenceDisplay==="compare" && !comparisonLayers[layer[0]]) evidenceDisplay="reference";
  evidenceSelection={key,layer};
  const group=key==="wood" ? woodGroups.find(item=>item.layers.includes(layer[0])) : null;
  for (const tab of $$("#detail-groups button")) {
    tab.setAttribute("aria-pressed",String(tab.textContent===group?.name));
  }
  for (const tab of $$("#detail-tabs button")) {
    tab.hidden=Boolean(group && !group.layers.includes(tab.dataset.layer));
    tab.setAttribute("aria-pressed",String(tab.dataset.layer===layer[0]));
  }
  $("#detail-tabs").hidden=group?.layers.length===1;
  syncEvidenceDisplay();
  evidenceFrame.style.setProperty("--zoom-x",finding.zoom[0]*100+"%");
  evidenceFrame.style.setProperty("--zoom-y",finding.zoom[1]*100+"%");
  showEvidence(key,...layer);
  setMagnify(false);
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
    for (const old of evidenceFrame.getAnimations()) old.cancel();
    evidenceFrame.animate([{opacity:.72},{opacity:1}],{duration:160,easing:"ease-out"});
  }
}

function openFinding(key,preferredLayer,display,split) {
  const finding=findings[key];
  $("#detail-title").textContent=finding.title.replace(/^\S+ /,"");
  $("#detail-code").textContent=key==="wood"?"S-01":"IR-02";
  $("#detail-element").textContent=finding.element;
  $("#detail-status").textContent=key==="wood"?"待复核":"模拟";
  $("#detail-locate").dataset.locate=key;
  comparisonSplit.value=split!==null && Number.isFinite(Number(split))?split:50;
  $("#detail-groups").hidden=key!=="wood";
  $("#detail-groups").replaceChildren(...(key==="wood"?woodGroups.map(group=>{
    const button=document.createElement("button");
    button.type="button";
    button.textContent=group.name;
    button.onclick=()=>{
      if(!group.layers.includes(evidenceSelection?.layer[0])) selectEvidence(key,group.layers[0]);
    };
    return button;
  }):[]));
  $("#detail-tabs").replaceChildren(...finding.tabs.map(([crop,label])=>{
    const tab=document.createElement("button");
    tab.type="button";
    tab.textContent=label;
    tab.dataset.layer=crop;
    tab.onclick=()=>selectEvidence(key,crop);
    return tab;
  }));
  const crop=preferredLayer || (key==="wall"?"wallHeat":"beamCloud");
  selectEvidence(key,crop,display || (comparisonLayers[crop]?"compare":"reference"));
}

function syncEvidenceDisplay() {
  for (const choice of $$("[data-evidence-display]")) {
    choice.hidden=choice.dataset.evidenceDisplay==="compare" && !comparisonLayers[evidenceSelection.layer[0]];
    choice.setAttribute("aria-pressed",String(choice.dataset.evidenceDisplay===evidenceDisplay));
  }
}

for (const choice of $$("[data-evidence-display]")) {
  choice.onclick=()=>{
    if (!evidenceSelection || choice.dataset.evidenceDisplay===evidenceDisplay) return;
    selectEvidence(evidenceSelection.key,evidenceSelection.layer[0],choice.dataset.evidenceDisplay);
  };
}
for (const [key,pin] of Object.entries(pinByRecord)) {
  pin.onclick=()=>{
    const layer=key==="wood"?{cloud:"beamCloud",cut:"beamSection",bim:"beamBim"}[view.mode]:"wallHeat";
    openRecordRoute(key,layer,view.display==="orbit"?"model":null);
  };
}
for (const button of $$("[data-open]")) {
  button.onclick=()=>openRecordRoute(button.dataset.open);
}
function locateFinding(key) {
  setMode(key === "wood" ? "cut" : "thermal");
  setDisplay("orbit");
  const anchor = scene.anchors[key];
  const camera = key === "wood"
    ? {yaw:.45,pitch:.12,zoom:4.1,focus:[anchor[0]-.12,anchor[1]-.08,anchor[2]]}
    : {yaw:1.32,pitch:.10,zoom:4.15,focus:[anchor[0]-.10,anchor[1]+.12,anchor[2]]};
  Object.assign(view, camera, {record:key});
  stage.scrollIntoView({block:"start",behavior:"instant"});
  schedule();
}
for (const button of $$("[data-locate]")) {
  button.onclick=()=>openModelRoute(button.dataset.locate);
}
magnify.onclick=()=>setMagnify(magnify.getAttribute("aria-pressed")!=="true");
for(const crop of $$("[data-crop]")) showCrop(crop,crop.dataset.crop,!crop.matches(".report-thumb,.report-sample"));

const sharing=$("#sharing");
const shareButton=$("#share");
shareButton.hidden=location.protocol==="file:";
shareButton.onclick=()=>{
  $("#copyStatus").textContent="";
  $("#shareLink").textContent=new URL("./",location.href).href;
  const qrImage=$("#qrImage");
  qrImage.hidden=true;
  qrImage.onload=()=>{qrImage.hidden=false;};
  qrImage.onerror=()=>{qrImage.hidden=true;};
  qrImage.src="./gujian-public-qr.png";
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
sharing.addEventListener("click",event=>{if(event.target===sharing)sharing.close();});
new ResizeObserver(schedule).observe(stage);
setMode("overall");
setDisplay("reference");

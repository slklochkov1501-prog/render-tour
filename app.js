function uploadTex(im){
  const max = gl.getParameter(gl.MAX_TEXTURE_SIZE) || 4096;
  let src = im;
  if(im.width > max || im.height > max){
    const k = Math.min(max / im.width, max / im.height);
    const c = document.createElement("canvas");
    c.width = Math.floor(im.width * k); c.height = Math.floor(im.height * k);
    c.getContext("2d").drawImage(im, 0, 0, c.width, c.height);
    src = c;
  }
  gl.bindTexture(gl.TEXTURE_2D, tx);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
}
let SCENES = [], isLocal = false, adminOpen = false, idx = 0;
let autoRot = true, invertDrag = true, gyroOn = false, lon = 0, lat = 0, fov = 75, drag = false, sx = 0, sy = 0, slon = 0, slat = 0;
let scale = 1, ix = 0, iy = 0, idrag = false, isx = 0, isy = 0, pinchDist = 0, pinchFov = 75, pinchScale = 1;
const canvas = document.getElementById("glCanvas"), gl = canvas.getContext("webgl");
const vs = "attribute vec2 p;varying vec2 v;void main(){v=p;gl_Position=vec4(p,0.,1.);}";
const fs = "precision highp float;varying vec2 v;uniform sampler2D t;uniform float lo,la,fv,as;void main(){float h=tan(radians(fv)*.5);vec3 d=normalize(vec3(v.x*as*h,v.y*h,-1.));float cx=cos(la),sx=sin(la);d=vec3(d.x,d.y*cx-d.z*sx,d.y*sx+d.z*cx);float cy=cos(lo),sy=sin(lo);d=vec3(d.x*cy+d.z*sy,d.y,-d.x*sy+d.z*cy);gl_FragColor=texture2D(t,vec2(.5+atan(d.x,-d.z)/6.2831853,.5-asin(clamp(d.y,-1.,1.))/3.1415926));}";
function sh(tp, src){ const s=gl.createShader(tp); gl.shaderSource(s,src); gl.compileShader(s); return s; }
const pr = gl.createProgram(); gl.attachShader(pr,sh(gl.VERTEX_SHADER,vs)); gl.attachShader(pr,sh(gl.FRAGMENT_SHADER,fs)); gl.linkProgram(pr); gl.useProgram(pr);
const bf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER,bf); gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);
const ap = gl.getAttribLocation(pr,"p"); gl.enableVertexAttribArray(ap); gl.vertexAttribPointer(ap,2,gl.FLOAT,false,0,0);
const uLo=gl.getUniformLocation(pr,"lo"), uLa=gl.getUniformLocation(pr,"la"), uFv=gl.getUniformLocation(pr,"fv"), uAs=gl.getUniformLocation(pr,"as");
const tx = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D,tx);
gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
const cache = {}, loader = document.getElementById("loader"), rImg = document.getElementById("renderImg");
const stage = document.getElementById("stage"), ivp = document.getElementById("imageViewport"), rotBtn = document.getElementById("autoRotateBtn");
const invBtn = document.getElementById("invertBtn"), gyroBtn = document.getElementById("gyroBtn"), hsLayer = document.getElementById("hotspotLayer");
function resize(){ const d=Math.min(devicePixelRatio||1,2); canvas.width=innerWidth*d; canvas.height=innerHeight*d; gl.viewport(0,0,canvas.width,canvas.height); }
addEventListener("resize", resize); resize();
function updImg(){ rImg.style.transform = `translate(${ix}px,${iy}px) scale(${scale})`; }
function reset(){ const s=SCENES[idx]; lon=s?.lon||0; lat=s?.lat||0; fov=s?.fov||75; scale=1; ix=0; iy=0; updImg(); }
function visibleScenes(){ return adminOpen ? SCENES : SCENES.filter(s => !s.hidden); }
function renderDock(){
  const dock = document.getElementById("dock"); dock.innerHTML = "";
  visibleScenes().forEach(s => {
    const d = document.createElement("div");
    d.className = "dock-item" + (SCENES[idx]===s ? " active" : "") + (s.hidden ? " hidden-item" : "");
    d.innerHTML = `<img src="${s.thumb}"><span class="dock-tag ${s.type==='pano'?'pano':''}">${s.type==='pano'?'360°':'HD'}</span><div class="dock-label">${s.title}</div>`;
    d.onclick = () => loadScene(SCENES.indexOf(s));
    dock.appendChild(d);
  });
}
function loadScene(i){
  if(!SCENES.length) return;
  idx = (i + SCENES.length) % SCENES.length;
  const s = SCENES[idx]; reset(); renderDock(); syncAdminForm();
  document.getElementById("sceneTitle").textContent = s.title;
  document.getElementById("sceneMeta").textContent = s.desc || `${s.file} • ${s.w}×${s.h}`;
  const b = document.getElementById("modeBadge");
  if(s.type==="pano"){
    b.textContent="360°"; b.className="badge-360"; rotBtn.style.display="inline-block"; invBtn.style.display="inline-block"; gyroBtn.style.display="inline-block"; ivp.style.display="none"; stage.style.display="flex";
    if(cache[s.file]){ uploadTex(cache[s.file]); loader.classList.add("hidden"); }
    else { loader.classList.remove("hidden"); const im=new Image(); im.onload=()=>{ cache[s.file]=im; uploadTex(im); loader.classList.add("hidden"); }; im.src=s.file; }
  } else {
    b.textContent="HD"; b.className="badge-hd"; rotBtn.style.display="none"; invBtn.style.display="none"; gyroBtn.style.display="none"; stage.style.display="none"; ivp.style.display="flex"; hsLayer.innerHTML="";
    loader.classList.remove("hidden"); rImg.onload=()=>loader.classList.add("hidden"); rImg.src=s.file;
  }
}
function updateHotspots(){
  const s = SCENES[idx]; hsLayer.innerHTML = "";
  if(!s || s.type!=="pano" || !s.hotspots?.length) return;
  const lo = lon*Math.PI/180, la = lat*Math.PI/180, hf = Math.tan(fov*Math.PI/360), asp = innerWidth/innerHeight;
  s.hotspots.forEach(h => {
    const tLo = h.lon*Math.PI/180, tLa = h.lat*Math.PI/180;
    let wx = Math.cos(tLa)*Math.sin(tLo), wy = Math.sin(tLa), wz = -Math.cos(tLa)*Math.cos(tLo);
    let x1 = wx*Math.cos(lo) - wz*Math.sin(lo), z1 = wx*Math.sin(lo) + wz*Math.cos(lo);
    let y2 = wy*Math.cos(la) + z1*Math.sin(la), z2 = -wy*Math.sin(la) + z1*Math.cos(la);
    if(z2 >= -0.05) return;
    const sx = (0.5 + (x1 / (-z2 * asp * hf)) * 0.5) * innerWidth, sy = (0.5 - (y2 / (-z2 * hf)) * 0.5) * innerHeight;
    if(sx < -50 || sx > innerWidth+50 || sy < -50 || sy > innerHeight+50) return;
    const target = SCENES.find(x => x.file === h.target);
    const el = document.createElement("div"); el.className = "hotspot"; el.style.left = sx+"px"; el.style.top = sy+"px";
    el.innerHTML = `<div class="hs-dot"></div><div class="hs-tip">${target ? target.title : (h.label || "Точка")}</div>`;
    el.onclick = () => { if(target) loadScene(SCENES.indexOf(target)); };
    hsLayer.appendChild(el);
  });
}
function enterFS(){ if(!document.fullscreenElement && document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(()=>{}); }
let fsTried = false;
function onFirstGesture(){ if(!fsTried){ fsTried = true; enterFS(); } }
canvas.onpointerdown = e => { onFirstGesture(); drag=true; sx=e.clientX; sy=e.clientY; slon=lon; slat=lat; };
ivp.onpointerdown = e => { onFirstGesture(); idrag=true; isx=e.clientX; isy=e.clientY; };
addEventListener("pointermove", e => {
  if(drag && !pinchDist){ const dir = invertDrag ? -1 : 1, k = (fov/75*.22)*dir; lon = slon - (e.clientX-sx)*k; lat = Math.max(-85, Math.min(85, slat + (e.clientY-sy)*k)); }
  if(idrag && !pinchDist){ ix += e.clientX-isx; iy += e.clientY-isy; isx=e.clientX; isy=e.clientY; updImg(); }
});
addEventListener("pointerup", ()=>{ drag=false; idrag=false; });
function tDist(t){ return Math.hypot(t[0].clientX-t[1].clientX, t[0].clientY-t[1].clientY); }
addEventListener("touchstart", e => { onFirstGesture(); if(e.touches.length===2){ drag=false; idrag=false; pinchDist=tDist(e.touches); pinchFov=fov; pinchScale=scale; } }, {passive:true});
addEventListener("touchmove", e => {
  if(e.touches.length===2 && pinchDist){
    const r = tDist(e.touches) / pinchDist;
    if(SCENES[idx]?.type==="pano") fov = Math.max(25, Math.min(105, pinchFov / r));
    else { scale = Math.max(.5, Math.min(5, pinchScale * r)); updImg(); }
  }
}, {passive:true});
addEventListener("touchend", e => { if(e.touches.length < 2) pinchDist = 0; });
let lastAlpha = null, lastBeta = null;
function handleGyro(e){
  if(!gyroOn || drag || e.alpha===null || e.beta===null) return;
  if(lastAlpha!==null){ let da = e.alpha - lastAlpha; if(da > 180) da -= 360; if(da < -180) da += 360; lon -= da; lat = Math.max(-85, Math.min(85, lat + (e.beta - lastBeta))); }
  lastAlpha = e.alpha; lastBeta = e.beta;
}
addEventListener("deviceorientation", handleGyro);
gyroBtn.onclick = async () => {
  if(!gyroOn && typeof DeviceOrientationEvent !== "undefined" && typeof DeviceOrientationEvent.requestPermission === "function"){
    const res = await DeviceOrientationEvent.requestPermission().catch(()=>"denied");
    if(res !== "granted") return;
  }
  gyroOn = !gyroOn; lastAlpha = null; lastBeta = null; gyroBtn.classList.toggle("active", gyroOn);
};
canvas.addEventListener("wheel", e=>{ e.preventDefault(); fov=Math.max(25,Math.min(105,fov+e.deltaY*.04)); }, {passive:false});
ivp.addEventListener("wheel", e=>{ e.preventDefault(); scale=Math.max(.5,Math.min(5,scale*(e.deltaY<0?1.12:.89))); if(scale<=1.02){ix=0;iy=0;} updImg(); }, {passive:false});
rotBtn.onclick = ()=>{ autoRot=!autoRot; rotBtn.classList.toggle("active", autoRot); };
invBtn.onclick = ()=>{ invertDrag=!invertDrag; invBtn.classList.toggle("active", invertDrag); };
invBtn.classList.toggle("active", invertDrag);
document.getElementById("zoomInBtn").onclick = ()=>{ if(SCENES[idx]?.type==="pano") fov=Math.max(25,fov-10); else { scale=Math.min(5,scale*1.25); updImg(); } };
document.getElementById("zoomOutBtn").onclick = ()=>{ if(SCENES[idx]?.type==="pano") fov=Math.min(105,fov+10); else { scale=Math.max(.5,scale*.8); updImg(); } };
document.getElementById("resetBtn").onclick = reset;
document.getElementById("fsBtn").onclick = ()=> document.fullscreenElement ? document.exitFullscreen() : enterFS();
document.getElementById("prevBtn").onclick = ()=> loadScene(idx-1);
document.getElementById("nextBtn").onclick = ()=> loadScene(idx+1);
addEventListener("keydown", e=>{ if(e.target.tagName==="INPUT") return; if(e.key==="ArrowLeft") loadScene(idx-1); if(e.key==="ArrowRight") loadScene(idx+1); });
function syncAdminForm(){
  const s = SCENES[idx]; if(!s) return;
  document.getElementById("edTitle").value = s.title; document.getElementById("edDesc").value = s.desc || "";
  document.getElementById("edType").value = s.type; document.getElementById("edHidden").value = s.hidden ? "1" : "0";
  const list = document.getElementById("hotspotList"); list.innerHTML = "";
  (s.hotspots || []).forEach((h, hi) => {
    const row = document.createElement("div"); row.className = "hs-row";
    const sel = document.createElement("select");
    SCENES.forEach(sc => { const o=document.createElement("option"); o.value=sc.file; o.textContent=sc.title; if(sc.file===h.target) o.selected=true; sel.appendChild(o); });
    sel.onchange = () => { h.target = sel.value; };
    const del = document.createElement("button"); del.className="btn"; del.textContent="✕"; del.onclick=()=>{ s.hotspots.splice(hi,1); syncAdminForm(); };
    row.appendChild(sel); row.appendChild(del); list.appendChild(row);
  });
}
document.getElementById("adminToggleBtn").onclick = ()=>{ adminOpen=!adminOpen; document.getElementById("adminPanel").classList.toggle("open", adminOpen); renderDock(); syncAdminForm(); showUI(); };
document.getElementById("closeAdminBtn").onclick = ()=>{ adminOpen=false; document.getElementById("adminPanel").classList.remove("open"); renderDock(); showUI(); };
document.getElementById("edTitle").oninput = e=>{ SCENES[idx].title=e.target.value; document.getElementById("sceneTitle").textContent=e.target.value; renderDock(); };
document.getElementById("edDesc").oninput = e=>{ SCENES[idx].desc=e.target.value; document.getElementById("sceneMeta").textContent=e.target.value||SCENES[idx].file; };
document.getElementById("edType").onchange = e=>{ SCENES[idx].type=e.target.value; loadScene(idx); };
document.getElementById("edHidden").onchange = e=>{ SCENES[idx].hidden=e.target.value==="1"; renderDock(); };
document.getElementById("moveUpBtn").onclick = ()=>{ if(idx>0){ [SCENES[idx-1],SCENES[idx]]=[SCENES[idx],SCENES[idx-1]]; loadScene(idx-1); } };
document.getElementById("moveDownBtn").onclick = ()=>{ if(idx<SCENES.length-1){ [SCENES[idx+1],SCENES[idx]]=[SCENES[idx],SCENES[idx+1]]; loadScene(idx+1); } };
document.getElementById("setStartBtn").onclick = ()=>{ SCENES[idx].lon=Math.round(lon); SCENES[idx].lat=Math.round(lat); SCENES[idx].fov=Math.round(fov); document.getElementById("adminStatus").textContent="Стартовый вид зафиксирован"; };
document.getElementById("addHotspotBtn").onclick = ()=>{ const s=SCENES[idx]; s.hotspots=s.hotspots||[]; const tgt=SCENES[(idx+1)%SCENES.length]?.file||s.file; s.hotspots.push({lon:Math.round(lon),lat:Math.round(lat),target:tgt}); syncAdminForm(); };
document.getElementById("scanBtn").onclick = async()=>{ const r=await fetch("/api/scenes").then(x=>x.json()); SCENES=r.scenes; loadScene(0); document.getElementById("adminStatus").textContent="Папка просканирована"; };
document.getElementById("fileInput").onchange = async e=>{ for(const f of e.target.files){ await fetch("/api/upload",{method:"POST",headers:{"X-File-Name":encodeURIComponent(f.name)},body:f}); } const r=await fetch("/api/scenes").then(x=>x.json()); SCENES=r.scenes; loadScene(SCENES.length-1); document.getElementById("adminStatus").textContent="Файлы загружены"; };
document.getElementById("saveBtn").onclick = async()=>{ SCENES.forEach((s,i)=>s.order=i); await fetch("/api/save",{method:"POST",body:JSON.stringify(SCENES)}); document.getElementById("adminStatus").textContent="Сохранено в scenes.json"; };
document.getElementById("publishBtn").onclick = async()=>{ const st=document.getElementById("adminStatus"); st.textContent="Сборка оптимизированной версии..."; const r=await fetch("/api/publish",{method:"POST"}).then(x=>x.json()); st.textContent=`Готово! Папка publish (${r.count} сцен)`; };
let uiTimer = null;
const uiEls = [document.getElementById("dock"), document.querySelector(".topbar"), document.getElementById("prevBtn"), document.getElementById("nextBtn")];
function showUI(){
  uiEls.forEach(el => el && el.classList.remove("autohide"));
  clearTimeout(uiTimer);
  const hovered = uiEls.some(el => el && el.matches(":hover"));
  if(!adminOpen && !hovered){
    uiTimer = setTimeout(() => { if(!adminOpen && !uiEls.some(el => el && el.matches(":hover"))) uiEls.forEach(el => el && el.classList.add("autohide")); }, 2500);
  }
}
["pointermove","pointerdown","touchstart","wheel"].forEach(ev => addEventListener(ev, showUI, {passive:true}));
uiEls.forEach(el => { if(el){ el.addEventListener("mouseenter", () => { clearTimeout(uiTimer); showUI(); }); el.addEventListener("mouseleave", showUI); } });
showUI();
(function loop(){ if(SCENES[idx]?.type==="pano"){ if(autoRot&&!drag&&!gyroOn) lon+=.06; gl.uniform1f(uLo,lon*Math.PI/180); gl.uniform1f(uLa,lat*Math.PI/180); gl.uniform1f(uFv,fov); gl.uniform1f(uAs,canvas.width/canvas.height); gl.drawArrays(gl.TRIANGLE_STRIP,0,4); updateHotspots(); } requestAnimationFrame(loop); })();
(async()=>{ enterFS(); try{ const r=await fetch("/api/scenes"); if(r.ok){ const d=await r.json(); SCENES=d.scenes; isLocal=true; document.getElementById("adminToggleBtn").style.display="inline-block"; } else throw 0; } catch(e){ SCENES=await fetch("scenes.json").then(x=>x.json()); } loadScene(0); })();

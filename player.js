/* IMMUNE · local, dependency-free motion comic. Artwork remains unchanged. */
(() => {
  'use strict';
  const D = window.IMMUNE_DATA;
  if (!D) { document.body.textContent = 'Die Datei data.js fehlt. Bitte das vollständige Comic-Paket entpacken.'; return; }
  const $ = id => document.getElementById(id);
  const el = Object.fromEntries(['player','stage','canvas','camera','art','paperPath','liveFrame','previousFrame','chapterNumber','chapterTitle','sceneCount','sceneName','startScreen','startButton','editionNote','endScreen','overviewReturn','captionArea','speakerName','captionText','progress','elapsedTime','totalTime','prevButton','playButton','playIcon','nextButton','overviewButton','playbackMode','captionsButton','motionButton','volume','speed','fullscreenButton','chaptersDialog','chapterGrid','toast'].map(id=>[id,$(id)]));
  const reducedQuery = matchMedia('(prefers-reduced-motion: reduce)');
  const S = {index:0,elapsed:0,playing:false,started:false,overview:false,reduced:reducedQuery.matches,captions:true,volume:.85,speed:1,phase:0,from:null,rect:null,lastTime:0,lineKey:'',activeAudio:'',audioWaiting:false,audioEnded:false,token:0,finished:false};
  const audio = new Audio(); audio.id='voiceTrack';audio.hidden=true;audio.setAttribute('aria-hidden','true');el.player.append(audio);audio.preload='auto'; audio.volume=S.volume;
  const playbackSpeeds=[1,1.25,1.5,1.75,2];
  function applyAudioSpeed(){
    audio.defaultPlaybackRate=S.speed;audio.playbackRate=S.speed;
    audio.preservesPitch=true;
    if('webkitPreservesPitch' in audio)audio.webkitPreservesPitch=true;
  }
  function setSpeed(value){
    const speed=Number(value);S.speed=playbackSpeeds.includes(speed)?speed:1;
    el.speed.value=String(S.speed);applyAudioSpeed();S.lastTime=performance.now();
    try{localStorage.setItem('immune-playback-speed',String(S.speed));}catch(_){}
  }
  let savedSpeed=1;try{savedSpeed=Number(localStorage.getItem('immune-playback-speed'))||1;}catch(_){}
  setSpeed(savedSpeed);
  const scenes = D.scenes;
  let total=0, captionKey='', toastTimer, previousPage=-1;
  const decodedPages=new Map();
  let pageToken=0,displayedPage=-1,frameSerial=0,fade=null,pageLoading=false;
  function preloadPage(n){
    if(!decodedPages.has(n)){
      const image=new Image();image.src=D.pages[n].file;
      const ready=image.decode().then(()=>image).catch(error=>{decodedPages.delete(n);throw error;});
      decodedPages.set(n,ready);
    }
    return decodedPages.get(n);
  }
  function freezeFrame(){
    // Retain the complete composited frame, also during rapid navigation.
    if(displayedPage<0||el.liveFrame.getAttribute('opacity')==='0')return;
    const snapshot=el.liveFrame.cloneNode(true),suffix=`-still-${++frameSerial}`;
    snapshot.removeAttribute('id');
    snapshot.querySelectorAll('[id]').forEach(node=>node.id+=suffix);
    snapshot.querySelector('[clip-path]').setAttribute('clip-path',`url(#paperMask${suffix})`);
    el.previousFrame.append(snapshot);
    el.liveFrame.setAttribute('opacity','0');fade=null;
  }
  async function loadPage(n){
    const token=++pageToken;
    if(n===displayedPage&&!pageLoading)return;
    pageLoading=true;el.canvas.dataset.loading='true';
    try{
      await preloadPage(n);if(token!==pageToken)return;
      const p=D.pages[n];
      // Decode before changing the visible SVG; retain the old frame throughout.
      const loaded=new Promise((resolve,reject)=>{el.art.onload=resolve;el.art.onerror=reject;});
      el.art.setAttribute('width',p.width);el.art.setAttribute('height',p.height);
      el.art.setAttribute('href',p.file);
      await loaded;if(token!==pageToken)return;
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      if(token!==pageToken)return;
      displayedPage=n;pageLoading=false;el.canvas.dataset.loading='false';el.canvas.dataset.page=String(n);
      fade={elapsed:0,duration:S.reduced?.35:1.25,running:true,lastTime:performance.now()};
      if(!el.previousFrame.childElementCount){el.liveFrame.setAttribute('opacity','1');fade=null;}
      for(const next of [n+1,n-1])if(D.pages[next])preloadPage(next).catch(()=>{});
    }catch(_){if(token!==pageToken)return;pageLoading=false;pause();notify('Die Comicseite konnte nicht geladen werden. Bitte das vollständige Paket entpacken.');}
  }
  function advanceFade(now){
    if(!fade)return;
    const dt=Math.max(0,(now-fade.lastTime)/1000);fade.lastTime=now;
    if(!fade.running)return;
    fade.elapsed=Math.min(fade.duration,fade.elapsed+dt*S.speed);
    const opacity=ease(fade.elapsed/fade.duration);
    // Old frame stays opaque underneath the new opaque-backed frame. No black dip.
    el.liveFrame.setAttribute('opacity',String(opacity));
    if(fade.elapsed>=fade.duration){el.liveFrame.setAttribute('opacity','1');el.previousFrame.replaceChildren();fade=null;}
  }
  const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
  const ease=v=>v<.5?4*v*v*v:1-Math.pow(-2*v+2,3)/2;
  const mix=(a,b,t)=>a+(b-a)*t;
  const timeLabel=s=>`${Math.floor(s/60)}:${String(Math.floor(s%60)).padStart(2,'0')}`;
  const fullRect=p=>({x:0,y:0,w:p.width,h:p.height,topL:0,topR:0});
  const interp=(a,b,t)=>Object.fromEntries(['x','y','w','h','topL','topR'].map(k=>[k,mix(a[k]||0,b[k]||0,t)]));
  const panelRect=sc=>({x:sc.rect[0],y:sc.rect[1],w:sc.rect[2],h:sc.rect[3],topL:sc.topL||0,topR:sc.topR||0});
  for(const scene of scenes){
    scene.intro=scene.page>0&&scene.page!==previousPage?1.6:0;
    scene.zoom=scene.page===0?0:1.45;
    let t=scene.intro+scene.zoom+.45;
    scene.cues=scene.lines.map(line=>{
      const duration=D.audioReady?line.duration:Math.max(2.2,line.text.split(/\s+/).length/2.5+.6);
      const cue={...line,start:t,duration,end:t+duration}; t=cue.end+.38; return cue;
    });
    scene.duration=Math.max(scene.page===0?7:5,t+.85);
    scene.offset=total;total+=scene.duration;previousPage=scene.page;
  }
  el.progress.max=total;
  el.totalTime.textContent=timeLabel(total);
  el.editionNote.textContent=D.audioReady?`Ausgabe ${String(D.version).split('.')[0]} · Mit deinen ausgewählten Figurenstimmen.`:'Bildfassung mit Untertiteln. Die Figurenstimmen sind vorbereitet und werden ergänzt.';
  el.playbackMode.textContent=D.audioReady?'Vertonter Comic':'Lesemodus · ohne Ton';
  el.volume.disabled=!D.audioReady;
  el.volume.title=D.audioReady?'Lautstärke':'Sprachaufnahmen noch ausstehend';
  el.motionButton.setAttribute('aria-pressed',String(S.reduced));
  document.body.classList.add('not-started');

  function notify(message){el.toast.textContent=message;el.toast.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.toast.hidden=true,3800);}
  function clearAudio(){S.token++;audio.pause();audio.removeAttribute('src');audio.load();S.activeAudio='';S.audioWaiting=false;S.audioEnded=false;}
  function updatePlay(){
    el.playIcon.innerHTML=S.playing?'<path d="M6 4h4v16H6zm8 0h4v16h-4z"/>':'<path d="M8 4v16l12-8z"/>';
    el.playButton.setAttribute('aria-label',S.playing?'Pause':'Abspielen');el.playButton.title=S.playing?'Pause (Leertaste)':'Abspielen (Leertaste)';
    el.prevButton.disabled=S.index===0;el.nextButton.disabled=S.index===scenes.length-1;
  }
  function pause(){S.playing=false;if(fade)fade.running=false;audio.pause();updatePlay();}
  async function play(){
    if(!S.started){start();return;}
    if(S.finished){navigate(0,true);S.finished=false;el.endScreen.hidden=true;}
    if(S.overview)toggleOverview();
    S.playing=true;if(fade){fade.running=true;fade.lastTime=performance.now();}S.lastTime=performance.now();updatePlay();
    if(D.audioReady&&S.activeAudio&&!S.audioEnded){try{await audio.play();}catch(e){pause();notify('Bitte erneut auf Abspielen klicken, um den Ton zu starten.');}}
  }
  function start(){S.started=true;document.body.classList.remove('not-started');document.body.classList.add('started');S.elapsed=0;S.playing=true;S.lastTime=performance.now();updatePlay();}
  function setPage(){
    const sc=scenes[S.index],p=D.pages[sc.page];
    el.canvas.setAttribute('aria-label',`${p.title}: ${sc.title}`);
    el.chapterNumber.textContent=p.page===0?'TITELBILD':p.page===11?'BONUS':`KAPITEL ${String(p.page).padStart(2,'0')}`;
    el.chapterTitle.textContent=p.title;
    el.sceneCount.textContent=sc.page===0?'':sc.page===11?`BONUS ${sc.panel}/7`:`PANEL ${sc.panel}/4`;
    el.sceneName.textContent=sc.page===0?'':sc.title;
    el.chapterGrid.querySelectorAll('button').forEach(b=>b.classList.toggle('active',Number(b.dataset.page)===sc.page));
  }
  function navigate(index,keepPlaying=S.playing,at=0){
    index=clamp(index,0,scenes.length-1);const old=scenes[S.index],next=scenes[index];
    const same=old.page===next.page;
    if(!same)freezeFrame();
    S.from=same&&S.rect?{...S.rect}:fullRect(D.pages[next.page]);
    clearAudio();S.index=index;S.elapsed=clamp(!keepPlaying&&at===0?next.intro+next.zoom+.45:at,0,next.duration-.001);S.lineKey='';captionKey='';S.overview=false;el.overviewReturn.hidden=true;el.overviewButton.setAttribute('aria-pressed','false');
    S.finished=false;el.endScreen.hidden=true;S.playing=keepPlaying;S.lastTime=performance.now();
    setPage();updatePlay();if(fade)fade.running=true;if(!same)loadPage(next.page);
    try{localStorage.setItem('immune-position',String(index));}catch(_){}
    render(performance.now());
  }
  function desiredRect(){
    const sc=scenes[S.index],p=D.pages[sc.page],full=fullRect(p),target=panelRect(sc);
    if(!S.started||S.overview)return full;
    if(S.reduced)return S.elapsed<sc.intro?full:target;
    if(S.elapsed<sc.intro)return full;
    const t=clamp((S.elapsed-sc.intro)/Math.max(sc.zoom,.001),0,1);
    const from=sc.intro>0?full:(S.from||full);
    return interp(from,target,ease(t));
  }
  function paperPath(r,phase){
    const points=[],amp=S.reduced?1.5:4.6;
    function fray(t,side){return (Math.sin(t*119+side*17)*.48+Math.sin(t*239+side*29)*.28+Math.sin(t*83+phase*.45+side*13)*.24)*amp;}
    const nx=48,ny=18;
    for(let i=0;i<=nx;i++){const t=i/nx;points.push([r.x+t*r.w,r.y+mix(r.topL,r.topR,t)+fray(t,1)]);}
    for(let i=1;i<=ny;i++){const t=i/ny;points.push([r.x+r.w+fray(t,2),r.y+r.topR+t*(r.h-r.topR)]);}
    for(let i=nx-1;i>=0;i--){const t=i/nx;points.push([r.x+t*r.w,r.y+r.h+fray(t,3)]);}
    for(let i=ny-1;i>0;i--){const t=i/ny;points.push([r.x+fray(t,4),r.y+r.topL+t*(r.h-r.topL)]);}
    // Cut the bottom-right banner directly into the frayed outer edge.
    // A hole would leave thin strips of artwork below the animated outline.
    for(const cut of D.pages[scenes[S.index].page].cutouts||[]){
      if(cut.x<=r.x||cut.y<=r.y||cut.x>=r.x+r.w||cut.y>=r.y+r.h)continue;
      const inside=p=>p[0]>=cut.x&&p[1]>=cut.y;
      const first=points.findIndex(inside);
      if(first<1)continue;
      let last=first;while(last+1<points.length&&inside(points[last+1]))last++;
      const before=points[first-1],entry=points[first],exit=points[last],after=points[last+1];
      if(!after)continue;
      const enterX=mix(before[0],entry[0],(cut.y-before[1])/(entry[1]-before[1]));
      const exitY=mix(exit[1],after[1],(cut.x-exit[0])/(after[0]-exit[0]));
      const edge=[[enterX,cut.y]],steps=Math.max(2,Math.ceil((enterX-cut.x)/22));
      for(let i=1;i<steps;i++){const t=i/steps;edge.push([mix(enterX,cut.x,t),cut.y-Math.abs(fray(t,5))]);}
      edge.push([cut.x,cut.y]);
      const downSteps=Math.max(2,Math.ceil((exitY-cut.y)/18));
      for(let i=1;i<downSteps;i++){const t=i/downSteps;edge.push([cut.x-Math.abs(fray(t,6)),mix(cut.y,exitY,t)]);}
      edge.push([cut.x,exitY]);
      points.splice(first,last-first+1,...edge);
    }
    return 'M'+points.map(p=>p.map(n=>n.toFixed(2)).join(',')).join('L')+'Z';
  }
  function updateCaption(cue){
    const parts=cue?.captions||[],relative=cue?S.elapsed-cue.start:0;
    const partIndex=parts.findIndex(p=>relative>=p.start&&relative<p.end);
    const key=cue?`${cue.id}:${partIndex}`:'gap';if(captionKey===key)return;captionKey=key;
    if(cue){el.speakerName.textContent=cue.role;el.captionText.textContent=partIndex>=0?parts[partIndex].text:cue.text;el.captionArea.style.setProperty('--actor',D.roles[cue.role].color);el.captionArea.scrollTop=0;}
    else{el.speakerName.textContent='';el.captionText.textContent='';}
    $('speakerMark').style.visibility=cue?'visible':'hidden';
  }
  function render(now){
    const sc=scenes[S.index],r=desiredRect(),w=el.stage.clientWidth,h=el.stage.clientHeight;
    S.rect=r;
    const padX=w<600?12:28,padY=h<300?14:30;
    let scale=Math.min((w-padX*2)/r.w,(h-padY*2)/r.h);
    let cx=w/2,cy=h/2-3;
    if(!S.started&&w>600)cx=w*.31;
    if(!S.started&&w<=600)cy=h*.31;
    const idle=S.started&&!S.overview&&!S.reduced&&S.elapsed>=sc.intro+sc.zoom;
    if(idle){const t=S.phase,ramp=ease(clamp((S.elapsed-sc.intro-sc.zoom)/1.2,0,1))*ease(clamp((sc.duration-S.elapsed)/1.2,0,1));scale*=1+ramp*.0055*Math.sin(t*.18);cx+=ramp*Math.sin(t*.22)*Math.min(4,w*.003);cy+=ramp*Math.sin(t*.16)*Math.min(3,h*.005);}
    const dx=cx-(r.x+r.w/2)*scale,dy=cy-(r.y+r.h/2)*scale;
    el.canvas.setAttribute('viewBox',`0 0 ${w} ${h}`);
    el.camera.setAttribute('transform',`translate(${dx.toFixed(3)} ${dy.toFixed(3)}) scale(${scale.toFixed(6)})`);
    el.paperPath.setAttribute('d',paperPath(r,S.phase));
    const cue=sc.cues.find(c=>S.elapsed>=c.start&&S.elapsed<c.end);
    updateCaption(S.overview?null:cue);
    const pos=sc.offset+S.elapsed;el.progress.value=pos;el.progress.style.setProperty('--progress',`${100*pos/total}%`);el.elapsedTime.textContent=timeLabel(pos);
    el.sceneName.textContent=S.overview?'Ganze Seite':(S.elapsed<sc.intro?'Seitenüberblick':sc.page===0?'':sc.title);
  }
  function syncAudio(cue){
    if(!D.audioReady||!S.playing||S.overview||!cue)return;
    if(S.activeAudio===cue.id)return;
    audio.pause();S.activeAudio=cue.id;S.audioEnded=false;S.audioWaiting=true;
    const token=++S.token;audio.src=cue.audio;audio.volume=S.volume;applyAudioSpeed();
    audio.onloadedmetadata=()=>{if(token!==S.token)return;audio.currentTime=clamp(S.elapsed-cue.start,0,Math.max(0,audio.duration-.01));};
    audio.onplaying=()=>{if(token===S.token)S.audioWaiting=false;};
    audio.onended=()=>{if(token!==S.token)return;S.audioEnded=true;S.audioWaiting=false;S.elapsed=Math.max(S.elapsed,cue.end);};
    audio.onerror=()=>{if(token!==S.token)return;S.audioWaiting=false;pause();notify('Eine Sprachdatei fehlt oder konnte nicht geladen werden. Bitte das vollständige Paket entpacken.');};
    audio.play().catch(()=>{if(token!==S.token)return;S.audioWaiting=false;pause();notify('Zum Starten der Sprachaufnahme bitte auf Abspielen klicken.');});
  }
  function tick(now){
    const dt=Math.min(.08,(now-(S.lastTime||now))/1000);S.lastTime=now;
    advanceFade(now);
    if(S.playing&&!pageLoading&&!S.overview&&!el.chaptersDialog.open){
      const sc=scenes[S.index];const cue=sc.cues.find(c=>S.elapsed>=c.start&&S.elapsed<c.end);
      syncAudio(cue);
      if(D.audioReady&&cue&&S.activeAudio===cue.id&&!S.audioEnded){
        if(!S.audioWaiting&&!audio.paused)S.elapsed=cue.start+audio.currentTime;
      }else S.elapsed+=dt*S.speed;
      S.phase+=dt*S.speed;
      if(S.elapsed>=sc.duration){
        if(S.index<scenes.length-1)navigate(S.index+1,true);
        else{S.elapsed=sc.duration;S.finished=true;pause();el.endScreen.hidden=false;}
      }
    }
    render(now);requestAnimationFrame(tick);
  }
  function toggleOverview(){
    if(!S.started){start();pause();}
    S.overview=!S.overview;if(S.overview)pause();
    el.overviewReturn.hidden=!S.overview;el.overviewButton.setAttribute('aria-pressed',String(S.overview));captionKey='';render(performance.now());
  }
  function openChapters(){pause();el.chaptersDialog.showModal();}
  function seek(seconds){
    const idx=scenes.findIndex(sc=>seconds>=sc.offset&&seconds<sc.offset+sc.duration);
    if(!S.started){S.started=true;document.body.classList.remove('not-started');document.body.classList.add('started');}
    navigate(idx===-1?scenes.length-1:idx,S.playing,seconds-scenes[idx===-1?scenes.length-1:idx].offset);
  }
  async function fullScreen(){try{if(document.fullscreenElement)await document.exitFullscreen();else await el.player.requestFullscreen();}catch(_){notify('Vollbild ist in diesem Fenster nicht verfügbar. Du kannst den Comic in einem Browser öffnen.');}}
  function toggleCaptions(){S.captions=!S.captions;el.captionArea.classList.toggle('is-hidden',!S.captions);el.captionsButton.setAttribute('aria-pressed',String(S.captions));}
  for(const p of D.pages){
    const b=document.createElement('button');b.className='chapter-card';b.dataset.page=p.page;
    const img=document.createElement('img');img.src=p.file;img.alt='';img.loading='lazy';b.append(img);
    const small=document.createElement('small');small.textContent=p.page===0?'TITELBILD':p.page===11?'BONUS':`KAPITEL ${String(p.page).padStart(2,'0')}`;b.append(small);
    const title=document.createElement('strong');title.textContent=p.title;b.append(title);
    b.addEventListener('click',()=>{el.chaptersDialog.close();S.started=true;document.body.classList.remove('not-started');document.body.classList.add('started');navigate(scenes.findIndex(sc=>sc.page===p.page),false);});
    el.chapterGrid.append(b);
  }
  el.startButton.addEventListener('click',start);
  el.playButton.addEventListener('click',()=>S.playing?pause():play());
  el.prevButton.addEventListener('click',()=>{if(!S.started)start();navigate(S.index-1);});
  el.nextButton.addEventListener('click',()=>{if(!S.started)start();navigate(S.index+1);});
  el.overviewButton.addEventListener('click',toggleOverview);el.overviewReturn.addEventListener('click',toggleOverview);
  $('chaptersButton').addEventListener('click',openChapters);$('closeChapters').addEventListener('click',()=>el.chaptersDialog.close());
  el.chaptersDialog.addEventListener('click',e=>{if(e.target===el.chaptersDialog){const r=el.chaptersDialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)el.chaptersDialog.close();}});
  el.captionsButton.addEventListener('click',toggleCaptions);
  el.motionButton.addEventListener('click',()=>{S.reduced=!S.reduced;el.motionButton.setAttribute('aria-pressed',String(S.reduced));});
  el.volume.addEventListener('input',()=>{S.volume=Number(el.volume.value);audio.volume=S.volume;});
  el.speed.addEventListener('change',()=>setSpeed(el.speed.value));
  el.fullscreenButton.addEventListener('click',fullScreen);
  el.progress.addEventListener('input',()=>seek(Number(el.progress.value)));
  $('home').addEventListener('click',()=>{pause();navigate(0,false);});
  $('restartButton').addEventListener('click',()=>navigate(0,true));
  document.addEventListener('keydown',e=>{
    if(el.chaptersDialog.open||e.target.matches('input,select,textarea'))return;
    const key=e.key.toLowerCase();
    if([' ','arrowright','arrowleft','f','o','c'].includes(key))e.preventDefault();
    if(key===' ')S.playing?pause():play();
    else if(key==='arrowright'){if(!S.started)start();navigate(S.index+1);}
    else if(key==='arrowleft'){if(!S.started)start();navigate(S.index-1);}
    else if(key==='f')fullScreen();else if(key==='o')toggleOverview();else if(key==='c')toggleCaptions();
  });
  document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();});
  audio.addEventListener('waiting',()=>S.audioWaiting=true);
  new ResizeObserver(()=>render(performance.now())).observe(el.stage);
  setPage();loadPage(0);updatePlay();requestAnimationFrame(tick);
  // Read-only diagnostics for the local verification report.
  window.IMMUNE_PLAYER={get state(){return {...S};},get timeline(){return scenes.map(s=>({id:s.id,page:s.page,duration:s.duration,offset:s.offset,cues:s.cues.length}));},get total(){return total;},get audioReady(){return D.audioReady;}};
})();

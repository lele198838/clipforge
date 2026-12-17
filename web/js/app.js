/* ==================== ClipForge Web App ====================
 * 纯前端原型：可在无后端时用内置 mock 数据完整演示。
 * 若后端 Flask 服务在运行（http://localhost:5000），AI 与导出会自动走真实接口。
 */
(function(){
'use strict';

// ---------- 全局状态 ----------
const API_BASE = 'http://localhost:5000';
let backendOnline = false;
const S = {
  fps: 30,
  duration: 80,               // 项目总时长（秒）
  playhead: 0,
  playing: false,
  zoom: 1,                    // 时间线缩放
  pxPerSec: 8,                // 基础像素/秒
  selectedClip: null,
  tool: 'select',
  tracks: [],
  history: [],
  future: [],
};

// 轨道定义：视频 / 音频 / 字幕 / 特效
const TRACK_DEFS = [
  {id:'v2', name:'视频 2', type:'v', icon:'▣'},
  {id:'v1', name:'视频 1', type:'v', icon:'▣'},
  {id:'a1', name:'音频 1', type:'a', icon:'♪'},
  {id:'t1', name:'字幕',   type:'t', icon:'T'},
  {id:'f1', name:'特效',   type:'f', icon:'✦'},
];

// 素材库
const MEDIA = [
  {id:'m1', name:'开场_山景.mp4', dur:'00:12', type:'video', cls:'v1', badge:'MP4'},
  {id:'m2', name:'城市延时.mp4',  dur:'00:20', type:'video', cls:'v2', badge:'MP4'},
  {id:'m3', name:'产品特写.mp4',  dur:'00:15', type:'video', cls:'v3', badge:'MOV'},
  {id:'m4', name:'旁白_中文.wav',  dur:'00:48', type:'audio', cls:'a1', badge:'WAV'},
  {id:'m5', name:'背景音乐.mp3',   dur:'01:20', type:'audio', cls:'a2', badge:'MP3'},
];

// 初始时间线片段
function seedTracks(){
  S.tracks = [
    {id:'v2', clips:[
      {id:'c1', start:0,  dur:12, name:'开场_山景.mp4', type:'v', transition:'淡入淡出', filter:'明亮'},
      {id:'c2', start:14, dur:20, name:'城市延时.mp4', type:'v', sceneCut:true, transition:'溶解', filter:'电影感'},
      {id:'c3', start:36, dur:15, name:'产品特写.mp4', type:'v', transition:'推入', filter:'暖色'},
    ]},
    {id:'v1', clips:[
      {id:'c4', start:56, dur:18, name:'结尾_Logo.mp4', type:'v'},
    ]},
    {id:'a1', clips:[
      {id:'c5', start:0, dur:48, name:'旁白_中文.wav', type:'a'},
      {id:'c6', start:0, dur:80, name:'背景音乐.mp3', type:'a'},
    ]},
    {id:'t1', clips:[]},
    {id:'f1', clips:[]},
  ];
}

// ---------- DOM 快捷 ----------
const $ = sel => document.querySelector(sel);
const $$ = sel => Array.from(document.querySelectorAll(sel));
const tracksScroll = $('#tracksScroll');
const tracksEl = $('#tracks');
const headersEl = $('#trackHeaders');
const rulerEl = $('#timeRuler');
const playheadEl = $('#playhead');

function pps(){ return S.pxPerSec * S.zoom; }
function secToX(s){ return s * pps(); }
function fmtTC(sec){
  const f = Math.floor((sec % 1) * S.fps);
  const s = Math.floor(sec) % 60;
  const m = Math.floor(sec/60) % 60;
  const h = Math.floor(sec/3600);
  return `${p2(h)}:${p2(m)}:${p2(s)}:${p2(f)}`;
}
function fmtShort(sec){
  const s = Math.floor(sec)%60, m=Math.floor(sec/60);
  return `${p2(m)}:${p2(s)}`;
}
function p2(n){ return String(n).padStart(2,'0'); }

// ---------- 快照（撤销/重做） ----------
function snapshot(){
  S.history.push(JSON.stringify(S.tracks));
  if(S.history.length>50) S.history.shift();
  S.future = [];
}
function restore(json){ S.tracks = JSON.parse(json); renderAll(); }
function undo(){ if(S.history.length){ S.future.push(JSON.stringify(S.tracks)); restore(S.history.pop()); toast('已撤销'); } }
function redo(){ if(S.future.length){ S.history.push(JSON.stringify(S.tracks)); restore(S.future.pop()); toast('已重做'); } }

// ---------- 渲染 ----------
function renderAll(){ renderHeaders(); renderRuler(); renderTracks(); updateStatus(); }

function renderHeaders(){
  headersEl.innerHTML = TRACK_DEFS.map(t=>`
    <div class="track-header">
      <div class="th-top">
        <span class="th-icon">${t.icon}</span>
        <span class="th-name">${t.name}</span>
        <span class="th-ctrl">
          <button class="${'lock_'+t.id===''? '':''}" data-lock="${t.id}" title="锁定">🔒</button>
          <button class="${'mute_'+t.id===''? '':''}" data-mute="${t.id}" title="静音">M</button>
        </span>
      </div>
    </div>`).join('');
  $$('[data-mute]').forEach(b=>b.onclick=()=>{b.classList.toggle('on');toast('轨道静音已切换')});
  $$('[data-lock]').forEach(b=>b.onclick=()=>{b.classList.toggle('on');toast('轨道锁定已切换')});
}

function renderRuler(){
  const totalW = secToX(S.duration) + 100;
  let html = '';
  const step = S.zoom>1.4?5:(S.zoom<0.7?20:10);
  for(let t=0;t<=S.duration;t+=step){
    html += `<div class="ruler-tick" style="left:${secToX(t)}px">${fmtShort(t)}</div>`;
  }
  rulerEl.innerHTML = html;
  rulerEl.style.width = totalW+'px';
  tracksEl.style.width = totalW+'px';
}

function renderTracks(){
  const rows = TRACK_DEFS.map(td=>{
    const track = S.tracks.find(t=>t.id===td.id) || {clips:[]};
    const clipsHtml = track.clips.map(c=>{
      const cls = ['clip', c.type, c.selected?'selected':'', c.silence?'silence':'', c.sceneCut?'scene-cut':'', c.filter?'has-filter':''].filter(Boolean).join(' ');
      let badges='';
      if(c.transition || c.filter){
        badges='<div class="fx-badges">'+
          (c.filter?`<span class="fx-badge fl">${(FILTERS.find(f=>f[0]===c.filter)||[])[2]||'滤'}</span>`:'')+
          (c.transition?`<span class="fx-badge tr">${(TRANSITIONS.find(t=>t[0]===c.transition)||[])[2]||'转'}</span>`:'')+
          '</div>';
      }
      return `<div class="${cls}" data-id="${c.id}" style="left:${secToX(c.start)}px;width:${Math.max(secToX(c.dur),22)}px">
        <div class="clip-name">${c.name}</div>
        <div class="clip-meta">${fmtShort(c.dur)}</div>
        ${badges}
      </div>`;
    }).join('');
    return `<div class="track">${clipsHtml}</div>`;
  }).join('');
  tracksEl.innerHTML = rows;
  bindClips();
  positionPlayhead();
}

function positionPlayhead(){
  playheadEl.style.left = secToX(S.playhead)+'px';
}

function updateStatus(){
  const count = S.tracks.reduce((n,t)=>n+t.clips.length,0);
  $('#statusClipCount').textContent = count+' 个片段';
  $('#statusTime').textContent = fmtShort(S.playhead);
  $('#timecode').textContent = fmtTC(S.playhead);
  const ratio = S.duration? S.playhead/S.duration : 0;
  $('#progressFill').style.width = (ratio*100)+'%';
  if(window.__syncScrub) window.__syncScrub();
}

// ---------- 片段交互 ----------
function bindClips(){
  $$('.clip').forEach(el=>{
    el.addEventListener('mousedown', onClipMouseDown);
    el.addEventListener('click', e=>{ e.stopPropagation(); selectClip(el.dataset.id); });
  });
  tracksEl.addEventListener('click', ()=>selectClip(null));
}
function findClip(id){
  for(const t of S.tracks){ const c=t.clips.find(c=>c.id===id); if(c) return c; }
  return null;
}
function selectClip(id){
  S.tracks.forEach(t=>t.clips.forEach(c=>c.selected=(c.id===id)));
  S.selectedClip = id;
  $$('.clip').forEach(el=>el.classList.toggle('selected', el.dataset.id===id));
  renderInspector();
}
function renderInspector(){
  const c = S.selectedClip ? findClip(S.selectedClip) : null;
  if(!c){
    $('#inspectEmpty').hidden=false; $('#inspectBody').hidden=true;
    return;
  }
  $('#inspectEmpty').hidden=true; $('#inspectBody').hidden=false;
  $('#inspectTitle').textContent = '片段属性 · '+({v:'视频',a:'音频',t:'字幕',f:'特效'}[c.type]||'片段');
  $('#propName').value = c.name||'';
  $('#propStart').value = fmtShort(c.start);
  $('#propDur').value = fmtShort(c.dur);
  if($('#propTrans')) $('#propTrans').value = c.transition||'无';
  const trRow=$('#propTrans')&&$('#propTrans').closest('.prop-group');
  if(trRow) trRow.style.opacity = c.type==='v'?'1':'.45';
}
function onClipMouseDown(e){
  if(S.tool==='split'){ e.preventDefault(); splitClipAt(this.dataset.id, e.offsetX); return; }
  if(e.button!==0) return;
  const id=this.dataset.id;
  selectClip(id);
  const c=findClip(id);
  if(!c) return;
  const startX=e.clientX;
  const origStart=c.start;
  const track = S.tracks.find(t=>t.clips.includes(c));
  if(S.tool==='trim'){
    // 修剪右边缘
    const origDur=c.dur;
    snapshot();
    const move=ev=>{ const d=(ev.clientX-startX)/pps(); c.dur=Math.max(0.5,origDur+d); renderTracks(); };
    const up=()=>{ window.removeEventListener('mousemove',move); window.removeEventListener('mouseup',up); renderInspector(); };
    window.addEventListener('mousemove',move); window.addEventListener('mouseup',up);
    e.preventDefault(); return;
  }
  // 默认移动片段
  snapshot();
  const move=ev=>{
    const d=(ev.clientX-startX)/pps();
    c.start=Math.max(0, origStart+d);
    renderTracks();
  };
  const up=()=>{
    window.removeEventListener('mousemove',move); window.removeEventListener('mouseup',up);
    renderInspector(); toast('片段已移动');
  };
  window.addEventListener('mousemove',move); window.addEventListener('mouseup',up);
  e.preventDefault();
}
function splitClipAt(id, offsetX){
  const c=findClip(id); if(!c) return;
  const t=S.tracks.find(t=>t.clips.includes(c));
  const splitSec = offsetX/pps();
  if(splitSec<0.5 || splitSec>c.dur-0.5) return;
  snapshot();
  const right={...c, id:uid(), start:c.start+splitSec, dur:c.dur-splitSec, name:c.name+' (2)', selected:false};
  c.dur=splitSec;
  t.clips.push(right);
  renderAll(); toast('已分割片段');
}
function uid(){ return 'c'+Math.random().toString(36).slice(2,8); }
function deleteSelected(){
  if(!S.selectedClip) return;
  snapshot();
  S.tracks.forEach(t=>t.clips=t.clips.filter(c=>c.id!==S.selectedClip));
  S.selectedClip=null; renderAll(); renderInspector(); toast('已删除片段');
}

// ---------- 播放器 ----------
let playTimer=null;
function togglePlay(){
  S.playing=!S.playing;
  $('#btnPlay').textContent=S.playing?'❚❚':'▶';
  $('#playOverlay').classList.toggle('show',S.playing);
  if(S.playing){
    let last=performance.now();
    playTimer=setInterval(()=>{
      const now=performance.now(), dt=(now-last)/1000; last=now;
      S.playhead+=dt;
      if(S.playhead>=S.duration){ S.playhead=S.duration; togglePlay(); }
      positionPlayhead(); updateStatus(); updateSceneVisual();
    },50);
  } else { clearInterval(playTimer); }
}
function seek(sec){
  S.playhead=Math.max(0,Math.min(S.duration,sec));
  positionPlayhead(); updateStatus(); updateSceneVisual();
}
function updateSceneVisual(){
  // 根据播放头所在片段切换字幕
  const t=S.tracks.find(t=>t.id==='t1');
  const sub=t&&t.clips.find(c=>S.playhead>=c.start&&S.playhead<c.start+c.dur);
  $('#sceneSubtitle').textContent = sub? sub.name : '这里会显示自动生成的字幕';
  $('#sceneSubtitle').style.display = sub?'block':'none';
  // 应用当前视频片段的滤镜到预览区
  const vis=$('#sceneVisual'); if(!vis) return;
  FILTERS.forEach(f=>vis.classList.remove(f[1]));
  const cur=videoClips().find(c=>S.playhead>=c.start&&S.playhead<c.start+c.dur);
  if(cur && cur.filter){
    const def=FILTERS.find(f=>f[0]===cur.filter);
    if(def) vis.classList.add(def[1]);
  }
}

// 时间线点击定位
tracksEl.addEventListener('mousedown', e=>{
  if(e.target.closest('.clip')) return;
  if(S.tool!=='select') return;
  const rect=tracksEl.getBoundingClientRect();
  seek((e.clientX-rect.left+tracksEl.parentElement.scrollLeft)/pps());
});

// ---------- 素材拖放 ----------
$$('.media-item').forEach(el=>{
  el.addEventListener('dragstart', e=>{ e.dataTransfer.setData('text/media', el.dataset.id); });
  el.addEventListener('dblclick', ()=>addMediaToTimeline(el.dataset.id));
});
tracksEl.addEventListener('dragover', e=>e.preventDefault());
tracksEl.addEventListener('drop', e=>{
  e.preventDefault();
  const id=e.dataTransfer.getData('text/media'); if(!id) return;
  const m=MEDIA.find(x=>x.id===id); if(!m) return;
  const rect=tracksEl.getBoundingClientRect();
  const start=(e.clientX-rect.left+tracksEl.parentElement.scrollLeft)/pps();
  addMediaToTimeline(id, Math.max(0,start));
});
function addMediaToTimeline(id, start){
  const m=MEDIA.find(x=>x.id===id); if(!m) return;
  snapshot();
  const dur=parseDur(m.dur);
  const targetId = m.type==='audio'?'a1':'v1';
  const t=S.tracks.find(t=>t.id===targetId);
  t.clips.push({id:uid(), start:start??S.playhead, dur, name:m.name, type:m.type==='audio'?'a':'v'});
  renderAll(); toast('已添加「'+m.name+'」到时间线');
}
function parseDur(s){ const [m,sec]=s.split(':').map(Number); return m*60+sec; }

// ---------- AI 功能 ----------
async function callAI(action, payload){
  if(!backendOnline) return mockAI(action, payload);
  try{
    const r=await fetch(API_BASE+'/api/'+action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload||{})});
    if(!r.ok) throw new Error('HTTP '+r.status);
    return await r.json();
  }catch(e){ console.warn('后端不可用，使用 mock',e); return mockAI(action,payload); }
}
function mockAI(action, p){
  return new Promise(res=>setTimeout(()=>{
    if(action==='transcribe') res({ok:true, mode:'mock', subtitles:[
      {start:0,dur:4,text:'欢迎大家来到今天的和产品分享会'},
      {start:4,dur:5,text:'今天我们来看一下这个全新的 AI 剪辑工作台'},
      {start:10,dur:6,text:'它可以自动转写字幕、去除静音和检测场景'},
    ]});
    if(action==='detect-silence') res({ok:true, mode:'mock', silences:[
      {start:9.2,dur:2.1},{start:22.5,dur:1.6},{start:41.0,dur:3.4}
    ], fillers:[{start:30.1,dur:.5,word:'嗯'}]});
    if(action==='detect-scenes') res({ok:true, mode:'mock', scenes:[
      {start:0,dur:12,score:72},{start:14,dur:20,score:91},{start:36,dur:15,score:64},{start:56,dur:18,score:85}
    ]});
    if(action==='agent') res({ok:true, mode:'mock', plan:agentPlanFor(p.text||'')});
    if(action==='export') res({ok:true, mode:'mock', url:'', log:'Mock 导出完成（未调用 ffmpeg）'});
    if(action==='tts'){
      const text=(p.text||'').trim();
      const sents=text.split(/[。！？!?\n]+/).map(s=>s.trim()).filter(s=>s.length>2);
      let cur=0;
      const subs=(sents.length?sents:[text]).map(s=>{
        const d=Math.max(1.2, s.replace(/[^\u4e00-\u9fff]/g,'').length/4.6 + s.length/40);
        const o={start:+cur.toFixed(2),dur:+d.toFixed(2),text:s}; cur+=d+0.18; return o;
      });
      res({ok:true, mode:'mock', voice:p.voice, duration:+cur.toFixed(2), audioPath:'', subtitles:subs});
    }
    if(action==='auto-edit'){
      const script=(p.script||'').trim();
      const sents=script.split(/[。！？!?\n]+/).map(s=>s.trim()).filter(s=>s.length>2);
      const vids=(p.media||[]).filter(m=>m.type==='video');
      const pool=vids.length?vids:[{id:'m1',name:'开场_山景.mp4',dur:'00:12'},{id:'m2',name:'城市延时.mp4',dur:'00:20'},{id:'m3',name:'产品特写.mp4',dur:'00:15'}];
      const per={fast:3,medium:4.5,slow:6.5}[p.pace]||4.5;
      const trans=['溶解','淡入淡出','推入','缩放','擦除'];
      let cur=0;
      const clips=(sents.length?sents:['精彩镜头']).map((s,i)=>{
        const m=pool[i%pool.length];
        const o={start:+cur.toFixed(2),dur:per,name:m.name,mediaId:m.id,transition:trans[i%trans.length]};
        cur+=per; return o;
      });
      const subs=(sents.length?sents:['精彩镜头']).map((s,i)=>({start:+(i*per).toFixed(2),dur:per,text:s}));
      res({ok:true, mode:'mock', duration:+cur.toFixed(2), clips, subtitles:subs,
           audio:null, transitions:trans.slice(0,Math.min(5,clips.length)),
           summary:`根据 ${clips.length} 句文稿，从 ${pool.length} 个视频素材中选镜排列，节奏 ${p.pace}，共 ${clips.length} 个镜头。`});
    }
  }, 800));
}
function agentPlanFor(text){
  const steps=[];
  if(/静音|silence/i.test(text)) steps.push({op:'detect-silence',desc:'检测并剪切静音段'});
  if(/字幕|转写|subtitle|caption/i.test(text)) steps.push({op:'transcribe',desc:'生成中文字幕轨'});
  if(/精彩|高光|highlight|短片|60/i.test(text)) steps.push({op:'detect-scenes',desc:'挑选高分场景生成短片'});
  if(/口癖|填充词|嗯|啊/.test(text)) steps.push({op:'remove-fillers',desc:'去除口癖词'});
  if(!steps.length) steps.push({op:'transcribe',desc:'生成字幕'}, {op:'detect-silence',desc:'优化节奏'});
  return steps;
}
// 显示进度并执行异步任务；任务完成/失败都会自动收尾进度条。
async function withProgress(id, taskFn){
  const el=$('#prog-'+id);
  if(!el) return taskFn();
  el.innerHTML='<div class="bar" style="width:0"></div>';
  const bar=el.firstElementChild; let w=0;
  const timer=setInterval(()=>{ w=Math.min(90,w+8); bar.style.width=w+'%'; },90);
  try{
    const res=await taskFn();
    bar.style.width='100%';
    return res;
  }catch(err){
    console.error('task failed',err);
    bar.style.background='var(--red)';
    throw err;
  }finally{
    clearInterval(timer);
    setTimeout(()=>{ if(el) el.innerHTML=''; },650);
  }
}
function showAIResult(title, lines){
  const box=$('#aiResult'); box.hidden=false;
  box.innerHTML=`<div class="r-title">${title}</div>`+lines.map(l=>`<div>• ${l}</div>`).join('');
  box.scrollIntoView({behavior:'smooth',block:'nearest'});
}
async function handleAI(action, btn){
  btn.disabled=true;
  try{
    const res=await withProgress(action, async()=>{
      if(action==='transcribe') return callAI('transcribe',{language:$('#subLang').value});
      if(action==='detect-silence') return callAI('detect-silence',{minSilence:+$('#silMin').value,removeFillers:$('#silFiller').checked});
      if(action==='detect-scenes') return callAI('detect-scenes',{mode:$('#sceneMode').value});
      if(action==='tts') return callAI('tts',{text:$('#scriptText').value.trim(),voice:$('#ttsVoice').value,rate:+$('#ttsRate').value});
      if(action==='auto-edit'){
        const text=$('#scriptText').value.trim() || $('#scriptTopic').value.trim();
        if(!text) throw new Error('请先生成文稿或输入主题');
        return callAI('auto-edit',{script:text,media:MEDIA.map(m=>({id:m.id,name:m.name,dur:m.dur,type:m.type})),pace:$('#autoPace').value,useTts:$('#autoVoice').checked});
      }
    });
    if(res) applyAIResult(action,res);
  }catch(err){ toast(err.message||'执行失败'); }
  finally{ btn.disabled=false; }
}
function applyAIResult(action,res){
  snapshot();
  if(action==='transcribe'){
    const t=S.tracks.find(t=>t.id==='t1');
    t.clips=[];
    (res.subtitles||[]).forEach((s,i)=>t.clips.push({id:uid(),start:s.start,dur:s.dur,name:s.text,type:'t'}));
    renderAll();
    showAIResult('字幕已生成（'+res.mode+'）',(res.subtitles||[]).map(s=>`${fmtShort(s.start)} ${s.text}`));
    toast('已生成 '+t.clips.length+' 条字幕');
  }
  if(action==='detect-silence'){
    const t=S.tracks.find(t=>t.id==='a1');
    (res.silences||[]).forEach(s=>t.clips.push({id:uid(),start:s.start,dur:s.dur,name:'静音 '+fmtShort(s.dur),type:'a',silence:true}));
    renderAll();
    const lines=(res.silences||[]).map(s=>`静音 ${fmtShort(s.start)} 持续 ${s.dur}s`);
    if((res.fillers||[]).length) lines.push('口癖词 '+(res.fillers||[]).length+' 处');
    showAIResult('静音分析完成（'+res.mode+'）',lines);
    toast('标记 '+(res.silences||[]).length+' 处静音');
  }
  if(action==='detect-scenes'){
    const t=S.tracks.find(t=>t.id==='f1');
    (res.scenes||[]).forEach((s,i)=>t.clips.push({id:uid(),start:s.start,dur:s.dur,name:'场景'+(i+1)+' · '+s.score+'分',type:'f',sceneCut:true}));
    renderAll();
    showAIResult('场景分析完成（'+res.mode+'）',(res.scenes||[]).map(s=>`场景 ${fmtShort(s.start)} 精彩度 ${s.score}`));
    toast('检测到 '+(res.scenes||[]).length+' 个场景');
  }
  if(action==='tts'){
    // 配音轨（音频） + 与语音对齐的字幕轨
    const dur=res.duration||10;
    const a=S.tracks.find(t=>t.id==='a1');
    a.clips=a.clips.filter(c=>!c.tts); // 替换旧的 TTS 配音
    a.clips.push({id:uid(),start:0,dur,name:'AI配音 · '+voiceLabel(res.voice),type:'a',tts:true});
    const t=S.tracks.find(t=>t.id==='t1');
    t.clips=[];
    (res.subtitles||[]).forEach(s=>t.clips.push({id:uid(),start:s.start,dur:s.dur,name:s.text,type:'t'}));
    S.duration=Math.max(S.duration, Math.ceil(dur+2));
    renderAll();
    showAIResult('配音已生成（'+res.mode+'）',
      [`音色：${voiceLabel(res.voice)}`,`时长：${fmtShort(dur)}`,
       `已生成 ${t.clips.length} 条同步字幕`, res.audioPath?'音频：'+res.audioPath:'Mock 模式：仅生成时间轴占位']);
    toast('配音已生成并加入音轨');
  }
  if(action==='auto-edit'){
    applyAutoEdit(res);
  }
}
function voiceLabel(v){
  return ({'zh-CN-XiaoxiaoNeural':'晓晓','zh-CN-YunxiNeural':'云希','zh-CN-YunjianNeural':'云健'})[v]||v||'默认';
}
// 把自动成片计划应用为完整时间线
function applyAutoEdit(res){
  // 视频轨：V1 按计划排布镜头
  const v1=S.tracks.find(t=>t.id==='v1');
  const v2=S.tracks.find(t=>t.id==='v2');
  v1.clips=[]; v2.clips=[];
  (res.clips||[]).forEach((c,i)=>{
    const m=MEDIA.find(x=>x.id===c.mediaId);
    const cls=m?m.cls:'v1';
    const target=(i%2===0)?v1:v2; // 交替分布到两条视频轨，形成层次
    target.clips.push({id:uid(),start:c.start,dur:c.dur,name:c.name,type:'v',
      transition:c.transition, filter:cls==='v2'?'电影感':'明亮'});
  });
  // 字幕轨
  const t=S.tracks.find(t=>t.id==='t1');
  t.clips=(res.subtitles||[]).map(s=>({id:uid(),start:s.start,dur:s.dur,name:s.text,type:'t'}));
  // 音频轨：背景音乐铺底
  const a=S.tracks.find(t=>t.id==='a1');
  const bgm=MEDIA.find(m=>m.type==='audio'&&m.name.includes('背景'));
  a.clips=[];
  if(bgm) a.clips.push({id:uid(),start:0,dur:res.duration,name:bgm.name,type:'a'});
  if(res.voiceover) a.clips.push({id:uid(),start:0,dur:res.duration,name:'AI配音（文稿）',type:'a',tts:true});
  S.duration=Math.max(20, Math.ceil((res.duration||40)+2));
  S.playhead=0;
  renderAll();
  showAIResult('自动成片完成（'+res.mode+'）',[res.summary||'已生成时间线',
    '镜头数：'+(res.clips||[]).length,'转场：'+(res.transitions||[]).join(' / '),
    '所有改动可撤销']);
  toast('🎞️ 已自动生成完整时间线');
  seek(0);
}

// ---------- Agent 对话 ----------
function sendAgent(){
  const input=$('#agentInput'); const text=input.value.trim(); if(!text) return;
  input.value='';
  appendMsg('user',text);
  appendMsg('agent','正在分析你的剪辑意图…');
  callAI('agent',{text}).then(res=>{
    const steps=res.plan||[];
    const box=$('#agentPlan'); box.hidden=false;
    box.innerHTML=`<div class="plan-title">📋 剪辑计划（${steps.length} 步，可撤销）</div>`+
      steps.map((s,i)=>`<div>${i+1}. ${s.desc}</div>`).join('')+
      `<button id="applyPlan">▶ 执行计划</button>`;
    $('#applyPlan').onclick=()=>applyPlan(steps);
  });
}
function appendMsg(who,html){
  const box=$('#agentChat'); const d=document.createElement('div');
  d.className='msg '+who; d.innerHTML=html; box.appendChild(d); box.scrollTop=box.scrollHeight;
}
async function applyPlan(steps){
  snapshot();
  for(const s of steps){
    if(s.op==='transcribe'){
      const r=await callAI('transcribe',{language:'zh'});
      const t=S.tracks.find(t=>t.id==='t1'); t.clips=[];
      (r.subtitles||[]).forEach(x=>t.clips.push({id:uid(),start:x.start,dur:x.dur,name:x.text,type:'t'}));
    }
    if(s.op==='detect-silence'){
      const r=await callAI('detect-silence',{});
      const t=S.tracks.find(t=>t.id==='a1');
      (r.silences||[]).forEach(x=>t.clips.push({id:uid(),start:x.start,dur:x.dur,name:'静音',type:'a',silence:true}));
    }
    if(s.op==='detect-scenes'){
      const r=await callAI('detect-scenes',{mode:'shorts'});
      const t=S.tracks.find(t=>t.id==='f1');
      (r.scenes||[]).forEach((x,i)=>t.clips.push({id:uid(),start:x.start,dur:x.dur,name:'精选场景'+(i+1),type:'f'}));
    }
  }
  renderAll();
  appendMsg('agent','✅ 计划已执行完成，共 '+steps.length+' 步。所有改动可通过撤销回退。');
  toast('Agent 计划已执行');
}

// ---------- 导出 ----------
function openExport(){ $('#exportModal').hidden=false; }
function closeExport(){ $('#exportModal').hidden=true; }
async function startExport(){
  const fill=$('#exportBarFill'), log=$('#exportLog');
  fill.style.width='0'; log.textContent='正在准备渲染…';
  const r=await callAI('export',{preset:$('#expPreset').value,format:$('#expFormat').value});
  let w=0;
  const timer=setInterval(()=>{
    w=Math.min(100,w+7); fill.style.width=w+'%';
    log.textContent=w<100?('渲染中 '+w+'% · '+r.mode):'✅ 导出完成'+(r.url?' · '+r.url:'');
    if(w>=100){clearInterval(timer); toast('导出完成');}
  },120);
}

// ---------- 提示 ----------
let toastTimer;
function toast(msg){
  const t=$('#toast'); t.textContent=msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer=setTimeout(()=>t.classList.remove('show'),1800);
}

// ---------- 顶部下拉菜单 ----------
function closeAllMenus(){
  $$('.dropdown').forEach(d=>d.classList.remove('show'));
  $$('.menu-btn').forEach(b=>b.classList.remove('open'));
}
function initMenus(){
  $$('.menu-group').forEach(g=>{
    const btn=g.querySelector('.menu-btn');
    const dd=g.querySelector('.dropdown');
    btn.addEventListener('click', e=>{
      e.stopPropagation();
      const willOpen=!dd.classList.contains('show');
      closeAllMenus();
      if(willOpen){ dd.classList.add('show'); btn.classList.add('open'); }
    });
    dd.querySelectorAll('button[data-act]').forEach(item=>{
      item.addEventListener('click', e=>{ e.stopPropagation(); closeAllMenus(); handleMenuAction(item.dataset.act); });
    });
  });
  document.addEventListener('click', closeAllMenus);
}
function handleMenuAction(act){
  switch(act){
    case 'new': if(confirm('新建项目？当前未保存的更改将丢失。')){ seedTracks(); S.playhead=0; renderAll(); renderInspector(); toast('已新建项目'); } break;
    case 'open': $('#importTrigger').click(); toast('打开项目（请选择 .json 文件）'); break;
    case 'save': {
      const data={name:$('#projectTitle').textContent,fps:S.fps,duration:S.duration,tracks:S.tracks};
      const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});
      const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download='clipforge-project.json'; a.click();
      toast('项目已保存为 JSON');
      break;
    }
    case 'import': toast('请从左侧素材库拖入素材，或双击素材添加到时间线'); switchTab('media'); break;
    case 'export': openExport(); break;
    case 'undo': undo(); break;
    case 'redo': redo(); break;
    case 'split': if(S.selectedClip){const c=findClip(S.selectedClip); if(c)splitClipAt(S.selectedClip, secToX(c.dur/2));} else toast('请先选中一个片段'); break;
    // 说明：splitClipAt 的 offsetX 是相对片段左边的像素，secToX(c.dur/2) 正确传入像素值
    case 'delete': deleteSelected(); break;
    case 'ai-script': switchRTab('ai'); $('#scriptTopic').focus(); $('#scriptTopic').scrollIntoView({behavior:'smooth',block:'center'}); break;
    case 'ai-tts': switchRTab('ai'); const bV=document.querySelector('.ai-run[data-ai="tts"]'); bV&&bV.click(); break;
    case 'ai-autoedit': switchRTab('ai'); const bA=document.querySelector('.ai-run[data-ai="auto-edit"]'); bA&&bA.click(); break;
    case 'ai-transcribe': switchRTab('ai'); const bT=document.querySelector('.ai-run[data-ai="transcribe"]'); bT&&bT.click(); break;
    case 'ai-silence': switchRTab('ai'); const bS=document.querySelector('.ai-run[data-ai="silence"]'); bS&&bS.click(); break;
    case 'ai-scenes': switchRTab('ai'); const bC=document.querySelector('.ai-run[data-ai="scenes"]'); bC&&bC.click(); break;
    case 'ai-agent': switchRTab('agent'); $('#agentInput').focus(); break;
    case 'view-safe': $('#playerStage').querySelector('.safe-frame').classList.toggle('show'); break;
    case 'view-fullscreen': toast('全屏预览（原型）'); break;
    case 'panel-ai': switchRTab('ai'); break;
    case 'panel-inspect': switchRTab('inspect'); break;
    case 'panel-agent': switchRTab('agent'); break;
  }
}
function switchTab(name){
  const b=document.querySelector(`.tab[data-tab="${name}"]`); if(b)b.click();
}
function switchRTab(name){
  const b=document.querySelector(`.r-tab[data-rtab="${name}"]`); if(b)b.click();
}

// ---------- 可交互进度条（点击 + 拖动 scrub） ----------
function initScrubBar(){
  const bar=$('#scrubBar'), handle=$('#scrubHandle'), tip=$('#scrubTip');
  let dragging=false;
  function ratioFromEvent(e){
    const r=bar.getBoundingClientRect();
    return Math.max(0,Math.min(1,(e.clientX-r.left)/r.width));
  }
  function updateFromEvent(e){
    const ratio=ratioFromEvent(e);
    seek(ratio*S.duration);
    handle.style.left=(ratio*100)+'%';
    tip.style.left=(ratio*100)+'%';
    tip.textContent=fmtShort(ratio*S.duration);
  }
  bar.addEventListener('mousedown', e=>{ dragging=true; bar.classList.add('dragging'); updateFromEvent(e); e.preventDefault(); });
  window.addEventListener('mousemove', e=>{ if(dragging) updateFromEvent(e); });
  window.addEventListener('mouseup', ()=>{ if(dragging){ dragging=false; bar.classList.remove('dragging'); } });
  bar.addEventListener('mousemove', e=>{
    if(dragging) return;
    const ratio=ratioFromEvent(e);
    tip.style.left=(ratio*100)+'%'; tip.textContent=fmtShort(ratio*S.duration);
  });
  // 与播放头同步：在 updateStatus 之外单独同步手柄
  window.__syncScrub = ()=>{
    const ratio=S.duration? S.playhead/S.duration:0;
    handle.style.left=(ratio*100)+'%';
  };
  window.__syncScrub();
}

// ---------- AI 文稿生成 ----------
function makeScript(topic, style, len){
  topic=(topic||'这个话题').trim();
  const counts={short:4, medium:7, long:11};
  const n=counts[len]||7;
  const hooks={
    '口播稿': (t)=>`大家好，今天我们来聊聊「${t}」。`,
    '分镜脚本': (t)=>`【开场画面】主题：${t}`,
    '短视频文案': (t)=>`${t}，这件事你一定要知道。`,
    '教程解说': (t)=>`这一节带你一步步了解「${t}」。`
  };
  const body=[
    `为什么「${topic}」现在这么重要？因为它正在改变我们的工作方式。`,
    '第一，它能把原本复杂的流程变得简单直观，人人都能上手。',
    '第二，它大幅提升了效率，把时间留给真正需要创造的环节。',
    '第三，本地处理意味着你的数据更安全，隐私完全掌握在自己手里。',
    '我们来看一个实际例子，看看它在真实场景里是如何发挥作用的。',
    '你会发现，工具的价值不在于功能有多多，而在于是否真正解决问题。',
    '关键是要动手尝试，从一个小目标开始，逐步找到最适合自己的节奏。',
    '记住，好的工作流不是一天建成的，持续迭代才是关键。',
    '最后，把今天学到的用起来，你一定会看到不一样的结果。',
    '感谢观看，如果对你有帮助，欢迎点赞和关注。'
  ];
  const lines=[hooks[style]?hooks[style](topic):hooks['口播稿'](topic)];
  for(let i=0;i<n-1 && i<body.length;i++) lines.push(body[i]);
  if(style==='分镜脚本'){
    return lines.map((l,i)=>`镜头 ${String(i+1).padStart(2,'0')}（${fmtShort(i*6)}–${fmtShort((i+1)*6)}）\n  画面：${['远景建立','中景讲解','特写演示','图表动画','实拍素材'][i%5]}\n  旁白：${l}`).join('\n\n');
  }
  if(style==='短视频文案'){
    return lines.map((l,i)=>`${i+1}. ${l}`).join('\n');
  }
  return lines.join('\n\n');
}
async function generateScript(btn){
  const topic=$('#scriptTopic').value.trim();
  if(!topic){ toast('请先输入视频主题'); $('#scriptTopic').focus(); return; }
  btn.disabled=true;
  withProgress('script', async()=>{
    const text=makeScript(topic,$('#scriptStyle').value,$('#scriptLen').value);
    $('#scriptText').value=text;
    $('#scriptOutput').hidden=false;
    $('#scriptOutput').scrollIntoView({behavior:'smooth',block:'nearest'});
    toast('文稿已生成');
  }).finally(()=>btn.disabled=false);
}
function scriptToSubtitles(){
  const text=$('#scriptText').value.trim();
  if(!text){ toast('文稿为空'); return; }
  // 按段落/编号拆句，每句生成一个字幕片段
  let parts=text.split(/\n\n+/).map(s=>s.replace(/^\s*\d+\.\s*/,'').replace(/镜头\s*\d+.*?\n\s*画面：.*?\n\s*旁白：/s,'').trim()).filter(Boolean);
  if(parts.length<2) parts=text.split(/[。！？\n]/).map(s=>s.trim()).filter(s=>s.length>3);
  snapshot();
  const t=S.tracks.find(t=>t.id==='t1'); t.clips=[];
  const per=Math.min(6, Math.max(3, S.duration/Math.max(parts.length,1)));
  parts.forEach((p,i)=>{
    const start=Math.min(S.duration-2, i*per);
    t.clips.push({id:uid(),start,dur:Math.max(2,per-0.4),name:p.slice(0,40),type:'t'});
  });
  renderAll();
  toast('已将 '+parts.length+' 句文稿应用为字幕轨');
  switchRTab('ai');
}

// ---------- 转场 / 滤镜 / 模板 ----------
// 名称 → 预览 CSS class / 徽标
const TRANSITIONS=[['淡入淡出','trans-fade','淡入'],['溶解','trans-dissolve','溶解'],['擦除','trans-wipe','擦除'],
  ['推入','trans-push','推入'],['缩放','trans-zoom','缩放'],['旋转','trans-zoom','旋转']];
const FILTERS=[['明亮','fx-bright','亮'],['暖色','fx-warm','暖'],['冷色','fx-cool','冷'],
  ['电影感','fx-cinema','影'],['复古','fx-retro','旧'],['锐化','fx-sharp','锐']];
const TEMPLATES={
  'Vlog 开场':{transitions:'溶解',filter:'暖色',pace:null},
  '产品展示':{transitions:'推入',filter:'电影感',pace:null},
  '访谈访谈':{transitions:'淡入淡出',filter:'明亮',pace:null},
  '教程讲解':{transitions:'擦除',filter:'锐化',pace:null},
  '短片卡点':{transitions:'缩放',filter:'电影感',pace:'fast'},
  '字幕模板':{transitions:'溶解',filter:null,pace:null,subtitle:true},
};
function videoClips(){
  const vIds=TRACK_DEFS.filter(t=>t.type==='v').map(t=>t.id);
  return S.tracks.filter(t=>vIds.includes(t.id)).flatMap(t=>t.clips);
}
function applyTransition(name){
  const def=TRANSITIONS.find(t=>t[0]===name); if(!def) return;
  snapshot();
  const sel=S.selectedClip?findClip(S.selectedClip):null;
  const targets=sel&&sel.type==='v'?[sel]:videoClips();
  if(!targets.length){ toast('时间线上没有视频片段'); return; }
  targets.forEach(c=>c.transition=name);
  renderAll();
  markPreset('#transitionList',name);
  toast(`已对 ${targets.length} 个片段应用「${name}」转场`);
  previewFx(def[1]);
}
function applyFilter(name){
  const def=FILTERS.find(t=>t[0]===name); if(!def) return;
  snapshot();
  const sel=S.selectedClip?findClip(S.selectedClip):null;
  const targets=sel&&sel.type==='v'?[sel]:videoClips();
  if(!targets.length){ toast('时间线上没有视频片段'); return; }
  targets.forEach(c=>c.filter=name);
  renderAll();
  markPreset('#filterList',name);
  updateSceneVisual();
  toast(`已对 ${targets.length} 个片段应用「${name}」滤镜`);
}
function applyTemplate(name){
  const tpl=TEMPLATES[name]; if(!tpl){ toast('未知模板'); return; }
  snapshot();
  const vids=videoClips();
  if(!vids.length){ toast('时间线上没有视频片段，请先添加素材'); return; }
  vids.forEach(c=>{
    if(tpl.transitions) c.transition=tpl.transitions;
    if(tpl.filter) c.filter=tpl.filter; else c.filter=undefined;
  });
  if(tpl.subtitle && !(S.tracks.find(t=>t.id==='t1').clips.length)){
    const t=S.tracks.find(t=>t.id==='t1');
    t.clips=[{id:uid(),start:0,dur:Math.min(S.duration,8),name:'双击编辑字幕',type:'t'}];
  }
  renderAll(); updateSceneVisual();
  markPreset('#templateList',name);
  toast(`已套用「${name}」模板（转场+滤镜${tpl.subtitle?'+字幕':''}）`);
  previewFx((TRANSITIONS.find(x=>x[0]===tpl.transitions)||[])[1]);
}
function clearTransitions(){
  snapshot(); videoClips().forEach(c=>c.transition=undefined);
  renderAll(); $$('#transitionList .preset').forEach(p=>p.classList.remove('selected'));
  toast('已清除全部转场');
}
function clearFilters(){
  snapshot(); videoClips().forEach(c=>c.filter=undefined);
  renderAll(); updateSceneVisual(); $$('#filterList .preset').forEach(p=>p.classList.remove('selected'));
  toast('已清除全部滤镜');
}
function resetStyle(){ clearTransitions(); clearFilters(); toast('已恢复默认风格'); }
function markPreset(listSel,name){
  $$(listSel+' .preset').forEach(p=>p.classList.toggle('selected',p.dataset.name===name));
}
// 在预览区短暂播放一个转场/滤镜效果
function previewFx(cls){
  if(!cls) return;
  const v=$('#sceneVisual'); if(!v) return;
  v.classList.remove(...TRANSITIONS.map(t=>t[1]));
  void v.offsetWidth; // 强制重排以重启动画
  v.classList.add(cls);
  setTimeout(()=>v.classList.remove(cls),650);
}
// 把预设渲染成可点击卡片（带 data-name）
function renderPresets(){
  const trIcons={'淡入淡出':'◐','溶解':'◑','擦除':'▐','推入':'➜','缩放':'⊕','旋转':'↻'};
  $('#transitionList').innerHTML=TRANSITIONS.map(t=>`<div class="preset" data-name="${t[0]}"><span class="p-ico">${trIcons[t[0]]||'◐'}</span><span class="p-name">${t[0]}</span><span class="p-apply">点击应用</span></div>`).join('');
  const fIcons={'明亮':'☀','暖色':'🔥','冷色':'❄','电影感':'🎬','复古':'📷','锐化':'✧'};
  $('#filterList').innerHTML=FILTERS.map(t=>`<div class="preset" data-name="${t[0]}"><span class="p-ico">${fIcons[t[0]]||'✦'}</span><span class="p-name">${t[0]}</span><span class="p-apply">点击应用</span></div>`).join('');
  const tmplIcons={'Vlog 开场':'▶','产品展示':'▣','访谈访谈':'🎤','教程讲解':'📚','短片卡点':'♪','字幕模板':'T'};
  $('#templateList').innerHTML=Object.keys(TEMPLATES).map(n=>`<div class="preset" data-name="${n}"><span class="p-ico">${tmplIcons[n]||'✦'}</span><span class="p-name">${n}</span><span class="p-apply">点击套用</span></div>`).join('');
}

// ---------- 事件绑定 ----------
function bindUI(){
  // tabs
  $$('.tab').forEach(b=>b.onclick=()=>{
    $$('.tab').forEach(x=>x.classList.remove('active')); b.classList.add('active');
    $$('.tab-content').forEach(x=>x.classList.remove('active'));
    $('#tab-'+b.dataset.tab).classList.add('active');
  });
  $$('.r-tab').forEach(b=>b.onclick=()=>{
    $$('.r-tab').forEach(x=>x.classList.remove('active')); b.classList.add('active');
    $$('.r-content').forEach(x=>x.classList.remove('active'));
    $('#rtab-'+b.dataset.rtab).classList.add('active');
  });
  $$('.p-tab').forEach((b,i)=>b.onclick=()=>{$$('.p-tab').forEach(x=>x.classList.remove('active'));b.classList.add('active');});
  // 转场 / 滤镜 / 模板预设
  $$('#transitionList .preset').forEach(p=>p.onclick=()=>applyTransition(p.dataset.name));
  $$('#filterList .preset').forEach(p=>p.onclick=()=>applyFilter(p.dataset.name));
  $$('#templateList .preset').forEach(p=>p.onclick=()=>applyTemplate(p.dataset.name));
  $('#transClear').onclick=clearTransitions;
  $('#filterClear').onclick=clearFilters;
  $('#templateReset').onclick=resetStyle;
  // 属性面板转场下拉
  if($('#propTrans')) $('#propTrans').onchange=e=>{
    if(!S.selectedClip){ toast('请先选中一个片段'); return; }
    const c=findClip(S.selectedClip);
    if(c && c.type==='v'){ snapshot(); c.transition=e.target.value==='无'?undefined:e.target.value; renderAll(); toast('转场已更新'); }
    else toast('转场仅适用于视频片段');
  };
  // tools
  $$('[data-tool]').forEach(b=>b.onclick=()=>{
    S.tool=b.dataset.tool; $$('[data-tool]').forEach(x=>x.classList.remove('active')); b.classList.add('active');
  });
  // transport
  $('#btnPlay').onclick=togglePlay;
  $('#btnSkipStart').onclick=()=>seek(0);
  $('#btnSkipEnd').onclick=()=>seek(S.duration);
  $('#btnStepBack').onclick=()=>seek(S.playhead-1/S.fps);
  $('#btnStepFwd').onclick=()=>seek(S.playhead+1/S.fps);
  $('#btnSafeArea').onclick=()=>$('#playerStage').querySelector('.safe-frame').classList.toggle('show');
  $('#btnUndo').onclick=undo; $('#btnRedo').onclick=redo;
  $('#btnDeleteClip').onclick=deleteSelected;
  $('#btnVolume').onclick=()=>toast('音量控制');
  $('#btnFullscreen').onclick=()=>toast('全屏预览（原型）');
  $('#btnSnapshot').onclick=()=>toast('已保存快照（原型）');
  // zoom
  $('#timelineZoom').oninput=e=>{ S.zoom=e.target.value/100; $('#zoomValue').textContent=e.target.value+'%'; renderRuler(); renderTracks(); };
  // 属性输入
  $('#propName').oninput=e=>{const c=findClip(S.selectedClip);if(c)c.name=e.target.value;renderTracks();};
  // AI
  $$('.ai-run').forEach(b=>b.onclick=()=>handleAI(b.dataset.ai,b));
  // Agent
  $('#agentSend').onclick=sendAgent;
  $('#agentInput').onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();sendAgent();}};
  $$('.suggest-chip').forEach(b=>b.onclick=()=>{ $('#agentInput').value=b.textContent; sendAgent(); });
  // export
  $('#btnExportTop').onclick=openExport;
  $('#exportClose').onclick=closeExport; $('#exportCancel').onclick=closeExport;
  $('#exportStart').onclick=startExport;
  // 下拉菜单
  initMenus();
  // 可交互进度条
  initScrubBar();
  // 点击时间标尺定位播放头
  rulerEl.addEventListener('mousedown', e=>{
    const r=rulerEl.getBoundingClientRect();
    seek((e.clientX-r.left)/pps());
  });
  // AI 文稿
  const scriptBtn=document.querySelector('.ai-run[data-ai="script"]');
  if(scriptBtn) scriptBtn.onclick=()=>generateScript(scriptBtn);
  $('#scriptCopy').onclick=async()=>{
    const text=$('#scriptText').value;
    try{ await navigator.clipboard.writeText(text); toast('文稿已复制'); }
    catch(e){ $('#scriptText').select(); document.execCommand('copy'); toast('文稿已复制'); }
  };
  $('#scriptToSub').onclick=scriptToSubtitles;
  // 隐藏的文件输入（用于打开/导入）
  if(!$('#importTrigger')){
    const inp=document.createElement('input'); inp.type='file'; inp.id='importTrigger';
    inp.accept='.json'; inp.style.display='none';
    inp.onchange=e=>{
      const f=e.target.files[0]; if(!f) return;
      const reader=new FileReader();
      reader.onload=()=>{ try{ const d=JSON.parse(reader.result); S.tracks=d.tracks||S.tracks; S.duration=d.duration||80; if(d.name)$('#projectTitle').textContent=d.name; renderAll(); toast('项目已打开'); }catch(err){ toast('文件解析失败'); } };
      reader.readAsText(f); e.target.value='';
    };
    document.body.appendChild(inp);
  }
  // 项目重命名：双击标题
  $('#projectTitle').ondblclick=()=>{
    const name=prompt('项目名称', $('#projectTitle').textContent);
    if(name){ $('#projectTitle').textContent=name; $('#saveState').textContent='未保存'; }
  };
  // keyboard
  document.addEventListener('keydown',e=>{
    if(e.target.tagName==='INPUT'||e.target.tagName==='TEXTAREA') return;
    if(e.code==='Space'){e.preventDefault();togglePlay();}
    if(e.key==='s'||e.key==='S')$('[data-tool="split"]').click();
    if(e.key==='Delete'||e.key==='Backspace')deleteSelected();
    if((e.ctrlKey||e.metaKey)&&e.key==='z'){e.preventDefault();undo();}
    if((e.ctrlKey||e.metaKey)&&e.key==='y'){e.preventDefault();redo();}
    if((e.ctrlKey||e.metaKey)&&e.key==='s'){e.preventDefault();handleMenuAction('save');}
    if((e.ctrlKey||e.metaKey)&&e.key==='o'){e.preventDefault();handleMenuAction('open');}
    if((e.ctrlKey||e.metaKey)&&e.key==='e'){e.preventDefault();openExport();}
    if(e.key==='f'||e.key==='F'){ closeAllMenus(); }
  });
}

// ---------- 初始化 ----------
function renderMedia(){
  $('#mediaList').innerHTML=MEDIA.map(m=>`
    <div class="media-item" draggable="true" data-id="${m.id}">
      <div class="media-thumb ${m.cls}">${m.type==='audio'?'♪':'▶'}<span class="type-badge">${m.badge}</span></div>
      <div class="media-info"><div class="media-name">${m.name}</div><div class="media-meta">${m.dur} · ${m.type==='audio'?'音频':'视频'}</div></div>
    </div>`).join('');
  $$('.media-item').forEach(el=>{
    el.addEventListener('dragstart',e=>e.dataTransfer.setData('text/media',el.dataset.id));
    el.addEventListener('dblclick',()=>addMediaToTimeline(el.dataset.id));
  });
  renderPresets();
}

async function detectBackend(){
  try{
    const r=await fetch(API_BASE+'/api/health',{signal:AbortSignal.timeout(1200)});
    if(r.ok){ backendOnline=true; $('#statusEngine').textContent='AI: 真实引擎已连接'; $('#statusEngine').style.color='var(--green)'; }
  }catch(e){ backendOnline=false; }
}

function init(){
  seedTracks(); renderMedia(); renderAll(); bindUI(); updateSceneVisual();
  detectBackend();
}
document.addEventListener('DOMContentLoaded', init);
})();

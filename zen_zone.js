/**
 * ╔══════════════════════════════════════════════════════════════════════╗
 * ║  MindGuardian — Zen Zone Engine v3.0  (zen_zone.js)                ║
 * ║  Nhúng: <script src="zen_zone.js"></script>  ngay trước </body>    ║
 * ╠══════════════════════════════════════════════════════════════════════╣
 * ║  ROOT CAUSE FIX:                                                    ║
 * ║  ✅ .breathing-card::before width/height 200% chặn pointer-events  ║
 * ║  ✅ selTrack() chỉ toggle class, không phát âm — thay Web Audio    ║
 * ║  ✅ Thêm 4 chế độ thở mới + đếm số vòng                           ║
 * ║  ✅ Thêm 8 bài tập chánh niệm & cơ thể với hướng dẫn từng bước    ║
 * ╚══════════════════════════════════════════════════════════════════════╝
 */

/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
   1. PATCH CSS — FIX BREATHING CARD POINTER-EVENTS BUG
   Root cause: ::before có position:absolute + width/height 200% phủ
   toàn bộ card, chặn mọi click vào button bên trong.
   ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */
;(function injectCSS() {
  const s = document.createElement('style');
  s.textContent = `
    /* === FIX CHÍNH: vô hiệu hóa pointer trên ::before === */
    .breathing-card::before { pointer-events: none !important; }
    /* Đảm bảo mọi phần tử con nằm trên lớp ::before */
    .breathing-card > *     { position: relative; z-index: 2; }

    /* Nút chọn chế độ thở mới */
    .zmb { padding:9px 16px; border-radius:20px;
      background:rgba(255,255,255,.1); border:1.5px solid rgba(255,255,255,.18);
      color:rgba(255,255,255,.85); font-family:'DM Sans',sans-serif; font-size:12px;
      cursor:pointer; transition:all .2s; user-select:none; margin:4px; }
    .zmb:hover  { background:rgba(168,216,200,.25); border-color:#a8d8c8; color:#fff; }
    .zmb.zon    { background:linear-gradient(135deg,rgba(168,216,200,.4),rgba(197,184,232,.3));
      border-color:#a8d8c8; color:#fff; font-weight:600; }

    /* Badge số vòng */
    #zRounds { font-family:'Space Mono',monospace; font-size:12px;
      color:rgba(255,255,255,.45); margin-top:8px; min-height:16px; }

    /* Music: trạng thái playing + visualizer */
    .music-track { cursor:pointer; user-select:none; }
    .zplay-icon  { margin-left:auto; font-size:12px; color:var(--text-muted);
      font-family:'Space Mono',monospace; flex-shrink:0; }
    .music-track.playing .zplay-icon { color:#a8d8c8; font-weight:700; }

    #zViz { display:none; gap:3px; align-items:flex-end;
      height:22px; margin:10px 0 2px; }
    #zViz.on { display:flex; }
    #zViz span { display:inline-block; width:4px; border-radius:2px;
      background:#a8d8c8; animation:zvb .9s ease-in-out infinite; }
    #zViz span:nth-child(2){animation-delay:.1s}
    #zViz span:nth-child(3){animation-delay:.22s}
    #zViz span:nth-child(4){animation-delay:.15s}
    #zViz span:nth-child(5){animation-delay:.05s}
    @keyframes zvb { 0%,100%{height:3px} 50%{height:18px} }

    /* Exercise panel */
    #zenExPanel { margin-top:20px; }
    .zex-grid   { display:grid; grid-template-columns:1fr 1fr; gap:10px; }
    @media(max-width:900px){ .zex-grid{grid-template-columns:1fr} }
    .zex-item   { display:flex; align-items:center; gap:12px;
      padding:13px 14px; background:#fff;
      border-radius:14px; border:1.5px solid rgba(100,80,160,.07);
      cursor:pointer; transition:all .2s; }
    .zex-item:hover  { border-color:#c5b8e8; background:#f5f2fd; transform:translateX(3px); }
    .zex-item.zon    { border-color:#a8d8c8; background:#eef8f4; }
    .zex-ico  { width:42px; height:42px; border-radius:12px;
      background:var(--lavender-pale);
      display:flex; align-items:center; justify-content:center;
      font-size:20px; flex-shrink:0; }
    .zex-info h4 { font-size:13px; font-weight:500; color:var(--dark); }
    .zex-info p  { font-size:11px; color:var(--text-muted); margin-top:1px; }
    .zex-badge   { margin-left:auto; padding:3px 9px; background:var(--mint-pale);
      color:var(--dark-mid); border-radius:10px; font-size:11px;
      font-family:'Space Mono',monospace; flex-shrink:0; }
    #zExDetail   { display:none; margin-top:16px; padding:20px;
      background:linear-gradient(135deg,var(--lavender-pale),var(--mint-pale));
      border-radius:14px; }
    .zstep { display:flex; align-items:flex-start; gap:10px;
      padding:10px 13px; background:#fff; border-radius:10px;
      font-size:13px; color:var(--text);
      border:1.5px solid transparent; transition:all .4s; margin-bottom:8px; }
    .zstep.hi  { border-color:#a8d8c8; background:#eef8f4; }
    .zsnum { width:22px; height:22px; border-radius:50%;
      background:var(--cream); display:flex; align-items:center;
      justify-content:center; font-size:11px; font-weight:700;
      color:var(--dark); flex-shrink:0; transition:background .4s; }
    .zstep.hi .zsnum { background:#a8d8c8; }
  `;
  document.head.appendChild(s);
})();


/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
   2. BREATHING ENGINE — override hoàn toàn các hàm cũ
   ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */
const ZenBreath = (() => {
  const MODES = {
    '478':    {e:'🌙', label:'4-7-8',         desc:'Giảm lo âu tức thì',
               p:[{n:'Hít vào',s:4,a:'inhale'},{n:'Giữ hơi',s:7,a:''},{n:'Thở ra',s:8,a:'exhale'}]},
    'box':    {e:'⬛', label:'Box',           desc:'Tập trung & cân bằng',
               p:[{n:'Hít vào',s:4,a:'inhale'},{n:'Giữ',s:4,a:''},{n:'Thở ra',s:4,a:'exhale'},{n:'Giữ',s:4,a:''}]},
    'calm':   {e:'😌', label:'Bình tĩnh',     desc:'Hít 3 — Thở 6',
               p:[{n:'Hít vào',s:3,a:'inhale'},{n:'Thở ra chậm',s:6,a:'exhale'}]},
    'power':  {e:'⚡', label:'Sức mạnh',      desc:'Wim Hof — Nạp năng lượng',
               p:[{n:'Hít mạnh',s:2,a:'inhale'},{n:'Thở ra nhanh',s:2,a:'exhale'}]},
    'sleep':  {e:'💤', label:'Ngủ ngon',      desc:'4-4-6-2 thư giãn sâu',
               p:[{n:'Hít vào',s:4,a:'inhale'},{n:'Giữ',s:4,a:''},{n:'Thở ra',s:6,a:'exhale'},{n:'Dừng',s:2,a:''}]},
    'stress': {e:'🧘', label:'Chống Stress',  desc:'5 vào — 5 ra',
               p:[{n:'Hít vào',s:5,a:'inhale'},{n:'Thở ra',s:5,a:'exhale'}]},
    'focus':  {e:'🎯', label:'Tập trung',     desc:'4-4-4 cho học tập',
               p:[{n:'Hít vào',s:4,a:'inhale'},{n:'Giữ',s:4,a:''},{n:'Thở ra',s:4,a:'exhale'}]},
  };

  let iv=null, on=false, mode='478', pi=0, cnt=0, rounds=0;
  const g = id => document.getElementById(id);

  function _buildModeRow() {
    const card = document.querySelector('.breathing-card');
    if (!card) return;
    // Xóa div chứa nút mode cũ (3 nút cũ trong HTML)
    card.querySelectorAll('div').forEach(d => {
      if (d.querySelector && d.querySelector('[onclick*="setBreathMode"]') && !d.id)
        d.remove();
    });
    // Tạo mode row
    const row = document.createElement('div');
    row.id = 'zModeRow';
    row.style.cssText = 'display:flex;flex-wrap:wrap;justify-content:center;margin:16px 0 8px';
    row.innerHTML = Object.entries(MODES).map(([k,v]) =>
      `<button class="zmb${k===mode?' zon':''}" data-m="${k}"
        onclick="ZenBreath.setMode('${k}')">${v.e} ${v.label}</button>`
    ).join('');
    // Badge vòng
    const badge = document.createElement('div');
    badge.id = 'zRounds';
    // Chèn mode row trước breath-controls
    const controls = card.querySelector('.breath-controls');
    if (controls) { card.insertBefore(row, controls); card.insertBefore(badge, controls); }
    else           { card.appendChild(row); card.appendChild(badge); }
  }

  function setMode(m) {
    _stop(); mode = m; rounds = 0;
    document.querySelectorAll('.zmb').forEach(b =>
      b.classList.toggle('zon', b.dataset.m === m));
    const md = MODES[m];
    g('breathLabel')   && (g('breathLabel').textContent   = 'Bài tập hít thở');
    g('breathCounter') && (g('breathCounter').textContent = md.p[0].s);
    g('breathSub')     && (g('breathSub').textContent     = md.e + ' ' + md.desc);
    g('breathCircle')  && (g('breathCircle').className    = 'breath-circle');
    g('breathBtn')     && (g('breathBtn').textContent     = '▶ Bắt đầu');
    g('breathBtn')     && g('breathBtn').classList.remove('active');
    g('zRounds')       && (g('zRounds').textContent       = '');
  }

  function toggle() { on ? _stop() : _start(); }

  function _start() {
    on = true; pi = 0; cnt = MODES[mode].p[0].s;
    _apply();
    g('breathBtn').textContent = '⏸ Tạm dừng';
    g('breathBtn').classList.add('active');
    iv = setInterval(_tick, 1000);
  }

  function _stop() {
    clearInterval(iv); on = false;
    g('breathBtn') && (g('breathBtn').textContent = '▶ Tiếp tục');
    g('breathBtn') && g('breathBtn').classList.remove('active');
  }

  function reset() { _stop(); rounds = 0; setMode(mode); }

  function _apply() {
    const ph = MODES[mode].p[pi];
    g('breathLabel')   && (g('breathLabel').textContent   = ph.n + '...');
    g('breathCounter') && (g('breathCounter').textContent = cnt);
    const c = g('breathCircle');
    if (c) c.className = 'breath-circle' + (ph.a ? ' '+ph.a : '');
  }

  function _tick() {
    cnt--;
    g('breathCounter') && (g('breathCounter').textContent = cnt);
    if (cnt <= 0) {
      const phases = MODES[mode].p;
      pi = (pi + 1) % phases.length;
      if (pi === 0) {
        rounds++;
        g('zRounds') && (g('zRounds').textContent = '✨ ' + rounds + ' vòng hoàn thành');
      }
      // bỏ qua phase 0 giây
      let guard = 0;
      while (phases[pi].s === 0 && ++guard < 8) pi = (pi+1) % phases.length;
      cnt = phases[pi].s;
      _apply();
    }
  }

  return { setMode, toggle, reset, _buildModeRow };
})();

// Override hàm cũ trong HTML
window.setBreathMode = m  => ZenBreath.setMode(m);
window.toggleBreath  = () => ZenBreath.toggle();
window.resetBreath   = () => ZenBreath.reset();


/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
   3. WEB AUDIO MUSIC ENGINE
   Root cause fix: selTrack() cũ chỉ toggle CSS class, không phát âm.
   Thay bằng Web Audio API — tạo sóng não thật, không cần file MP3.
   ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */
const ZenMusic = (() => {
  let ctx=null, nodes=[], curId=null;

  const TRACKS = [
    {id:'alpha', e:'🌊', name:'Alpha Waves — Tập trung',  desc:'8-12 Hz · Giảm stress',     type:'bi', base:200, beat:10},
    {id:'theta', e:'🌙', name:'Theta Waves — Thiền định', desc:'4-8 Hz · Thư giãn sâu',      type:'bi', base:180, beat:6 },
    {id:'rain',  e:'🌿', name:'Tiếng mưa rừng',           desc:'Pink noise · Thiên nhiên',    type:'ns', noise:'pink'    },
    {id:'delta', e:'☁️', name:'Delta Waves — Ngủ sâu',    desc:'1-4 Hz · Phục hồi',          type:'bi', base:160, beat:2 },
    {id:'gamma', e:'⚡', name:'Gamma Waves — Sáng tạo',   desc:'30-50 Hz · Tư duy rõ nét',   type:'bi', base:220, beat:40},
    {id:'om',    e:'🔮', name:'Tiếng OM 432Hz',            desc:'432 Hz · Hòa hợp tự nhiên',  type:'om', base:432        },
    {id:'brown', e:'🔥', name:'Brown noise — Ấm áp',       desc:'Âm trầm · Tập trung',        type:'ns', noise:'brown'   },
    {id:'ocean', e:'🏖️', name:'Sóng biển',                 desc:'White noise nhẹ · Thư giãn', type:'ns', noise:'white'   },
  ];

  function _init() {
    if (!ctx) ctx = new (window.AudioContext||window.webkitAudioContext)();
    if (ctx.state==='suspended') ctx.resume();
  }

  function _stopAll() {
    nodes.forEach(n => { try{ n.stop ? n.stop(0) : n.disconnect(); }catch(e){} });
    nodes=[];
  }

  function _noise(type) {
    const rate=ctx.sampleRate, len=rate*3;
    const buf=ctx.createBuffer(2, len, rate);
    for(let ch=0;ch<2;ch++){
      const d=buf.getChannelData(ch);
      let b0=0,b1=0,b2=0,b3=0,b4=0,b5=0,b6=0,last=0;
      for(let i=0;i<len;i++){
        const w=Math.random()*2-1;
        if(type==='pink'){
          b0=.99886*b0+w*.0555179;b1=.99332*b1+w*.0750759;
          b2=.969*b2+w*.153852;b3=.8665*b3+w*.3104856;
          b4=.55*b4+w*.5329522;b5=-.7616*b5-w*.016898;
          d[i]=(b0+b1+b2+b3+b4+b5+b6+w*.5362)*.11;b6=w*.115926;
        }else if(type==='brown'){
          last=(last+w*.02)/1.02; d[i]=last*3.5;
        }else{
          d[i]=w*.25;
        }
      }
    }
    const src=ctx.createBufferSource();
    src.buffer=buf;src.loop=true;
    const gain=ctx.createGain();
    gain.gain.value=type==='brown'?.28:.16;
    src.connect(gain);gain.connect(ctx.destination);src.start();
    nodes.push(src,gain);
  }

  function _binaural(base,beat) {
    const merger=ctx.createChannelMerger(2);
    const gain=ctx.createGain(); gain.gain.value=0.18;
    const oL=ctx.createOscillator(),oR=ctx.createOscillator();
    const gL=ctx.createGain(),gR=ctx.createGain();
    gL.gain.value=gR.gain.value=1;
    oL.frequency.value=base; oR.frequency.value=base+beat;
    oL.type=oR.type='sine';
    oL.connect(gL);oR.connect(gR);
    gL.connect(merger,0,0);gR.connect(merger,0,1);
    merger.connect(gain);gain.connect(ctx.destination);
    oL.start();oR.start();
    nodes.push(oL,oR,merger,gain);
  }

  function _om(freq) {
    [1,2,3,5].forEach((h,i)=>{
      const osc=ctx.createOscillator(),gain=ctx.createGain();
      const lfo=ctx.createOscillator(),lg=ctx.createGain();
      osc.frequency.value=freq*h; osc.type='sine';
      gain.gain.value=.14/h;
      lfo.frequency.value=.4+i*.1; lg.gain.value=.03;
      lfo.connect(lg);lg.connect(gain.gain);
      osc.connect(gain);gain.connect(ctx.destination);
      lfo.start();osc.start();
      nodes.push(osc,lfo,gain);
    });
  }

  function toggle(id) {
    if(curId===id){ _stopAll(); curId=null; _ui(null); return; }
    _init(); _stopAll();
    const t=TRACKS.find(x=>x.id===id);
    if(!t) return;
    if     (t.type==='bi') _binaural(t.base,t.beat);
    else if(t.type==='om') _om(t.base);
    else                    _noise(t.noise);
    curId=id; _ui(id);
  }

  function _ui(playId) {
    document.querySelectorAll('.music-track').forEach(el=>{
      const playing = el.dataset.zid===playId;
      el.classList.toggle('playing',playing);
      const ic=el.querySelector('.zplay-icon');
      if(ic) ic.textContent = playing ? '▶ Đang phát' : '∞';
    });
    const viz=document.getElementById('zViz');
    if(viz) viz.classList.toggle('on', !!playId);
  }

  /* Rebuild music-card: gắn data-zid + zplay-icon + thêm tracks mới */
  function _buildCard() {
    const card=document.querySelector('.music-card');
    if(!card||card.dataset.zbuilt) return;
    card.dataset.zbuilt='1';
    // Xóa track cũ
    card.querySelectorAll('.music-track').forEach(t=>t.remove());
    // Thêm visualizer
    if(!document.getElementById('zViz')){
      const viz=document.createElement('div');
      viz.id='zViz';
      viz.innerHTML='<span></span><span></span><span></span><span></span><span></span>';
      const p=card.querySelector('p');
      if(p) p.insertAdjacentElement('afterend',viz);
    }
    // Tạo tracks
    TRACKS.forEach(t=>{
      const div=document.createElement('div');
      div.className='music-track';
      div.dataset.zid=t.id;
      div.innerHTML=`
        <div class="track-icon">${t.e}</div>
        <div class="track-info"><h4>${t.name}</h4><p>${t.desc}</p></div>
        <span class="zplay-icon">∞</span>`;
      div.addEventListener('click',()=>ZenMusic.toggle(t.id));
      card.appendChild(div);
    });
  }

  return { toggle, _buildCard };
})();

// Override selTrack cũ (dùng trong HTML onclick="selTrack(this)")
window.selTrack = el => {
  const id = el.dataset?.zid;
  if(id) ZenMusic.toggle(id);
  else {
    // fallback: đoán track theo tên
    const h4 = el.querySelector('h4');
    if(!h4) return;
    const name = h4.textContent.toLowerCase();
    let id2 = 'alpha';
    if(name.includes('theta')) id2='theta';
    else if(name.includes('mưa')) id2='rain';
    else if(name.includes('delta')) id2='delta';
    ZenMusic.toggle(id2);
  }
};


/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
   4. EXERCISE PANEL — 8 bài tập chánh niệm & cơ thể
   ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */
const ZenExercise = (() => {
  const LIST = [
    {id:'neck',     e:'🔄', n:'Xoay cổ nhẹ',           t:'2 phút',  d:'Giảm căng thẳng cổ vai',
     s:['Ngồi thẳng, thả lỏng vai','Xoay đầu sang trái chậm — giữ 5 giây','Xoay sang phải — giữ 5 giây','Nghiêng đầu ra trước & sau, mỗi bên 3 lần']},
    {id:'eyes',     e:'👁️',  n:'Nghỉ mắt 20-20-20',     t:'1 phút',  d:'Sau mỗi 20 phút màn hình',
     s:['Nhìn xa ít nhất 6m trong 20 giây','Chớp mắt chậm 10 lần liên tiếp','Xoa lòng bàn tay, áp nhẹ lên mắt 10 giây','Nhìn lên–xuống–trái–phải 5 lần']},
    {id:'stretch',  e:'🤸', n:'Giãn tay & vai',          t:'3 phút',  d:'Chống đau mỏi khi học lâu',
     s:['Giơ 2 tay lên cao, đan ngón, kéo căng — giữ 10 giây','Vươn tay sang trái rồi phải 5 lần mỗi bên','Khoanh tay sau lưng, đẩy ngực ra','Xoay tròn vai: trước 5 vòng, sau 5 vòng']},
    {id:'posture',  e:'🧍', n:'Tư thế ngồi đúng',        t:'30 giây', d:'Kiểm tra & reset tư thế',
     s:['Ngồi thẳng, lưng nhẹ tựa ghế','Hai chân đặt phẳng hoàn toàn trên sàn','Màn hình ngang tầm mắt — không cúi đầu','Thả lỏng vai xuống — không nhô vai lên']},
    {id:'mindful',  e:'🧠', n:'Quét thân chánh niệm',    t:'5 phút',  d:'Kết nối với cơ thể',
     s:['Nhắm mắt, hít thở đều 3 lần sâu','Chú ý bàn chân — cảm nhận sức nặng & hơi ấm','Di chuyển sự chú ý lên bắp chân → đùi → bụng','Tiếp tục lên ngực → tay → vai → đầu, thở ra nhẹ nhàng']},
    {id:'gratitude',e:'🙏', n:'3 điều biết ơn',           t:'2 phút',  d:'Tăng cảm xúc tích cực ngay',
     s:['Nhắm mắt, hít thở sâu 1 lần','Nhớ 1 điều tốt đẹp đã xảy ra hôm nay','Nghĩ đến 1 người bạn cảm thấy biết ơn','Nhận ra 1 điều đơn giản quanh bạn — ánh sáng, không khí']},
    {id:'walking',  e:'🚶', n:'Đứng dậy đi bộ',           t:'5 phút',  d:'Sau mỗi 1 tiếng ngồi máy tính',
     s:['Đứng dậy từ từ, không đứng đột ngột','Đi bộ chậm quanh phòng 5–10 vòng','Uống 1 ly nước đầy','Vươn vai, hít thở không khí trong lành']},
    {id:'smile',    e:'😊', n:'Thư giãn cơ mặt',          t:'1 phút',  d:'Giải phóng căng thẳng tích tụ',
     s:['Nhắm mắt, thả lỏng hoàn toàn hàm dưới','Phồng 2 má, giữ 5 giây rồi thả mạnh','Mỉm cười thật rộng, giữ 10 giây','Nhíu chặt mày, giữ 3 giây — thả — lặp 3 lần']},
  ];

  let activeId=null, stepTmr=null, stepIdx=0;

  function _build(panel) {
    if(!panel) return;
    panel.innerHTML=`
      <div style="background:#fff;border-radius:20px;padding:28px;
        box-shadow:0 8px 40px rgba(100,80,160,.08);border:1px solid rgba(100,80,160,.06)">
        <div style="font-family:'Cormorant Garamond',serif;font-size:20px;font-weight:600;
          color:var(--dark);margin-bottom:18px">🤸 Bài tập Chánh niệm & Cơ thể</div>
        <div class="zex-grid" id="zExList">
          ${LIST.map(e=>`
            <div class="zex-item" data-exid="${e.id}" onclick="ZenExercise.select('${e.id}')">
              <div class="zex-ico">${e.e}</div>
              <div class="zex-info"><h4>${e.n}</h4><p>${e.d}</p></div>
              <span class="zex-badge">${e.t}</span>
            </div>`).join('')}
        </div>
        <div id="zExDetail"></div>
      </div>`;
  }

  function select(id) {
    if(activeId===id){ _close(); return; }
    activeId=id;
    document.querySelectorAll('.zex-item').forEach(el=>
      el.classList.toggle('zon', el.dataset.exid===id));
    _showDetail(LIST.find(e=>e.id===id));
  }

  function _showDetail(ex) {
    clearInterval(stepTmr); stepIdx=0;
    const d=document.getElementById('zExDetail');
    if(!d||!ex) return;
    d.style.display='block';
    d.innerHTML=`
      <div style="display:flex;align-items:center;gap:12px;margin-bottom:14px">
        <span style="font-size:28px">${ex.e}</span>
        <div>
          <div style="font-family:'Cormorant Garamond',serif;font-size:18px;font-weight:600;color:var(--dark)">${ex.n}</div>
          <div style="font-size:12px;color:var(--text-muted)">${ex.t} · ${ex.d}</div>
        </div>
      </div>
      <div id="zSteps">
        ${ex.s.map((step,i)=>`
          <div class="zstep${i===0?' hi':''}" id="zs${i}">
            <div class="zsnum">${i+1}</div>${step}
          </div>`).join('')}
      </div>
      <div style="display:flex;gap:10px;margin-top:14px">
        <button onclick="ZenExercise.done()"
          style="padding:10px 20px;background:linear-gradient(135deg,var(--dark-mid),var(--dark));
          color:#fff;border:none;border-radius:10px;font-family:'DM Sans',sans-serif;font-size:13px;cursor:pointer">
          ✅ Hoàn thành</button>
        <button onclick="ZenExercise.select('${ex.id}')"
          style="padding:10px 20px;background:none;border:1.5px solid rgba(100,80,160,.15);
          border-radius:10px;font-family:'DM Sans',sans-serif;font-size:13px;cursor:pointer;color:var(--text)">
          ↺ Làm lại</button>
      </div>`;
    stepTmr=setInterval(()=>{
      const prev=document.getElementById('zs'+stepIdx);
      if(prev) prev.classList.remove('hi');
      stepIdx++;
      if(stepIdx>=ex.s.length){clearInterval(stepTmr);return;}
      const next=document.getElementById('zs'+stepIdx);
      if(next){next.classList.add('hi');next.scrollIntoView({behavior:'smooth',block:'nearest'});}
    },3000);
  }

  function _close() {
    clearInterval(stepTmr); activeId=null;
    const d=document.getElementById('zExDetail');
    if(d) d.style.display='none';
    document.querySelectorAll('.zex-item').forEach(el=>el.classList.remove('zon'));
  }

  function done() {
    _close();
    const t=document.createElement('div');
    t.style.cssText='position:fixed;bottom:24px;right:24px;z-index:9999;background:#2a2535;color:#fff;'
      +'padding:14px 20px;border-radius:14px;font-size:14px;box-shadow:0 4px 24px rgba(0,0,0,.3);'
      +'border-left:3px solid #a8d8c8;max-width:280px;';
    t.textContent='✅ Tuyệt vời! Cơ thể & tâm trí bạn cảm ơn bạn 🌱';
    document.body.appendChild(t);
    setTimeout(()=>t.remove(),3500);
  }

  return { _build, select, done };
})();


/* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
   5. INIT — gọi khi navigate đến trang zen
   ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */
function _initZen() {
  const page=document.getElementById('page-zen');
  if(!page||page.dataset.zi) return;
  page.dataset.zi='1';

  ZenBreath._buildModeRow();
  ZenMusic._buildCard();

  // Exercise panel sau zen-grid
  if(!document.getElementById('zenExPanel')){
    const panel=document.createElement('div');
    panel.id='zenExPanel';
    const grid=page.querySelector('.zen-grid');
    if(grid) grid.insertAdjacentElement('afterend',panel);
    ZenExercise._build(panel);
  }
}

// Hook vào navigate()
;(function(){
  const orig=window.navigate;
  window.navigate=function(page,el){
    orig&&orig(page,el);
    if(page==='zen') setTimeout(_initZen,60);
  };
  // Nếu đang ở zen khi trang load
  if(document.getElementById('page-zen')?.classList.contains('active'))
    setTimeout(_initZen,100);
})();

console.log('[ZenZone v3.0] ✅ Ready — Breathing + WebAudio + Exercises');
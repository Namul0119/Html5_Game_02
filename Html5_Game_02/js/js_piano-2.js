(() => {
    /* ===== DOM ===== */
    const sheet  = document.getElementById('sheet');
    const bgImg  = document.getElementById('bg');
    const canvas = document.getElementById('game');
    const ctx    = canvas.getContext('2d');

    const HUD = {
      rowEl:  document.getElementById('row'),
      over:   document.getElementById('gameOver'),
      reason: document.getElementById('reason'),
      final:  document.getElementById('finalScore'),
      retry:  document.getElementById('retry')
    };

    let W=0, H=0;
    const ROW_COUNT = 3;
    const NOTES_PER_ROW = 9;

    /* ===== Canvas = .sheet (DPR 보정 + 정수 스냅) ===== */
    function fitCanvasToSheet() {
      const rect = sheet.getBoundingClientRect();
      const vw = Math.round(rect.width);
      const vh = Math.round(rect.height);
      const dpr = window.devicePixelRatio || 1;

      canvas.style.width  = vw + 'px';
      canvas.style.height = vh + 'px';
      canvas.width  = Math.round(vw * dpr);
      canvas.height = Math.round(vh * dpr);
      ctx.setTransform(dpr,0,0,dpr,0,0);

      W=vw; H=vh;
    }
    window.addEventListener('resize', fitCanvasToSheet);

    /* ===== Paper + Staff ===== */
    const PAPER_CORNER = 16;
    const PAPER_ALPHA  = 0.50;
    const STAFF_STRONG = 'rgba(0,0,0,0.68)'; // 1·5번째 줄
    const STAFF_FAINT  = 'rgba(0,0,0,0.28)'; // 2·3·4번째 줄
    const STAFF_PACK   = 0.90;
    const TOP_PAD_RATE = 0.06;

    function drawPaperAndStaff() {
      ctx.clearRect(0,0,W,H);

      // translucent paper
      ctx.beginPath();
      ctx.moveTo(PAPER_CORNER, 0);
      ctx.lineTo(W-PAPER_CORNER, 0);
      ctx.quadraticCurveTo(W,0,W,PAPER_CORNER);
      ctx.lineTo(W, H-PAPER_CORNER);
      ctx.quadraticCurveTo(W,H, W-PAPER_CORNER, H);
      ctx.lineTo(PAPER_CORNER, H);
      ctx.quadraticCurveTo(0,H, 0, H-PAPER_CORNER);
      ctx.lineTo(0, PAPER_CORNER);
      ctx.quadraticCurveTo(0,0, PAPER_CORNER, 0);
      ctx.closePath();
      ctx.fillStyle = `rgba(250,246,236,${PAPER_ALPHA})`;
      ctx.fill();

      // 3 staffs × 5 lines
      const topPad = Math.round(H * TOP_PAD_RATE);
      const botPad = Math.round(H * TOP_PAD_RATE);
      const usableH = H - topPad - botPad;
      const rowH = usableH / ROW_COUNT;

      ctx.lineWidth   = 1.35;

      for (let r=0;r<ROW_COUNT;r++) {
        const usable = rowH * STAFF_PACK;
        const pad = (rowH - usable)/2;
        const top = topPad + r*rowH + pad;
        const gap = usable / 4;
        for (let i=0;i<5;i++) {
          const y = Math.round(top + i*gap) + 0.5;
          ctx.beginPath();
          ctx.moveTo(12,y); ctx.lineTo(W-12,y);
          // 1번째/5번째는 진하게, 나머지는 연하게
          ctx.strokeStyle = (i===0 || i===4) ? STAFF_STRONG : STAFF_FAINT;
          ctx.stroke();
        }
      }
    }
    const rowHeight = () => {
      const topPad = Math.round(H * TOP_PAD_RATE);
      const usableH = H - Math.round(H*TOP_PAD_RATE)*2;
      return usableH / ROW_COUNT;
    };
    const rowCenterY = (idx) => {
      const topPad = Math.round(H * TOP_PAD_RATE);
      const usableH = H - Math.round(H*TOP_PAD_RATE)*2;
      const rH = usableH / ROW_COUNT;
      return topPad + idx*rH + rH/2;
    };

    /* ===== Assets ===== */
    const themePaths = [
      'images/theme01.png','images/theme02.png','images/theme03.png',
      'images/theme04.png','images/theme05.png'
    ];
    const themes = [];
    function loadImage(src){ return new Promise(res=>{ const i=new Image(); i.onload=()=>res(i); i.onerror=()=>res(null); i.src=src; }); }
    const snitch = new Image(); snitch.src = 'images/snitch.png';

    /* ===== Audio: BGM + Piano ===== */
    let audioCtx;
    const ensureAudio = ()=>{ if(!audioCtx) audioCtx = new (window.AudioContext||window.webkitAudioContext)(); };

    // 테마 BGM (루프)
    const bgm = themePaths.map((_,i)=>{
      const a = new Audio(`audio/theme${i+1}.mp3`);
      a.loop = true; a.preload = 'auto'; a.volume = 0.35;
      return a;
    });
    function playTheme(idx){
      bgm.forEach((a)=>{ if(!a.paused) a.pause(); a.currentTime=0; });
      if (bgm[idx]) { ensureAudio(); bgm[idx].play().catch(()=>{}); }
    }
    function stopTheme(){ bgm.forEach(a=>{ if(!a.paused) a.pause(); }); }

    // 피아노 샘플 우선 사용(없으면 합성)
    const NOTE_FILES = {
      '도':'audio/piano_C5.mp3','레':'audio/piano_D5.mp3','미':'audio/piano_E5.mp3',
      '파':'audio/piano_F5.mp3','솔':'audio/piano_G5.mp3','라':'audio/piano_A5.mp3','시':'audio/piano_B5.mp3'
    };
    const sampleCache = {};
    function playPianoSample(name){
      const path = NOTE_FILES[name];
      if (!path) return false;
      try{
        const a = sampleCache[name] || new Audio(path);
        a.currentTime = 0; a.volume = 0.85;
        a.play();
        sampleCache[name] = a;
        return true;
      }catch{ return false; }
    }
    // 합성(피아노 풍) 폴백
    function playPianoSynth(freq=523){ if(!audioCtx) return;
      const t = audioCtx.currentTime;
      const g = audioCtx.createGain();
      g.connect(audioCtx.destination);

      const o1 = audioCtx.createOscillator(); o1.type='sine'; o1.frequency.value=freq;
      const o2 = audioCtx.createOscillator(); o2.type='sine'; o2.frequency.value=freq*2;
      const det = audioCtx.createOscillator(); det.type='triangle'; det.frequency.value=6;
      const trem = audioCtx.createGain(); trem.gain.value=0.02; det.connect(trem.gain);

      o1.connect(g); o2.connect(g); det.connect(trem).connect(g);

      g.gain.setValueAtTime(0.0001,t);
      g.gain.linearRampToValueAtTime(0.9,t+0.005);
      g.gain.exponentialRampToValueAtTime(0.0001,t+0.5);

      o1.start(t); o2.start(t); det.start(t);
      o1.stop(t+0.52); o2.stop(t+0.52); det.stop(t+0.52);
    }

    function badKey(){ if(!audioCtx) return;
      const t=audioCtx.currentTime;
      [220,233,277].forEach((fr,i)=>{
        const o=audioCtx.createOscillator(); o.type='square'; o.frequency.value=fr;
        const g=audioCtx.createGain(); g.gain.value=0.18/(i+1);
        o.connect(g).connect(audioCtx.destination);
        g.gain.setValueAtTime(0.001,t);
        g.gain.exponentialRampToValueAtTime(0.25,t+0.01);
        g.gain.exponentialRampToValueAtTime(0.0001,t+0.16);
        o.start(t); o.stop(t+0.18);
      });
    }

    const SCALE = [
      {name:'도', f:523.25},{name:'레', f:587.33},{name:'미', f:659.25},
      {name:'파', f:698.46},{name:'솔', f:783.99},{name:'라', f:880.00},{name:'시', f:987.77}
    ];

    /* ===== Game params ===== */
    const SCORE_PER_RING = 1;   // ★ 링 하나 통과 점수
    const SPEED = 1.1;
    const ROW_LENGTH = 1800;

    const START_X = 160;
    const player = {
      x: START_X, y: 0, r: 14,
      vx: 0, vy: 0,
      gravity: 0.55,
      jump: -5.1,
      mode: 'free',               // 'free' | 'solidLock' | 'rimHang' | 'rimDrop'
      lockY: 0, lockRing: null, lockSolid: null,
      hangT: 0, dropT: 0
    };

    /* ===== Notes ===== */
    const NOTE_TYPES = [
      {kind:'ring',  chance:0.47, rx:26, ry:18},
      {kind:'solid', chance:0.53, rx:20, ry:14}
    ];
    const RNG = (a,b)=>Math.random()*(b-a)+a;
    const pick = arr => arr[(Math.random()*arr.length)|0];
    function rollNoteType(){
      const t=Math.random(); let acc=0;
      for(const n of NOTE_TYPES){ acc+=n.chance; if(t<=acc) return {...n}; }
      return {...NOTE_TYPES[0]};
    }

    function newRow(yBase){
      const notes=[];
      const startX=W*0.55; const spacing=(ROW_LENGTH-500)/NOTES_PER_ROW;
      for(let i=0;i<NOTES_PER_ROW;i++){
        const t=rollNoteType();
        const x=startX+i*spacing+RNG(-20,20);
        const y=yBase + RNG(-rowHeight()*0.25, rowHeight()*0.25);
        const angle=RNG(-22,22)*Math.PI/180;
        const n={type:t.kind,rx:t.rx,ry:t.ry,x,y,angle,passed:false,judged:false,
                rimHit:0, cool:0, locked:false, noteName:null, freq:null};
        if(n.type==='ring'){ const s=pick(SCALE); n.noteName=s.name; n.freq=s.f; }
        notes.push(n);
      }
      return { yBase, notes, offset:0, shakeTimer:0, shakeDur:10, shakeSign:1 };
    }

    /* ===== Math / Collision ===== */
    function pointInEllipseRot(px,py, ex,ey, rx,ry, a){
      const cos=Math.cos(-a), sin=Math.sin(-a);
      const dx=px-ex, dy=py-ey;
      const lx=dx*cos - dy*sin;
      const ly=dx*sin + dy*cos;
      return (lx*lx)/(rx*rx) + (ly*ly)/(ry*ry) <= 1;
    }
    // 회전타원 수평투영 체크(플랫폼 아래가 남았는지)
    function insideHorizontalProjection(px,py, ex,ey, rx,ry, a){
      const cos=Math.cos(-a), sin=Math.sin(-a);
      const dx=px-ex, dy=py-ey;
      const localX = dx*cos - dy*sin;
      return Math.abs(localX) <= rx - 1;
    }

    const allRingsPassed = row => row.notes.filter(n=>n.type==='ring').every(n=>n.passed);

    /* ===== Drawing ===== */
    function drawRingHalf(n, which){
      ctx.save();
      ctx.translate(n.x, n.y);
      ctx.rotate(n.angle);
      ctx.lineWidth = 8 + (n.rimHit>0?2:0);
      ctx.strokeStyle = n.passed ? 'rgba(60,220,120,.95)'
                      : (n.rimHit>0 ? 'rgba(255,170,60,.95)' : 'rgba(0,0,0,.92)');
      const start = (which==='back') ? Math.PI : 0;
      const end   = (which==='back') ? 2*Math.PI : Math.PI;
      ctx.beginPath(); ctx.ellipse(0,0,n.rx,n.ry,0,start,end); ctx.stroke();
      ctx.restore();
    }
    function rowShakeOffset(row){
      if (row.shakeTimer<=0) return 0;
      const t=row.shakeDur-row.shakeTimer;
      const phase=Math.min(1,t/row.shakeDur);
      return row.shakeSign * 6 * Math.sin(phase*Math.PI);
    }
    function drawNotes(row, front=false){
      const sx=rowShakeOffset(row);
      ctx.save(); ctx.translate(sx,0);
      for(const n of row.notes){
        if(n.type==='ring'){
          if(front) drawRingHalf(n,'front'); else drawRingHalf(n,'back');
        } else if(!front){
          ctx.save(); ctx.translate(n.x,n.y); ctx.rotate(n.angle);
          ctx.fillStyle='#ce6029';
          ctx.beginPath(); ctx.ellipse(0,0,n.rx,n.ry,0,0,Math.PI*2); ctx.fill();
          ctx.strokeStyle='#ce6029'; ctx.lineWidth=3;
          ctx.beginPath(); ctx.moveTo(n.rx,-2); ctx.lineTo(n.rx+16,-22); ctx.stroke();
          ctx.restore();
        }
      }
      ctx.restore();
    }
    function drawPlayer(){
      const tilt = Math.max(-0.5, Math.min(0.5, -player.vy*0.06));
      const size = 44;
      ctx.save();
      ctx.translate(player.x, player.y);
      ctx.rotate(tilt);
      if (snitch.complete) ctx.drawImage(snitch, -size/2, -size/2, size, size);
      else { ctx.fillStyle='#0b0e18'; ctx.beginPath(); ctx.arc(0,0,14,0,Math.PI*2); ctx.fill(); }
      ctx.restore();
    }

    /* ===== State / Loop ===== */
    let state;

    function resetGame(keepThemeIdx=0){
      state = { running:true, score:0, rowIdx:0, themeIdx:keepThemeIdx, rows:[] };
      const c0=rowCenterY(0), c1=rowCenterY(1), c2=rowCenterY(2);
      state.rows=[ newRow(c0), newRow(c1), newRow(c2) ];
      player.x=START_X; player.y=c0;
      player.vx=0; player.vy=0; player.mode='free';
      player.lockRing=null; player.lockSolid=null; player.hangT=0; player.dropT=0;
      HUD.rowEl.textContent='1';
      HUD.over.style.display='none';
      if(themes[state.themeIdx]) bgImg.src = themePaths[state.themeIdx];
      playTheme(state.themeIdx);
    }

    const press = ()=>{
      ensureAudio();
      player.mode='free'; player.lockRing=null; player.lockSolid=null; player.hangT=0; player.dropT=0;
      player.vy = player.jump;
    };
    window.addEventListener('mousedown', press);
    window.addEventListener('touchstart', e=>{e.preventDefault(); press();},{passive:false});

    function update(dt){
      const row = state.rows[state.rowIdx];

      // 노트 이동
      row.offset += SPEED*dt;
      for(const n of row.notes){
        n.x -= SPEED*dt;
        if(n.rimHit>0) n.rimHit -= dt;
        if(n.cool>0)   n.cool   -= dt;
      }
      if(row.shakeTimer>0) row.shakeTimer -= dt;

      // 플레이어 물리(상태 머신)
      if (player.mode==='free'){
        player.vy += player.gravity*dt;
        player.y  += player.vy*dt;
        player.x  += player.vx*dt; player.vx*=0.92;
      } else if (player.mode==='solidLock'){ // 플랫폼 위
        const n = player.lockSolid;
        player.vy = 0; player.y = player.lockY;
        // 플랫폼이 지나가면 떨어지기
        if (!n || !insideHorizontalProjection(player.x, player.y, n.x, n.y, n.rx, n.ry, n.angle)) {
          player.mode='free';
          player.vy = 0.2;               // 천천히 낙하 시작
          player.lockSolid = null;
        }
      } else if (player.mode==='rimHang'){
        const n = player.lockRing;
        const stillOuter = n && pointInEllipseRot(
          player.x, player.y, n.x, n.y, n.rx + player.r*0.45, n.ry + player.r*0.45, n.angle
        );
        if(!n || !stillOuter){
          player.mode='rimDrop'; player.dropT=6; player.vy=player.gravity*0.45;
        }else{
          const dir = Math.sign(n.x - player.x) || 1;
          player.vx += dir * 0.12 * dt;
          player.vx *= 0.90;
          player.x  += player.vx;
          player.hangT -= dt;
          if (player.hangT<=0 || (dir<0 && player.x>n.x) || (dir>0 && player.x<n.x)){
            player.mode='rimDrop'; player.dropT=6; player.vy=player.gravity*0.45;
          }
        }
      } else if (player.mode==='rimDrop'){
        player.vy += player.gravity*dt;
        player.y  += player.vy*dt;
        player.x  += player.vx*dt; player.vx*=0.96;
        if(player.dropT>0) player.dropT -= dt;
      }

      // 세로 안전영역(행 기준) 벗어나면 즉시 오버
      const rH = rowHeight();
      const bandTop = row.yBase - rH/2 - rH*0.48;
      const bandBot = row.yBase + rH/2 + rH*0.48;
      if (player.y < bandTop || player.y > bandBot) { badKey(); gameOver('행을 벗어났어요!'); return; }

      // 충돌
      if (player.mode==='free' || player.mode==='rimDrop'){
        for(const n of row.notes){
          if(n.type==='solid'){
            const hit = pointInEllipseRot(
              player.x, player.y, n.x, n.y,
              n.rx + player.r*0.5, n.ry + player.r*0.5, n.angle
            );
            if(hit){
              const topY = n.y - n.ry - player.r;
              if (player.y >= topY - 4 && player.vy >= 0) {
                player.y = topY; player.vy = 0;
                player.mode='solidLock'; player.lockY = topY; player.lockSolid = n;
                player.x -= 0.8; // 살짝 뒤로 밀림
                if(player.x < -player.r){ gameOver('왼쪽 밖으로 밀려났어요!'); return; }
              }
            }
          }
          if(n.type==='ring'){
            const innerRx = Math.max(6, n.rx - 6);
            const innerRy = Math.max(6, n.ry - 6);
            const inOuter = pointInEllipseRot(player.x, player.y, n.x, n.y,
                            n.rx + player.r*0.45, n.ry + player.r*0.45, n.angle);
            const inInner = pointInEllipseRot(player.x, player.y, n.x, n.y,
                            innerRx, innerRy, n.angle);

            if (player.mode==='free' && !n.passed && inOuter && !inInner && n.cool<=0 && !n.locked) {
              player.vx -= 0.7;
              player.mode='rimHang';
              player.lockRing = n;
              player.lockY = n.y - n.ry - player.r + 1.4;
              player.hangT = 8;
              n.rimHit = 12; n.locked = true; n.cool = 12;

              if (row.shakeTimer<=0){ row.shakeTimer=row.shakeDur; row.shakeSign = (player.x < n.x ? -1 : 1); }
            }

            // ★ 링 내부 통과 시 점수 가산 + 사운드
            if (!n.passed && inInner) {
              n.passed = true;
              state.score = (state.score || 0) + SCORE_PER_RING;
              if (!playPianoSample(n.noteName)) { ensureAudio(); playPianoSynth(n.freq); }
            }

            if (player.mode==='rimDrop' && !inOuter){
              player.mode='free'; player.lockRing=null;
            }
            if(!n.judged && player.x > n.x + Math.max(n.rx, n.ry)){
              n.judged = true;
              if(!n.passed){ gameOver('뚫린 음표를 놓쳤어요!'); return; }
            }
          }
        }
      }

      // 행 완료 → 다음 행
      if(row.offset >= ROW_LENGTH && allRingsPassed(row)){
        const next = state.rowIdx + 1;
        if(next < ROW_COUNT){
          state.rowIdx = next;
          HUD.rowEl.textContent = (next+1);
          const tY = state.rows[next].yBase;
          player.y += (tY - player.y) * 0.25;
          player.vy = 0; player.mode='free'; player.lockRing=null; player.lockSolid=null; player.hangT=0; player.dropT=0;
        } else {
          // 다음 테마
          state.themeIdx = (state.themeIdx + 1) % themes.length;
          if(themes[state.themeIdx]) bgImg.src = themePaths[state.themeIdx];
          playTheme(state.themeIdx);

          state.rows=[ newRow(rowCenterY(0)), newRow(rowCenterY(1)), newRow(rowCenterY(2)) ];
          state.rowIdx=0; player.x=START_X; player.y=state.rows[0].yBase;
          player.vx=0; player.vy=0; player.mode='free'; player.lockRing=null; player.lockSolid=null; player.hangT=0; player.dropT=0;
          HUD.rowEl.textContent='1';
        }
      }

      // 화면 클램프
      player.y = Math.max(player.r, Math.min(H-player.r, player.y));
    }

    function draw(){
      drawPaperAndStaff();
      const row = state.rows[state.rowIdx];
      drawNotes(row,false);
      drawPlayer();
      drawNotes(row,true);
    }

    let last=0;
    function loop(ts){
      if(!state || !state.running) return;
      const dt = Math.min(32, ts-last||16); last=ts;
      update(dt/16.6667);
      draw();
      requestAnimationFrame(loop);
    }

    /* ===== Game Control ===== */
    function gameOver(msg){
      state.running=false;
      HUD.reason.textContent = msg || '게임 종료';
      HUD.final.textContent  = state.score || 0;   // ★ 누적 점수 표시
      HUD.over.style.display='flex';
      stopTheme();

      const currentTheme = state.themeIdx;
      HUD.retry.onclick = ()=>{ start(currentTheme); };

      HUD.goMain = document.getElementById('goMain');
      HUD.goMain.onclick = () => {
        window.location.href = "index.html";
      };
    }

    function start(keepThemeIdx=0){
      fitCanvasToSheet();
      resetGame(keepThemeIdx);
      requestAnimationFrame(loop);
    }

    // 자원 로드 후 시작
    Promise.all(themePaths.map(loadImage)).then(imgs=>{
      imgs.forEach(i=>themes.push(i));
      if (bgImg.complete) start();
      else bgImg.onload = start;
    });
})();

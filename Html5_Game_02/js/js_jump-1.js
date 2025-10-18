/* ========= 이미지 파일 경로 =========
   당신의 파일명에 맞게 수정하세요
*/
const RIGHT_FRAMES = [
  "images/right_1.png",   // 오른쪽 방향 1
  "images/right_2.png",   // 오른쪽 방향 2
  "images/right_3.png"    // 오른쪽 방향 3
];
// 좌측은 좌우반전 사용(별도 이미지 쓴다면 false로 바꾸고 playLeft에서 교체)
const USE_MIRROR_FOR_LEFT = true;

const CROSS_FRAME = "images/cross.png"; // X자
const TOGETHER_FRAMES = [
  "images/together_1.png", "images/together_2.png" // 모아뛰기
];
const READY_FRAME = "images/pose_ready.png";    // 준비자세

/* ========= DOM ========= */
const padL = document.getElementById('padL');
const padR = document.getElementById('padR');
const player = document.getElementById('player');
const lampL = document.getElementById('lampL');
const lampR = document.getElementById('lampR');
const lampX = document.getElementById('lampX');
const timerFill = document.getElementById('timerFill');
const scoreEl = document.getElementById('score');
const bestEl  = document.getElementById('best');
const modal   = document.getElementById('gameOver');
const btnRetry= document.getElementById('btnRetry');
const btnHome = document.getElementById('btnHome');

/* ========= 패드벽 타일 생성 ========= */
function buildPads(col){
  col.innerHTML = '';
  for(let i=0;i<8;i++){
    const seg = document.createElement('div');
    seg.className='seg';
    seg.style.background = (i%2===0)
      ? 'linear-gradient(180deg,#a7f186,#66d547)'
      : 'linear-gradient(180deg,#fff,#f2f2f2)';
    col.appendChild(seg);
  }
}
buildPads(padL); buildPads(padR);

/* ========= 상태 ========= */
let best = Number(localStorage.getItem('jump_best')||0);
bestEl.textContent = best;

const PROMPTS = { LEFT:'LEFT', RIGHT:'RIGHT', BOTH:'BOTH', CROSS:'CROSS' };
let state={
  running:false,
  score:0,
  need: PROMPTS.LEFT,
  timeMax: 2200,
  timeLeft: 2200,
  speedup: 0,
  frameIdx: 0,
  facingLeft: false
};

/* ========= 사운드(가벼운 비프) ========= */
function beep(ok=true){
  try{
    const a = new Audio();
    a.src = ok
      ? 'data:audio/wav;base64,UklGRqQAAABXQVZFZm10IBAAAAABAAEAESsAACJWAAACABAAZGF0YYQAAAD//////////w8PDw8PDw8AAAAAAAAAAAAAAP////////8='
      : 'data:audio/wav;base64,UklGRqQAAABXQVZFZm10IBAAAAABAAEAESsAACJWAAACABAAZGF0YYQAAADAAAAAAAD///8AAAAAAAAAAAAA////AAAAAA==';
    a.volume = .25; a.play();
  }catch{}
}
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const pick = arr => arr[Math.random()*arr.length|0];

/* ========= 신호(머리 위 등) ========= */
function setPrompt(kind){
  state.need = kind;
  lampL.classList.remove('on');
  lampR.classList.remove('on');
  lampX.classList.remove('show');

  if(kind===PROMPTS.LEFT){ lampR.classList.add('on'); }        // 오른쪽 네모가 켜지면 "왼발!"
  else if(kind===PROMPTS.RIGHT){ lampL.classList.add('on'); }   // 왼쪽 네모가 켜지면 "오른발!"
  else if(kind===PROMPTS.BOTH){ lampL.classList.add('on'); lampR.classList.add('on'); }
  else if(kind===PROMPTS.CROSS){ lampX.classList.add('show'); }
}

/* ========= 캐릭터 프레임 ========= */
function showReady(){ player.src = READY_FRAME; player.classList.remove('flipX'); }

function playRight(){
  state.facingLeft=false; player.classList.remove('flipX');
  player.src = RIGHT_FRAMES[state.frameIdx % RIGHT_FRAMES.length];
  state.frameIdx++;
}
function playLeft(){
  if(USE_MIRROR_FOR_LEFT){
    state.facingLeft=true; player.classList.add('flipX');
    player.src = RIGHT_FRAMES[state.frameIdx % RIGHT_FRAMES.length];
  }else{
    // 좌측 전용 이미지 배열을 쓰려면 여기서 교체
  }
  state.frameIdx++;
}
function playTogether(){
  player.classList.remove('flipX');
  player.src = TOGETHER_FRAMES[state.frameIdx % TOGETHER_FRAMES.length];
  state.frameIdx++;
}
function playCross(){
  player.classList.remove('flipX');
  player.src = CROSS_FRAME;
}

/* ========= 라운드/난이도 ========= */
function nextPrompt(){
  const bag = [PROMPTS.LEFT,PROMPTS.RIGHT,PROMPTS.BOTH,PROMPTS.CROSS,
               PROMPTS.LEFT,PROMPTS.RIGHT,PROMPTS.BOTH];
  let k = pick(bag);
  if(k===state.need) k = pick([PROMPTS.LEFT,PROMPTS.RIGHT,PROMPTS.BOTH,PROMPTS.CROSS]);
  setPrompt(k);

  const newMax = clamp(state.timeMax - state.speedup, 900, 2400);
  state.timeMax = newMax;
  state.timeLeft = newMax;
  state.speedup = Math.min(state.speedup+40, 900);
}
function addScore(n=1){
  state.score+=n; scoreEl.textContent = state.score;
  if(state.score>best){ best=state.score; bestEl.textContent=best; localStorage.setItem('jump_best',best); }
}

/* ========= 루프 ========= */
let last = 0;
function loop(ts){
  if(!state.running) return;
  if(!last) last = ts;
  const dt = ts - last; last = ts;

  state.timeLeft -= dt;
  const ratio = clamp(state.timeLeft / state.timeMax, 0, 1);
  timerFill.style.width = (ratio*100).toFixed(1)+'%';
  timerFill.classList.toggle('timerLow', ratio<0.33);

  if(state.timeLeft<=0){ gameOver('시간이 다 됐어요!'); return; }
  requestAnimationFrame(loop);
}

/* ========= 입력 ========= */
function success(){ beep(true); addScore(1); nextPrompt(); }

// ← → 키 동작을 서로 바꿈
function handleKey(e){
  if(!state.running) return;
  const k = e.key.toLowerCase();

  if(k==='arrowright' || k==='right'){
    // 이전: playRight + PROMPTS.RIGHT
    // 변경: 오른쪽 키로 '왼발'(좌측 동작) 처리
    playLeft();
    if(state.need===PROMPTS.LEFT){ success(); } else { gameOver('왼발 타이밍이 아니었어요!'); }

  }else if(k==='arrowleft' || k==='left'){
    // 이전: playLeft + PROMPTS.LEFT
    // 변경: 왼쪽 키로 '오른발'(우측 동작) 처리
    playRight();
    if(state.need===PROMPTS.RIGHT){ success(); } else { gameOver('오른발 타이밍이 아니었어요!'); }

  }else if(k===' '){
    playTogether();
    if(state.need===PROMPTS.BOTH){ success(); } else { gameOver('모아뛰기 타이밍이 아니었어요!'); }

  }else if(k==='x'){
    playCross();
    if(state.need===PROMPTS.CROSS){ success(); } else { gameOver('X자 타이밍이 아니었어요!'); }
  }
}

window.addEventListener('keydown', handleKey);

/* ========= 시작/리셋 ========= */
function startGame(){
  last=0;
  state.running=true;
  state.score=0; scoreEl.textContent=0;
  state.timeMax=2200; state.timeLeft=2200; state.speedup=0; state.frameIdx=0;
  showReady();
  nextPrompt();
  requestAnimationFrame(loop);
}
function gameOver(msg){
  state.running=false;
  timerFill.classList.remove('timerLow');
  document.getElementById('goTitle').textContent = '게임 오버';
  document.getElementById('goMsg').textContent   = msg || '게임 오버';
  modal.showModal();
}
document.getElementById('btnRetry').onclick=()=>{ modal.close(); startGame(); };
document.getElementById('btnHome').onclick =()=>{ modal.close(); showReady(); };

/* ========= 프리로드 & 시작 ========= */
[READY_FRAME, CROSS_FRAME, ...RIGHT_FRAMES, ...TOGETHER_FRAMES].forEach(src=>{ const i=new Image(); i.src=src; });
showReady();
startGame();

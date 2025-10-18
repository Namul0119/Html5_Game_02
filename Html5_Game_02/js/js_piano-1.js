/***** 전역 상태 *****/
const intro = document.getElementById('intro');
const game  = document.getElementById('game');

const childImg   = document.getElementById('childImg');
const teacherImg = document.getElementById('teacher');

const dotsGrid   = document.getElementById('dotsGrid');
const fruitLayer = document.getElementById('fruitOverlay');

const modal      = document.getElementById('modal');
const modalTitle = document.getElementById('modalTitle');
const modalMsg   = document.getElementById('modalMsg');
const retryBtn   = document.getElementById('retryBtn');
const homeBtn    = document.getElementById('homeBtn');

const cardTitleEl = document.getElementById('cardTitle');
const cardDateEl  = document.getElementById('cardDate');

/* 오디오 */
const song = new Audio('audio/sonatina.mp3'); // 경로 조정 가능
song.loop   = true;
song.volume = 0.6;

let mouseDown = false;
let spaceDown = false;

let currentIndex = 0;        // 0..15
let progress = 0;            // 0..100
let rafId = null;

let teacherFacing = 'none';  // 'none' | 'side' | 'front' | 'smile'
let teacherDirRight = true;

let gameState = 'intro';     // 'intro' | 'playing' | 'won' | 'lost'

/* 타이머 관리 */
const pendingTimers = new Set();
function wait(ms){
  return new Promise(res=>{
    const id = setTimeout(()=>{ pendingTimers.delete(id); res(); }, ms);
    pendingTimers.add(id);
  });
}
function stopAllTimers(){
  pendingTimers.forEach(clearTimeout);
  pendingTimers.clear();
  if (rafId) cancelAnimationFrame(rafId);
  rafId = null;
}

/** 과일 타입(행별) */
const FRUITS = [
  { key:'apple',      img:'images/apple.png'      },
  { key:'strawberry', img:'images/strawberry.png' },
  { key:'peach',      img:'images/peach.png'      },
  { key:'heart',      img:'images/heart.png'      }
];

/***** 인트로 → 3초 후 게임 전환 *****/
window.addEventListener('load', () => {
  setTimeout(() => {
    intro.style.display = 'none';
    intro.setAttribute('aria-hidden','true');
    game.style.display = 'grid';
    game.setAttribute('aria-hidden','false');
    gameState = 'playing';
    startTeacherLoop();
  }, 3000);
});

/***** 분홍원/과일 덮개 준비 *****/
const dots = Array.from(dotsGrid.querySelectorAll('.dot'));
for (let i=0; i<16; i++) {
  const s = document.createElement('div');
  s.className = 'fruit';
  fruitLayer.appendChild(s);
}

function updateCardTexts(){
  cardTitleEl.textContent = '소나타';
  const now = new Date();
  // 예: 10.15 형식
  const dateStr = now.toLocaleDateString('ko-KR', { month:'2-digit', day:'2-digit' });
  cardDateEl.textContent = dateStr;
}
updateCardTexts();

// 자정이 지나면 자동 갱신(안전장치)
setInterval(() => {
  const d = new Date();
  if (d.getHours() === 0 && d.getMinutes() === 0) updateCardTexts();
}, 60 * 1000);

/***** 입력 *****/
document.addEventListener('mousedown', (e) => {
  // 모달이 열려 있을 땐 아무것도 진행하지 않음
  if (modal.open) return;
  mouseDown = true;
  if (gameState !== 'playing') return;

  // 스페이스(연주 상태) 중엔 절대 채우지 않음
  if (spaceDown) return;

  // 정면일 때는 스페이스가 아니면 즉시 게임오버
  if (teacherFacing === 'front' && !spaceDown) {
    return gameOver('선생님이 보고 있는데 색칠하다 걸렸어요!');
  }
  if (teacherFacing !== 'front') startFill();
});
document.addEventListener('mouseup', () => {
  mouseDown = false;
  stopFill();
});

// ★ 모달이 열려 있을 때 스페이스를 막아 버튼 자동 클릭/재시작을 방지
document.addEventListener('keydown', async (e) => {
  if (e.code === 'Space') {
    if (modal.open) {           // 모달이 열려 있으면 스페이스 무시
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    if (gameState !== 'playing') return;

    if (!spaceDown) {
      spaceDown = true;
      childImg.src = 'images/child_piano.png'; // 연주 자세
      stopFill();                              // 채우기 강제 중단
      try { await song.play(); } catch (_) {}  // 이어서 재생(초기화하지 않음)
    }
    e.preventDefault(); // 페이지 스크롤/버튼 활성화 방지
  }
});
document.addEventListener('keyup', (e) => {
  if (e.code === 'Space') {
    if (modal.open) { e.preventDefault(); e.stopPropagation(); return; }
    spaceDown = false;
    childImg.src = 'images/child_pencil.png'; // 색칠 자세로 복귀
    song.pause();                              // ★ currentTime 유지(이어듣기)
    e.preventDefault();
  }
});

/***** 분홍원 채우기 *****/
function startFill() {
  if (gameState !== 'playing') return;
  if (spaceDown) return; // 2중 차단

  while (currentIndex < 16 && dots[currentIndex].classList.contains('filled')) {
    currentIndex++;
  }
  if (currentIndex >= 16) return success();

  progress = 0;
  tick();
}
function stopFill() {
  if (rafId) cancelAnimationFrame(rafId);
  rafId = null;
}
function tick() {
  if (gameState !== 'playing') { stopFill(); return; }
  if (!mouseDown) { stopFill(); return; }
  if (spaceDown) { stopFill(); return; }
  if (teacherFacing === 'front') { stopFill(); return; }

  progress += 1.5;
  const dot = dots[currentIndex];
  dot.style.setProperty('--p', progress);
  if (progress >= 100) {
    dot.classList.add('filled');
    dot.style.setProperty('--p', 100);

    const row = Math.floor(currentIndex / 4);
    const fruit = FRUITS[row];
    const cover = fruitLayer.children[currentIndex];
    cover.style.backgroundImage = `url(${fruit.img})`;

    currentIndex++;
    if (!spaceDown && teacherFacing !== 'front') startFill();
    return;
  }
  rafId = requestAnimationFrame(tick);
}

/***** 선생님 루프 *****/
async function startTeacherLoop() {
  setTeacher('none');
  while (gameState === 'playing') {
    await wait(rand(2000, 4500));
    if (gameState !== 'playing') break;

    teacherDirRight = !teacherDirRight;

    setTeacher('side');  // 경고
    await wait(700);
    if (gameState !== 'playing') break;

    setTeacher('front');
    if (mouseDown && !spaceDown) return gameOver('선생님이 보는 앞에서 색칠했어요!');

    let t = 0;
    const frontDur = 1400;
    while (t < frontDur && gameState === 'playing') {
      await wait(80);
      t += 80;
      if (!spaceDown) return gameOver('정면일 때는 스페이스를 누르고 있어야 해요!');
    }
    if (gameState !== 'playing') break;

    setTeacher('smile');
    await wait(600);
    if (gameState !== 'playing') break;

    setTeacher('none');
  }
}

function setTeacher(state) {
  teacherFacing = state;
  if (state === 'none') {
    teacherImg.style.display = 'none';
    return;
  }
  teacherImg.style.display = 'block';
  teacherImg.classList.toggle('flip', !teacherDirRight);

  if (state === 'side')      teacherImg.src = 'images/teacher01.png';
  else if (state === 'front')teacherImg.src = 'images/teacher02.png';
  else if (state === 'smile')teacherImg.src = 'images/teacher03.png';
}

/***** 성공/실패 + 모달 구성 *****/
function success() {
  if (gameState !== 'playing') return;
  gameState = 'won';

  stopAllTimers();
  setTeacher('none');
  song.pause();

  modalTitle.textContent = '성공!';
  modalMsg.textContent   = '과일을 모두 색칠했어요!';

  // 버튼 역할 재구성
  retryBtn.textContent = '이론공부';
  retryBtn.onclick = () => { window.location.href = 'piano-2.html'; };

  homeBtn.textContent = '메인으로';
  homeBtn.onclick = () => {
    song.currentTime = 0;
    window.location.href = 'index.html'; // 메인 파일명에 맞게 조정
  };

  modal.showModal();
}

function gameOver(msg) {
  if (gameState !== 'playing') return;
  gameState = 'lost';

  stopAllTimers();
  setTeacher('none');
  song.pause();

  modalTitle.textContent = '게임 오버';
  modalMsg.textContent   = msg || '게임 오버';

  // 버튼 역할 재구성
  retryBtn.textContent = '다시하기';
  retryBtn.onclick = () => {
    song.currentTime = 0;
    window.location.reload();
  };

  homeBtn.textContent = '메인으로';
  homeBtn.onclick = () => {
    song.currentTime = 0;
    window.location.href = 'index.html'; // 메인 파일명에 맞게 조정
  };

  modal.showModal();
}

/***** 유틸 *****/
function rand(min,max){ return Math.floor(Math.random()*(max-min+1))+min; }

/***** 드래그/더블클릭 방지 *****/
document.querySelectorAll('img').forEach(img => {
  img.setAttribute('draggable','false');
  img.addEventListener('dragstart', e => e.preventDefault());
});
document.addEventListener('dragstart',  e => e.preventDefault());
document.addEventListener('mousedown',  e => e.detail > 1 ? e.preventDefault() : null);

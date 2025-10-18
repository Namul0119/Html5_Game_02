//====================================================================================
// index html 구현부
//====================================================================================
// 카드 클릭 → (필요 시) 게임 진입 훅
document.addEventListener('click', (e)=>{
  const btn = e.target.closest('.card');
  if(!btn) return;
  const place = btn.dataset.place;   // 'piano' | 'taekwondo' | 'school' | 'playground'

  // 허브 숨기고 캔버스 노출
  const hub = document.querySelector('.hub');
  const canvas = document.getElementById('game');
  if (hub && canvas){
    hub.style.display = 'none';
    canvas.hidden = false;
  }

  // 네가 만든 진입 함수 있으면 호출
  if (typeof window.enterPlace === 'function') {
    window.enterPlace(place);
  } else if (canvas) {
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0,0,canvas.width,canvas.height);
    ctx.fillStyle = '#2f2b25';
    ctx.font = '28px system-ui, sans-serif';
    ctx.fillText(`선택한 장소: ${place}`, 48, 80);
  }
});
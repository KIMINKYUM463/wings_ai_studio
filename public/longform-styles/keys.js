/* API 키 설정 창 — data-keys 버튼으로 열고, data-install 버튼은 키가 들어간 설치 파일을 받는다.
   키는 이 브라우저(localStorage)에만 두고 어디로도 보내지 않는다. 설치 파일은 브라우저 안에서 만들어 바로 내려받는다.
   설치 파일(.bat)은 끝나면 스스로 지워져 키가 디스크에 남지 않는다. */
(function () {
  var STORE = 'wings-longform-keys', K = 'GEMINI_API_KEY';
  var BASE = 'https://storage.googleapis.com/video-renderer-storage/longform-plugin/';
  var css = '.kx-back{position:fixed;inset:0;z-index:100;background:rgba(0,0,0,.6);display:grid;place-items:center;padding:16px}' +
    '.kx{width:min(560px,100%);max-height:92vh;overflow:auto;background:#161B22;color:#F2F3F5;border:1px solid rgba(255,255,255,.1);border-radius:16px;padding:24px;font:15px/1.55 "Pretendard Variable",Pretendard,system-ui,sans-serif;box-shadow:0 30px 90px rgba(0,0,0,.6)}' +
    '.kx h3{margin:0 0 4px;font-size:21px;letter-spacing:-.03em}.kx .sub{margin:0 0 16px;color:#9BA3AE;font-size:14px}' +
    '.kx .top{display:flex;justify-content:space-between;align-items:baseline;gap:8px}.kx .top b{font-size:15px}.kx .top a{color:#C4AF1C;font-size:13px;white-space:nowrap}' +
    '.kx .in{display:flex;gap:6px;margin-top:6px}.kx input{flex:1;min-width:0;height:42px;border-radius:10px;border:1px solid rgba(255,255,255,.16);background:#0D1117;color:#fff;padding:0 12px;font:14px ui-monospace,Consolas,monospace}' +
    '.kx input:focus{outline:none;border-color:#C4AF1C}.kx .eye{flex:none;width:56px;border-radius:10px;border:1px solid rgba(255,255,255,.16);background:#1C222B;color:#C9CED6;font:13px inherit;cursor:pointer}' +
    '.kx .b{height:42px;padding:0 18px;border-radius:999px;border:1px solid rgba(255,255,255,.16);background:#1C222B;color:#F2F3F5;font:600 14px inherit;cursor:pointer}' +
    '.kx .b.p{background:#C4AF1C;border-color:#C4AF1C;color:#0D1117}.kx .b.r{color:#F28B82}' +
    '.kx .row{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}.kx .msg{min-height:20px;margin:10px 0 0;color:#46D369;font-size:13.5px}' +
    '.kx .sec{margin:18px 0 0;padding:14px;border-radius:12px;background:#0D1117;border:1px solid rgba(255,255,255,.08)}.kx .sec h4{margin:0 0 4px;font-size:14.5px}.kx .sec p{margin:0;color:#9BA3AE;font-size:13px}' +
    '.kx .safe{margin:14px 0 0;color:#9BA3AE;font-size:12.5px}';

  function load() { try { return JSON.parse(localStorage.getItem(STORE) || '{}')[K] || '' } catch (e) { return '' } }
  function save(v) { localStorage.setItem(STORE, JSON.stringify(v ? { GEMINI_API_KEY: v } : {})) }
  function okKey(v) { return /^[A-Za-z0-9_.\-]{20,300}$/.test(v) }   // 배치 파일에 넣어도 안전한 글자만 (새 구글 키는 AQ. 처럼 점이 들어감)
  function dl(name, text) {
    var url = URL.createObjectURL(new Blob([text.replace(/\n/g, '\r\n')], { type: 'application/octet-stream' }));
    var a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url) }, 1500);
  }
  function bat(script, key) {
    return '@echo off\nchcp 65001 >nul\necho Wings Longform Templates\necho.\n' +
      (key ? 'set "WINGS_GEMINI_KEY=' + key + '"\n' : '') +
      'powershell -NoProfile -ExecutionPolicy Bypass -Command "irm ' + BASE + script + ' | iex"\n' +
      'set "WINGS_GEMINI_KEY="\necho.\npause\n' +
      (key ? '(goto) 2>nul & del "%~f0"\n' : '');   // 키가 든 파일은 끝나면 스스로 지운다
  }
  function macCmd(script, key) { return 'curl -fsSL ' + BASE + script + ' | ' + (key ? "WINGS_GEMINI_KEY='" + key + "' " : '') + 'bash' }

  function open(note, after) {
    if (!document.getElementById('kx-css')) { var st = document.createElement('style'); st.id = 'kx-css'; st.textContent = css; document.head.appendChild(st) }
    var back = document.createElement('div'); back.className = 'kx-back';
    back.innerHTML = '<div class="kx" role="dialog" aria-modal="true" aria-labelledby="kx-t">' +
      '<h3 id="kx-t">API 키 설정</h3><p class="sub">' + (note || '구글 AI Studio 에서 받은 Gemini 키 하나만 넣으면 돼요. 설치할 때 이 키가 자동으로 등록돼요.') + '</p>' +
      '<div class="top"><b>Gemini API 키</b><a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">키 받는 곳 ↗</a></div>' +
      '<div class="in"><input type="password" autocomplete="off" spellcheck="false" placeholder="AIza… 또는 AQ.… 로 시작" aria-label="Gemini API 키"><button type="button" class="eye">보기</button></div>' +
      '<div class="row"><button type="button" class="b p" data-a="save">저장</button><button type="button" class="b" data-a="close">닫기</button><button type="button" class="b r" data-a="clear">지우기</button></div>' +
      '<p class="msg" aria-live="polite"></p>' +
      '<div class="sec"><h4>윈도우</h4><p>설치 파일에 이 키가 들어가요. 더블클릭하면 설치와 키 등록이 한 번에 끝나고, 파일은 스스로 지워져요.</p>' +
      '<div class="row"><button type="button" class="b p" data-a="win">설치 파일 받기</button><button type="button" class="b" data-a="winkey">이미 설치했다면: 키만 등록</button></div></div>' +
      '<div class="sec"><h4>맥</h4><p>터미널에 붙여 넣을 명령을 복사해요(키가 들어 있어요).</p>' +
      '<div class="row"><button type="button" class="b" data-a="mac">설치 명령 복사</button><button type="button" class="b" data-a="mackey">키만 등록 명령 복사</button></div></div>' +
      '<p class="safe">🔒 키는 이 컴퓨터의 이 브라우저와, 설치한 키트에만 저장돼요. 윙스 서버로 보내지 않아요. 키를 채팅창에 붙여 넣지 마세요. 공용 컴퓨터에서는 다 쓴 뒤 [지우기]를 눌러 주세요.</p></div>';
    document.body.appendChild(back);
    var box = back.firstChild, inp = box.querySelector('input'), msg = box.querySelector('.msg');
    inp.value = load();
    function close() { back.remove(); document.removeEventListener('keydown', onKey) }
    function onKey(e) { if (e.key === 'Escape') close() }
    function need() {
      var v = inp.value.trim();
      if (!v) { msg.style.color = '#F28B82'; msg.textContent = '먼저 Gemini 키를 넣어 주세요.'; inp.focus(); return null }
      if (!okKey(v)) { msg.style.color = '#F28B82'; msg.textContent = '키 모양이 이상해요. 공백 없이 키만 붙여 넣어 주세요.'; return null }
      save(v); msg.style.color = '#46D369'; return v;
    }
    document.addEventListener('keydown', onKey);
    back.addEventListener('click', function (e) { if (e.target === back) close() });
    box.addEventListener('click', function (e) {
      if (e.target.closest('.eye')) { inp.type = inp.type === 'password' ? 'text' : 'password'; e.target.textContent = inp.type === 'password' ? '보기' : '숨기기'; return }
      var a = e.target.dataset.a, v;
      if (a === 'close') return close();
      if (a === 'clear') { if (!confirm('이 브라우저에 저장한 키를 지울까요?')) return; save(''); inp.value = ''; msg.style.color = '#46D369'; msg.textContent = '지웠어요.'; return }
      if (!(v = need())) return;
      if (a === 'save') { msg.textContent = '저장했어요. 이제 [설치 파일 받기]를 누르면 이 키가 들어간 파일이 받아져요.'; if (after) { close(); after(v) } return }
      if (a === 'win') { dl('wings-longform-install.bat', bat('install.ps1', v)); msg.textContent = '받은 파일을 더블클릭하세요. "PC 보호" 창이 뜨면 추가 정보 → 실행.'; return }
      if (a === 'winkey') { dl('wings-longform-key.bat', bat('key.ps1', v)); msg.textContent = '받은 파일을 더블클릭하면 키만 등록돼요.'; return }
      if (a === 'mac' || a === 'mackey') {
        var c = macCmd(a === 'mac' ? 'install.sh' : 'key.sh', v);
        (navigator.clipboard ? navigator.clipboard.writeText(c) : Promise.reject()).then(function () { msg.textContent = '복사했어요. 터미널에 붙여 넣고 Enter.' }, function () { prompt('아래 명령을 복사하세요', c) });
      }
    });
    inp.focus();
  }
  window.wingsKeys = { open: open };
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-keys],[data-install]'); if (!b) return;
    e.preventDefault();
    if (b.hasAttribute('data-keys')) return open();
    var v = load();
    if (v && okKey(v)) return dl('wings-longform-install.bat', bat('install.ps1', v));
    open('설치 파일에 넣을 Gemini 키를 먼저 넣고 [저장]을 눌러 주세요. 저장하면 설치 파일이 바로 받아져요.', function (k) { dl('wings-longform-install.bat', bat('install.ps1', k)) });
  });
})();

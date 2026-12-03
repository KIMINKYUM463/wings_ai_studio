/* API 키 설정 창 — data-keys 버튼으로 열고, data-install 버튼은 키가 들어간 설치 파일을 받는다.
   Gemini(대본·목소리·자막) + fal(그림) 두 키. 키는 이 브라우저(localStorage)에만 두고 어디로도 보내지 않는다.
   설치 파일은 브라우저 안에서 만들어 바로 내려받고, 키가 든 .bat 은 끝나면 스스로 지워진다. */
(function () {
  var STORE = 'wings-longform-keys';
  var BASE = 'https://storage.googleapis.com/video-renderer-storage/longform-plugin/';
  var F = [
    { k: 'GEMINI_API_KEY', env: 'WINGS_GEMINI_KEY', n: 'Gemini API 키', need: '대본·목소리·자막', url: 'https://aistudio.google.com/apikey', ph: 'AIza… 또는 AQ.… 로 시작' },
    { k: 'FAL_KEY', env: 'WINGS_FAL_KEY', n: 'fal API 키', need: '그림 만들기·사진 배경 지우기', url: 'https://fal.ai/dashboard/keys', ph: '영문·숫자:영문·숫자 모양' }
  ];
  var css = '.kx-back{position:fixed;inset:0;z-index:100;background:rgba(0,0,0,.6);display:grid;place-items:center;padding:16px}' +
    '.kx{width:min(560px,100%);max-height:92vh;overflow:auto;background:#161B22;color:#F2F3F5;border:1px solid rgba(255,255,255,.1);border-radius:16px;padding:24px;font:15px/1.55 "Pretendard Variable",Pretendard,system-ui,sans-serif;box-shadow:0 30px 90px rgba(0,0,0,.6)}' +
    '.kx h3{margin:0 0 4px;font-size:21px;letter-spacing:-.03em}.kx .sub{margin:0 0 16px;color:#9BA3AE;font-size:14px}' +
    '.kx label{display:block;margin:0 0 14px}.kx .top{display:flex;justify-content:space-between;align-items:baseline;gap:8px}.kx .top b{font-size:15px}.kx .top a{color:#C4AF1C;font-size:13px;white-space:nowrap}' +
    '.kx .need{display:block;color:#9BA3AE;font-size:12.5px;margin:1px 0 6px}' +
    '.kx .in{display:flex;gap:6px}.kx input{flex:1;min-width:0;height:42px;border-radius:10px;border:1px solid rgba(255,255,255,.16);background:#0D1117;color:#fff;padding:0 12px;font:14px ui-monospace,Consolas,monospace}' +
    '.kx input:focus{outline:none;border-color:#C4AF1C}.kx .eye{flex:none;width:56px;border-radius:10px;border:1px solid rgba(255,255,255,.16);background:#1C222B;color:#C9CED6;font:13px inherit;cursor:pointer}' +
    '.kx .b{height:42px;padding:0 18px;border-radius:999px;border:1px solid rgba(255,255,255,.16);background:#1C222B;color:#F2F3F5;font:600 14px inherit;cursor:pointer}' +
    '.kx .b.p{background:#C4AF1C;border-color:#C4AF1C;color:#0D1117}.kx .b.r{color:#F28B82}' +
    '.kx .row{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}.kx .msg{min-height:20px;margin:10px 0 0;color:#46D369;font-size:13.5px}' +
    '.kx .sec{margin:18px 0 0;padding:14px;border-radius:12px;background:#0D1117;border:1px solid rgba(255,255,255,.08)}.kx .sec h4{margin:0 0 4px;font-size:14.5px}.kx .sec p{margin:0;color:#9BA3AE;font-size:13px}' +
    '.kx .safe{margin:14px 0 0;color:#9BA3AE;font-size:12.5px}';

  function load() { try { return JSON.parse(localStorage.getItem(STORE) || '{}') } catch (e) { return {} } }
  function save(o) { localStorage.setItem(STORE, JSON.stringify(o || {})) }
  function ok(v) { return /^[A-Za-z0-9_.:\-]{20,300}$/.test(v) }   // 배치 파일에 넣어도 안전한 글자만
  function full(o) { return F.every(function (f) { return o[f.k] && ok(o[f.k]) }) }
  function dl(name, text) {
    var url = URL.createObjectURL(new Blob([text.replace(/\n/g, '\r\n')], { type: 'application/octet-stream' }));
    var a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url) }, 1500);
  }
  function bat(script, o) {
    var sets = F.filter(function (f) { return o[f.k] }).map(function (f) { return 'set "' + f.env + '=' + o[f.k] + '"\n' }).join('');
    return '@echo off\nchcp 65001 >nul\necho Wings Longform Templates\necho.\n' + sets +
      'powershell -NoProfile -ExecutionPolicy Bypass -Command "irm ' + BASE + script + ' | iex"\n' +
      F.map(function (f) { return 'set "' + f.env + '="\n' }).join('') + 'echo.\npause\n' +
      (sets ? '(goto) 2>nul & del "%~f0"\n' : '');   // 키가 든 파일은 끝나면 스스로 지운다
  }
  function macCmd(script, o) {
    return 'curl -fsSL ' + BASE + script + ' | ' + F.filter(function (f) { return o[f.k] }).map(function (f) { return f.env + "='" + o[f.k] + "' " }).join('') + 'bash'
  }

  function open(note, after) {
    if (!document.getElementById('kx-css')) { var st = document.createElement('style'); st.id = 'kx-css'; st.textContent = css; document.head.appendChild(st) }
    var v = load(), back = document.createElement('div'); back.className = 'kx-back';
    back.innerHTML = '<div class="kx" role="dialog" aria-modal="true" aria-labelledby="kx-t">' +
      '<h3 id="kx-t">API 키 설정</h3><p class="sub">' + (note || '키 두 개를 넣어 주세요. 설치할 때 자동으로 등록돼요. 요금은 각자 계정에서 나가요.') + '</p>' +
      F.map(function (f) {
        return '<label><span class="top"><b>' + f.n + '</b><a href="' + f.url + '" target="_blank" rel="noopener">키 받는 곳 ↗</a></span><span class="need">' + f.need + '</span>' +
          '<span class="in"><input type="password" autocomplete="off" spellcheck="false" data-k="' + f.k + '" placeholder="' + f.ph + '" aria-label="' + f.n + '"><button type="button" class="eye">보기</button></span></label>'
      }).join('') +
      '<div class="row"><button type="button" class="b p" data-a="save">저장</button><button type="button" class="b" data-a="close">닫기</button><button type="button" class="b r" data-a="clear">지우기</button></div>' +
      '<p class="msg" aria-live="polite"></p>' +
      '<div class="sec"><h4>윈도우</h4><p>설치 파일에 이 키들이 들어가요. 더블클릭하면 설치와 키 등록이 한 번에 끝나고, 파일은 스스로 지워져요.</p>' +
      '<div class="row"><button type="button" class="b p" data-a="win">설치 파일 받기</button><button type="button" class="b" data-a="winkey">이미 설치했다면: 키만 등록</button></div></div>' +
      '<div class="sec"><h4>맥</h4><p>터미널에 붙여 넣을 명령을 복사해요(키가 들어 있어요).</p>' +
      '<div class="row"><button type="button" class="b" data-a="mac">설치 명령 복사</button><button type="button" class="b" data-a="mackey">키만 등록 명령 복사</button></div></div>' +
      '<p class="safe">🔒 키는 이 컴퓨터의 이 브라우저와, 설치한 키트에만 저장돼요. 윙스 서버로 보내지 않아요. 키를 채팅창에 붙여 넣지 마세요. 공용 컴퓨터에서는 다 쓴 뒤 [지우기]를 눌러 주세요.</p></div>';
    document.body.appendChild(back);
    var box = back.firstChild, msg = box.querySelector('.msg'), ins = box.querySelectorAll('input');
    ins.forEach(function (i) { i.value = v[i.dataset.k] || '' });
    function cur() { var o = {}; ins.forEach(function (i) { var t = i.value.trim(); if (t) o[i.dataset.k] = t }); return o }
    function bad(t) { msg.style.color = '#F28B82'; msg.textContent = t; return null }
    function need() {
      var o = cur();
      for (var j = 0; j < F.length; j++) {
        var f = F[j];
        if (!o[f.k]) return bad(f.n + '를 넣어 주세요. (' + f.need + '에 필요해요)');
        if (!ok(o[f.k])) return bad(f.n + ' 모양이 이상해요. 공백 없이 키만 붙여 넣어 주세요.');
      }
      save(o); msg.style.color = '#46D369'; return o;
    }
    function close() { back.remove(); document.removeEventListener('keydown', onKey) }
    function onKey(e) { if (e.key === 'Escape') close() }
    document.addEventListener('keydown', onKey);
    back.addEventListener('click', function (e) { if (e.target === back) close() });
    box.addEventListener('click', function (e) {
      var eye = e.target.closest('.eye');
      if (eye) { var i = eye.previousSibling; i.type = i.type === 'password' ? 'text' : 'password'; eye.textContent = i.type === 'password' ? '보기' : '숨기기'; return }
      var a = e.target.dataset.a, o;
      if (a === 'close') return close();
      if (a === 'clear') { if (!confirm('이 브라우저에 저장한 키를 지울까요?')) return; save({}); ins.forEach(function (i) { i.value = '' }); msg.style.color = '#46D369'; msg.textContent = '지웠어요.'; return }
      if (!a || !(o = need())) return;
      if (a === 'save') { msg.textContent = '저장했어요. 이제 [설치 파일 받기]를 누르면 이 키들이 들어간 파일이 받아져요.'; if (after) { close(); after(o) } return }
      if (a === 'win') { dl('wings-longform-install.bat', bat('install.ps1', o)); msg.textContent = '받은 파일을 더블클릭하세요. "PC 보호" 창이 뜨면 추가 정보 → 실행.'; return }
      if (a === 'winkey') { dl('wings-longform-key.bat', bat('key.ps1', o)); msg.textContent = '받은 파일을 더블클릭하면 키만 등록돼요.'; return }
      if (a === 'mac' || a === 'mackey') {
        var c = macCmd(a === 'mac' ? 'install.sh' : 'key.sh', o);
        (navigator.clipboard ? navigator.clipboard.writeText(c) : Promise.reject()).then(function () { msg.textContent = '복사했어요. 터미널에 붙여 넣고 Enter.' }, function () { prompt('아래 명령을 복사하세요', c) });
      }
    });
    ins[0].focus();
  }

  // 무료 목소리(Supertonic) 받기 창
  function openVoice() {
    if (!document.getElementById('kx-css')) { var st = document.createElement('style'); st.id = 'kx-css'; st.textContent = css; document.head.appendChild(st) }
    var mac = 'curl -fsSL ' + BASE + 'voice.sh | bash';
    var back = document.createElement('div'); back.className = 'kx-back';
    back.innerHTML = '<div class="kx" role="dialog" aria-modal="true" aria-labelledby="kv-t">' +
      '<h3 id="kv-t">무료 목소리 받기</h3><p class="sub">고퀄리티 목소리 4개(퀄좋은 목소리 1~4)와 무료 음성 엔진을 설치해요. 키트가 설치된 컴퓨터에서 한 번만 하면 돼요. 2~3분, 약 500MB. 목소리 비용 0원.</p>' +
      '<div class="sec"><h4>윈도우</h4><p>받은 파일을 더블클릭하세요. "PC 보호" 창이 뜨면 추가 정보 → 실행.</p><div class="row"><a class="b p" style="display:inline-flex;align-items:center;text-decoration:none" href="/longform-plugin/wings-free-voice.bat" download>설치 파일 받기</a></div></div>' +
      '<div class="sec"><h4>맥</h4><p>터미널에 붙여 넣고 Enter.</p><div class="row"><button type="button" class="b" data-a="mac">명령 복사</button></div></div>' +
      '<p class="msg" aria-live="polite"></p>' +
      '<p class="safe">설치 뒤 Claude 에게 "무료 목소리로 해줘" 라고 하면 돼요. AI 음성이라 유튜브에 올릴 때 설명란에 "AI 음성" 을 적고 합성 콘텐츠 표시를 해 주세요.</p>' +
      '<div class="row"><button type="button" class="b" data-a="close">닫기</button></div></div>';
    document.body.appendChild(back);
    var box = back.firstChild, msg = box.querySelector('.msg');
    function close() { back.remove() }
    back.addEventListener('click', function (e) { if (e.target === back) close() });
    box.addEventListener('click', function (e) {
      var a = e.target.dataset.a;
      if (a === 'close') return close();
      if (a === 'mac') (navigator.clipboard ? navigator.clipboard.writeText(mac) : Promise.reject()).then(function () { msg.textContent = '복사했어요. 터미널에 붙여 넣고 Enter.' }, function () { prompt('아래 명령을 복사하세요', mac) });
    });
  }
  window.wingsKeys = { open: open, voice: openVoice };
  document.addEventListener('click', function (e) {
    var vb = e.target.closest('[data-voice]'); if (vb) { e.preventDefault(); return openVoice() }
    var b = e.target.closest('[data-keys],[data-install]'); if (!b) return;
    e.preventDefault();
    if (b.hasAttribute('data-keys')) return open();
    var o = load();
    if (full(o)) return dl('wings-longform-install.bat', bat('install.ps1', o));
    open('설치 파일에 넣을 Gemini 키와 fal 키를 넣고 [저장]을 눌러 주세요. 저장하면 설치 파일이 바로 받아져요.', function (k) { dl('wings-longform-install.bat', bat('install.ps1', k)) });
  });
})();

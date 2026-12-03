/* API 키 설정 창 — data-keys 가 붙은 버튼을 누르면 열린다.
   키는 이 브라우저(localStorage)에만 저장하고 어디로도 보내지 않는다.
   [키 파일 내려받기] → API키_윙스.txt (키트의 mgp.py keys --from 이 읽는 "이름=값" 줄 형식) */
(function () {
  var STORE = 'wings-longform-keys';
  var FIELDS = [
    { k: 'GEMINI_API_KEY', n: 'Gemini (구글)', need: '목소리·대본 — 이것 또는 일레븐랩스 중 하나는 필수', url: 'https://aistudio.google.com/apikey', ph: 'AIza로 시작' },
    { k: 'FAL_KEY', n: 'fal.ai', need: '그림 만들기 — 필수', url: 'https://fal.ai/dashboard/keys', ph: '긴 영문·숫자:영문·숫자' },
    { k: 'ELEVENLABS_API_KEY', n: '일레븐랩스', need: '목소리(선택) · 배경음·효과음 만들기', url: 'https://elevenlabs.io/app/settings/api-keys', ph: 'sk_로 시작' },
    { k: 'OPENAI_API_KEY', n: 'OpenAI', need: '대본 새로 쓰기(선택)', url: 'https://platform.openai.com/api-keys', ph: 'sk-로 시작' }
  ];
  var css = '.kx-back{position:fixed;inset:0;z-index:100;background:rgba(0,0,0,.6);display:grid;place-items:center;padding:16px}' +
    '.kx{width:min(560px,100%);max-height:92vh;overflow:auto;background:#161B22;color:#F2F3F5;border:1px solid rgba(255,255,255,.1);border-radius:16px;padding:24px;font:15px/1.55 "Pretendard Variable",Pretendard,system-ui,sans-serif;box-shadow:0 30px 90px rgba(0,0,0,.6)}' +
    '.kx h3{margin:0 0 4px;font-size:21px;letter-spacing:-.03em}.kx .sub{margin:0 0 18px;color:#9BA3AE;font-size:14px}' +
    '.kx label{display:block;margin:0 0 14px}.kx .top{display:flex;justify-content:space-between;align-items:baseline;gap:8px}' +
    '.kx .top b{font-size:15px}.kx .top a{color:#C4AF1C;font-size:13px;white-space:nowrap}.kx .need{display:block;color:#9BA3AE;font-size:12.5px;margin:1px 0 6px}' +
    '.kx .in{display:flex;gap:6px}.kx input{flex:1;min-width:0;height:40px;border-radius:10px;border:1px solid rgba(255,255,255,.16);background:#0D1117;color:#fff;padding:0 12px;font:14px ui-monospace,Consolas,monospace}' +
    '.kx input:focus{outline:none;border-color:#C4AF1C}.kx .eye{flex:none;width:52px;border-radius:10px;border:1px solid rgba(255,255,255,.16);background:#1C222B;color:#C9CED6;font:13px inherit;cursor:pointer}' +
    '.kx .acts{display:flex;flex-wrap:wrap;gap:8px;margin-top:18px}.kx .b{height:42px;padding:0 18px;border-radius:999px;border:1px solid rgba(255,255,255,.16);background:#1C222B;color:#F2F3F5;font:600 14px inherit;cursor:pointer}' +
    '.kx .b.p{background:#C4AF1C;border-color:#C4AF1C;color:#0D1117}.kx .b.r{margin-left:auto;color:#F28B82}' +
    '.kx .msg{min-height:20px;margin:10px 0 0;color:#46D369;font-size:13.5px}' +
    '.kx .how{margin:16px 0 0;padding:12px 14px;border-radius:10px;background:rgba(31,109,112,.25);border:1px solid rgba(31,109,112,.6);font-size:13.5px;color:#C9CED6}.kx .how b{color:#fff}' +
    '.kx .safe{margin:12px 0 0;color:#9BA3AE;font-size:12.5px}';

  function load() { try { return JSON.parse(localStorage.getItem(STORE) || '{}') } catch (e) { return {} } }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] }) }

  function open() {
    if (!document.getElementById('kx-css')) { var st = document.createElement('style'); st.id = 'kx-css'; st.textContent = css; document.head.appendChild(st) }
    var v = load(), back = document.createElement('div');
    back.className = 'kx-back';
    back.innerHTML = '<div class="kx" role="dialog" aria-modal="true" aria-labelledby="kx-t">' +
      '<h3 id="kx-t">API 키 설정</h3><p class="sub">영상을 만들 때 쓰는 내 키를 넣어 두세요. 요금은 각자 계정에서 나가요.</p>' +
      FIELDS.map(function (f) {
        return '<label><span class="top"><b>' + f.n + '</b><a href="' + f.url + '" target="_blank" rel="noopener">키 받는 곳 ↗</a></span>' +
          '<span class="need">' + f.need + '</span><span class="in"><input type="password" autocomplete="off" spellcheck="false" data-k="' + f.k + '" placeholder="' + f.ph + '" value="' + esc(v[f.k] || '') + '">' +
          '<button type="button" class="eye" aria-label="' + f.n + ' 키 보기">보기</button></span></label>'
      }).join('') +
      '<div class="acts"><button type="button" class="b p" data-a="save">저장</button><button type="button" class="b" data-a="file">키 파일 내려받기</button>' +
      '<button type="button" class="b" data-a="close">닫기</button><button type="button" class="b r" data-a="clear">모두 지우기</button></div>' +
      '<p class="msg" aria-live="polite"></p>' +
      '<div class="how"><b>영상 키트에 넣는 법</b><br>① [키 파일 내려받기] → <b>API키_윙스.txt</b> 를 <b>스타일롱폼 폴더</b>로 옮겨요.<br>② Claude 에게 <b>"API키_윙스.txt 로 API 키 등록해줘"</b> 라고 말해요.<br>③ 등록이 끝나면 그 txt 파일은 지워 주세요.</div>' +
      '<p class="safe">🔒 키는 이 컴퓨터의 이 브라우저에만 저장돼요. 윙스 서버나 다른 곳으로 보내지 않아요. 공용 컴퓨터에서는 다 쓴 뒤 [모두 지우기]를 눌러 주세요. 키를 채팅창에 붙여 넣지 마세요.</p></div>';
    document.body.appendChild(back);
    var box = back.firstChild, msg = box.querySelector('.msg');
    function vals() { var o = {}; box.querySelectorAll('input').forEach(function (i) { var t = i.value.trim(); if (t) o[i.dataset.k] = t }); return o }
    function close() { back.remove(); document.removeEventListener('keydown', onKey) }
    function onKey(e) { if (e.key === 'Escape') close() }
    document.addEventListener('keydown', onKey);
    back.addEventListener('click', function (e) { if (e.target === back) close() });
    box.addEventListener('click', function (e) {
      var eye = e.target.closest('.eye');
      if (eye) { var i = eye.previousSibling; i.type = i.type === 'password' ? 'text' : 'password'; eye.textContent = i.type === 'password' ? '보기' : '숨기기'; return }
      var a = e.target.dataset.a;
      if (a === 'close') return close();
      if (a === 'save') { localStorage.setItem(STORE, JSON.stringify(vals())); msg.textContent = '저장했어요. 이 브라우저에서 다시 열면 그대로 있어요.'; return }
      if (a === 'clear') {
        if (!confirm('이 브라우저에 저장한 키를 모두 지울까요?')) return;
        localStorage.removeItem(STORE); box.querySelectorAll('input').forEach(function (i) { i.value = '' }); msg.textContent = '모두 지웠어요.'; return
      }
      if (a === 'file') {
        var o = vals(), ks = Object.keys(o);
        if (!ks.length) { msg.textContent = '먼저 키를 하나 이상 넣어 주세요.'; return }
        var txt = '# 윙스 롱폼 템플릿 API 키 — 스타일롱폼 폴더에 두고 Claude 에게 "API키_윙스.txt 로 API 키 등록해줘"\r\n# 등록이 끝나면 이 파일은 지우세요.\r\n' +
          ks.map(function (k) { return k + '=' + o[k] }).join('\r\n') + '\r\n';
        var url = URL.createObjectURL(new Blob(['﻿' + txt], { type: 'text/plain;charset=utf-8' }));
        var dl = document.createElement('a'); dl.href = url; dl.download = 'API키_윙스.txt'; document.body.appendChild(dl); dl.click(); dl.remove();
        setTimeout(function () { URL.revokeObjectURL(url) }, 1000);
        msg.textContent = 'API키_윙스.txt 를 받았어요. 스타일롱폼 폴더로 옮겨 주세요.';
      }
    });
    var first = box.querySelector('input'); if (first) first.focus();
  }
  document.addEventListener('click', function (e) { var b = e.target.closest('[data-keys]'); if (b) { e.preventDefault(); open() } });
})();

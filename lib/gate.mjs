/**
 * 카카오 로그인 + 턴업클래스 이용 승인.
 *
 * 웹 표준 Request/Response 만 쓴다. Next.js, Node 서버, Cloudflare, Deno 어디서나 같은 파일을 쓴다.
 * 로그인 화면은 여기서 보여 주고, 카카오 로그인은 턴업클래스가 대신 처리한다(카카오 개발자 설정이 필요 없다).
 * 이용자 목록과 승인은 턴업클래스 관리자 「프로그램 관리」에 있고, 여기서는 물어보기만 한다(DB 없음).
 * 처음 로그인 화면을 열면 턴업클래스에 연결 요청이 자동으로 간다. 관리자가 연결을 승인해야 쓸 수 있다.
 *   gate.handle(request)  → /gate/* 화면과 동작
 *   gate.guard(request)   → 통과면 null, 막아야 하면 보낼 Response
 *   gate.check(cookie)    → { allowed, user }
 */
const BASE = "/gate"
const MINUTE = 60_000
const HOUR = 60 * MINUTE
const SESSION_MS = 7 * 24 * HOUR
const STATE_MS = 10 * MINUTE
const RECHECK_APPROVED_MS = 5 * MINUTE // 차단·환불이 반영되는 시간
const RECHECK_OTHERS_MS = 20_000 // 대기·차단: 승인하면 곧 들어오게
const OUTAGE_GRACE_MS = 72 * HOUR // 턴업 서버가 응답하지 않을 때 승인된 사람을 봐주는 시간

export function createGate({ env, fetch = globalThis.fetch, now = Date.now, endpoints = {} }) {
  const need = (key) => {
    const value = String(env[key] ?? "").trim()
    if (!value) throw new Error(`환경 변수 ${key} 가 비어 있습니다.`)
    return value
  }
  const appOrigin = new URL(need("APP_URL")).origin
  const sessionSecret = need("SESSION_SECRET")
  if (sessionSecret.length < 32) throw new Error("SESSION_SECRET 은 32자 이상이어야 합니다.")
  const appName = need("APP_NAME")
  const secure = appOrigin.startsWith("https:")
  const url = {
    access: "https://www.turnupclass.com/api/partner/access",
    login: "https://www.turnupclass.com/api/partner/login",
    ...endpoints,
  }

  // ---- 서명 쿠키 ----
  async function seal(kind, data, ttl) {
    const body = toBase64Url(new TextEncoder().encode(JSON.stringify({ ...data, exp: now() + ttl })))
    return `${body}.${toBase64Url(await hmac(sessionSecret, `${kind}:${body}`))}`
  }
  async function unseal(kind, token) {
    const [body, signature, extra] = String(token || "").split(".")
    if (!body || !signature || extra !== undefined) return null
    try {
      const key = await hmacKey(sessionSecret, ["verify"])
      const bytes = new TextEncoder().encode(`${kind}:${body}`)
      if (!(await crypto.subtle.verify("HMAC", key, fromBase64Url(signature), bytes))) return null
      const data = JSON.parse(new TextDecoder().decode(fromBase64Url(body)))
      return data.exp > now() ? data : null
    } catch {
      return null
    }
  }
  const cookie = (name, value, ms) =>
    `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.floor(ms / 1000)}${secure ? "; Secure" : ""}`

  // ---- 승인 확인 ----
  // 이 프로그램의 열쇠. SESSION_SECRET 에서 만들므로 따로 받거나 넣을 것이 없다
  const turnupKey = hmac(sessionSecret, "turnup-program").then(toHex)
  const program = { connected: true, auto: true, at: 0 } // 마지막으로 확인한 연결 상태

  /** 턴업클래스에 묻는다. { user } 승인 상태, { login } 방금 로그인한 사람, {} 연결만. 지금 확인할 수 없으면 null */
  let turnupDownUntil = 0
  async function askTurnup({ user, login } = {}) {
    if (now() < turnupDownUntil) return null // 응답이 없을 때 화면마다 기다리지 않게 1분 쉰다
    try {
      const response = await fetch(url.access, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${await turnupKey}` },
        body: JSON.stringify({
          app: { name: appName, url: appOrigin },
          user,
          login,
        }),
        signal: AbortSignal.timeout(8000),
      })
      const data = await response.json()
      if (response.ok && typeof data.connected === "boolean") {
        Object.assign(program, { connected: data.connected, auto: data.auto !== false, at: now() })
        if (!data.connected || !(user || login)) return { status: "pending", paid: false }
        if (["approved", "pending", "blocked"].includes(data.status)) {
          return { status: data.status, paid: data.paid === true, user: data.user }
        }
      }
      console.error("[gate] 승인 확인 실패", response.status, data?.error)
      if (login) return null // 로그인 값이 잘못된 것이지 턴업이 멈춘 것이 아니다
    } catch (error) {
      console.error("[gate] 승인 확인 실패", error?.message)
    }
    turnupDownUntil = now() + MINUTE
    return null
  }

  const known = new Map() // 카카오 회원번호 → 마지막으로 확인한 상태
  function remember(id, { status, paid }) {
    if (known.size >= 10_000) known.clear()
    const result = { status, paid, at: now() }
    known.set(id, result)
    return result
  }
  async function resolve(person, force = false) {
    const last = known.get(person.id)
    const limit = last?.status === "approved" ? RECHECK_APPROVED_MS : RECHECK_OTHERS_MS
    // 다른 쪽(Next.js 의 route 등)에서 그 뒤에 승인을 확인했으면 이쪽 기억은 낡은 것이다
    const outdated = last && last.status !== "approved" && person.approvedAt > last.at
    if (last && !force && !outdated && now() - last.at < limit) return last
    const fresh = await askTurnup({ user: { id: person.id } })
    if (fresh) return remember(person.id, fresh)
    // 턴업 서버가 멈췄다: 최근 승인을 확인한 사람만 잠시 통과시킨다
    if (last && (last.status !== "approved" || now() - last.at < OUTAGE_GRACE_MS)) return last
    const recent = !last && person.approvedAt && now() - person.approvedAt < OUTAGE_GRACE_MS
    return { status: recent ? "approved" : "pending", paid: false, at: 0, unknown: true }
  }

  async function check(cookieHeader, force = false) {
    const session = await unseal("session", readCookie(cookieHeader, "gate_session"))
    if (!session) return { allowed: false, user: null }
    const person = { id: session.id, email: session.email, nickname: session.nickname, approvedAt: session.approvedAt }
    const { status, paid, unknown } = await resolve(person, force)
    return { allowed: status === "approved", user: { ...person, status, paid, unknown } }
  }

  const sessionCookie = async ({ id, email, nickname }, approved) =>
    cookie("gate_session", await seal("session", { id, email, nickname, approvedAt: approved ? now() : 0 }, SESSION_MS), SESSION_MS)

  async function guard(request) {
    const { pathname, search } = new URL(request.url)
    if (pathname === BASE || pathname.startsWith(`${BASE}/`)) return null
    const result = await check(request.headers.get("cookie"))
    if (result.allowed) return null
    const wantsPage =
      request.method === "GET" &&
      !pathname.startsWith("/api/") &&
      (request.headers.get("accept") || "").includes("text/html")
    if (!wantsPage) {
      return result.user
        ? Response.json({ error: "approval_required" }, { status: 403 })
        : Response.json({ error: "login_required" }, { status: 401 })
    }
    // Next.js proxy 는 전체 주소가 아니면 500 을 낸다
    return redirect(appOrigin + (result.user ? `${BASE}/pending` : `${BASE}/login?next=${encodeURIComponent(pathname + search)}`))
  }

  // ---- 화면과 동작 ----
  async function handle(request) {
    const { pathname, searchParams } = new URL(request.url)
    const route = `${request.method} ${pathname.slice(BASE.length) || "/"}`

    // 다른 사이트가 이용자 모르게 요청을 보내지 못하게 한다
    if (request.method === "POST" && request.headers.get("origin") !== appOrigin) {
      return message("요청을 처리할 수 없습니다", "화면을 새로 고친 뒤 다시 시도해 주세요.", 403)
    }

    switch (route) {
      case "GET /":
      case "GET /login":
        return loginPage(searchParams)
      case "GET /start":
        return start(searchParams)
      case "GET /callback":
        return callback(request, searchParams)
      case "GET /pending":
        return pendingPage(request)
      case "POST /logout":
        return redirect(`${BASE}/login?switch=1`, [cookie("gate_session", "", 0)])
      default:
        return message("없는 화면입니다", "주소를 다시 확인해 주세요.", 404)
    }
  }

  /** 턴업클래스를 거쳐 카카오로 보낸다 */
  async function start(params) {
    const next = safeNext(params.get("next"))
    await askTurnup() // 연결이 끊겼거나 주소를 옮겼으면 카카오로 보내기 전에 알아챈다
    if (!program.connected) return redirect(`${BASE}/login?next=${encodeURIComponent(next)}`)

    const nonce = toHex(crypto.getRandomValues(new Uint8Array(16)))
    const target = new URL(url.login)
    target.search = new URLSearchParams({
      // 열쇠가 아니라 열쇠에서 만든 번호다. 주소에 보여도 된다
      program: toHex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(await turnupKey))),
      state: nonce,
      return: `${appOrigin}${BASE}/callback`,
      ...(params.get("email") === "1" ? { email: "1" } : {}),
      ...(params.get("switch") === "1" ? { switch: "1" } : {}),
    })
    return redirect(target.toString(), [cookie("gate_state", await seal("state", { nonce, next }, STATE_MS), STATE_MS)])
  }

  async function callback(request, params) {
    const fail = (code) => redirect(`${BASE}/login?error=${code}`, [cookie("gate_state", "", 0)])
    const state = await unseal("state", readCookie(request.headers.get("cookie"), "gate_state"))
    if (!state || state.nonce !== params.get("state")) return fail("expired")
    if (params.get("error") === "cancelled") return fail("cancelled")

    const result = params.get("code") ? await askTurnup({ login: params.get("code") }) : null
    if (!result?.user?.id) return fail("kakao")
    const { id, email, nickname } = result.user
    const { status } = remember(String(id), result)
    const person = { id: String(id), email: String(email || ""), nickname: String(nickname || "회원") }
    return redirect(safeNext(state.next), [await sessionCookie(person, status === "approved"), cookie("gate_state", "", 0)])
  }

  /** 로그인과 승인 대기 화면. 할 일(버튼)이 먼저 보이게 한 칸으로 둔다. */
  const panel = (title, body, { status = 200, quiet = false } = {}) =>
    page(title, `<main class="gate${quiet ? " quiet" : ""}"><div class="panel"><p class="brand">${escapeHtml(appName)}</p><h1>${escapeHtml(title)}</h1>${body}</div><div class="art">${SILK}</div></main>`, status)

  const message = (title, text, status) =>
    panel(title, `<p class="lead">${text}</p><a class="button" href="/">처음으로</a>`, { status, quiet: true })

  async function loginPage(params) {
    // 처음 열리면 연결 요청을 보내고, 연결된 뒤에는 가끔만 다시 확인한다
    if (now() - program.at > (program.connected ? 10 * MINUTE : RECHECK_OTHERS_MS)) await askTurnup()
    const error = {
      expired: "로그인 시간이 지났습니다. 다시 시도해 주세요.",
      cancelled: "카카오 로그인이 취소되었습니다.",
      kakao: "카카오 로그인에 실패했습니다. 잠시 후 다시 시도해 주세요.",
    }[params.get("error")]
    if (!program.connected) {
      return panel("아직 준비 중입니다", `<p class="lead">관리자가 턴업클래스에서 이 프로그램의 연결을 승인하면 이용할 수 있습니다.</p><a class="button" href="${BASE}/login">다시 확인</a>`, { quiet: true })
    }
    return panel(
      "로그인하세요",
      `<p class="lead">${program.auto ? "턴업클래스 로그인 시 사용한 카카오 계정으로 로그인하면 바로 이용할 수 있습니다." : "카카오 계정으로 로그인하면 관리자가 확인한 뒤 이용할 수 있습니다."}</p>
      ${error ? `<p class="notice" role="alert">${error}</p>` : ""}
      <a class="button kakao" href="${BASE}/start?next=${encodeURIComponent(safeNext(params.get("next")))}${params.get("switch") === "1" ? "&amp;switch=1" : ""}">${KAKAO_ICON}카카오 로그인</a>
      ${program.auto ? `<p class="help">해당 상품의 결제 기록이 없는 계정은 관리자가 승인한 뒤 이용할 수 있습니다.</p>` : ""}`,
    )
  }

  async function pendingPage(request) {
    const { user, allowed } = await check(request.headers.get("cookie"), true)
    if (!user) return redirect(`${BASE}/login`)
    if (allowed) return redirect("/", [await sessionCookie(user, true)])
    const logout = `<form method="post" action="${BASE}/logout"><button class="text">다른 계정으로 로그인</button></form>`
    const who = `<div><dt>이름</dt><dd>${escapeHtml(user.nickname)}</dd></div><div><dt>이메일</dt><dd>${escapeHtml(user.email) || "없음"}</dd></div>`
    if (user.status === "blocked") {
      return panel("이용이 제한된 계정입니다", `<p class="lead">이용하려면 관리자에게 문의해 주세요.</p><dl>${who}</dl>${logout}`, { status: 403, quiet: true })
    }
    const recheck = `<a class="button" href="${BASE}/pending">승인됐는지 확인</a>`
    const [lead, found, action] = !user.unknown && !program.connected
      ? ["이 프로그램은 아직 준비 중입니다. 관리자가 프로그램 연결을 승인한 뒤 다시 확인해 주세요.", "", recheck]
      : !user.unknown && !program.auto
      ? ["관리자가 확인하고 승인하면 바로 이용할 수 있습니다.", "", recheck]
      : user.unknown
      ? ["지금은 결제 기록을 확인할 수 없습니다. 잠시 후 다시 확인해 주세요.", "확인 전", `<a class="button" href="${BASE}/pending">다시 확인</a>`]
      : !user.email
      ? ["카카오에서 인증된 이메일을 받지 못해 결제 기록을 찾지 못했습니다.", "이메일 없음", `<a class="button" href="${BASE}/start?email=1">이메일 제공에 동의하기</a>`]
      : user.paid
        ? ["결제 기록은 확인했습니다. 관리자가 승인하면 바로 이용할 수 있습니다.", "확인됨", recheck]
        : ["이 이메일로 이 프로그램에 해당하는 상품을 결제한 기록이 없습니다. 다른 계정으로 결제했다면 그 계정으로 로그인해 주세요.", "기록 없음", recheck]
    return panel(
      "관리자 승인을 기다리고 있습니다",
      `<p class="lead">${lead}</p>
      <dl>${who}${found && `<div><dt>결제 기록</dt><dd>${found}</dd></div>`}<div><dt>관리자 승인</dt><dd>기다리는 중</dd></div></dl>
      ${action}${logout}`,
      { quiet: true },
    )
  }

  /** 우리 사이트 안의 주소만 허용한다 */
  function safeNext(value) {
    try {
      const target = new URL(value || "/", appOrigin)
      if (String(value || "/").startsWith("/") && target.origin === appOrigin) return target.pathname + target.search
    } catch { /* 처음 화면으로 */ }
    return "/"
  }

  return { handle, guard, check }
}

// ---- 도구 ----
const escapeHtml = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c])
const toHex = (bytes) => [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("")
const toBase64Url = (bytes) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")
const fromBase64Url = (text) => Uint8Array.from(atob(text.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0))
const hmacKey = (secret, usages) =>
  crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, usages)
const hmac = async (secret, text) =>
  crypto.subtle.sign("HMAC", await hmacKey(secret, ["sign"]), new TextEncoder().encode(text))

function readCookie(header, name) {
  for (const part of String(header || "").split(";")) {
    const index = part.indexOf("=")
    if (part.slice(0, index).trim() === name) return part.slice(index + 1).trim()
  }
  return ""
}

function redirect(location, cookies = []) {
  const headers = new Headers({ Location: location, "Cache-Control": "no-store" })
  for (const value of cookies) headers.append("Set-Cookie", value)
  return new Response(null, { status: 303, headers })
}

const KAKAO_ICON = `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M12 3C6.5 3 2 6.6 2 11c0 2.8 1.9 5.3 4.700 6.700l-1 3.700c-.1.400.300.700.600.500l4.400-2.900c.4.1.9.1 1.300.1 5.500 0 10-3.600 10-8S17.500 3 12 3z"/></svg>`

function page(title, body, status = 200) {
  const html = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)}</title><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Gothic+A1:wght@400;500;600&display=swap"><style>${CSS}</style></head><body>${body}</body></html>`
  return new Response(html, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
      "Referrer-Policy": "same-origin",
    },
  })
}

/** 배경의 가는 선. 이미지 파일 없이 서버가 켜질 때 한 번만 계산한다. */
const SILK = (() => {
  const lines = 60
  const steps = 30
  let paths = ""
  for (let j = 0; j < lines; j++) {
    const f = j / (lines - 1)
    const points = Array.from({ length: steps + 1 }, (_, k) => {
      const u = k / steps
      const twist = Math.sin(u * Math.PI * 1.35 + 0.5)
      return [Math.round(u * 1200), Math.round(6000 * (0.5 + 0.2 * Math.sin(u * 4.1 + 0.6) + (f - 0.5) * 0.62 * twist + 0.07 * Math.sin(u * 7 + f * 3.2))) / 10]
    })
    // 점과 점 사이를 둥글게 잇는다
    let d = `M${points[0]}`
    for (let k = 1; k < steps; k++) {
      const [x, y] = points[k]
      const [nx, ny] = points[k + 1]
      d += `Q${x} ${y} ${(x + nx) / 2} ${((y + ny) / 2).toFixed(1)}`
    }
    paths += `<path d="${d}L${points[steps]}" opacity="${(0.28 + 0.6 * f).toFixed(2)}"/>`
  }
  return `<svg class="silk" viewBox="0 0 1200 600" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="silk" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="1200" y2="0"><stop class="s0" offset="0"/><stop class="s1" offset=".22"/><stop class="s2" offset=".6"/><stop class="s3" offset=".85"/><stop class="s4" offset="1"/></linearGradient></defs><g fill="none" stroke="url(#silk)">${paths}</g></svg>`
})()

// 색과 글꼴은 :root 에서만 바꾼다
const CSS = `
:root{--bg:#0b1020;--ink:#f4f6fb;--muted:#9aa5bd;--line:#222a40;--solid:#f4f6fb;--solid-hover:#dfe4f0;--on-solid:#0b1020;--alert:#fca5a5;--alert-bg:#2a1720;--kakao:#fee500;--kakao-hover:#f5dc00;--kakao-ink:#191919;--silk-1:#818cf8;--silk-2:#c7d2fe;--silk-3:#ffe1b3;--font:"Gothic A1","Apple SD Gothic Neo","Malgun Gothic",sans-serif}
*{box-sizing:border-box}html,body{overflow-x:clip}p,h1,dl,dd{margin:0}
html{background:var(--bg);color-scheme:dark}body{background:var(--bg);color:var(--ink);margin:0;font:400 15px/1.65 var(--font);word-break:keep-all;overflow-wrap:break-word}
h1{font-size:34px;line-height:1.35;font-weight:500;letter-spacing:-.03em;text-wrap:balance;min-width:0}
a{color:var(--ink);text-underline-offset:4px}:focus-visible{outline:2px solid var(--silk-2);outline-offset:3px}
.brand{font-weight:600}
.silk{display:block;width:100%;height:100%;pointer-events:none}.silk path{vector-effect:non-scaling-stroke}
.s0,.s1{stop-color:var(--silk-1)}.s0{stop-opacity:0}.s1{stop-opacity:.7}.s2{stop-color:var(--silk-2)}.s3,.s4{stop-color:var(--silk-3)}.s4{stop-opacity:.5}
.gate{display:grid;grid-template-columns:minmax(0,45fr) minmax(0,55fr);min-height:100dvh}
.panel{align-self:center;justify-self:center;width:100%;max-width:388px;padding:48px 24px}.panel h1{margin-top:56px}
.art{position:relative;min-height:240px}.art .silk{position:absolute;inset:0}.quiet .silk{opacity:.45}
.lead{margin-top:12px;color:var(--muted)}.help{margin-top:16px;color:var(--muted);font-size:13px}
.button{display:flex;align-items:center;justify-content:center;gap:8px;min-height:50px;margin-top:32px;padding:12px 16px;border-radius:10px;background:var(--solid);color:var(--on-solid);text-decoration:none;font-weight:600;transition:background-color .15s ease-out}
.button:hover{background:var(--solid-hover)}.button.kakao{background:var(--kakao);color:var(--kakao-ink)}.button.kakao:hover{background:var(--kakao-hover)}
.notice{margin-top:24px;padding:12px 16px;border-radius:10px;background:var(--alert-bg);color:var(--alert);font-size:14px}
dl{margin-top:32px;border-top:1px solid var(--line);font-size:14px}dl div{display:flex;justify-content:space-between;gap:16px;padding:10px 0;border-bottom:1px solid var(--line)}dt{flex:none;color:var(--muted)}dd{min-width:0;font-weight:500;text-align:right;overflow-wrap:anywhere}
button{min-height:40px;padding:4px 16px;border:0;border-radius:10px;background:none;color:var(--muted);font:500 14px/1.4 var(--font);cursor:pointer;white-space:nowrap;transition:background-color .15s ease-out,color .15s ease-out}
button.text{padding:4px 0;text-decoration:underline;text-underline-offset:4px}button.text:hover{background:none}.panel button.text{margin-top:12px}
@media(max-width:760px){.gate{grid-template-columns:minmax(0,1fr);grid-template-rows:auto minmax(240px,1fr)}.panel{max-width:436px;padding:40px 24px 24px}.panel h1{margin-top:40px;font-size:30px}}
@media(prefers-reduced-motion:reduce){*{transition-duration:.01ms!important}}
`

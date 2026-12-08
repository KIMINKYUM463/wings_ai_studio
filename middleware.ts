import { NextRequest, NextResponse } from "next/server";

// /longform-styles 갤러리 입장 비밀번호. 맞게 넣으면 쿠키로 30일 기억한다.
const PASSWORD = process.env.LONGFORM_STYLES_PASSWORD || "9999";
const COOKIE = "ls_pass";

const form = (wrong: boolean) => `<!doctype html><html lang="ko"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>윙스 롱폼 템플릿</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0D1117;color:#F2F3F5;font:16px/1.5 -apple-system,system-ui,sans-serif}
form{display:grid;gap:12px;width:min(320px,86vw);text-align:center}h1{margin:0 0 8px;font-size:22px}
input{height:46px;border-radius:999px;border:1px solid rgba(255,255,255,.25);background:rgba(0,0,0,.4);color:#fff;font-size:18px;text-align:center;letter-spacing:.3em}
button{height:46px;border:0;border-radius:999px;background:#C4AF1C;color:#0D1117;font-size:16px;font-weight:700;cursor:pointer}
p{margin:0;color:#F28B82;font-size:14px}</style></head><body>
<form method="post"><h1>윙스 롱폼 템플릿</h1>
<input name="pw" type="password" inputmode="numeric" autocomplete="off" autofocus aria-label="비밀번호" placeholder="비밀번호">
${wrong ? "<p>비밀번호가 맞지 않습니다. 다시 넣어 주세요.</p>" : ""}<button>들어가기</button></form></body></html>`;

// 잠시 비밀번호 끄기: true 면 누구나 들어온다. 다시 걸려면 false 로.
const GATE_OFF = false;

export async function middleware(req: NextRequest) {
  if (GATE_OFF || req.cookies.get(COOKIE)?.value === PASSWORD) return NextResponse.next();
  if (req.method === "POST") {
    const pw = String((await req.formData()).get("pw") ?? "");
    if (pw === PASSWORD) {
      const res = NextResponse.redirect(new URL("/longform-styles/", req.url), 303);
      res.cookies.set(COOKIE, PASSWORD, { path: "/longform-styles", httpOnly: true, secure: true, sameSite: "lax", maxAge: 60 * 60 * 24 * 30 });
      return res;
    }
    return new NextResponse(form(true), { status: 401, headers: { "content-type": "text/html; charset=utf-8" } });
  }
  return new NextResponse(form(false), { status: 401, headers: { "content-type": "text/html; charset=utf-8" } });
}

export const config = { matcher: ["/longform-styles", "/longform-styles/:path*"] };

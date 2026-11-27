import { type NextRequest, NextResponse } from "next/server"
import { cookies } from "next/headers"
import { createClient } from "@supabase/supabase-js"
import { shouldAutoApproveSignup } from "@/lib/signup-auto-approve"

/**
 * 카카오 로그인 콜백 처리 API
 * 
 * 카카오에서 인증 후 리다이렉트된 콜백을 처리합니다.
 * 
 * 1. 인증 코드로 액세스 토큰 받기
 * 2. 액세스 토큰으로 사용자 정보 가져오기
 * 3. 세션에 사용자 정보 저장
 * 
 * GET /api/kakao/callback?code=...
 */

interface KakaoTokenResponse {
  access_token: string
  token_type: string
  refresh_token?: string
  expires_in: number
  refresh_token_expires_in?: number
  scope?: string
}

interface KakaoUserInfo {
  id: number
  kakao_account?: {
    email_needs_agreement?: boolean
    is_email_valid?: boolean
    is_email_verified?: boolean
    email?: string
    profile_nickname_needs_agreement?: boolean
    profile_image_needs_agreement?: boolean
    profile?: {
      nickname?: string
      thumbnail_image_url?: string
      profile_image_url?: string
      is_default_image?: boolean
    }
    phone_number_needs_agreement?: boolean
    phone_number?: string
    is_phone_number_verified?: boolean
  }
}

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams
    const code = searchParams.get("code")
    const error = searchParams.get("error")

    // 에러 처리
    if (error) {
      console.error("[Kakao Callback] 카카오 인증 오류:", error)
      return NextResponse.redirect(
        new URL(`/?kakao_error=${error}`, request.url)
      )
    }

    if (!code) {
      console.error("[Kakao Callback] 인증 코드가 없습니다.")
      return NextResponse.redirect(
        new URL("/?kakao_error=no_code", request.url)
      )
    }

    const KAKAO_REST_API_KEY = process.env.KAKAO_REST_API_KEY
    const KAKAO_CLIENT_SECRET = process.env.KAKAO_CLIENT_SECRET // 클라이언트 시크릿 (선택사항)
    const KAKAO_REDIRECT_URI = process.env.KAKAO_REDIRECT_URI || 
      `${request.nextUrl.origin}/api/kakao/callback`

    if (!KAKAO_REST_API_KEY) {
      console.error("[Kakao Callback] KAKAO_REST_API_KEY가 설정되지 않았습니다.")
      return NextResponse.redirect(
        new URL("/?kakao_error=config", request.url)
      )
    }

    // 1. 인증 코드로 액세스 토큰 받기
    const tokenParams: Record<string, string> = {
      grant_type: "authorization_code",
      client_id: KAKAO_REST_API_KEY,
      redirect_uri: KAKAO_REDIRECT_URI,
      code: code,
    }

    // 클라이언트 시크릿이 설정되어 있으면 추가
    if (KAKAO_CLIENT_SECRET) {
      tokenParams.client_secret = KAKAO_CLIENT_SECRET
    }

    const tokenResponse = await fetch("https://kauth.kakao.com/oauth/token", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams(tokenParams),
    })

    if (!tokenResponse.ok) {
      const errorText = await tokenResponse.text()
      console.error("[Kakao Callback] 토큰 요청 실패:", errorText)
      console.error("[Kakao Callback] 사용된 파라미터:", {
        grant_type: "authorization_code",
        client_id: KAKAO_REST_API_KEY?.substring(0, 10) + "...",
        redirect_uri: KAKAO_REDIRECT_URI,
        has_client_secret: !!KAKAO_CLIENT_SECRET,
      })
      return NextResponse.redirect(
        new URL("/?kakao_error=token_failed", request.url)
      )
    }

    const tokenData: KakaoTokenResponse = await tokenResponse.json()
    const accessToken = tokenData.access_token

    // 2. 액세스 토큰으로 사용자 정보 가져오기
    // property_keys에 email을 추가하여 이메일 정보 요청
    const userInfoResponse = await fetch("https://kapi.kakao.com/v2/user/me?property_keys=[\"kakao_account.email\",\"kakao_account.phone_number\"]", {
      method: "GET",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/x-www-form-urlencoded;charset=utf-8",
      },
    })

    if (!userInfoResponse.ok) {
      const errorText = await userInfoResponse.text()
      console.error("[Kakao Callback] 사용자 정보 요청 실패:", errorText)
      return NextResponse.redirect(
        new URL("/?kakao_error=user_info_failed", request.url)
      )
    }

    const userInfo: KakaoUserInfo = await userInfoResponse.json()

    // 3. Supabase에 사용자 정보 저장/업데이트
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
    const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
    
    console.log("[Kakao Callback] Supabase 저장 시도:", {
      hasUrl: !!supabaseUrl,
      hasServiceKey: !!supabaseServiceKey,
      kakaoId: userInfo.id,
      email: userInfo.kakao_account?.email,
    })
    
    if (supabaseUrl && supabaseServiceKey) {
      try {
        const supabase = createClient(supabaseUrl, supabaseServiceKey)

        const profileFields = {
          email: userInfo.kakao_account?.email || null,
          nickname: userInfo.kakao_account?.profile?.nickname || null,
          profile_image_url: userInfo.kakao_account?.profile?.profile_image_url || null,
          thumbnail_image_url: userInfo.kakao_account?.profile?.thumbnail_image_url || null,
          phone_number: userInfo.kakao_account?.phone_number || null,
          login_provider: "kakao",
          last_login_at: new Date().toISOString(),
        }

        const { data: existingUser } = await supabase
          .from("users")
          .select("id, approved")
          .eq("kakao_id", userInfo.id)
          .maybeSingle()

        let dbUser = null
        let dbError = null

        // 지금은 카카오로 로그인한 모든 사람을 자동 승인한다 (원장님 요청).
        // 다시 명단 회원만 승인하려면 SIGNUP_APPROVE_ALL 을 false 로 바꾸면 된다.
        const SIGNUP_APPROVE_ALL = true
        const autoApprove =
          SIGNUP_APPROVE_ALL ||
          shouldAutoApproveSignup({
            email: profileFields.email,
            phone: profileFields.phone_number,
          })

        if (existingUser?.id) {
          // 기존 회원: instructor는 유지. 명단에 있으면 미승인 → 승인만 올림(이미 승인은 유지)
          const result = await supabase
            .from("users")
            .update({
              ...profileFields,
              ...(autoApprove && !existingUser.approved ? { approved: true } : {}),
            })
            .eq("kakao_id", userInfo.id)
            .select("id, kakao_id, email, approved")
            .single()
          dbUser = result.data
          dbError = result.error
        } else {
          // 신규 가입: 수강생 명단(이메일/전화)만 자동 승인, 그 외는 관리자 승인 대기
          const result = await supabase
            .from("users")
            .insert({
              kakao_id: userInfo.id,
              ...profileFields,
              instructor: null,
              approved: autoApprove,
            })
            .select("id, kakao_id, email, approved")
            .single()
          dbUser = result.data
          dbError = result.error

          // 레이스로 insert가 겹친 경우: 프로필 갱신 + 명단이면 승인
          if (dbError?.code === "23505") {
            const retry = await supabase
              .from("users")
              .update({
                ...profileFields,
                ...(autoApprove ? { approved: true } : {}),
              })
              .eq("kakao_id", userInfo.id)
              .select("id, kakao_id, email, approved")
              .single()
            dbUser = retry.data
            dbError = retry.error
          }
        }

        if (dbError) {
          console.error("[Kakao Callback] Supabase 저장 실패:", {
            error: dbError.message,
            code: dbError.code,
            details: dbError.details,
            hint: dbError.hint,
          })
        } else {
          console.log("[Kakao Callback] Supabase 저장 성공:", {
            userId: dbUser?.id,
            kakaoId: dbUser?.kakao_id,
            email: dbUser?.email,
            approved: dbUser?.approved,
            isNew: !existingUser?.id,
          })
        }
      } catch (supabaseError) {
        console.error("[Kakao Callback] Supabase 클라이언트 오류:", supabaseError)
      }
    } else {
      console.warn("[Kakao Callback] Supabase 환경 변수가 설정되지 않아 사용자 정보를 저장하지 않습니다.", {
        hasUrl: !!supabaseUrl,
        hasServiceKey: !!supabaseServiceKey,
      })
    }

    // 4. 세션에 사용자 정보 저장 (쿠키 사용)
    const cookieStore = await cookies()
    const userData = {
      id: userInfo.id,
      email: userInfo.kakao_account?.email || "",
      nickname: userInfo.kakao_account?.profile?.nickname || "",
      phoneNumber: userInfo.kakao_account?.phone_number || "",
      profileImage: userInfo.kakao_account?.profile?.profile_image_url || "",
      thumbnailImage: userInfo.kakao_account?.profile?.thumbnail_image_url || "",
      accessToken: accessToken,
      loginTime: new Date().toISOString(),
    }

    // 쿠키에 사용자 정보 저장 (30일 유효)
    cookieStore.set("kakao_user", JSON.stringify(userData), {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 60 * 60 * 24 * 30, // 30일
      path: "/",
    })
    // 액세스 토큰은 몇 시간 뒤 만료된다 → 만료되면 서버가 이 토큰으로 새로 받는다 (lib/story-shopping-security.ts)
    if (tokenData.refresh_token) {
      cookieStore.set("kakao_refresh", tokenData.refresh_token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        maxAge: Math.min(tokenData.refresh_token_expires_in || 60 * 60 * 24 * 30, 60 * 60 * 24 * 60),
        path: "/",
      })
    }

    console.log("[Kakao Callback] 로그인 성공:", userInfo.id)

    // 로그인 시작 시 저장해 둔 복귀 경로가 있으면 그쪽으로
    const afterLogin = cookieStore.get("kakao_login_redirect")?.value || ""
    cookieStore.delete("kakao_login_redirect")
    const safePath =
      afterLogin.startsWith("/") && !afterLogin.startsWith("//")
        ? afterLogin
        : "/?kakao_login=success"

    return NextResponse.redirect(new URL(safePath, request.url))
  } catch (error) {
    console.error("[Kakao Callback] 콜백 처리 오류:", error)
    return NextResponse.redirect(
      new URL(`/?kakao_error=callback_failed`, request.url)
    )
  }
}


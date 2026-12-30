/**
 * v2(썰·리믹스) 엔진은 PC 폴더·ffmpeg·yt-dlp 로 오래 도는 작업이라 Vercel 에서는 못 돌린다.
 * 배포판에서는 v2 API 를 구글 클라우드 PC(wings-v2-engine)로 넘긴다. V2_ENGINE_URL=off 면 v2 를 숨기고 예전 버전으로 보낸다.
 */
const V2_ENGINE_URL = process.env.VERCEL
  ? process.env.V2_ENGINE_URL === "off"
    ? ""
    : process.env.V2_ENGINE_URL || "https://34-22-106-36.sslip.io"
  : ""
const V2_UNAVAILABLE = Boolean(process.env.VERCEL) && !V2_ENGINE_URL

/** @type {import('next').NextConfig} */
const nextConfig = {
  // 서버 코드에서 클라우드 PC 를 바로 부를 때 쓰는 주소 (내 PC 에서는 빈 값)
  env: { WINGS_V2_ENGINE: V2_ENGINE_URL },
  serverExternalPackages: ["ffmpeg-static", "ffprobe-static", "@google/genai"],
  experimental: {
    serverComponentsExternalPackages: ["ffmpeg-static", "ffprobe-static", "@google/genai", "@napi-rs/canvas", "playwright"],
    serverActions: {
      bodySizeLimit: "50mb",
    },
    // process.cwd()+public 경로 때문에 public 전체가 함수에 딸려 들어가 Vercel 250MB 한도를 넘음 → 디스크에서 안 읽는 큰 미디어 제외
    outputFileTracingExcludes: Object.fromEntries(
      ["/api/wings-shopping-v2/**", "/api/ai-shopping/render-pro/**", "/api/shotform/auto-edit/**", "/api/shotform/auto-edit"].map((r) => [
        r,
        [
          "./public/samples/**",
          "./public/shotform/**",
          "./public/thumbnail-studio/**",
          "./public/scene-style-samples/**",
          "./public/remix-home/**",
          "./public/hq-avatars/**",
          "./public/animal-shopping/**",
          "./public/story-shopping-sfx/**",
          "./public/wings-ssul-bgm/**",
          "./data/**",
          "./.tmp/**",
          // 폰트는 디스크에서 안 읽음(자동편집), ffprobe 는 vendor/ 사본을 씀 (lib/ffmpeg-binaries.ts)
          "./public/fonts/**",
          "./node_modules/ffprobe-static/bin/**",
        ],
      ])
    ),
  },
  outputFileTracingIncludes: {
    "/api/shotform/auto-edit": [
      "./vendor/ffmpeg/**",
      "./vendor/ffprobe/**",
      "./node_modules/ffmpeg-static/**",
      "./node_modules/ffprobe-static/**",
    ],
    "/api/shotform/auto-edit/download": ["./vendor/ffmpeg/**", "./vendor/ffprobe/**"],
    "/*": ["./vendor/ffmpeg/**", "./vendor/ffprobe/**"],
  },
  async rewrites() {
    // 같은 주소(wingsaistudio.com)로 들어온 v2 요청을 클라우드 PC 로 그대로 넘긴다 (로그인 쿠키·키 헤더 포함)
    return {
      beforeFiles: V2_ENGINE_URL
        ? [
            { source: "/api/wings-shopping-v2/:path*", destination: `${V2_ENGINE_URL}/api/wings-shopping-v2/:path*` },
            // AI 쇼핑 고품질 렌더도 ffmpeg 로 오래 걸려 클라우드 PC 에서 돌린다
            { source: "/api/ai-shopping/render-pro/:path+", destination: `${V2_ENGINE_URL}/api/ai-shopping/render-pro/:path+` },
            { source: "/api/ai-shopping/render-pro", destination: `${V2_ENGINE_URL}/api/ai-shopping/render-pro` },
            // Gemini 장면 TTS 는 ffmpeg 로 앞뒤 무음을 자르는데 Vercel 함수에는 ffmpeg 가 없다
            { source: "/api/ai-shopping/gemini-tts", destination: `${V2_ENGINE_URL}/api/ai-shopping/gemini-tts` },
            // 오늘 터진 여행 릴스: 수집 기록을 파일로 쌓아야 해서 파일이 남는 클라우드 PC 에서 실행
            { source: "/api/shotform/travel-shorts/reels", destination: `${V2_ENGINE_URL}/api/shotform/travel-shorts/reels` },
          ]
        : [],
    }
  },
  async redirects() {
    return [
      // v2 는 로컬 전용 → 배포판에서는 예전 버전으로 보낸다
      ...(V2_UNAVAILABLE
        ? [
            { source: "/WingsAIStudioShotForm/story-shopping-v2", destination: "/WingsAIStudioShotForm/story-shopping", permanent: false },
            { source: "/WingsAIStudioShotForm/story-shopping-v2/:path*", destination: "/WingsAIStudioShotForm/story-shopping", permanent: false },
            { source: "/WingsAIStudioShotForm/remix-shopping-v2", destination: "/WingsAIStudioShotForm/shortform-studio", permanent: false },
            { source: "/WingsAIStudioShotForm/remix-shopping-v2/:path*", destination: "/WingsAIStudioShotForm/shortform-studio", permanent: false },
          ]
        : []),
      {
        source: "/WingsAIStudioShotForm/shopping-factory/:path*",
        destination: "/WingsAIStudioShotForm/shoppingshotform/:path*",
        permanent: true,
      },
      {
        source: "/WingsAIStudioShotForm/shoppingshotform/s/:slug",
        destination: "/WingsAIStudioShotForm/shoppingshotform/shopping/:slug",
        permanent: true,
      },
    ]
  },
  typescript: {
    ignoreBuildErrors: true,
  },
  images: {
    unoptimized: true,
  },
  webpack: (config, { isServer }) => {
    if (isServer) {
      config.externals = config.externals || []
      const extra = ["undici", "ffmpeg-static", "ffprobe-static"]
      if (Array.isArray(config.externals)) {
        config.externals.push(...extra)
      } else {
        config.externals = [config.externals, ...extra]
      }
    } else {
      // opencv.js(PaddleOCR 의존성)의 Node 전용 분기 — 브라우저 번들에서는 사용 안 함
      config.resolve.fallback = { ...config.resolve.fallback, fs: false, path: false, crypto: false }
    }
    return config
  },
  // 환경 변수 설정
  env: {
    // 배포판에서 로컬 전용(v2) 기능을 숨기는 데 씀
    NEXT_PUBLIC_IS_VERCEL: V2_UNAVAILABLE ? "1" : "",
    CLOUD_RUN_RENDER_URL: 'https://my-project-gs3pokkvsa-an.a.run.app',
    // 클라이언트에서 Cloud Run 직접 호출을 위한 환경 변수 (NEXT_PUBLIC_ 접두사 필요)
    NEXT_PUBLIC_CLOUD_RUN_RENDER_URL: 'https://my-project-gs3pokkvsa-an.a.run.app',
    // CLOUD_RUN_AUTH_TOKEN: 'your-auth-token-here', // 인증이 필요한 경우 주석 해제
    // Cloud Storage 환경 변수 (next.config.mjs에서 직접 설정)
    GOOGLE_CLOUD_PROJECT_ID: 'test-ai-450613',
    GOOGLE_CLOUD_STORAGE_BUCKET: 'video-renderer-storage',
    // 카카오 로그인 환경 변수 (마이수파코드 앱)
    KAKAO_REST_API_KEY: '29e0cf48de7d7a8fecec3d729db037d6',
    KAKAO_CLIENT_SECRET: 'JHpR3y0b1QQoxS0MaomVcGFfXzHfdMEi',
  },
}

export default nextConfig

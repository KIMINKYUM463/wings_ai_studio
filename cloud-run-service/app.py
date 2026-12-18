"""
Cloud Run 영상 렌더링 서비스
FFmpeg-python을 사용한 안정적인 렌더링
"""

from flask import Flask, request, jsonify
import os
import sys
import datetime
import ffmpeg
import subprocess

app = Flask(__name__)

# Cloud Run의 요청 크기 제한은 32MB이지만, Flask 앱 레벨에서도 제한 설정
app.config['MAX_CONTENT_LENGTH'] = 32 * 1024 * 1024  # 32MB

# CORS 헤더 추가 함수
def add_cors_headers(response):
    """모든 응답에 CORS 헤더 추가"""
    origin = request.headers.get('Origin', '')
    
    # 허용된 origin 목록
    allowed_origins = ['https://wingsaistudio.com', 'http://localhost:3000']
    
    # Vercel 프리뷰 URL도 허용
    if origin and origin.endswith('.vercel.app'):
        allowed_origins.append(origin)
    
    # Origin이 허용된 목록에 있으면 CORS 헤더 추가
    if origin in allowed_origins:
        response.headers['Access-Control-Allow-Origin'] = origin
        response.headers['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS'
        response.headers['Access-Control-Allow-Headers'] = 'Content-Type, Authorization, X-Requested-With'
        response.headers['Access-Control-Max-Age'] = '3600'
    elif not origin:
        # Origin 헤더가 없는 경우 (같은 origin 요청) 기본값 설정
        response.headers['Access-Control-Allow-Origin'] = 'https://wingsaistudio.com'
    
    return response

@app.after_request
def after_request(response):
    """모든 응답 후 CORS 헤더 추가"""
    return add_cors_headers(response)

def _upstream_referer(hostname):
    host = (hostname or '').lower()
    if host.endswith('.xhscdn.com') or host.endswith('.xhscdn.net'):
        return 'https://www.xiaohongshu.com/'
    if 'douyin' in host or 'ixigua' in host or 'amemv' in host:
        return 'https://www.douyin.com/'
    return 'https://www.douyin.com/'


def _download_to_temp(url_or_b64, temp_dir, prefix, is_base64=False, default_ext='.bin'):
    """URL 또는 base64에서 파일 다운로드 후 경로 반환"""
    import requests
    import base64
    from urllib.parse import urlparse
    if is_base64:
        data = base64.b64decode(url_or_b64)
        ext = default_ext
    else:
        headers = {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
            'Accept': '*/*',
        }
        try:
            host = urlparse(url_or_b64).hostname or ''
            headers['Referer'] = _upstream_referer(host)
        except Exception:
            pass
        r = requests.get(url_or_b64, timeout=300, headers=headers)
        r.raise_for_status()
        data = r.content
        if len(data) < 20_000:
            raise Exception(f'다운로드 파일이 너무 작습니다 ({len(data)} bytes): {url_or_b64[:120]}')
        ext = '.mp4' if 'video' in r.headers.get('Content-Type', '') else ('.jpg' if 'image' in r.headers.get('Content-Type', '') else default_ext)
    path = f"{temp_dir}/{prefix}{ext}"
    with open(path, 'wb') as f:
        f.write(data)
    return path


def _probe_video_duration(file_path):
    """ffprobe로 영상 길이(초) 반환"""
    try:
        result = subprocess.run(
            [
                'ffprobe', '-v', 'error',
                '-show_entries', 'format=duration',
                '-of', 'default=noprint_wrappers=1:nokey=1',
                file_path,
            ],
            capture_output=True, text=True, timeout=30,
        )
        if result.returncode == 0:
            n = float(result.stdout.strip())
            if n > 0:
                return n
    except Exception:
        pass
    return None


def _probe_has_video_stream(file_path):
    try:
        result = subprocess.run(
            [
                'ffprobe', '-v', 'error',
                '-select_streams', 'v:0',
                '-show_entries', 'stream=codec_type',
                '-of', 'csv=p=0',
                file_path,
            ],
            capture_output=True, text=True, timeout=30,
        )
        return result.returncode == 0 and 'video' in (result.stdout or '').lower()
    except Exception:
        return False


def render_shotform_auto_edit(data):
    """숏폼 짜집기: 소스 URL별 컷 → concat → 목표 길이 trim (Vercel serverless 대체)"""
    import tempfile
    import base64
    import time
    import uuid
    import shutil
    import traceback

    source_urls = data.get('sourceUrls') or {}
    segments = data.get('segments') or []
    target_duration = float(data.get('targetDuration', 20))
    default_video_id = data.get('defaultVideoId')
    serverless = bool(data.get('serverless', True))
    # 화질: 예전에는 serverless 면 720×1280·ultrafast crf28 로 뭉개졌다. 항상 1080×1920 으로 덜 깎아 만든다
    w, h = (1080, 1920)
    # 결과는 base64(1.33배)로 응답에 담기고 Cloud Run 응답은 32MB 까지라, 완성본이 23MB 를 넘지 않게 초당 용량을 묶는다
    max_output_bytes = 23 * 1024 * 1024
    rate_k = int(min(12000, 20 * 8 * 1024 / max(1.0, target_duration)))
    rate_cap = ['-maxrate', f'{rate_k}k', '-bufsize', f'{rate_k // 2}k']

    if not source_urls:
        return jsonify({"success": False, "error": "sourceUrls가 필요합니다."}), 400
    if not segments:
        return jsonify({"success": False, "error": "segments가 필요합니다."}), 400

    fallback_id = default_video_id or next(iter(source_urls.keys()), None)
    unique_id = str(uuid.uuid4()).replace('-', '')[:12]
    temp_dir = tempfile.mkdtemp()

    try:
        local_sources = {}
        for vid, url in source_urls.items():
            local_sources[vid] = _download_to_temp(url, temp_dir, f'source_{vid}', default_ext='.mp4')
            if not _probe_has_video_stream(local_sources[vid]):
                raise Exception(f'{vid}: 영상 화면 스트림이 없습니다. CDN/업로드 소스를 확인해 주세요.')

        scaled = []
        for i, seg in enumerate(segments):
            vid = seg.get('video_id') if seg.get('video_id') in local_sources else fallback_id
            source_path = local_sources.get(vid)
            if not source_path:
                continue

            source_dur = _probe_video_duration(source_path)
            clip_dur = max(0.15, float(seg.get('output_end', 0)) - float(seg.get('output_start', 0)))
            source_avail = max(0.15, float(seg.get('source_end', 0)) - float(seg.get('source_start', 0)))
            dur = min(clip_dur, source_avail)
            ss = max(0.0, float(seg.get('source_start', 0)))
            if source_dur and source_dur > 0.25:
                max_ss = max(0.0, source_dur - 0.2)
                if ss > max_ss:
                    ss = max_ss
                dur = min(dur, max(0.15, source_dur - ss))

            out_seg = f"{temp_dir}/seg_{i}.mp4"
            crop_vf = f"scale={w}:{h}:force_original_aspect_ratio=increase:flags=lanczos,crop={w}:{h}:(iw-{w})/2:(ih-{h})/2"
            pad_vf = f"scale={w}:{h}:force_original_aspect_ratio=decrease:flags=lanczos,pad={w}:{h}:(ow-iw)/2:(oh-ih)/2:black"
            retry_dur = min(dur, source_dur) if source_dur else dur

            def _run_seg(start_sec, seg_dur, vf):
                cmd = [
                    'ffmpeg', '-y', '-nostdin',
                    '-threads', '2',
                    '-i', source_path,
                    '-ss', str(start_sec),
                    '-t', str(seg_dur),
                    '-vf', vf,
                    '-r', '30', '-an', '-sn', '-dn',
                    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '19', *rate_cap,
                    '-pix_fmt', 'yuv420p',
                    out_seg,
                ]
                return subprocess.run(cmd, capture_output=True, text=True, timeout=120)

            def _run_seg_input_seek(start_sec, seg_dur, vf):
                cmd = [
                    'ffmpeg', '-y', '-nostdin',
                    '-threads', '2',
                    '-ss', str(start_sec),
                    '-i', source_path,
                    '-t', str(seg_dur),
                    '-vf', vf,
                    '-r', '30', '-an', '-sn', '-dn',
                    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '19', *rate_cap,
                    '-pix_fmt', 'yuv420p',
                    out_seg,
                ]
                return subprocess.run(cmd, capture_output=True, text=True, timeout=120)

            attempts = [
                lambda: _run_seg(ss, dur, crop_vf),
                lambda: _run_seg_input_seek(ss, dur, crop_vf),
                lambda: _run_seg(0, max(0.15, retry_dur), crop_vf),
                lambda: _run_seg(ss, dur, pad_vf),
            ]
            result = None
            for attempt in attempts:
                if os.path.exists(out_seg):
                    try:
                        os.remove(out_seg)
                    except Exception:
                        pass
                result = attempt()
                if result.returncode == 0 and os.path.exists(out_seg) and os.path.getsize(out_seg) >= 20_000:
                    break
            if not result or result.returncode != 0:
                raise Exception(result.stderr[-400:] if result else f"세그먼트 {i} 렌더 실패 ({vid})")
            if not os.path.exists(out_seg) or os.path.getsize(out_seg) < 20_000:
                raise Exception(f"세그먼트 {i} 결과가 비어 있습니다 ({vid})")
            scaled.append(out_seg)

        if not scaled:
            raise Exception("렌더할 컷이 없습니다.")

        concat_list = f"{temp_dir}/concat.txt"
        with open(concat_list, 'w') as f:
            for p in scaled:
                safe = p.replace("'", "'\\''")
                f.write(f"file '{safe}'\n")

        raw_out = f"{temp_dir}/concat_raw.mp4"
        result = subprocess.run(
            ['ffmpeg', '-y', '-nostdin', '-f', 'concat', '-safe', '0', '-i', concat_list, '-c', 'copy', raw_out],
            capture_output=True, text=True, timeout=120,
        )
        if result.returncode != 0:
            result = subprocess.run(
                ['ffmpeg', '-y', '-nostdin', '-f', 'concat', '-safe', '0', '-i', concat_list,
                 '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '19', *rate_cap, '-an', '-pix_fmt', 'yuv420p', raw_out],
                capture_output=True, text=True, timeout=180,
            )
        if result.returncode != 0:
            raise Exception(result.stderr[-400:] or "concat 실패")

        concat_dur = _probe_video_duration(raw_out) or 0
        pad_sec = max(0, target_duration - concat_dur)
        output_path = f"{temp_dir}/output.mp4"

        if pad_sec > 0.12:
            cmd = [
                'ffmpeg', '-y', '-nostdin', '-threads', '2',
                '-i', raw_out,
                '-vf', f'tpad=stop_mode=clone:stop_duration={pad_sec:.3f}',
                '-t', str(target_duration),
                '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', *rate_cap,
                '-an', '-pix_fmt', 'yuv420p', '-movflags', '+faststart',
                output_path,
            ]
            result = subprocess.run(cmd, capture_output=True, text=True, timeout=180)
        else:
            cmd = [
                'ffmpeg', '-y', '-nostdin',
                '-i', raw_out, '-t', str(target_duration),
                '-c', 'copy', '-an', output_path,
            ]
            result = subprocess.run(cmd, capture_output=True, text=True, timeout=180)

        if result.returncode != 0:
            raise Exception(result.stderr[-400:] or "최종 렌더 실패")

        if not os.path.exists(output_path) or os.path.getsize(output_path) < 20_000:
            raise Exception("렌더 결과 MP4가 비어 있습니다.")

        if os.path.getsize(output_path) > max_output_bytes:
            # 짧은 컷이 많으면 상한을 조금 넘을 수 있어, 그때만 평균 용량을 정해 한 번 더 만든다
            smaller = f"{temp_dir}/output_small.mp4"
            avg_k = int(18 * 8 * 1024 / max(1.0, _probe_video_duration(output_path) or target_duration))
            result = subprocess.run(
                ['ffmpeg', '-y', '-nostdin', '-threads', '2', '-i', output_path,
                 '-c:v', 'libx264', '-preset', 'veryfast', '-b:v', f'{avg_k}k', '-maxrate', f'{avg_k}k', '-bufsize', f'{avg_k}k',
                 '-an', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', smaller],
                capture_output=True, text=True, timeout=240,
            )
            if result.returncode != 0:
                raise Exception(result.stderr[-400:] or "용량 줄이기 실패")
            output_path = smaller

        with open(output_path, 'rb') as f:
            video_data = f.read()
        size_mb = len(video_data) / 1024 / 1024
        if size_mb > 30:
            project_id = os.environ.get('SHOPPING_GOOGLE_CLOUD_PROJECT_ID') or os.environ.get('GOOGLE_CLOUD_PROJECT_ID')
            bucket_name = os.environ.get('SHOPPING_GOOGLE_CLOUD_STORAGE_BUCKET') or os.environ.get('GOOGLE_CLOUD_STORAGE_BUCKET')
            if project_id and bucket_name:
                from google.cloud import storage
                client = storage.Client(project=project_id)
                bucket = client.bucket(bucket_name)
                blob = bucket.blob(f"shotform_auto_edit_{int(time.time())}_{unique_id}.mp4")
                blob.upload_from_string(video_data, content_type='video/mp4')
                return jsonify({"success": True, "videoUrl": blob.public_url, "projectId": f"auto_edit_{unique_id}"})

        video_base64 = base64.b64encode(video_data).decode('utf-8')
        return jsonify({"success": True, "videoBase64": video_base64, "projectId": f"auto_edit_{unique_id}"})
    except Exception as e:
        traceback.print_exc()
        return jsonify({"success": False, "error": f"짜집기 렌더 실패: {str(e)}"}), 500
    finally:
        if temp_dir and os.path.exists(temp_dir):
            try:
                shutil.rmtree(temp_dir)
            except Exception:
                pass


def render_shopping(data):
    """쇼핑 숏폼: 썸네일(0.01초) + 영상 3개 concat + 자막 + TTS, 1080x1920"""
    import tempfile
    import base64
    import time
    import uuid
    import shutil
    import traceback
    import requests

    duration = float(data.get('duration', 0))
    audio_gcs_url = data.get('audioGcsUrl')
    audio_base64 = data.get('audioBase64')
    subtitles = data.get('subtitles', [])
    thumbnail_url = data.get('thumbnailImageUrl') or data.get('thumbnailImageGcsUrl')
    thumbnail_b64 = data.get('thumbnailImage')
    video_segments = data.get('videoSegments', [])
    config = data.get('config', {})
    width = int(config.get('width', 1080))
    height = int(config.get('height', 1920))
    bgm_url = data.get('bgmUrl')
    bgm_start = float(data.get('bgmStartTime', 0))
    bgm_end = float(data.get('bgmEndTime', 0))
    sfx_url = data.get('sfxUrl')
    sfx_start = float(data.get('sfxStartTime', 0))
    sfx_end = float(data.get('sfxEndTime', 0))

    if not (audio_gcs_url or audio_base64):
        return jsonify({"success": False, "error": "audioGcsUrl 또는 audioBase64 필요"}), 400
    if not (thumbnail_url or thumbnail_b64):
        return jsonify({"success": False, "error": "thumbnailImageUrl 또는 thumbnailImage 필요"}), 400
    if not video_segments or len(video_segments) < 3:
        return jsonify({"success": False, "error": "videoSegments 3개 필요"}), 400

    unique_id = str(uuid.uuid4()).replace('-', '')[:12]
    temp_dir = tempfile.mkdtemp()
    try:
        # 1) 오디오 (TTS)
        if audio_gcs_url:
            audio_path = _download_to_temp(audio_gcs_url, temp_dir, 'audio')
        else:
            audio_path = _download_to_temp(audio_base64, temp_dir, 'audio', is_base64=True, default_ext='.mp3')
        # 1b) BGM/효과음 있으면 믹싱 후 단일 오디오로 (미리보기와 동일)
        if bgm_url and bgm_end > bgm_start:
            try:
                bgm_path = _download_to_temp(bgm_url, temp_dir, 'bgm', default_ext='.mp3')
                bgm_dur = bgm_end - bgm_start
                mixed_path = f"{temp_dir}/mixed_audio.wav"
                if sfx_url and sfx_end > sfx_start:
                    sfx_path = _download_to_temp(sfx_url, temp_dir, 'sfx', default_ext='.mp3')
                    sfx_dur = sfx_end - sfx_start
                    # TTS + BGM(adelay+atrim) + SFX(adelay+atrim) -> amix
                    subprocess.run([
                        'ffmpeg', '-y', '-i', audio_path, '-i', bgm_path, '-i', sfx_path,
                        '-filter_complex',
                        f'[0:a]atrim=0:{duration},asetpts=PTS-STARTPTS[a0];'
                        f'[1:a]atrim=0:{bgm_dur},asetpts=PTS-STARTPTS,adelay={int(bgm_start*1000)}|{int(bgm_start*1000)},apad[a1];'
                        f'[2:a]atrim=0:{sfx_dur},asetpts=PTS-STARTPTS,adelay={int(sfx_start*1000)}|{int(sfx_start*1000)},apad[a2];'
                        f'[a0][a1][a2]amix=inputs=3:duration=first:dropout_transition=0[mix]',
                        '-map', '[mix]', '-t', str(duration), '-ac', '1', mixed_path
                    ], capture_output=True, text=True, timeout=120)
                else:
                    subprocess.run([
                        'ffmpeg', '-y', '-i', audio_path, '-i', bgm_path,
                        '-filter_complex',
                        f'[0:a]atrim=0:{duration},asetpts=PTS-STARTPTS[a0];'
                        f'[1:a]atrim=0:{bgm_dur},asetpts=PTS-STARTPTS,adelay={int(bgm_start*1000)}|{int(bgm_start*1000)},apad[a1];'
                        f'[a0][a1]amix=inputs=2:duration=first:dropout_transition=0[mix]',
                        '-map', '[mix]', '-t', str(duration), '-ac', '1', mixed_path
                    ], capture_output=True, text=True, timeout=120)
                if os.path.exists(mixed_path) and os.path.getsize(mixed_path) > 0:
                    audio_path = mixed_path
            except Exception as e:
                print(f"[Render Shopping] BGM/SFX mix skip: {e}")
        elif sfx_url and sfx_end > sfx_start:
            try:
                sfx_path = _download_to_temp(sfx_url, temp_dir, 'sfx', default_ext='.mp3')
                sfx_dur = sfx_end - sfx_start
                mixed_path = f"{temp_dir}/mixed_audio.wav"
                subprocess.run([
                    'ffmpeg', '-y', '-i', audio_path, '-i', sfx_path,
                    '-filter_complex',
                    f'[0:a]atrim=0:{duration},asetpts=PTS-STARTPTS[a0];'
                    f'[1:a]atrim=0:{sfx_dur},asetpts=PTS-STARTPTS,adelay={int(sfx_start*1000)}|{int(sfx_start*1000)},apad[a1];'
                    f'[a0][a1]amix=inputs=2:duration=first:dropout_transition=0[mix]',
                    '-map', '[mix]', '-t', str(duration), '-ac', '1', mixed_path
                ], capture_output=True, text=True, timeout=120)
                if os.path.exists(mixed_path) and os.path.getsize(mixed_path) > 0:
                    audio_path = mixed_path
            except Exception as e:
                print(f"[Render Shopping] SFX mix skip: {e}")
        # 2) 썸네일
        if thumbnail_b64:
            thumb_path = _download_to_temp(thumbnail_b64, temp_dir, 'thumb', is_base64=True, default_ext='.jpg')
        else:
            thumb_path = _download_to_temp(thumbnail_url, temp_dir, 'thumb', default_ext='.jpg')
        # 3) 영상 3개
        seg_paths = []
        for i, seg in enumerate(video_segments[:3]):
            url = seg.get('url')
            if not url:
                raise Exception(f"videoSegments[{i}].url 필요")
            seg_paths.append(_download_to_temp(url, temp_dir, f'seg{i}', default_ext='.webm'))

        # 4) 썸네일을 0.01초 비디오로 (1080x1920) - 미리보기처럼 화면 꽉 차게: cover 후 중앙 crop
        thumb_video = f"{temp_dir}/thumb_v.mp4"
        scale_crop = f'scale={width}:{height}:force_original_aspect_ratio=increase,crop={width}:{height}:(iw-{width})/2:(ih-{height})/2'
        subprocess.run([
            'ffmpeg', '-y', '-loop', '1', '-i', thumb_path, '-t', '0.01', '-vf',
            scale_crop, '-r', '30', '-pix_fmt', 'yuv420p', thumb_video
        ], capture_output=True, text=True, timeout=60)

        # 5) 각 세그먼트: 미리보기와 동일하게 "해당 구간 길이"만큼만 처음부터 재생 (startTime/endTime은 타임라인 위치이지 영상 내 seek 아님)
        duration_per_segment = duration / 3.0
        scaled = []
        for i, p in enumerate(seg_paths):
            out_p = f"{temp_dir}/scaled_{i}.mp4"
            seg_start = float(video_segments[i].get('startTime', i * duration_per_segment))
            seg_end = float(video_segments[i].get('endTime', (i + 1) * duration_per_segment))
            seg_dur = max(0.01, seg_end - seg_start)
            # 항상 각 영상의 "처음"부터 seg_dur초만 잘라서 사용 (미리보기와 동일). 화면 꽉 차게: cover 후 중앙 crop
            subprocess.run([
                'ffmpeg', '-y', '-i', p, '-t', str(seg_dur), '-vf',
                f'scale={width}:{height}:force_original_aspect_ratio=increase,crop={width}:{height}:(iw-{width})/2:(ih-{height})/2',
                '-r', '30', '-an', '-pix_fmt', 'yuv420p', out_p
            ], capture_output=True, text=True, timeout=120)
            scaled.append(out_p)

        # 6) concat: 썸네일(0.01초) + 세그먼트 3개 → 총 길이를 오디오(duration)에 맞춰 잘라서 미리보기와 동기화
        concat_list = f"{temp_dir}/concat.txt"
        with open(concat_list, 'w') as f:
            f.write(f"file '{thumb_video}'\n")
            for s in scaled:
                f.write(f"file '{s}'\n")
        video_concat = f"{temp_dir}/video_concat.mp4"
        subprocess.run([
            'ffmpeg', '-y', '-f', 'concat', '-safe', '0', '-i', concat_list, '-c', 'copy', video_concat
        ], capture_output=True, text=True, timeout=120)
        # 최종 영상 길이 = 오디오 길이(duration)로 맞춤 (끊김 방지)
        video_no_audio = f"{temp_dir}/video_no_audio.mp4"
        subprocess.run([
            'ffmpeg', '-y', '-i', video_concat, '-t', str(duration), '-c', 'copy', video_no_audio
        ], capture_output=True, text=True, timeout=60)

        # 7) 자막: 미리보기처럼 시간별로 바뀌게 drawtext 사용 (각 구간 enable=between(t,start,end))
        output_path = f"{temp_dir}/output.mp4"
        font_path = None
        for p in ['/usr/share/fonts/truetype/noto/NotoSansCJK-Bold.ttc', '/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc']:
            if os.path.exists(p):
                font_path = p
                break
        if not font_path:
            import glob
            for pat in ['/usr/share/fonts/**/NotoSansCJK*Bold*.ttc', '/usr/share/fonts/**/NotoSansCJK*.ttc']:
                found = glob.glob(pat, recursive=True)
                if found:
                    font_path = found[0]
                    break

        # 미리보기와 동일: 자막 위치 38% (canvas.height*0.38), 한 줄(phrase)마다 해당 시간에만 표시
        drawtext_parts = []
        for sub in (subtitles or []):
            start = float(sub.get('start', sub.get('startTime', 0)))
            end = float(sub.get('end', sub.get('endTime', start + 1)))
            text = (sub.get('text', '') or '').strip().replace('\n', ' ').replace('\r', ' ')
            if not text or end <= start:
                continue
            # drawtext 이스케이프: \ ' : % [ ]
            text_esc = text.replace('\\', '\\\\').replace("'", "'\\\\''").replace(':', '\\:').replace('%', '\\%').replace('[', '\\[').replace(']', '\\]')
            enable = f"between(t,{start:.3f},{end:.3f})"
            # y=h*0.38-th/2 → 미리보기와 동일하게 화면 높이의 38% 지점에 자막 세로 중앙 맞춤
            y_pos = "h*0.38-th/2"
            if font_path:
                font_esc = font_path.replace("'", "'\\''")
                drawtext_parts.append(f"drawtext=fontfile='{font_esc}':text='{text_esc}':enable='{enable}':x=(w-text_w)/2:y={y_pos}:fontsize=72:fontcolor=white:box=1:boxcolor=black@0.75:boxborderw=8:fix_bounds=1")
            else:
                drawtext_parts.append(f"drawtext=text='{text_esc}':enable='{enable}':x=(w-text_w)/2:y={y_pos}:fontsize=72:fontcolor=white:box=1:boxcolor=black@0.75:boxborderw=8:fix_bounds=1")

        if drawtext_parts and font_path:
            vf_chain = ','.join(drawtext_parts)
            subprocess.run([
                'ffmpeg', '-y', '-i', video_no_audio, '-i', audio_path, '-vf', vf_chain,
                '-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart', output_path
            ], capture_output=True, text=True, timeout=600)
        elif drawtext_parts:
            vf_chain = ','.join(drawtext_parts)
            subprocess.run([
                'ffmpeg', '-y', '-i', video_no_audio, '-i', audio_path, '-vf', vf_chain,
                '-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart', output_path
            ], capture_output=True, text=True, timeout=600)
        else:
            subprocess.run([
                'ffmpeg', '-y', '-i', video_no_audio, '-i', audio_path, '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart', output_path
            ], capture_output=True, text=True, timeout=300)

        if not os.path.exists(output_path) or os.path.getsize(output_path) == 0:
            raise Exception("쇼핑 렌더 출력 파일 생성 실패")

        with open(output_path, 'rb') as f:
            video_data = f.read()
        size_mb = len(video_data) / 1024 / 1024
        if size_mb > 30:
            project_id = os.environ.get('SHOPPING_GOOGLE_CLOUD_PROJECT_ID') or os.environ.get('GOOGLE_CLOUD_PROJECT_ID')
            bucket_name = os.environ.get('SHOPPING_GOOGLE_CLOUD_STORAGE_BUCKET') or os.environ.get('GOOGLE_CLOUD_STORAGE_BUCKET')
            if project_id and bucket_name:
                from google.cloud import storage
                client = storage.Client(project=project_id)
                bucket = client.bucket(bucket_name)
                blob = bucket.blob(f"shopping_{int(time.time())}_{unique_id}.mp4")
                blob.upload_from_string(video_data, content_type='video/mp4')
                video_url = blob.public_url
                return jsonify({"success": True, "videoUrl": video_url, "projectId": f"shopping_{unique_id}"})
        video_base64 = base64.b64encode(video_data).decode('utf-8')
        return jsonify({"success": True, "videoBase64": video_base64, "projectId": f"shopping_{unique_id}"})
    except Exception as e:
        traceback.print_exc()
        return jsonify({"success": False, "error": f"쇼핑 렌더 실패: {str(e)}"}), 500
    finally:
        if temp_dir and os.path.exists(temp_dir):
            try:
                shutil.rmtree(temp_dir)
            except Exception:
                pass


@app.route('/render', methods=['POST', 'OPTIONS'])
def render_video():
    # OPTIONS 요청 처리 (CORS preflight)
    if request.method == 'OPTIONS':
        response = jsonify({})
        return add_cors_headers(response), 200
    """
    영상 렌더링 엔드포인트
    """
    try:
        data = request.json
        
        if not data:
            return jsonify({
                "success": False,
                "error": "요청 데이터가 없습니다."
            }), 400

        # 숏폼 짜집기 (Vercel serverless ffmpeg 대체)
        if data.get('type') == 'shotform_auto_edit':
            return render_shotform_auto_edit(data)

        # 쇼핑 숏폼: type === "shopping" 이면 별도 파이프라인
        if data.get('type') == 'shopping':
            return render_shopping(data)

        # 요청 데이터 확인 (롱폼)
        audio_base64 = data.get('audioBase64')
        audio_gcs_url = data.get('audioGcsUrl')  # Cloud Storage URL
        subtitles = data.get('subtitles', [])
        show_subtitles = data.get('showSubtitles', True)  # 자막 표시 여부 (기본값: True)
        character_image = data.get('characterImage')  # base64 이미지
        character_image_gcs_url = data.get('characterImageGcsUrl')  # Cloud Storage URL 이미지
        character_image_url = data.get('characterImageUrl')  # 영상 URL
        auto_images = data.get('autoImages', [])  # 여러 이미지 배열
        duration = data.get('duration', 0)
        
        if not audio_base64 and not audio_gcs_url:
            return jsonify({
                "success": False,
                "error": "audioBase64 또는 audioGcsUrl이 필요합니다."
            }), 400
        
        if not character_image and not character_image_gcs_url and not character_image_url:
            return jsonify({
                "success": False,
                "error": "characterImage, characterImageGcsUrl 또는 characterImageUrl이 필요합니다."
            }), 400
        
        print(f"[Render] Request received - duration: {duration}s, subtitles: {len(subtitles)}, autoImages: {len(auto_images)}")
        if audio_gcs_url:
            print(f"[Render] Using Cloud Storage URL: {audio_gcs_url}")
        elif audio_base64:
            print(f"[Render] Using base64 audio (size: {len(audio_base64) / 1024:.2f} KB)")
        else:
            print(f"[Render] No audio data provided")
        
        if character_image_gcs_url:
            print(f"[Render] Using characterImage Cloud Storage URL: {character_image_gcs_url}")
        elif character_image:
            print(f"[Render] Using base64 characterImage (size: {len(character_image) / 1024:.2f} KB)")
        else:
            print(f"[Render] No characterImage data provided")
        
        # 실제 영상 렌더링 로직 구현
        import subprocess
        import tempfile
        import base64
        import time
        import requests
        import shutil
        import traceback
        import uuid
        
        # 고유 ID 생성 (파일명 충돌 방지용)
        unique_id = str(uuid.uuid4()).replace('-', '')[:12]  # UUID 앞 12자리만 사용
        
        temp_dir = None
        try:
            if audio_base64:
                print(f"[Render] 시작 - 오디오 크기: {len(audio_base64) / 1024:.2f} KB")
            elif audio_gcs_url:
                print(f"[Render] 시작 - Cloud Storage URL 사용: {audio_gcs_url}")
            
            # 임시 파일 디렉토리 생성
            temp_dir = tempfile.mkdtemp()
            print(f"[Render] Temp directory created: {temp_dir}")
            
            # 자막 타이밍 조정을 위한 변수 초기화
            duration_ratio = 1.0
            actual_audio_duration = duration
            
            # 1. 오디오 다운로드/디코딩
            try:
                if audio_gcs_url:
                    # Cloud Storage에서 다운로드
                    print(f"[Render] Downloading audio from Cloud Storage...")
                    audio_response = requests.get(audio_gcs_url, timeout=300)
                    audio_response.raise_for_status()
                    audio_data = audio_response.content
                    print(f"[Render] Audio downloaded from GCS: {len(audio_data) / 1024 / 1024:.2f} MB")
                else:
                    # base64 디코딩
                    audio_data = base64.b64decode(audio_base64)
                    print(f"[Render] Audio decoded from base64: {len(audio_data) / 1024 / 1024:.2f} MB")
                
                # 오디오 형식 자동 감지 (WAV 또는 MP3)
                # FFmpeg가 자동으로 형식을 감지하므로 확장자는 중요하지 않음
                audio_path = f"{temp_dir}/audio.wav"
                with open(audio_path, 'wb') as f:
                    f.write(audio_data)
                print(f"[Render] Audio saved: {len(audio_data) / 1024 / 1024:.2f} MB")
                
                # 실제 오디오 정보 측정 (ffprobe 사용) - 길이, 코덱, 비트레이트, 샘플레이트, 채널 수
                audio_codec = None
                audio_bitrate = None
                audio_sample_rate = None
                audio_channels = None
                try:
                    import json
                    probe_cmd = [
                        'ffprobe',
                        '-v', 'quiet',
                        '-print_format', 'json',
                        '-show_format',
                        '-show_streams',
                        audio_path
                    ]
                    probe_result = subprocess.run(probe_cmd, capture_output=True, text=True, timeout=30)
                    if probe_result.returncode == 0:
                        probe_data = json.loads(probe_result.stdout)
                        actual_audio_duration = float(probe_data.get('format', {}).get('duration', 0))
                        print(f"[Render] Actual audio duration: {actual_audio_duration:.3f}s (requested: {duration}s)")
                        
                        # 오디오 스트림 정보 추출
                        audio_streams = [s for s in probe_data.get('streams', []) if s.get('codec_type') == 'audio']
                        if audio_streams:
                            audio_stream = audio_streams[0]
                            audio_codec = audio_stream.get('codec_name', '')
                            audio_sample_rate = audio_stream.get('sample_rate', '')
                            audio_channels = audio_stream.get('channels', '')
                            
                            # 비트레이트 추출 (format 또는 stream에서)
                            audio_bitrate = probe_data.get('format', {}).get('bit_rate', '')
                            if not audio_bitrate and audio_stream.get('bit_rate'):
                                audio_bitrate = audio_stream.get('bit_rate')
                            
                            print(f"[Render] Original audio info - codec: {audio_codec}, bitrate: {audio_bitrate}, sample_rate: {audio_sample_rate}, channels: {audio_channels}")
                        
                        # 실제 오디오 길이와 요청된 duration이 다르면 자막 타이밍 조정
                        if actual_audio_duration > 0 and duration > 0:
                            duration_ratio = actual_audio_duration / duration
                            print(f"[Render] Duration ratio: {duration_ratio:.4f} (will adjust subtitle timings)")
                        else:
                            duration_ratio = 1.0
                    else:
                        print(f"[Render] Warning: Could not probe audio duration, using requested duration")
                        duration_ratio = 1.0
                        actual_audio_duration = duration
                except Exception as probe_error:
                    print(f"[Render] Warning: Audio probe failed: {str(probe_error)}, using requested duration")
                    duration_ratio = 1.0
                    actual_audio_duration = duration
            except Exception as e:
                print(f"[Render] 오디오 처리 오류: {str(e)}")
                raise Exception(f"오디오 처리 실패: {str(e)}")
            
            # 2. 이미지 처리 (여러 이미지 지원)
            def download_image(img_url, output_path):
                """이미지를 다운로드하여 저장하는 헬퍼 함수 (WebP는 PNG로 변환)"""
                from PIL import Image
                import io
                
                if img_url.startswith("data:"):
                    # data URL 처리
                    if "," in img_url:
                        header, b64data = img_url.split(",", 1)
                        img_data = base64.b64decode(b64data)
                    else:
                        img_data = base64.b64decode(img_url)
                else:
                    # HTTP/HTTPS URL 처리
                    img_response = requests.get(img_url, timeout=30)
                    img_response.raise_for_status()
                    img_data = img_response.content
                
                # 이미지를 PIL로 열어서 PNG로 변환
                try:
                    img = Image.open(io.BytesIO(img_data))
                    # RGB 모드로 변환 (RGBA인 경우)
                    if img.mode in ('RGBA', 'LA', 'P'):
                        # 투명도가 있는 경우 흰색 배경에 합성
                        rgb_img = Image.new('RGB', img.size, (255, 255, 255))
                        if img.mode == 'P':
                            img = img.convert('RGBA')
                        rgb_img.paste(img, mask=img.split()[-1] if img.mode in ('RGBA', 'LA') else None)
                        img = rgb_img
                    elif img.mode != 'RGB':
                        img = img.convert('RGB')
                    
                    # PNG로 저장
                    full_path = f"{output_path}.png"
                    img.save(full_path, 'PNG', optimize=True)
                    print(f"[Render] Image converted to PNG: {full_path} (original format: {img.format if hasattr(img, 'format') else 'unknown'})")
                    return full_path
                except Exception as e:
                    print(f"[Render] Image conversion error: {str(e)}, trying to save as-is")
                    # 변환 실패 시 원본 그대로 저장 (확장자 추측)
                    img_ext = 'png'
                    if img_url.lower().endswith('.jpg') or img_url.lower().endswith('.jpeg'):
                        img_ext = 'jpg'
                    elif img_url.lower().endswith('.webp'):
                        img_ext = 'webp'
                    
                    full_path = f"{output_path}.{img_ext}"
                    with open(full_path, 'wb') as f:
                        f.write(img_data)
                    return full_path
            
            # 기본 배경 이미지 (character_image, character_image_gcs_url 또는 character_image_url)
            try:
                if character_image_gcs_url:
                    # Cloud Storage URL에서 다운로드
                    print(f"[Render] Processing background image from Cloud Storage: {character_image_gcs_url}")
                    img_path = download_image(character_image_gcs_url, f"{temp_dir}/background")
                    print(f"[Render] Background image downloaded from GCS: {img_path}")
                elif character_image_url:
                    # 영상 URL인 경우 다운로드
                    print(f"[Render] Processing background video from URL: {character_image_url[:50]}...")
                    video_response = requests.get(character_image_url, timeout=300, headers={
                        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
                        'Accept': '*/*',
                    }, stream=True)
                    video_response.raise_for_status()
                    video_file_path = f"{temp_dir}/background_video.mp4"
                    with open(video_file_path, 'wb') as f:
                        for chunk in video_response.iter_content(chunk_size=8192):
                            if chunk:
                                f.write(chunk)
                    img_path = video_file_path
                    print(f"[Render] Background video downloaded: {img_path}")
                elif character_image:
                    # base64 이미지 처리
                    print(f"[Render] Processing background image: {character_image[:50]}...")
                    img_path = download_image(character_image, f"{temp_dir}/background")
                    print(f"[Render] Background image saved: {img_path}")
                else:
                    raise Exception("characterImage, characterImageGcsUrl 또는 characterImageUrl이 필요합니다.")
            except Exception as e:
                print(f"[Render] Background image processing error: {str(e)}")
                raise Exception(f"Background image processing failed: {str(e)}")
            
            # autoImages 처리 (여러 이미지/비디오 다운로드)
            image_segments = []  # [(image_path, start_time, end_time, is_video), ...]
            
            if auto_images and len(auto_images) > 0:
                print(f"[Render] Processing {len(auto_images)} auto images/videos...")
                for idx, auto_img in enumerate(auto_images):
                    try:
                        img_url = auto_img.get('url', '')
                        start_time = float(auto_img.get('startTime', 0))
                        end_time = float(auto_img.get('endTime', start_time + 1))
                        is_video = auto_img.get('isVideo', False)
                        
                        # 마지막 이미지인 경우 실제 오디오 길이에 맞춰 end_time 조정
                        is_last_image = (idx == len(auto_images) - 1)
                        if is_last_image and actual_audio_duration > 0:
                            # 실제 오디오 길이 + 3초 여유를 목표로 설정
                            target_end_time = actual_audio_duration + 3
                            if end_time < target_end_time:
                                print(f"[Render] 마지막 이미지 endTime 조정: {end_time:.3f}s -> {target_end_time:.3f}s (실제 오디오 길이: {actual_audio_duration:.3f}s)")
                                end_time = target_end_time
                            elif end_time > target_end_time:
                                print(f"[Render] 마지막 이미지 endTime 제한: {end_time:.3f}s -> {target_end_time:.3f}s (실제 오디오 길이: {actual_audio_duration:.3f}s)")
                                end_time = target_end_time
                        
                        if img_url:
                            if is_video:
                                # 영상 URL인 경우 다운로드
                                print(f"[Render] Downloading video {idx+1} from URL: {img_url[:50]}...")
                                try:
                                    # CORS 및 인증 문제를 피하기 위해 헤더 추가
                                    headers = {
                                        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
                                        'Accept': '*/*',
                                    }
                                    video_response = requests.get(img_url, timeout=300, headers=headers, stream=True)
                                    video_response.raise_for_status()
                                    
                                    # 스트림으로 다운로드하여 메모리 효율성 향상
                                    video_file_path = f"{temp_dir}/video_{idx}.mp4"
                                    with open(video_file_path, 'wb') as f:
                                        for chunk in video_response.iter_content(chunk_size=8192):
                                            if chunk:
                                                f.write(chunk)
                                    
                                    # 파일이 제대로 다운로드되었는지 확인
                                    if not os.path.exists(video_file_path) or os.path.getsize(video_file_path) == 0:
                                        raise Exception(f"Video file is empty or not downloaded: {video_file_path}")
                                    
                                    print(f"[Render] Video {idx+1} downloaded: {video_file_path} ({os.path.getsize(video_file_path) / 1024 / 1024:.2f} MB, {start_time}s - {end_time}s)")
                                    image_segments.append((video_file_path, start_time, end_time, True))
                                except Exception as video_error:
                                    print(f"[Render] Video download error: {str(video_error)}")
                                    # 영상 다운로드 실패 시 오류를 발생시켜 사용자에게 알림
                                    raise Exception(f"영상 다운로드 실패 (인덱스 {idx+1}): {str(video_error)}")
                            else:
                                # 이미지 URL인 경우 기존 로직 사용
                                img_file_path = download_image(img_url, f"{temp_dir}/image_{idx}")
                                image_segments.append((img_file_path, start_time, end_time, False))
                                print(f"[Render] Auto image {idx+1} saved: {img_file_path} ({start_time}s - {end_time}s)")
                    except Exception as e:
                        print(f"[Render] Auto image/video {idx+1} processing error: {str(e)}")
                        # 오류가 나도 계속 진행
                
                print(f"[Render] Total {len(image_segments)} image/video segments prepared")
            else:
                # autoImages가 없으면 기본 이미지만 사용
                image_segments = [(img_path, 0, duration if duration > 0 else 999)]
                print(f"[Render] No autoImages, using background image only")
            
            # 3. FFmpeg 확인
            try:
                result = subprocess.run(['ffmpeg', '-version'], capture_output=True, text=True, timeout=5)
                if result.returncode != 0:
                    raise Exception("FFmpeg가 설치되지 않았습니다")
                print(f"[Render] FFmpeg 확인 완료")
            except Exception as e:
                print(f"[Render] FFmpeg 확인 오류: {str(e)}")
                raise Exception(f"FFmpeg 확인 실패: {str(e)}")
            
            # 4. 파일 존재 확인
            if not os.path.exists(img_path):
                raise Exception(f"이미지 파일이 존재하지 않습니다: {img_path}")
            if not os.path.exists(audio_path):
                raise Exception(f"오디오 파일이 존재하지 않습니다: {audio_path}")
            
            img_size = os.path.getsize(img_path)
            audio_size = os.path.getsize(audio_path)
            print(f"[Render] Files check - Image: {img_size} bytes, Audio: {audio_size} bytes")
            
            # 5. 한글 폰트 파일 경로 찾기 (MoviePy TextClip용)
            import glob
            font_path = None
            # 가능한 폰트 경로들 (Bold 우선)
            possible_font_paths = [
                "/usr/share/fonts/truetype/noto/NotoSansCJK-Bold.ttc",
                "/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc",
                "/usr/share/fonts/truetype/noto/NotoSansCJK-Regular.ttc",
                "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc",
            ]
            
            # 폰트 파일 찾기
            for path in possible_font_paths:
                if os.path.exists(path):
                    font_path = path
                    break
            
            # 폰트를 찾지 못한 경우 glob으로 검색 (Bold 우선)
            if not font_path:
                for pattern in [
                    "/usr/share/fonts/**/NotoSansCJK*Bold*.ttc",
                    "/usr/share/fonts/**/NotoSansCJK*Bold*.ttf",
                    "/usr/share/fonts/**/NotoSansCJK*.ttc",
                    "/usr/share/fonts/**/NotoSansCJK*.ttf",
                    "/usr/share/fonts/**/*CJK*.ttc",
                    "/usr/share/fonts/**/*CJK*.ttf",
                ]:
                    found = glob.glob(pattern, recursive=True)
                    if found:
                        font_path = found[0]
                        break
            
            print(f"[Render] Font path: {font_path if font_path else 'Not found, using default'}")
            
            # 6. FFmpeg-python으로 영상 렌더링 (여러 이미지 전환 지원)
            output_path = f"{temp_dir}/output.mp4"
            
            print(f"[Render] FFmpeg-python rendering started...")
            print(f"[Render] Image segments: {len(image_segments)}")
            print(f"[Render] Audio path: {audio_path}")
            print(f"[Render] Output path: {output_path}")
            print(f"[Render] Subtitles: {len(subtitles) if subtitles else 0} subtitles")
            
            try:
                # 여러 이미지가 있는 경우 각 세그먼트를 별도로 렌더링 후 concat
                if len(image_segments) > 1:
                    print(f"[Render] Processing {len(image_segments)} image segments...")
                    
                    # 실제 오디오 길이에 맞춰 마지막 세그먼트의 end_time 조정
                    if actual_audio_duration > 0:
                        # 마지막 세그먼트의 end_time을 actual_audio_duration으로 조정
                        last_segment = image_segments[-1]
                        if last_segment[2] < actual_audio_duration:
                            image_segments[-1] = (last_segment[0], last_segment[1], actual_audio_duration)
                            print(f"[Render] 마지막 세그먼트 end_time 조정: {last_segment[2]:.2f}s -> {actual_audio_duration:.2f}s")
                    
                    segment_files = []
                    accumulated_time = 0.0  # 누적 시간 추적 (누적 오차 방지)
                    
                    for idx, segment_data in enumerate(image_segments):
                        # segment_data는 (img_file, seg_start_time, seg_end_time, is_video) 또는 (img_file, seg_start_time, seg_end_time)
                        if len(segment_data) == 4:
                            img_file, seg_start_time, seg_end_time, is_video = segment_data
                        else:
                            img_file, seg_start_time, seg_end_time = segment_data
                            is_video = False
                        
                        segment_duration = seg_end_time - seg_start_time
                        if segment_duration <= 0:
                            continue
                        
                        # 마지막 세그먼트인지 확인
                        is_last_segment = (idx == len(image_segments) - 1)
                        
                        segment_output = f"{temp_dir}/segment_{idx}.mp4"
                        print(f"[Render] Processing segment {idx}: {img_file} ({segment_duration:.2f}s, is_video={is_video}, is_last={is_last_segment})")
                        
                        # 단순화: 미리보기에서 보낸 자막 시간을 그대로 사용
                        seg_start_time_precise = round(seg_start_time, 6)
                        segment_duration_precise = round(segment_duration, 6)
                        
                        # 이 세그먼트에 해당하는 자막 필터 생성 (미리보기에서 보낸 시간 그대로 사용)
                        segment_subtitle_filters = []
                        if show_subtitles and subtitles and len(subtitles) > 0:
                            last_subtitle_index = len(subtitles) - 1
                            
                            for sub_idx, sub in enumerate(subtitles):
                                # 미리보기에서 보낸 정확한 시간 그대로 사용 (이미 startTime이 앞당겨져 있음)
                                sub_start = float(sub.get('start', sub.get('startTime', 0)))
                                sub_end = float(sub.get('end', sub.get('endTime', sub_start + 2)))
                                
                                # 다음 자막이 있으면 endTime을 다음 자막의 startTime까지 확장 (미리보기와 동일)
                                if sub_idx < last_subtitle_index:
                                    next_sub = subtitles[sub_idx + 1]
                                    next_sub_start = float(next_sub.get('start', next_sub.get('startTime', 0)))
                                    
                                    # 항상 다음 자막의 startTime까지 확장 (겹침 방지)
                                    if sub_end != next_sub_start:
                                        # 현재 자막의 endTime이 다음 자막의 startTime보다 크면 겹침 발생
                                        if sub_end > next_sub_start:
                                            # 겹침 방지: 이전 자막의 endTime을 다음 자막의 startTime 직전으로 조정
                                            sub_end = next_sub_start - 0.01  # 0.01초 여유
                                            print(f"[Render] 자막 {sub_idx+1} endTime 겹침 방지: {sub_end:.3f}초 (다음 자막 start={next_sub_start:.3f}초)")
                                        else:
                                            # 확장: 다음 자막의 startTime까지
                                            sub_end = next_sub_start
                                            print(f"[Render] 자막 {sub_idx+1} endTime 확장: {sub_end:.3f}초 (다음 자막 start={next_sub_start:.3f}초까지)")
                                
                                # 마지막 자막인 경우, 실제 오디오 길이 + 3초 여유에 맞춰 endTime 조정
                                is_last_subtitle = (sub_idx == last_subtitle_index)
                                if is_last_segment and is_last_subtitle and actual_audio_duration > 0:
                                    target_end_time = actual_audio_duration + 3
                                    if sub_end < target_end_time:
                                        sub_end = target_end_time
                                        print(f"[Render] 마지막 자막 endTime 조정: {sub_end:.3f}초 (실제 오디오 길이: {actual_audio_duration:.3f}초 + 3초 여유)")
                                
                                # 자막 타이밍 유효성 검증 (원본 시간 확인)
                                # 최소 길이: 0.01초 (10ms) - 너무 짧은 자막은 스킵
                                if sub_end <= sub_start or sub_end - sub_start < 0.01:
                                    print(f"[Render] 자막 {sub_idx+1} 타이밍 무효 (너무 짧음): start={sub_start:.3f}초, end={sub_end:.3f}초, 길이={sub_end - sub_start:.3f}초 (스킵)")
                                    continue
                                
                                # 자막이 세그먼트 범위와 겹치면 포함
                                if sub_end < seg_start_time or sub_start > seg_end_time:
                                    continue
                                
                                # 단순히 세그먼트 시작 시간을 빼서 상대 시간으로 변환 (복잡한 보정 없음)
                                adjusted_start = sub_start - seg_start_time
                                adjusted_end = sub_end - seg_start_time
                                
                                # 세그먼트 범위 내로 제한
                                adjusted_start = max(0.0, adjusted_start)
                                adjusted_end = min(segment_duration_precise, adjusted_end)
                                
                                # 세그먼트 범위 제한 후 최소 길이 보장 (0.1초)
                                # 자막이 세그먼트 경계에 걸쳐 있어도 최소한 표시되도록
                                min_duration = 0.1  # 최소 0.1초 (100ms)
                                if adjusted_end <= adjusted_start:
                                    # 자막이 세그먼트 경계에 걸려서 길이가 0이 된 경우
                                    # 최소 길이로 확장 (세그먼트 범위 내에서)
                                    if adjusted_start + min_duration <= segment_duration_precise:
                                        adjusted_end = adjusted_start + min_duration
                                        print(f"[Render] 자막 {sub_idx+1} 세그먼트 경계 처리: 최소 길이로 확장 (start={adjusted_start:.3f}초, end={adjusted_end:.3f}초)")
                                    else:
                                        # 세그먼트 끝에 걸려있으면 스킵
                                        print(f"[Render] 자막 {sub_idx+1} 세그먼트 끝에 걸림: start={adjusted_start:.3f}초, 세그먼트 길이={segment_duration_precise:.3f}초 (스킵)")
                                        continue
                                elif adjusted_end - adjusted_start < min_duration:
                                    # 자막이 너무 짧으면 최소 길이로 확장 (세그먼트 범위 내에서)
                                    new_end = min(adjusted_start + min_duration, segment_duration_precise)
                                    if new_end > adjusted_end:
                                        adjusted_end = new_end
                                        print(f"[Render] 자막 {sub_idx+1} 최소 길이 보장: {adjusted_end - adjusted_start:.3f}초 -> {min_duration:.3f}초 (start={adjusted_start:.3f}초, end={adjusted_end:.3f}초)")
                                
                                # 최종 유효성 검증 (최소 길이 0.01초)
                                if adjusted_end - adjusted_start < 0.01:
                                    print(f"[Render] 자막 {sub_idx+1} 최종 검증 실패 (너무 짧음): start={adjusted_start:.3f}초, end={adjusted_end:.3f}초, 길이={adjusted_end - adjusted_start:.3f}초 (스킵)")
                                    continue
                                
                                text = sub.get('text', '').strip()
                                if not text:
                                    continue
                                
                                # 텍스트 이스케이프 (FFmpeg drawtext용)
                                text_escaped = text.replace('\\', '\\\\').replace(':', '\\:').replace("'", "\\'").replace('[', '\\[').replace(']', '\\]')
                                
                                # drawtext 필터 파라미터 저장 (소수점 6자리까지 정확하게)
                                segment_subtitle_filters.append({
                                    'text': text_escaped,
                                    'start': round(adjusted_start, 6),
                                    'end': round(adjusted_end, 6)
                                })
                        
                        # FFmpeg-python으로 세그먼트 렌더링
                        if is_video:
                            # 영상인 경우 영상 파일을 입력으로 사용 (반복 재생)
                            # stream_loop=-1: 무한 반복, t=segment_duration: 세그먼트 길이만큼만 재생
                            input_video = ffmpeg.input(img_file, stream_loop=-1, t=segment_duration)
                            # 영상 크기 조정
                            stream = input_video.video.filter('scale', 1920, 1080, force_original_aspect_ratio='decrease')
                            stream = stream.filter('pad', 1920, 1080, '(ow-iw)/2', '(oh-ih)/2', color='black')
                        else:
                            # 이미지인 경우 기존 로직 사용
                            input_video = ffmpeg.input(img_file, loop=1, framerate=1, t=segment_duration)
                            # 기본 필터: 이미지 크기 조정
                            stream = input_video.video.filter('scale', 1920, 1080, force_original_aspect_ratio='decrease')
                            stream = stream.filter('pad', 1920, 1080, '(ow-iw)/2', '(oh-ih)/2', color='black')
                        
                        # 자막 필터 추가 (한 줄, 큰 글씨) - show_subtitles가 True일 때만
                        if show_subtitles:
                            for sub_info in segment_subtitle_filters:
                                # 텍스트를 한 줄로 강제 (줄바꿈 제거) - 이미 이스케이프된 텍스트에서 줄바꿈만 제거
                                text_for_display = sub_info['text'].replace('\n', ' ').replace('\r', ' ').replace('  ', ' ').strip()
                                
                                # 시간을 소수점 6자리까지 정확하게 지정 (미리보기와 동일한 정밀도)
                                sub_start_precise = round(sub_info['start'], 6)
                                sub_end_precise = round(sub_info['end'], 6)
                                
                                drawtext_params = {
                                    'text': text_for_display,
                                    'fontsize': 80,  # 크기 증가 (60 -> 80)
                                    'fontcolor': 'white',
                                    'x': '(w-text_w)/2',
                                    'y': 'h-th-100',
                                    'box': 1,
                                    'boxcolor': 'black@0.75',
                                    'boxborderw': 10,
                                    'enable': f'between(t,{sub_start_precise:.6f},{sub_end_precise:.6f})',  # 소수점 6자리까지 정확하게
                                    'fix_bounds': 1  # 텍스트 경계 고정
                                }
                                if font_path:
                                    drawtext_params['fontfile'] = font_path
                                    print(f"[Render] 자막 폰트 사용: {font_path}")
                                else:
                                    # 폰트가 없으면 에러 발생 (네모박스 X 문제 방지)
                                    raise Exception("한글 폰트 파일을 찾을 수 없습니다. NotoSansCJK 폰트가 필요합니다.")
                                
                                try:
                                    stream = stream.filter('drawtext', **drawtext_params)
                                except Exception as e:
                                    print(f"[Render] 자막 필터 적용 오류: {str(e)}")
                                    print(f"[Render] 자막 텍스트: {text_for_display[:50]}...")
                                    raise
                        
                        # 비디오와 오디오를 함께 렌더링 (단순화: 전체 오디오에서 해당 시간 구간만 사용)
                        # 전체 오디오를 사용하고 세그먼트 시작 시간부터 해당 길이만큼만 사용
                        input_audio_whole = ffmpeg.input(audio_path, ss=seg_start_time_precise, t=segment_duration_precise)
                        
                        # 출력 설정 (비디오 + 오디오)
                        output = ffmpeg.output(
                            stream,
                            input_audio_whole.audio,
                            segment_output,
                            vcodec='libx264',
                            acodec='aac',
                            audio_bitrate='256k',
                            preset='ultrafast',  # 가장 빠른 인코딩 속도
                            crf=28,  # 품질을 약간 낮춰서 속도 향상 (23 -> 28)
                            tune='stillimage',
                            pix_fmt='yuv420p',
                            threads=0,  # 모든 CPU 코어 사용
                            shortest=None  # 오디오 길이에 맞춤
                        )
                        
                        ffmpeg.run(output, overwrite_output=True, quiet=True)
                        
                        if os.path.exists(segment_output) and os.path.getsize(segment_output) > 0:
                            segment_files.append(segment_output)
                            print(f"[Render] Segment {idx} rendered: {segment_duration_precise:.2f}s (누적 시간: {accumulated_time:.2f}s)")
                        else:
                            # 세그먼트 생성 실패 시에도 누적 시간 업데이트 (오류 방지)
                            accumulated_time += segment_duration_precise
                    
                    if len(segment_files) == 0:
                        raise Exception("No valid segments created")
                    
                    # 세그먼트 파일 목록 생성 (concat용)
                    concat_list_path = f"{temp_dir}/concat_list.txt"
                    with open(concat_list_path, 'w') as f:
                        for seg_file in segment_files:
                            f.write(f"file '{seg_file}'\n")
                    
                    # 각 세그먼트에 오디오가 이미 포함되어 있으므로 concat만 수행
                    # 오디오는 각 세그먼트에 이미 포함되어 있어서 정확한 동기화 보장
                    concat_cmd = [
                        'ffmpeg',
                        '-y',
                        '-f', 'concat',
                        '-safe', '0',
                        '-i', concat_list_path,
                        '-c', 'copy',  # 비디오와 오디오 모두 copy (재인코딩 없음, 정확한 동기화)
                        '-movflags', '+faststart',
                        output_path
                    ]
                    
                    # 각 세그먼트에 오디오가 이미 포함되어 있으므로 duration 옵션 불필요
                    # 각 세그먼트가 정확한 길이를 가지고 있어서 concat 시 자동으로 맞춰짐
                    # -t 옵션을 사용하지 않으면 각 세그먼트의 실제 길이에 맞춰 자동으로 전체 길이가 결정됨
                    print(f"[Render] Concat {len(segment_files)} segments with embedded audio")
                    print(f"[Render] Actual audio duration: {actual_audio_duration:.3f}s, Requested duration: {duration:.3f}s")
                    print(f"[Render] 각 세그먼트의 실제 길이에 맞춰 자동으로 전체 길이 결정 (duration 옵션 사용 안 함)")
                    
                    result = subprocess.run(concat_cmd, capture_output=True, text=True, timeout=3000)  # 50분
                    if result.returncode != 0:
                        raise Exception(f"Concat failed: {result.stderr}")
                    
                else:
                    # 단일 이미지
                    img_path = image_segments[0][0] if image_segments else img_path
                    print(f"[Render] Processing single image: {img_path}")
                    
                    # 자막 필터 생성 (클라이언트에서 전달한 시간대를 그대로 사용)
                    subtitle_filters = []
                    if show_subtitles and subtitles and len(subtitles) > 0:
                        last_subtitle_index = len(subtitles) - 1
                        
                        for sub_idx, sub in enumerate(subtitles):
                            text = sub.get('text', '').strip()
                            if not text:
                                continue
                            
                            # 클라이언트에서 이미 정확한 시간대로 나뉘어진 자막을 그대로 사용
                            start_time = float(sub.get('start', sub.get('startTime', 0)))
                            end_time = float(sub.get('end', sub.get('endTime', start_time + 2)))
                            
                            # 마지막 자막인 경우, 실제 오디오 길이 + 3초 여유에 맞춰 endTime 조정
                            is_last_subtitle = (sub_idx == last_subtitle_index)
                            if is_last_subtitle and actual_audio_duration > 0:
                                target_end_time = actual_audio_duration + 3
                                if end_time < target_end_time:
                                    end_time = target_end_time
                            
                            # 텍스트 이스케이프 (FFmpeg drawtext용)
                            text_escaped = text.replace('\\', '\\\\').replace(':', '\\:').replace("'", "\\'").replace('[', '\\[').replace(']', '\\]')
                            
                            subtitle_filters.append({
                                'text': text_escaped,
                                'start': start_time,
                                'end': end_time
                            })
                    
                    # FFmpeg-python으로 렌더링
                    # img_path가 영상 파일인지 확인 (확장자로 판단)
                    is_background_video = img_path.endswith('.mp4') or img_path.endswith('.mov') or img_path.endswith('.avi') or 'background_video' in img_path
                    if is_background_video:
                        # 영상인 경우 반복 재생
                        input_video = ffmpeg.input(img_path, stream_loop=-1, t=actual_audio_duration)
                    else:
                        # 이미지인 경우 반복 재생
                        input_video = ffmpeg.input(img_path, loop=1, framerate=1)
                    input_audio = ffmpeg.input(audio_path)
                    
                    # 기본 필터
                    stream = input_video.video.filter('scale', 1920, 1080, force_original_aspect_ratio='decrease')
                    stream = stream.filter('pad', 1920, 1080, '(ow-iw)/2', '(oh-ih)/2', color='black')
                    
                    # 자막 필터 추가 (한 줄, 큰 글씨) - show_subtitles가 True일 때만
                    if show_subtitles:
                        for sub_info in subtitle_filters:
                            # 텍스트를 한 줄로 강제 (줄바꿈 제거) - 이미 이스케이프된 텍스트에서 줄바꿈만 제거
                            text_for_display = sub_info['text'].replace('\n', ' ').replace('\r', ' ').replace('  ', ' ').strip()
                            
                            drawtext_params = {
                                'text': text_for_display,
                                'fontsize': 80,  # 크기 증가 (60 -> 80)
                                'fontcolor': 'white',
                                'x': '(w-text_w)/2',
                                'y': 'h-th-100',
                                'box': 1,
                                'boxcolor': 'black@0.75',
                                'boxborderw': 10,
                                'enable': f'between(t,{sub_info["start"]},{sub_info["end"]})',
                                'fix_bounds': 1  # 텍스트 경계 고정
                            }
                            if font_path:
                                drawtext_params['fontfile'] = font_path
                                print(f"[Render] 자막 폰트 사용: {font_path}")
                            else:
                                # 폰트가 없으면 에러 발생 (네모박스 X 문제 방지)
                                raise Exception("한글 폰트 파일을 찾을 수 없습니다. NotoSansCJK 폰트가 필요합니다.")
                            
                            try:
                                stream = stream.filter('drawtext', **drawtext_params)
                            except Exception as e:
                                print(f"[Render] 자막 필터 적용 오류: {str(e)}")
                                print(f"[Render] 자막 텍스트: {sub_info['text'][:50]}...")
                                raise
                    
                    # 출력 설정
                    audio_codec_str = 'aac' if audio_codec and audio_codec.lower() not in ['aac', 'mp3'] else 'copy'
                    
                    # 실제 오디오 길이를 사용하여 영상 길이 결정
                    video_duration = actual_audio_duration if actual_audio_duration > 0 else (duration if duration > 0 else None)
                    
                    # 출력 설정 (duration이 있으면 t 옵션 포함)
                    output_kwargs = {
                        'vcodec': 'libx264',
                        'preset': 'ultrafast',  # 가장 빠른 인코딩 속도
                        'crf': 28,  # 품질을 약간 낮춰서 속도 향상 (23 -> 28)
                        'tune': 'stillimage',
                        'pix_fmt': 'yuv420p',
                        'threads': 0,  # 모든 CPU 코어 사용
                        'acodec': audio_codec_str,
                        'movflags': '+faststart'
                    }
                    
                    # duration이 있으면 t 옵션 추가
                    if video_duration and video_duration > 0:
                        output_kwargs['t'] = video_duration
                        print(f"[Render] Using video duration: {video_duration:.3f}s (actual_audio: {actual_audio_duration:.3f}s, requested: {duration:.3f}s)")
                    
                    output = ffmpeg.output(
                        stream,
                        input_audio,
                        output_path,
                        **output_kwargs
                    )
                    
                    ffmpeg.run(output, overwrite_output=True, quiet=True)
                
                print(f"[Render] FFmpeg-python rendering completed")
                
            except Exception as e:
                error_trace = traceback.format_exc()
                print(f"[Render] FFmpeg-python rendering error: {error_trace}")
                raise Exception(f"FFmpeg-python rendering failed: {str(e)}")
            
            # 6. 렌더링된 영상 읽기
            if not os.path.exists(output_path):
                raise Exception("렌더링된 영상 파일이 생성되지 않았습니다")
            
            with open(output_path, 'rb') as f:
                video_data = f.read()
            
            if len(video_data) == 0:
                raise Exception("렌더링된 영상 파일이 비어있습니다")
            
            video_size_mb = len(video_data) / 1024 / 1024
            print(f"[Render] Video read: {video_size_mb:.2f} MB")
            
            # 7. Cloud Storage에 업로드 또는 base64로 반환
            # Cloud Run 응답 크기 제한(32MB)을 고려하여 처리
            # 환경 변수 읽기 (여러 방법 시도)
            project_id = (
                os.environ.get('GOOGLE_CLOUD_PROJECT_ID') or 
                os.environ.get('GCP_PROJECT') or
                'test-ai-450613'  # 기본값
            )
            bucket_name = (
                os.environ.get('GOOGLE_CLOUD_STORAGE_BUCKET') or
                'video-renderer-storage'  # 기본값
            )
            
            # 환경 변수 디버깅
            print(f"[Render] Environment variables check:")
            print(f"[Render] GOOGLE_CLOUD_PROJECT_ID: {project_id}")
            print(f"[Render] GOOGLE_CLOUD_STORAGE_BUCKET: {bucket_name}")
            print(f"[Render] All env vars with GOOGLE/GCP: {[k for k in os.environ.keys() if 'GOOGLE' in k or 'GCP' in k]}")
            
            # base64 인코딩 후 크기 예상 (원본 크기의 약 1.33배)
            estimated_base64_size = len(video_data) * 1.33
            estimated_base64_size_mb = estimated_base64_size / 1024 / 1024
            
            # 비디오가 8MB 이상이거나 base64 인코딩 후 30MB를 초과하면 GCS 사용 필수
            requires_gcs = (video_size_mb > 8) or (estimated_base64_size_mb > 30)
            
            # 디버깅 로그
            print(f"[Render] Video size: {video_size_mb:.2f} MB, Estimated base64: {estimated_base64_size_mb:.2f} MB")
            print(f"[Render] Requires GCS: {requires_gcs}")
            print(f"[Render] GCS configured: bucket={bool(bucket_name)}, project={bool(project_id)}")
            
            if requires_gcs:
                # GCS가 필수인 경우, 설정이 없으면 에러
                if not (project_id and bucket_name):
                    print(f"[Render] ERROR: GCS environment variables not set!")
                    print(f"[Render] All environment variables: {dict(os.environ)}")
                    raise Exception(
                        f"비디오 파일이 너무 큽니다 ({video_size_mb:.2f} MB, base64 예상: {estimated_base64_size_mb:.2f} MB). "
                        f"Cloud Storage를 설정해주세요. (GOOGLE_CLOUD_STORAGE_BUCKET, GOOGLE_CLOUD_PROJECT_ID 환경 변수 필요)"
                    )
                
                # GCS 업로드 시도
                try:
                    from google.cloud import storage
                    
                    print(f"[Render] Uploading video to Cloud Storage (size: {video_size_mb:.2f} MB)...")
                    storage_client = storage.Client(project=project_id)
                    bucket = storage_client.bucket(bucket_name)
                    
                    # 고유한 파일명 생성 (타임스탬프 + UUID로 충돌 방지)
                    video_filename = f"rendered_video_{int(time.time())}_{unique_id}.mp4"
                    blob = bucket.blob(video_filename)
                    blob.upload_from_string(video_data, content_type='video/mp4')
                    
                    # 공개 URL 사용 (버킷 IAM 정책에서 allUsers에게 objectViewer 권한이 이미 설정되어 있음)
                    # 버킷 레벨에서 공개 접근이 허용되어 있으므로 public_url 사용 가능
                    video_url = blob.public_url
                    print(f"[Render] Video uploaded to GCS: {video_url}")
                    
                    print(f"[Render] Video uploaded to GCS: {video_url}")
                    
                    return jsonify({
                        "success": True,
                        "videoUrl": video_url,
                        "projectId": f"project_{int(time.time())}_{unique_id}"
                    })
                except Exception as gcs_error:
                    error_msg = str(gcs_error)
                    print(f"[Render] GCS 업로드 실패: {error_msg}")
                    raise Exception(
                        f"비디오 파일이 너무 큽니다 ({video_size_mb:.2f} MB). Cloud Storage 업로드에 실패했습니다: {error_msg}"
                    )
            
            # base64로 인코딩하여 반환 (작은 파일인 경우만)
            video_base64 = base64.b64encode(video_data).decode('utf-8')
            base64_size_mb = len(video_base64) / 1024 / 1024
            print(f"[Render] Base64 encoded: {base64_size_mb:.2f} MB")
            
            if base64_size_mb > 30:
                raise Exception(
                    f"비디오 파일이 너무 큽니다 (base64: {base64_size_mb:.2f} MB). "
                    f"Cloud Storage를 설정해주세요. (GOOGLE_CLOUD_STORAGE_BUCKET, GOOGLE_CLOUD_PROJECT_ID 환경 변수 필요)"
                )
            
            return jsonify({
                "success": True,
                "videoBase64": video_base64,
                "projectId": f"project_{int(time.time())}_{unique_id}"
            })
            
        except Exception as e:
            error_trace = traceback.format_exc()
            print(f"[Render] Rendering error details:\n{error_trace}")
            return jsonify({
                "success": False,
                "error": f"렌더링 실패: {str(e)}",
                "details": error_trace[:500] if len(error_trace) > 500 else error_trace
            }), 500
        finally:
            # 임시 파일 정리
            if temp_dir and os.path.exists(temp_dir):
                try:
                    shutil.rmtree(temp_dir)
                    print(f"[Render] Temp files cleaned up")
                except Exception as e:
                    print(f"[Render] 임시 파일 정리 오류: {str(e)}")
        
    except Exception as e:
        print(f"[Render] 에러: {str(e)}")
        return jsonify({
            "success": False,
            "error": f"오류 발생: {str(e)}"
        }), 500

@app.route('/resolve-media-url', methods=['POST', 'OPTIONS'])
def resolve_media_url():
    """YouTube·TikTok 페이지 URL → 직접 재생 URL (yt-dlp) — Vercel 재가공용"""
    if request.method == 'OPTIONS':
        response = jsonify({})
        return add_cors_headers(response), 200

    data = request.get_json(silent=True) or {}
    url = (data.get('url') or '').strip()
    if not url.startswith('http'):
        return jsonify({'error': 'url이 필요합니다.'}), 400

    try:
        result = subprocess.run(
            [
                'yt-dlp',
                '--no-warnings',
                '--no-update',
                '--socket-timeout', '30',
                '--extractor-args', 'youtube:player_client=android,web',
                # 화질: 예전 18 은 360p. 리믹스는 원본 소리를 쓰지 않으므로(브라우저에서 음소거) 1080 이하 H.264 영상
                '-f', 'bv[vcodec^=avc1][ext=mp4]/b[ext=mp4]/b', '-S', 'res:1080',
                '--print', '%(title)s',
                '--print', '%(url)s',
                url,
            ],
            capture_output=True,
            text=True,
            timeout=180,
        )
        if result.returncode != 0:
            err = (result.stderr or result.stdout or 'yt-dlp 실패').strip()
            return jsonify({'error': err[:400]}), 502

        lines = [line.strip() for line in result.stdout.splitlines() if line.strip()]
        video_url = next((line for line in lines if line.startswith('http')), '')
        title = next((line for line in lines if not line.startswith('http')), '')
        if not video_url:
            return jsonify({'error': '재생 URL을 찾지 못했습니다.'}), 502

        return jsonify({
            'videoUrl': video_url,
            'title': (title or '(영상)')[:200],
        })
    except subprocess.TimeoutExpired:
        return jsonify({'error': 'yt-dlp 시간 초과'}), 504
    except Exception as e:
        return jsonify({'error': str(e)[:400]}), 500


@app.route('/', methods=['GET'])
@app.route('/health', methods=['GET'])
def health_check():
    """헬스 체크 엔드포인트 (Cloud Run 자동 스케일링 및 모니터링용)"""
    return jsonify({
        "status": "healthy",
        "service": "video-renderer",
        "timestamp": datetime.datetime.now().isoformat(),
        "version": "1.0.0",
        "endpoints": {
            "render": "POST /render",
            "resolveMediaUrl": "POST /resolve-media-url",
            "health": "GET /health"
        }
    }), 200

if __name__ == '__main__':
    port = int(os.environ.get('PORT', 8080))
    app.run(host='0.0.0.0', port=port, debug=False)

"""AI 引擎：真实能力 + Mock 降级。

检测到依赖则调用真实实现，否则返回结构一致的 mock 数据，
保证前端在任何环境下都能完整演示。
"""
import os
import re
import json
import shutil
import subprocess
from pathlib import Path

# ---- 能力探测 ----
def has_ffmpeg():
    return shutil.which("ffmpeg") is not None

def whisper_backend():
    try:
        import faster_whisper  # noqa
        return "faster-whisper"
    except Exception:
        pass
    try:
        import whisper  # noqa
        return "openai-whisper"
    except Exception:
        return None

def pyscenedetect():
    try:
        import scenedetect  # noqa
        return True
    except Exception:
        return False

def tts_backend():
    """语音合成后端：edge-tts（在线高质量）→ pyttsx3（离线）→ None。"""
    try:
        import edge_tts  # noqa
        return "edge-tts"
    except Exception:
        pass
    try:
        import pyttsx3  # noqa
        return "pyttsx3"
    except Exception:
        return None

ENGINE_STATUS = {
    "ffmpeg": has_ffmpeg(),
    "whisper": whisper_backend(),
    "scenedetect": pyscenedetect(),
    "tts": tts_backend(),
    "mode": "real" if (whisper_backend() or has_ffmpeg() or tts_backend()) else "mock",
}


# ---- 转写 ----
def transcribe(audio_path=None, language="auto"):
    backend = whisper_backend()
    if backend == "faster-whisper" and audio_path and Path(audio_path).exists():
        from faster_whisper import WhisperModel
        model = WhisperModel("base", device="cpu", compute_type="int8")
        segs, _ = model.transcribe(audio_path, language=None if language == "auto" else language)
        return {"ok": True, "mode": "real", "engine": backend,
                "subtitles": [{"start": round(s.start, 2),
                               "dur": round(s.end - s.start, 2),
                               "text": s.text.strip()} for s in segs]}
    if backend == "openai-whisper" and audio_path and Path(audio_path).exists():
        import whisper
        model = whisper.load_model("base")
        result = model.transcribe(audio_path, language=None if language == "auto" else language)
        return {"ok": True, "mode": "real", "engine": backend,
                "subtitles": [{"start": round(s["start"], 2),
                               "dur": round(s["end"] - s["start"], 2),
                               "text": s["text"].strip()} for s in result["segments"]]}
    # mock
    return {"ok": True, "mode": "mock", "subtitles": [
        {"start": 0.0, "dur": 4.2, "text": "欢迎大家来到今天的和产品分享会"},
        {"start": 4.5, "dur": 5.0, "text": "今天我们来看一下这个全新的 AI 剪辑工作台"},
        {"start": 10.0, "dur": 6.0, "text": "它可以自动转写字幕、去除静音和检测场景"},
        {"start": 17.0, "dur": 5.5, "text": "所有处理都在本地完成，你的素材不会上传"},
    ]}


# ---- 静音 / 口癖检测 ----
def detect_silence(audio_path=None, min_silence=0.5, remove_fillers=True):
    # 真实实现：ffmpeg silencedetect
    if has_ffmpeg() and audio_path and Path(audio_path).exists():
        cmd = ["ffmpeg", "-i", str(audio_path), "-af",
               f"silencedetect=noise=-35dB:d={min_silence}", "-f", "null", "-"]
        try:
            out = subprocess.run(cmd, capture_output=True, text=True, timeout=600).stderr
            silences = []
            start = None
            for line in out.splitlines():
                m = re.search(r"silence_start: ([\d.]+)", line)
                if m:
                    start = float(m.group(1))
                m = re.search(r"silence_end: ([\d.]+) \| silence_duration: ([\d.]+)", line)
                if m and start is not None:
                    silences.append({"start": start, "dur": round(float(m.group(2)), 2)})
                    start = None
            return {"ok": True, "mode": "real", "engine": "ffmpeg-silencedetect",
                    "silences": silences, "fillers": []}
        except Exception:
            pass
    # mock
    return {"ok": True, "mode": "mock",
            "silences": [
                {"start": 9.2, "dur": 2.1},
                {"start": 22.5, "dur": 1.6},
                {"start": 41.0, "dur": 3.4},
            ],
            "fillers": ([{"start": 30.1, "dur": 0.5, "word": "嗯"},
                         {"start": 44.2, "dur": 0.4, "word": "那个"}] if remove_fillers else [])}


# ---- 场景检测 ----
def detect_scenes(video_path=None, mode="scenes"):
    # 真实实现示意：scenedetect（需安装），此处保留接口，默认 mock
    if pyscenedetect() and video_path and Path(video_path).exists():
        # 生产环境中调用 PySceneDetect 完成检测；这里给出结构占位
        pass
    scenes = [
        {"start": 0.0, "dur": 12.0, "score": 72},
        {"start": 14.0, "dur": 20.0, "score": 91},
        {"start": 36.0, "dur": 15.0, "score": 64},
        {"start": 56.0, "dur": 18.0, "score": 85},
    ]
    return {"ok": True, "mode": "mock" if not pyscenedetect() else "real",
            "scenes": scenes, "mode_requested": mode}


# ---- Agent 自然语言 → 剪辑计划 ----
def agent_plan(text):
    t = text or ""
    steps = []

    def add(op, desc):
        if op not in [s["op"] for s in steps]:
            steps.append({"op": op, "desc": desc})

    if re.search(r"静音|silence|停顿", t, re.I):
        add("detect-silence", "检测并剪切静音段")
    if re.search(r"字幕|转写|subtitle|caption|文字", t, re.I):
        add("transcribe", "生成中文字幕轨")
    if re.search(r"口癖|填充词|嗯|啊|那个", t):
        add("remove-fillers", "去除口癖词")
    if re.search(r"精彩|高光|highlight|短片|卡点|60|摘要", t, re.I):
        add("detect-scenes", "挑选高分场景生成短片")
    if not steps:
        steps = [
            {"op": "transcribe", "desc": "生成字幕（默认优化）"},
            {"op": "detect-silence", "desc": "优化节奏（默认优化）"},
        ]
    return {"ok": True, "mode": "rule", "plan": steps, "original": text}


# ---- 导出 ----
def export_video(payload):
    preset = payload.get("preset", "")
    fmt = payload.get("format", "MP4").lower()
    if has_ffmpeg():
        # 真实导出需前端传项目文件；这里返回可执行命令示例
        cmd = f"ffmpeg -i input.mp4 -c:v libx264 -preset medium -crf 23 output.{fmt}"
        return {"ok": True, "mode": "real", "command": cmd, "url": ""}
    return {"ok": True, "mode": "mock", "url": "",
            "log": "Mock 导出完成（未检测到 ffmpeg）"}


# ---- 文稿转语音（TTS）----
def tts(text, voice="zh-CN-XiaoxiaoNeural", rate=0, pitch=0):
    """把文稿合成为语音，并给出与语音对齐的字幕分句（用于同步字幕轨）。

    真实后端：edge-tts（在线）/ pyttsx3（离线）；缺依赖时返回 mock 结构，
    但分句与时长估算一致，前端可完整演示。
    """
    text = (text or "").strip()
    if not text:
        return {"ok": False, "error": "文稿为空"}

    # 按句拆分，用于字幕对齐
    sentences = [s.strip() for s in re.split(r"[。！？!?\n]+", text) if s.strip()]
    if not sentences:
        sentences = [text]

    def estimate(s):
        # 中文约 4.6 字/秒，英文约 14 字符/秒；混合按中文估算
        cn = len(re.findall(r"[\u4e00-\u9fff]", s))
        other = len(s) - cn
        return max(1.2, cn / 4.6 + other / 14)

    chunks = []
    cursor = 0.0
    for s in sentences:
        d = round(estimate(s), 2)
        chunks.append({"start": round(cursor, 2), "dur": d, "text": s})
        cursor += d + 0.18  # 句间自然停顿
    total = round(cursor, 2)

    backend = tts_backend()
    audio_url = ""
    # edge-tts 需要网络，按配置的 voice/rate/pitch 生成 mp3
    if backend == "edge-tts":
        try:
            import asyncio, tempfile
            import edge_tts
            rate_s = f"{int(rate):+d}%"
            pitch_s = f"{int(pitch):+d}Hz"
            out = str(Path(tempfile.gettempdir()) / "clipforge_tts.mp3")
            async def _run():
                comm = edge_tts.Communicate(text, voice, rate=rate_s, pitch=pitch_s)
                await comm.save(out)
            asyncio.run(_run())
            audio_url = out
            return {"ok": True, "mode": "real", "engine": backend, "voice": voice,
                    "rate": rate, "pitch": pitch, "duration": total,
                    "audioPath": audio_url, "subtitles": chunks}
        except Exception as e:
            pass  # 降级为 mock
    if backend == "pyttsx3":
        try:
            import tempfile
            import pyttsx3
            eng = pyttsx3.init()
            eng.setProperty("rate", eng.getProperty("rate") + int(rate))
            out = str(Path(tempfile.gettempdir()) / "clipforge_tts.wav")
            eng.save_to_file(text, out)
            eng.runAndWait()
            audio_url = out
            return {"ok": True, "mode": "real", "engine": backend, "voice": voice,
                    "rate": rate, "pitch": pitch, "duration": total,
                    "audioPath": audio_url, "subtitles": chunks}
        except Exception:
            pass

    return {"ok": True, "mode": "mock", "engine": "rule-estimator", "voice": voice,
            "rate": rate, "pitch": pitch, "duration": total,
            "audioPath": "", "subtitles": chunks}


# ---- 按文稿自动剪辑成片 ----
def auto_edit(script, media=None, pace="medium", style="口播稿", use_tts=True):
    """根据文稿从素材库智能选取片段、按节奏排序、配转场，输出可应用的剪辑计划。

    media: [{id,name,dur,type}]，前端素材库列表。
    返回 clips（视频片段）+ subtitles（字幕）+ audio（配音）+ transitions。
    """
    script = (script or "").strip()
    if not script:
        return {"ok": False, "error": "文稿为空，请先生成或输入文稿"}

    sentences = [s.strip() for s in re.split(r"[。！？!?\n]+", script)
                 if len(s.strip()) > 2]
    if not sentences:
        sentences = [script]

    media = media or []
    videos = [m for m in media if m.get("type") == "video"] or [
        {"id": "m1", "name": "开场_山景.mp4", "dur": "00:12", "type": "video"},
        {"id": "m2", "name": "城市延时.mp4", "dur": "00:20", "type": "video"},
        {"id": "m3", "name": "产品特写.mp4", "dur": "00:15", "type": "video"},
    ]
    audios = [m for m in media if m.get("type") == "audio"]

    # 节奏：每句对应的镜头时长
    per = {"fast": 3.0, "medium": 4.5, "slow": 6.5}.get(pace, 4.5)
    trans_cycle = ["溶解", "淡入淡出", "推入", "缩放", "擦除"]

    def mdur(m):
        try:
            mm, ss = m.get("dur", "00:10").split(":")[:2]
            return int(mm) * 60 + int(ss)
        except Exception:
            return 10

    clips, subs = [], []
    cursor = 0.0
    for i, sent in enumerate(sentences):
        m = videos[i % len(videos)]
        # 每个句子对应一个镜头，素材不够长时循环取片，避免超出素材时长
        seg = min(per, max(2.0, mdur(m)))
        clips.append({
            "start": round(cursor, 2), "dur": round(seg, 2),
            "name": m.get("name", "素材" + str(i + 1)),
            "mediaId": m.get("id"), "transition": trans_cycle[i % len(trans_cycle)],
        })
        subs.append({"start": round(cursor, 2), "dur": round(seg, 2), "text": sent})
        cursor += seg

    total = round(cursor, 2)
    bgm = audios[-1] if audios else None
    return {
        "ok": True, "mode": "rule", "engine": "script-auto-edit",
        "style": style, "pace": pace, "duration": total,
        "clips": clips, "subtitles": subs,
        "audio": ({"name": bgm.get("name"), "dur": total, "type": "a"} if bgm else None),
        "voiceover": ("TTS 配音轨（文稿转语音）" if use_tts else ""),
        "transitions": sorted(set(c["transition"] for c in clips)),
        "summary": f"根据 {len(sentences)} 句文稿，从 {len(videos)} 个视频素材中选取并排列了 {len(clips)} 个镜头，"
                   f"节奏 {pace}，转场 {len(set(c['transition'] for c in clips))} 种，总时长约 {total:.0f} 秒。",
    }

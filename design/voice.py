"""日文女聲。用 Irodori-TTS v5 演出來（MIT 授權），輸出 src/voice.js。

用法（在 Irodori-TTS 的環境裡跑）：
  python design/voice.py 引擎資料夾 錄音資料夾 [只重錄哪幾種…]
引擎資料夾要有 repo/（github.com/Aratako/Irodori-TTS）和 model.safetensors（Aratako/Irodori-TTS-v5-Small）。
聲音是用文字描述設計出來的成年女性，不是模仿任何人；design/voice-ref.flac 是她的定裝錄音，每句都照著她的聲音演。
每句錄 TAKES 次，用辨識程式和自然度評分挑最好的一次。
"""
import base64
import difflib
import io
import json
import re
import subprocess
import sys
from pathlib import Path

import numpy as np
import soundfile as sf

ROOT = Path(__file__).resolve().parent.parent
TAKES = 3
STYLE = "親しい相手をからかうような、自然で生き生きとした話し方。言葉の間を空けず、なめらかに続ける。"
P, T, M, D, Q = "[cheerful and playful]", "[playful and teasing]", "[pouting]", "[menacingly calm]", "[coy and teasing]"

# 什麼時候說什麼。同一種情況有幾句就隨機挑。D 是病嬌的那一下：笑著笑著突然冷下來
LINES = {
    "start": [P + "やっと来てくれた！" + D + "ずっと待ってたんだよ。", P + "いらっしゃい！[soft giggle]" + D + "もう帰れないよ。", P + "ねえねえ、今夜もいっぱい飲もうね！"],
    "deal": [T + "どこに行ったかわかるかな？", T + "ちゃんと見ててね、[low, hushed tone]わたしのことも。", T + "目を離しちゃだめだよ？"],
    "pick": [P + "ねえねえどれにするの？", T + "早く早く、どれか選んで！", Q + "わたしのおすすめ、聞かないの？"],
    "idle": [M + "ねえ、" + D + "どうして無視するの？", T + "ねえ聞いてる？" + D + "ずっと見てるよ。", M + "わたしのこと忘れてないよね？"],
    "reroll": [M + "もう、わがままなんだから。[soft giggle]", P + "はーい、新しいのどうぞ！"],
    "trick": ["[mischievous]いいこと思いついちゃった！[mischievous giggle]", T + "いたずらの時間だよ！", D + "逃がさないよ、絶対に。"],
    "look": ["[mischievous]こっそり見ちゃおう！", T + "隠しても無駄だよ、" + D + "全部知ってるから。"],
    "liver": [M + "天使なんて呼ばないで、わたしがいるのに。", D + "へえ、天使に頼るんだ。"],
    "both": ["[excited and playful]え、二杯も飲むの？すごーい！", P + "もっと飲んで、もっともっと！"],
    "ice": [M + "もう、冷たくしないでよ。", T + "ひんやりして気持ちいいでしょ？"],
    "spill": [T + "あーあ、こぼしちゃった！", M + "せっかく入れてあげたのに、" + D + "ひどいね。"],
    "flip": [T + "おもてとうら、どっちが好き？", T + "当たるまでやめちゃだめだよ？"],
    "wash": [P + "いらないカードは、ぽいっ！", Q + "全部忘れちゃおう？[low, hushed tone]わたしのことは覚えててね。"],
    "dbl": [P + "もっともっと濃くしちゃうね！", P + "愛情たっぷり入れたよ！" + D + "残さないでね。"],
    "bell": [Q + "わたしの目を見て、" + D + "ほら、もう動けない。", "[hushed, teasing]だんだん飲みたくなーる。"],
    "kiss": [P + "はい、これはあなたの分！", Q + "わたしのお酒、飲んでくれるよね？" + D + "飲むよね。"],
    "clink": ["[cheerful and energetic]かんぱーい！", "[cheerful and energetic]乾杯だよ！"],
    "low": [M + "えー、もう終わり？", T + "まだ足りないよ、" + D + "もっと。"],
    "mid": ["[excited and playful]かっこいい！もっと見せて？", T + "ねえねえ、おいしい？", "[cheerful and affectionate]えらいえらい！"],
    "high": [T + "顔真っ赤だよ？[soft giggle]かわいい。", T + "ふらふらだね、" + D + "もう逃げられないね。", "[excited and playful]すごーい、いっぱい飲んだね！"],
    "water": [D + "ふうん、お水なんて飲むんだ。", M + "お水で逃げるの、ずるいなあ。"],
    "zero": [M + "もう、逃げられちゃった！", M + "もう、ずるいんだから！"],
    "ask": [M + "え、帰るの？" + D + "わたしを置いて？", M + "やだやだ、行かないで！"],
    "win": ["[excited and playful]あなたの勝ち！[coy and affectionate]ますます好きになっちゃった。", "[excited and playful]つよーい！ねえ、もう一回遊ぼう？"],
    "lose": [P + "あなたの負け！[soft giggle]" + D + "これでずっと一緒だね。", "[cheerful and affectionate]おやすみ、[low, hushed tone]夢の中で待ってるね。"],
}
spoken = lambda t: re.sub(r"\[[^]]*\]|<[^>]*>", "", t)


def record(engine, out, only):
    """每句錄幾次，存成 錄音資料夾/種類第幾句-第幾次.wav；已經有的不重錄"""
    todo = [(k, i, n) for k, ls in LINES.items() for i in range(len(ls)) for n in range(TAKES)
            if (not only or k in only or f"{k}{i}" in only) and not (out / f"{k}{i}-{n}.wav").exists()]
    if not todo:
        return
    sys.path.insert(0, str(engine / "repo"))
    import irodori_tts.devices as dv
    old = dv._precision_requirement  # 官方只把 bf16 開給顯示卡，處理器有 bf16 指令也能用，省一半記憶體
    dv._precision_requirement = lambda m, d: None if m == "bf16" and d.type == "cpu" else old(m, d)
    from irodori_tts.inference_runtime import InferenceRuntime, RuntimeKey, SamplingRequest
    rt = InferenceRuntime.from_key(RuntimeKey(checkpoint=str(engine / "model.safetensors"), model_device="cpu", model_precision="bf16"))
    for k, i, n in todo:
        r = rt.synthesize(SamplingRequest(text=LINES[k][i], ref_wav=str(ROOT / "design" / "voice-ref.flac"), style_caption=STYLE,
                                          cfg_scale_speaker=4, seed=101 + 37 * n + i, t_schedule_mode="nonuniform", duration_scale=.95))
        sf.write(out / f"{k}{i}-{n}.wav", r.audio.detach().float().squeeze().numpy(), r.sample_rate)
        print(k, i, n, flush=True)


def trim(z, sr, db=.012):
    e = np.convolve(np.abs(z), np.ones(int(sr * .01)) / int(sr * .01), "same")
    a = np.flatnonzero(e > db * e.max())
    z = z[max(0, a[0] - int(sr * .04)):a[-1] + int(sr * .08)].copy()
    f = int(sr * .03)
    z[-f:] *= np.linspace(1, 0, f)
    return z


def level(z):
    """每句一樣大聲"""
    z = z / np.sqrt((z[np.abs(z) > .05 * np.abs(z).max()] ** 2).mean()) * .13
    return z * min(1, .95 / np.abs(z).max())


def mp3(z, sr, kbps=64):
    b = io.BytesIO()
    sf.write(b, z, sr, format="WAV", subtype="PCM_16")
    return subprocess.run(["ffmpeg", "-loglevel", "error", "-i", "-", "-ac", "1", "-ar", "32000", "-c:a", "libmp3lame", "-b:a", f"{kbps}k",
                           "-write_xing", "0", "-id3v2_version", "0", "-f", "mp3", "-"], input=b.getvalue(), capture_output=True, check=True).stdout


def choose(engine, out):
    """挑每句最好的一次：字要對、自然、中間不要斷太久"""
    sys.path.insert(0, str(engine))
    from judge import gaps, hear, mos
    kana = lambda t: re.sub(r"[、。！？!?,.\s…「」ー〜~]", "", t)
    memo = out / "score.json"
    old = json.loads(memo.read_text()) if memo.exists() else {}
    best = {}
    for k, ls in LINES.items():
        for i, t in enumerate(ls):
            for n in range(TAKES):
                f = out / f"{k}{i}-{n}.wav"
                key = f"{f.name}:{f.stat().st_mtime_ns}"
                if key not in old:
                    a, sr = sf.read(f)
                    z = trim(a, sr)
                    h, p = hear(z, sr)
                    old[key] = [h, p, mos(z, sr), max(gaps(z, sr) or [0]), len(z) / sr]
                h, p, m, g, d = old[key]
                same = difflib.SequenceMatcher(None, kana(spoken(t)), kana(h)).ratio()
                s = same * 2 + p * .8 + m * .35 - max(0, g - .4) * 1.5
                if f"{k}{i}" not in best or s > best[f"{k}{i}"][0]:
                    best[f"{k}{i}"] = (s, n, h, m, g, d)
    memo.write_text(json.dumps(old, ensure_ascii=False))
    return best


def main():
    engine, out = Path(sys.argv[1]).resolve(), Path(sys.argv[2]).resolve()
    out.mkdir(parents=True, exist_ok=True)
    record(engine, out, sys.argv[3:])
    best, js, size = choose(engine, out), {}, 0
    for k, ls in LINES.items():
        js[k] = []
        for i, t in enumerate(ls):
            s, n, h, m, g, d = best[f"{k}{i}"]
            a, sr = sf.read(out / f"{k}{i}-{n}.wav")
            b = mp3(level(trim(a, sr)), sr)
            size += len(b)
            js[k].append(base64.b64encode(b).decode())
            print(f"{k}{i} 第{n + 1}次 分{s:.2f} 自然{m:.1f} 停{g:.2f} {d:.1f}秒 {spoken(t)} → {h}")
    (ROOT / "src" / "voice.js").write_text("/* 由 design/voice.py 產生，不要直接改。日文女聲：Irodori-TTS */\nconst VOICE=" + json.dumps(js, separators=(",", ":")) + ";\n")
    print(sum(map(len, LINES.values())), "句，", size // 1024, "KB")


if __name__ == "__main__":
    main()

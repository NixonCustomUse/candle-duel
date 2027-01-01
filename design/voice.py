"""日文女聲。用 Qwen3-TTS 1.7B Base 錄（Apache-2.0 授權），輸出 src/voice.js。

用法：
  python design/voice.py record 工作資料夾 [只重錄哪幾種…]   # 錄音，已經有的不重錄
  python design/voice.py choose 工作資料夾                   # 挑每句最好的一次，寫 src/voice.js
工作資料夾要有 base/（huggingface 的 Qwen/Qwen3-TTS-12Hz-1.7B-Base）、utmos_cpu.jit（自然度評分）、
vv/（VOICEVOX Nemo 的引擎，只拿來當標準語重音的尺，不會出現在遊戲裡）。

聲音是用文字描述設計出來的成年女性，不是模仿任何人：
  design/voice-ref.flac  她的音色
  design/voice-play.flac 俏皮的演法
  design/voice-mad.flac  發瘋的演法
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
ACTS = {  # 兩段演法各自唸的字
    "♪": ("voice-play.flac", "ねえねえ、わたしのこと、気になってるでしょ？知ってるよ。だって、ぜんぶ見てたもん！ほら、早くこっちに来て？"),
    "†": ("voice-mad.flac", "逃げるの？あははっ！いいよ、逃げてみて？どこに行っても、ぜったい見つけちゃうから！ねえ、楽しいね？"),
}
TAKES = 2

# 什麼時候說什麼。同一種情況有幾句就隨機挑。♪ 俏皮，† 發瘋
LINES = {
    "start": ["♪やっと来た！もう、待ちくたびれちゃった！", "†いらっしゃい！あははっ、もう帰さないからね？", "♪今夜も、わたしとだけ飲もうね？約束だよ！"],
    "deal": ["♪さあさあ、どこに行ったでしょう？", "♪ちゃんと見ててよ？わたしのことも！", "†目を離したら、怒っちゃうよ？"],
    "pick": ["♪ねえねえ、どれにするの？", "♪早く早く！もう待てないよ！", "†どれを選んでも、わたしのものだけどね？"],
    "idle": ["♪ねえってば！聞いてるの？", "†無視するの？へえ、いい度胸だね。", "†ずっと見てるよ？まばたきもしないで。"],
    "reroll": ["♪もう、わがままなんだから！", "†いいよ、いいよ！何杯でも入れてあげる！"],
    "trick": ["♪ふふっ、いいこと思いついちゃった！", "♪いたずらの時間だよ！", "†どこに行くの？ぜったい逃がさないよ？"],
    "look": ["♪ふふっ、こっそり見ちゃおうかな！", "†あははっ、隠しても無駄だよ？ぜんぶ知ってるもん！"],
    "liver": ["♪天使なんかより、わたしのほうがいいでしょ？", "†へえ、天使に頼るんだ。やきもち焼いちゃうなあ。"],
    "both": ["♪え、二杯も飲んでくれるの？だいすき！", "†もっともっと！わたしのために飲んで？"],
    "ice": ["♪冷たい！でも、気持ちいいでしょ？", "†つめたくしても、無駄だよ？もっと好きになるだけ！"],
    "spill": ["♪あーあ、こぼれちゃったね！", "†わたしのお酒、捨てたの？ふうん、覚えておくね。"],
    "flip": ["♪表と裏、どっちが好き？", "†当たるまで、ぜったいやめさせないよ？"],
    "wash": ["♪いらないカードは、捨てちゃえ！", "†ぜんぶ忘れちゃえ！あははっ、わたしのこと以外はね？"],
    "dbl": ["♪もっと濃くしちゃおうかな！", "†愛情、倍にしておいたよ？残したら泣いちゃうから！"],
    "bell": ["†わたしの目を見て？ほら、もう動けないね？", "♪だんだん、飲みたくなってきたでしょ？"],
    "kiss": ["♪はい、これはあなたの分だよ！", "†わたしのお酒、飲んでくれるよね？ねえ、飲むよね？"],
    "clink": ["♪乾杯しよう！", "♪ふたりに、乾杯！"],
    "low": ["♪え、もう終わりなの？", "†ぜんぜん足りないよ？もっと飲もう？"],
    "mid": ["♪いい飲みっぷりだね！もっと見せて？", "♪ねえねえ、おいしかった？", "♪えらい、えらい！さすがだね！"],
    "high": ["♪顔、真っ赤だよ？かわいい！", "†ふらふらだね？あははっ、もう逃げられないよ？", "♪すごい！こんなに飲んじゃったの？"],
    "water": ["†ふうん、お水に逃げるんだ？", "♪お水なんて、ずるいよ！"],
    "zero": ["♪もう、逃げられちゃった！", "†ずるいなあ。次は、逃がさないからね？"],
    "ask": ["†帰るの？わたしを置いて？本当に？", "♪やだやだ、行かないで！"],
    "win": ["♪あなたの勝ち！ふふっ、もっと好きになっちゃった！", "†強いね！ねえねえ、もう一回だけ遊ぼう？"],
    "lose": ["†あなたの負け！あははっ、これでずっと一緒だね？", "†おやすみ！夢の中まで、会いに行くからね？"],
}


def record(work, only):
    """每句錄幾次，存成 takes/種類第幾句-第幾次.wav；順便記下聲音像不像定裝錄音"""
    import librosa
    import torch
    from qwen_tts import Qwen3TTSModel
    out = work / "takes"
    out.mkdir(exist_ok=True)
    memo = out / "same.json"
    same = json.loads(memo.read_text()) if memo.exists() else {}
    torch.set_num_threads(2)
    m = Qwen3TTSModel.from_pretrained(str(work / "base"), device_map="cpu", dtype=torch.bfloat16)
    wav = lambda n: (librosa.load(ROOT / "design" / n, sr=24000)[0], 24000)
    emb = lambda a: m.model.extract_speaker_embedding(audio=a.astype(np.float32), sr=24000).float().flatten()
    who = emb(wav("voice-ref.flac")[0])
    who7 = m.create_voice_clone_prompt(ref_audio=wav("voice-ref.flac"), x_vector_only_mode=True)[0].ref_spk_embedding
    acts = {}
    for c, (f, t) in ACTS.items():  # 演法用一段，音色用另一段
        acts[c] = m.create_voice_clone_prompt(ref_audio=wav(f), ref_text=t)[0]
        acts[c].ref_spk_embedding = who7
    for n in range(TAKES + 3):  # 一輪一輪錄，先讓每句都有；點名重錄的多錄三次
        for k, ls in LINES.items():
            for i, t in enumerate(ls):
                f = out / f"{k}{i}-{n}.wav"
                if f.exists() or (only and k not in only and f"{k}{i}" not in only) or (not only and n >= TAKES):
                    continue
                torch.manual_seed(11 + 101 * n + i)
                w, sr = m.generate_voice_clone(text=t[1:], language="Japanese", voice_clone_prompt=[acts[t[0]]], max_new_tokens=90,
                                               temperature=.8, top_p=.92, subtalker_temperature=.85)
                sf.write(f, w[0], sr)
                same[f.name] = float(torch.cosine_similarity(emb(w[0]), who, 0))
                memo.write_text(json.dumps(same))
                print(f.name, round(len(w[0]) / sr, 1), round(same[f.name], 3), flush=True)


def trim(z, sr, db=.012):
    e = np.convolve(np.abs(z), np.ones(int(sr * .01)) / int(sr * .01), "same")
    a = np.flatnonzero(e > db * e.max())
    z = z[max(0, a[0] - int(sr * .04)):a[-1] + int(sr * .08)].copy()
    f = int(sr * .03)
    z[-f:] *= np.linspace(1, 0, f)
    return z


def tighten(z, sr, keep=.25):
    """句子和句子中間的空白最多留 keep 秒，聽起來才是一口氣說完"""
    h = sr // 100
    e = np.sqrt(np.convolve(z ** 2, np.ones(h * 3) / (h * 3), "same")[::h])
    quiet, out, i = e < e.max() * .02, [], 0
    while i < len(e):
        j = i
        while j < len(e) and quiet[j] == quiet[i]:
            j += 1
        x = z[i * h:j * h].copy()
        if quiet[i] and i and j < len(e) and j - i > keep * 100:
            n, w = int(keep * 50) * h, np.linspace(0, 1, h)
            a, b = x[:n].copy(), x[-n:].copy()
            a[-h:] *= 1 - w
            b[:h] *= w
            x = np.r_[a, b]
        out.append(x)
        i = j
    return np.concatenate(out)


def level(z):
    """每句一樣大聲"""
    z = z / np.sqrt((z[np.abs(z) > .05 * np.abs(z).max()] ** 2).mean()) * .13
    return z * min(1, .95 / np.abs(z).max())


def mp3(z, sr, kbps=64):
    b = io.BytesIO()
    sf.write(b, z, sr, format="WAV", subtype="PCM_16")
    return subprocess.run(["ffmpeg", "-loglevel", "error", "-i", "-", "-ac", "1", "-ar", "32000", "-c:a", "libmp3lame", "-b:a", f"{kbps}k",
                           "-write_xing", "0", "-id3v2_version", "0", "-f", "mp3", "-"], input=b.getvalue(), capture_output=True, check=True).stdout


def choose(work):
    """挑每句最好的一次：字要對、語調要順、自然、是同一個人"""
    from voice_judge import Judge
    J = Judge(work)
    out, memo = work / "takes", work / "takes" / "score.json"
    old = json.loads(memo.read_text()) if memo.exists() else {}
    same = json.loads((out / "same.json").read_text())
    kana = lambda t: J.read(re.sub(r"[あうえふはへ]?[はふへ]{2,}っ?|[アウエフハヘ]?[ハフヘ]{2,}ッ?|ふふっ|フフッ", "、", t))  # 笑聲不算字，其他比讀音
    best = {}
    for k, ls in LINES.items():
        for i, t in enumerate(ls):
            for f in sorted(out.glob(f"{k}{i}-*.wav")):
                key = f"{f.name}:{f.stat().st_mtime_ns}:{t}"
                if key not in old:
                    a, sr = sf.read(f)
                    z = tighten(trim(a, sr), sr)
                    old[key] = [*J.hear(z, sr), J.mos(z, sr), J.tune(z, sr, t[1:]), len(z) / sr, J.span]
                    memo.write_text(json.dumps(old, ensure_ascii=False))
                h, p, m, u, d, w = old[key]
                r = difflib.SequenceMatcher(None, kana(t[1:]), kana(h)).ratio()
                s = r * 2 + p * .6 + m * .4 + u * 1.6 + (same[f.name] - .98) * 20 + min(w, 16) * .03  # 起伏大的比較有戲
                if f"{k}{i}" not in best or s > best[f"{k}{i}"][0]:
                    best[f"{k}{i}"] = (s, f, h, m, u, d, same[f.name])
    return best


def main():
    work = Path(sys.argv[2]).resolve()
    if sys.argv[1] == "record":
        return record(work, sys.argv[3:])
    best, js, size = choose(work), {}, 0
    for k, ls in LINES.items():
        js[k] = []
        for i, t in enumerate(ls):
            s, f, h, m, u, d, w = best[f"{k}{i}"]
            a, sr = sf.read(f)
            b = mp3(level(tighten(trim(a, sr), sr)), sr)
            size += len(b)
            js[k].append(base64.b64encode(b).decode())
            print(f"{f.stem} 分{s:.2f} 語調{u:.2f} 自然{m:.1f} 同一人{w:.3f} {d:.1f}秒 {t} → {h}")
    (ROOT / "src" / "voice.js").write_text("/* 由 design/voice.py 產生，不要直接改。日文女聲：Qwen3-TTS */\nconst VOICE=" + json.dumps(js, separators=(",", ":")) + ";\n")
    b = list(best.values())
    print(len(b), "句", size // 1024, "KB，平均 語調 %.2f 自然 %.2f" % (np.mean([x[4] for x in b]), np.mean([x[3] for x in b])))


if __name__ == "__main__":
    main()

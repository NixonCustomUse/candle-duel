"""日文女聲。用 VOICEVOX Nemo 唸，再加工成慵懶、帶氣音的聲線，輸出 src/voice.js。

用法：python3 design/voice.py 引擎資料夾 [試聽資料夾]
引擎資料夾要有：voicevox_core 0.16.4（pip 裝好）、onnxruntime、open_jtalk 字典、n0.vvm（voicevox_vvm 0.16.4）
使用條件：要標「VOICEVOX Nemo」（怎麼玩、README 都有寫）。https://voicevox.hiroshiba.jp/nemo/term/
"""
import base64
import io
import json
import subprocess
import sys
from pathlib import Path

import numpy as np
import pyworld as pw
import soundfile as sf
from scipy.signal import fftconvolve, lfilter

ROOT = Path(__file__).resolve().parent.parent
STYLE = 10003  # 女聲 4：最低、起伏最大

# 什麼時候說什麼。同一種情況有幾句就隨機挑。~ 尾音拉長
LINES = {
    "start": ["いらっしゃい。今夜は、逃がさないわよ？", "ふふっ、待ってたわ。", "さあ、今夜も酔いましょう？"],
    "deal": ["よーく、見ててね。", "目を離しちゃ、だめよ？", "どれが、いいかしら。"],
    "pick": ["好きなの、選んで？", "ねえ、どれにする？", "迷ってるの？ かわいい。"],
    "idle": ["ねえ、まだ？", "焦らさないで？", "もう、待ちくたびれちゃう。"],
    "reroll": ["まいどあり。特別よ？", "わがままねえ。"],
    "trick": ["いたずら、しちゃおうかしら。", "今夜は、特別ルールよ。", "逃がさないわ。"],
    "look": ["ちょっとだけ、見せてあげる。", "ふふっ、のぞき見？"],
    "liver": ["天使に、助けてもらうの？", "悪魔より、天使がいいの？"],
    "both": ["二杯も？ 欲張りさん。", "いいわ、もっと飲んで？"],
    "ice": ["冷やして、あげる。", "あら、熱くなっちゃった？"],
    "spill": ["あら、こぼしちゃった。", "もったいない、もったいない。"],
    "flip": ["どっちだと、思う？", "運命は、どっちかしら。"],
    "wash": ["カード、替えちゃうの？", "全部、忘れましょう？"],
    "dbl": ["もっと、濃くしてあげる。", "おかわり、どうぞ？"],
    "bell": ["私の目を、見て？", "あなたはだんだん、飲みたくなる。"],
    "kiss": ["代わりに、飲んで？", "あなたが、飲んでね？"],
    "clink": ["かんぱい！", "乾杯、しましょう？"],
    "low": ["あら、それだけ？", "まだまだ、これからよ。"],
    "mid": ["いい飲みっぷりね。", "おいしい？", "もう一杯、いく？"],
    "high": ["ふふっ、顔が赤いわよ？", "もう、ふらふらね。", "そのまま、溺れちゃえ。"],
    "water": ["お水？ 逃げるのね。", "酔いを、覚ますつもり？"],
    "zero": ["逃げられちゃった。", "ずるい人。"],
    "ask": ["もう、帰っちゃうの？", "まだ、だめ。"],
    "win": ["強いのね。惚れちゃいそう。", "あなたの勝ち。ご褒美、あげる。"],
    "lose": ["あなたの負け。ふふっ、かわいい。", "おやすみなさい。いい夢を。"],
}


class Voice:
    def __init__(self, d, models=("n0.vvm",)):
        from voicevox_core.blocking import Onnxruntime, OpenJtalk, Synthesizer, VoiceModelFile
        d = Path(d)
        ort = Onnxruntime.load_once(filename=str(next(d.rglob("libvoicevox_onnxruntime.so.*"))))
        self.s = Synthesizer(ort, OpenJtalk(str(next(d.rglob("open_jtalk_dic_utf_8-1.11")))))
        for m in models:
            with VoiceModelFile.open(str(d / m)) as f:
                self.s.load_voice_model(f)

    def raw(self, text, style=STYLE, speed=.9, pitch=-.03, inton=1.3, tail=1.55):
        q = self.s.create_audio_query(text, style)
        q.speed_scale, q.pitch_scale, q.intonation_scale = speed, pitch, inton
        q.pre_phoneme_length, q.post_phoneme_length = .04, .1
        for p in q.accent_phrases:
            m = p.pause_mora
            if isinstance(m, dict):  # 吊胃口的停頓
                m["vowel_length"] = min(.42, max(.2, m["vowel_length"] * 1.15))
            elif m:
                m.vowel_length = min(.42, max(.2, m.vowel_length * 1.15))
        ms = q.accent_phrases[-1].moras
        ms[-1].vowel_length *= tail  # 尾音拉長
        if len(ms) > 1:
            ms[-2].vowel_length *= 1.12
        x, sr = sf.read(io.BytesIO(self.s.synthesis(q, style)))
        return x.astype(float), sr


def charm(x, sr, breath=.5, whisper=.34, deep=.97, wet=.16, seed=7):
    """氣音、耳語、低一點的共鳴、一點迴響"""
    rng = np.random.default_rng(seed)
    f, t = pw.harvest(x, sr, f0_floor=70, f0_ceil=500)
    f = pw.stonemask(x, f, t, sr)
    sp, ap = pw.cheaptrick(x, f, t, sr), pw.d4c(x, f, t, sr)
    n = sp.shape[1]
    hz = np.linspace(0, sr / 2, n)
    # 共鳴往下移一點，比較成熟
    src = np.minimum(np.arange(n) / deep, n - 1)
    lo = src.astype(int)
    hi = np.minimum(lo + 1, n - 1)
    sp = np.ascontiguousarray(np.exp((1 - (src - lo)) * np.log(sp[:, lo] + 1e-16) + (src - lo) * np.log(sp[:, hi] + 1e-16)))
    # 高頻混進氣息，越高越多
    lift = breath * np.clip((hz - 900) / 5000, 0, 1) ** .7
    ap2 = np.ascontiguousarray(np.clip(ap + (1 - ap) * lift, 1e-3, 1))
    # 尾音輕輕上揚再落下，加慢慢的抖音
    v = np.flatnonzero(f > 0)
    g = f.copy()
    if len(v):
        e = v[-1]
        w = min(int(.28 / .005), len(v))
        k = np.arange(e - w + 1, e + 1)
        u = np.linspace(0, 1, w)
        g[k] *= 2 ** ((1.1 * np.sin(np.pi * u ** 1.3) + .25 * np.sin(2 * np.pi * 5.2 * u * w * .005) * u) / 12) * (f[k] > 0)
    y = pw.synthesize(g, sp, ap2, sr)
    # 同一句再用純氣音疊一層，像貼在耳邊
    air = pw.synthesize(np.zeros_like(f), sp, np.ones_like(ap), sr)
    m = min(len(y), len(air), len(x))
    y, air = y[:m], air[:m]
    air = lfilter([1, -.86], [1], air)  # 去掉低頻的轟轟聲
    air *= np.sqrt((y ** 2).mean() / ((air ** 2).mean() + 1e-12))
    z = y + whisper * air
    # 石頭酒窖的短迴響
    L = int(sr * .9)
    ir = rng.standard_normal(L) * np.exp(-np.arange(L) / sr * 7.5)
    ir = lfilter([.35], [1, -.65], ir)
    ir[:int(sr * .018)] = 0
    ir /= np.sqrt((ir ** 2).sum())
    z = np.concatenate([z, np.zeros(int(sr * .45))])
    z = z + wet * fftconvolve(z, ir)[:len(z)]
    z[-int(sr * .2):] *= np.linspace(1, 0, int(sr * .2))
    # 頭尾的空白剪掉
    a = np.flatnonzero(np.abs(z) > .012 * np.abs(z).max())
    z = z[max(0, a[0] - int(sr * .02)):a[-1] + 1]
    return z / np.sqrt((z[np.abs(z) > .05 * np.abs(z).max()] ** 2).mean()) * .16


def mp3(z, sr, kbps=40):
    b = io.BytesIO()
    sf.write(b, np.tanh(z * 1.05), sr, format="WAV", subtype="PCM_16")
    return subprocess.run(["ffmpeg", "-loglevel", "error", "-i", "-", "-ac", "1", "-ar", "24000", "-c:a", "libmp3lame", "-b:a", f"{kbps}k",
                           "-write_xing", "0", "-id3v2_version", "0", "-f", "mp3", "-"], input=b.getvalue(), capture_output=True, check=True).stdout


def main():
    v, out, size = Voice(sys.argv[1]), {}, 0
    demo = Path(sys.argv[2]) if len(sys.argv) > 2 else None
    for k, ls in LINES.items():
        out[k] = []
        for i, t in enumerate(ls):
            b = mp3(charm(*v.raw(t), seed=i + 1), 24000)
            size += len(b)
            out[k].append(base64.b64encode(b).decode())
            if demo:
                demo.mkdir(parents=True, exist_ok=True)
                (demo / f"{k}{i}.mp3").write_bytes(b)
    (ROOT / "src" / "voice.js").write_text("/* 由 design/voice.py 產生，不要直接改。語音：VOICEVOX Nemo */\nconst VOICE=" + json.dumps(out, separators=(",", ":")) + ";\n")
    print(sum(map(len, LINES.values())), "句，", size // 1024, "KB")


if __name__ == "__main__":
    main()

"""日文女聲。用 VOICEVOX Nemo 唸，再加工成俏皮、會突然變暗的病嬌聲線，輸出 src/voice.js。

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
STYLE = 10005  # 女聲 1：甜和暗的反差最大

# 什麼時候說什麼。同一種情況有幾句就隨機挑。
# 病嬌的反差：「|」前面甜，後面突然變低、變慢、沒有起伏
LINES = {
    "start": ["来てくれたんだ！|ずっと、待ってたんだよ。", "いらっしゃい！|もう、帰れないよ。", "えへへ、今夜もいっぱい、飲もうね！"],
    "deal": ["どこに行ったか、わかるかな？", "ちゃんと見ててね？|わたしのことも。", "ぐるぐる、ぐるぐる！"],
    "pick": ["ねえねえ、どれにするの？", "早く、選んで選んで！", "わたしのおすすめ、聞かないの？"],
    "idle": ["ねえ。|どうして、無視するの。", "ねえ、聞いてる？|ずっと、見てるよ。", "わたしのこと、忘れてないよね？"],
    "reroll": ["わがままだなあ。|でも、好き。", "はーい、お取り替え！"],
    "trick": ["いいこと、思いついちゃった！", "いたずらの、時間だよ！", "逃がさないよ？|絶対に。"],
    "look": ["こっそり、見ちゃおう！", "隠しても無駄だよ？|全部、知ってるから。"],
    "liver": ["天使なんて、呼ばないで？|わたしが、いるのに。", "へえ、天使に頼るんだ。"],
    "both": ["えっ、二杯も飲むの？", "もっと飲んで、もっともっと！"],
    "ice": ["冷たくしないでよ！", "頭、冷やしちゃう？"],
    "spill": ["あーあ、こぼしちゃった！", "せっかく、いれてあげたのに。|ひどいね。"],
    "flip": ["表と裏、どっちが好き？", "当たるまで、やめちゃだめだよ？"],
    "wash": ["いらないカードは、ぽいっ！", "全部、忘れちゃおう？|わたしのことは、覚えててね。"],
    "dbl": ["もっともっと、濃くしちゃうね！", "愛情、たっぷり入れたよ？|残さないでね。"],
    "bell": ["わたしの目を見て？|ほら、もう動けない。", "だんだん、飲みたくなるよ？"],
    "kiss": ["はい、これはあなたの分！", "わたしのお酒、飲んでくれるよね？|飲むよね。"],
    "clink": ["かんぱーい！", "乾杯だよ！"],
    "low": ["えっ、それだけ？", "まだ足りないよ？|もっと。"],
    "mid": ["かっこいい！ もっと見せて？", "おいしい？ ねえ、おいしい？", "えらいえらい！"],
    "high": ["顔、真っ赤だよ？|かわいい。", "ふらふらだね！|もう、逃げられないね。", "すごい！ いっぱい飲んだね！"],
    "water": ["お水なんて、飲むんだ。|ふうん。", "お水で逃げるの、ずるいなあ。"],
    "zero": ["もう、逃げられちゃった！", "ずるい、ずるい！"],
    "ask": ["帰るの？|わたしを、置いて。", "やだやだ！|行かないで。"],
    "win": ["あなたの勝ち！|ますます、好きになっちゃった。", "つよいつよい！ ねえ、もう一回遊ぼう？"],
    "lose": ["あなたの負け！|これで、ずっと一緒だね。", "おやすみ！|夢の中でも、待ってるね。"],
}
# 兩種心情：速度、音高、起伏、尾音長度、尾音往上或往下（半音）、氣息、耳語、共鳴、前面停多久
SWEET = dict(speed=1.06, pitch=.045, inton=1.5, tail=1.3, bend=1.9, breath=.3, whisper=.14, deep=1.01, gap=0)
DARK = dict(speed=.8, pitch=-.055, inton=.5, tail=1.25, bend=-1.2, breath=.7, whisper=.75, deep=.965, gap=.2)


class Voice:
    def __init__(self, d, models=("n0.vvm",)):
        from voicevox_core.blocking import Onnxruntime, OpenJtalk, Synthesizer, VoiceModelFile
        d = Path(d)
        ort = Onnxruntime.load_once(filename=str(next(d.rglob("libvoicevox_onnxruntime.so.*"))))
        self.s = Synthesizer(ort, OpenJtalk(str(next(d.rglob("open_jtalk_dic_utf_8-1.11")))))
        for m in models:
            with VoiceModelFile.open(str(d / m)) as f:
                self.s.load_voice_model(f)

    def raw(self, text, style=STYLE, speed=1, pitch=0, inton=1, tail=1.3, **_):
        q = self.s.create_audio_query(text, style)
        q.speed_scale, q.pitch_scale, q.intonation_scale = speed, pitch, inton
        q.pre_phoneme_length, q.post_phoneme_length = .04, .08
        ms = q.accent_phrases[-1].moras
        ms[-1].vowel_length *= tail  # 尾音拉長
        x, sr = sf.read(io.BytesIO(self.s.synthesis(q, style)))
        return x.astype(float), sr

    def line(self, text, style=STYLE, seed=7, sweet=SWEET, dark=DARK):
        """一句話。「|」後面換成另一種心情"""
        out = []
        for i, part in enumerate(text.split("|")):
            m = dark if i else sweet
            x, sr = self.raw(part, style, **m)
            y = charm(x, sr, m)
            out += [np.zeros(int(sr * m["gap"])), y * (.92 if i else 1)]
        return room(np.concatenate(out), sr, seed), sr


def trim(z, sr, db=.012):
    a = np.flatnonzero(np.abs(z) > db * np.abs(z).max())
    return z[max(0, a[0] - int(sr * .02)):a[-1] + 1]


def level(z):
    return z / np.sqrt((z[np.abs(z) > .05 * np.abs(z).max()] ** 2).mean()) * .16


def charm(x, sr, m):
    """依心情加工：共鳴、氣息、尾音、耳語"""
    f, t = pw.harvest(x, sr, f0_floor=70, f0_ceil=600)
    f = pw.stonemask(x, f, t, sr)
    sp, ap = pw.cheaptrick(x, f, t, sr), pw.d4c(x, f, t, sr)
    n = sp.shape[1]
    hz = np.linspace(0, sr / 2, n)
    src = np.minimum(np.arange(n) / m["deep"], n - 1)
    lo = src.astype(int)
    hi = np.minimum(lo + 1, n - 1)
    sp = np.ascontiguousarray(np.exp((1 - (src - lo)) * np.log(sp[:, lo] + 1e-16) + (src - lo) * np.log(sp[:, hi] + 1e-16)))
    lift = m["breath"] * np.clip((hz - 900) / 5000, 0, 1) ** .7  # 高頻混進氣息，越高越多
    ap2 = np.ascontiguousarray(np.clip(ap + (1 - ap) * lift, 1e-3, 1))
    v = np.flatnonzero(f > 0)
    g = f.copy()
    if len(v):  # 尾音：甜的時候往上翹，暗的時候往下沉
        e = v[-1]
        w = min(int(.24 / .005), len(v))
        k = np.arange(e - w + 1, e + 1)
        u = np.linspace(0, 1, w)
        g[k] *= 2 ** (m["bend"] * u ** 1.6 / 12) * (f[k] > 0)
    y = pw.synthesize(g, sp, ap2, sr)
    air = pw.synthesize(np.zeros_like(f), sp, np.ones_like(ap), sr)  # 同一句的純氣音，像貼在耳邊
    c = min(len(y), len(air))
    y, air = y[:c], lfilter([1, -.86], [1], air[:c])
    air *= np.sqrt((y ** 2).mean() / ((air ** 2).mean() + 1e-12))
    return level(trim(y + m["whisper"] * air, sr))


def room(z, sr, seed, wet=.13):
    """石頭酒窖的短迴響"""
    L = int(sr * .9)
    ir = lfilter([.35], [1, -.65], np.random.default_rng(seed).standard_normal(L) * np.exp(-np.arange(L) / sr * 8))
    ir[:int(sr * .018)] = 0
    ir /= np.sqrt((ir ** 2).sum())
    z = np.concatenate([z, np.zeros(int(sr * .4))])
    z = z + wet * fftconvolve(z, ir)[:len(z)]
    z[-int(sr * .2):] *= np.linspace(1, 0, int(sr * .2))
    return level(trim(z, sr))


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
            b = mp3(*v.line(t, seed=i + 1))
            size += len(b)
            out[k].append(base64.b64encode(b).decode())
            if demo:
                demo.mkdir(parents=True, exist_ok=True)
                (demo / f"{k}{i}.mp3").write_bytes(b)
    (ROOT / "src" / "voice.js").write_text("/* 由 design/voice.py 產生，不要直接改。語音：VOICEVOX Nemo */\nconst VOICE=" + json.dumps(out, separators=(",", ":")) + ";\n")
    print(sum(map(len, LINES.values())), "句，", size // 1024, "KB")


if __name__ == "__main__":
    main()

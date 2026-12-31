"""日文女聲。用 VOICEVOX Nemo 唸，語速和語調做出俏皮、突然變暗的反差，輸出 src/voice.js。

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
import soundfile as sf
from scipy.signal import fftconvolve, lfilter

ROOT = Path(__file__).resolve().parent.parent
STYLE = 10004  # 女聲 3：最清楚，語調起伏也最大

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
    "flip": ["おもてと、うら、どっちが好き？", "当たるまで、やめちゃだめだよ？"],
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
# 兩種心情，都只用引擎自己的語速、音高、起伏。不要再拆開重組聲音，會有電子味。gap：前面停多久
SWEET = dict(speed=1.04, pitch=.015, inton=1.2, gap=0)
DARK = dict(speed=.86, pitch=-.035, inton=.8, gap=.22)


class Voice:
    def __init__(self, d, models=("n0.vvm",)):
        from voicevox_core.blocking import Onnxruntime, OpenJtalk, Synthesizer, VoiceModelFile
        d = Path(d)
        ort = Onnxruntime.load_once(filename=str(next(d.rglob("libvoicevox_onnxruntime.so.*"))))
        self.s = Synthesizer(ort, OpenJtalk(str(next(d.rglob("open_jtalk_dic_utf_8-1.11")))))
        for m in models:
            with VoiceModelFile.open(str(d / m)) as f:
                self.s.load_voice_model(f)

    def raw(self, text, style=STYLE, speed=1, pitch=0, inton=1, **_):
        q = self.s.create_audio_query(text, style)
        q.speed_scale, q.pitch_scale, q.intonation_scale = speed, pitch, inton
        q.pre_phoneme_length, q.post_phoneme_length = .06, .1
        x, sr = sf.read(io.BytesIO(self.s.synthesis(q, style)))
        return x.astype(float), sr

    def line(self, text, style=STYLE, seed=7, sweet=SWEET, dark=DARK):
        """一句話。「|」後面換成另一種心情"""
        out = []
        for i, part in enumerate(text.split("|")):
            m = dark if i else sweet
            x, sr = self.raw(part, style, **m)
            out += [np.zeros(int(sr * m["gap"])), level(trim(x, sr)) * (.88 if i else 1)]
        return room(np.concatenate(out), sr, seed), sr


def trim(z, sr, db=.008):
    a = np.flatnonzero(np.abs(z) > db * np.abs(z).max())
    return z[max(0, a[0] - int(sr * .03)):a[-1] + 1 + int(sr * .03)]


def level(z):
    return z / np.sqrt((z[np.abs(z) > .05 * np.abs(z).max()] ** 2).mean()) * .13


def room(z, sr, seed, wet=.05):
    """一點點房間感，讓她像坐在吧台邊"""
    n = int(sr * .5)
    ir = lfilter([.35], [1, -.65], np.random.default_rng(seed).standard_normal(n) * np.exp(-np.arange(n) / sr * 11))
    ir[:int(sr * .012)] = 0
    ir /= np.sqrt((ir ** 2).sum())
    z = np.concatenate([z, np.zeros(int(sr * .3))])
    z = z + wet * fftconvolve(z, ir)[:len(z)]
    z[-int(sr * .15):] *= np.linspace(1, 0, int(sr * .15))
    return trim(z, sr)


def mp3(z, sr, kbps=64):
    b = io.BytesIO()
    sf.write(b, np.clip(z, -.98, .98), sr, format="WAV", subtype="PCM_16")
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

"""幫 voice.py 挑錄音：唸得對不對（語音辨識）、自不自然（UTMOS）、語調像不像日本人（和標準重音比音高曲線）"""
import io
import re
import sys

import librosa
import numpy as np
import soundfile as sf
import torch
from faster_whisper import WhisperModel


class Judge:
    def __init__(self, work):
        self.net = torch.jit.load(str(work / "utmos_cpu.jit"), map_location="cpu").eval()
        self.ear = WhisperModel("small", device="cpu", compute_type="int8")
        sys.path[:0] = [str(work / "pv")]  # voicevox_core
        from voicevox_core.blocking import Onnxruntime, OpenJtalk, Synthesizer, VoiceModelFile
        vv = work / "vv"
        ort = Onnxruntime.load_once(filename=str(next(vv.glob("ort/**/libvoicevox_onnxruntime.so*"))))
        self.std = Synthesizer(ort, OpenJtalk(str(vv / "dic/open_jtalk_dic_utf_8-1.11")))
        with VoiceModelFile.open(str(vv / "n0.vvm")) as m:
            self.std.load_voice_model(m)
        self.memo = {}

    def mos(self, a, sr):
        x = librosa.resample(a.astype(np.float32), orig_sr=sr, target_sr=16000)
        x = x / max(1e-6, np.abs(x).max()) * .9
        with torch.no_grad():
            return float(self.net(torch.tensor((x * 32767).astype(np.int16))[None]))

    def hear(self, a, sr):
        x = librosa.resample(a.astype(np.float32), orig_sr=sr, target_sr=16000)
        s = list(self.ear.transcribe(x, language="ja", beam_size=5)[0])
        return "".join(i.text for i in s), sum(i.avg_logprob for i in s) / max(1, len(s))

    def read(self, text):
        """讀音，只留片假名：勝ち 和 価値 算一樣"""
        try:
            return re.sub(r"[^ァ-ヴ]", "", self.std.create_audio_query(text, 10004).kana)
        except Exception:
            return ""

    def curve(self, a, sr):
        x = librosa.resample(a.astype(np.float32), orig_sr=sr, target_sr=16000)
        f = librosa.pyin(x, fmin=90, fmax=600, sr=16000, frame_length=1024, hop_length=160)[0]
        c = librosa.feature.mfcc(y=x, sr=16000, n_mfcc=14, hop_length=160, n_fft=512)[1:]
        n = min(len(f), c.shape[1])
        c = c[:, :n]
        return 12 * np.log2(f[:n] / np.nanmedian(f[:n])), (c - c.mean(1, keepdims=True)) / c.std(1, keepdims=True)

    def tune(self, a, sr, text):
        """1 是一模一樣，0 是毫無關係；真的合成標準音自己比大約 0.8"""
        if text not in self.memo:
            self.memo[text] = [self.curve(*sf.read(io.BytesIO(self.std.tts(text, i)))) for i in (10004, 10008)]
        g, c = self.curve(a, sr)
        v = g[~np.isnan(g)]
        self.span = float(np.percentile(v, 92) - np.percentile(v, 8)) if len(v) else 0  # 音高起伏，半音
        r = []
        for h, d in self.memo[text]:
            p = librosa.sequence.dtw(d, c, metric="cosine")[1]
            x, y = h[p[:, 0]], g[p[:, 1]]
            ok = ~np.isnan(x) & ~np.isnan(y)
            r.append(np.corrcoef(x[ok], y[ok])[0, 1] if ok.sum() > 20 else 0)
        return float(np.mean(r))

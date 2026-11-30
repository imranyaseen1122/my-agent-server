import wave, numpy as np
from faster_whisper import WhisperModel
w = wave.open('audio.wav', 'rb')
n = w.getnframes()
raw = w.readframes(n)
audio = np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0
print('sr', w.getframerate(), 'len', len(audio), flush=True)
m = WhisperModel('small', device='cpu', compute_type='int8')
segs, info = m.transcribe(audio, vad_filter=True)
print('LANG:', info.language, 'dur:', info.duration, flush=True)
with open('transcript.txt', 'w') as f:
    for s in segs:
        line = f'[{s.start:.0f}-{s.end:.0f}] {s.text.strip()}'
        print(line, flush=True)
        f.write(line + '\n')
print('DONE', flush=True)

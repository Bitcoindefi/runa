# Placeholder "voice" for timing tests only: one soft tone burst per paragraph,
# its length proportional to the words, with pauses between paragraphs.
import sys, wave, struct, math
txt, out = sys.argv[1], sys.argv[2]
paras = [p.strip() for p in open(txt).read().split('\n') if p.strip()]
rate = 22050
frames = bytearray()
def silence(s):
    frames.extend(b'\x00\x00' * int(rate * s))
silence(0.3)
for p in paras:
    n = int(rate * max(0.6, len(p.split()) / 2.7))
    for i in range(n):
        env = min(1, i / 800, (n - i) / 800)
        v = int(6000 * env * math.sin(2 * math.pi * 180 * i / rate) * (0.6 + 0.4 * math.sin(2 * math.pi * 3 * i / rate)))
        frames.extend(struct.pack('<h', v))
    silence(0.7)
w = wave.open(out, 'wb'); w.setnchannels(1); w.setsampwidth(2); w.setframerate(rate); w.writeframes(bytes(frames)); w.close()

// Mic → PCM16 16 kHz chunks; PCM16 24 kHz chunks → speaker. What Gemini Live expects and returns.

const WORKLET = `
class Pcm extends AudioWorkletProcessor {
  buf = new Int16Array(1600); n = 0; // 100 ms at 16 kHz
  process([input]) {
    const ch = input[0];
    if (!ch) return true;
    for (let i = 0; i < ch.length; i++) {
      const s = Math.max(-1, Math.min(1, ch[i]));
      this.buf[this.n++] = s < 0 ? s * 0x8000 : s * 0x7fff;
      if (this.n === this.buf.length) { this.port.postMessage(this.buf.buffer.slice(0)); this.n = 0; }
    }
    return true;
  }
}
registerProcessor('pcm', Pcm);`;

// Call straight from the tap: the AudioContext must be created before any await, or browsers start it suspended (silent mic).
export async function startMic(onChunk: (pcm: ArrayBuffer) => void): Promise<() => void> {
  const ctx = new AudioContext({ sampleRate: 16000 }); // browser resamples the mic for us
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  } catch (e) {
    ctx.close();
    throw e;
  }
  await ctx.resume(); // in case the permission prompt took long enough for the context to suspend
  const url = URL.createObjectURL(new Blob([WORKLET], { type: 'application/javascript' }));
  await ctx.audioWorklet.addModule(url);
  URL.revokeObjectURL(url);
  const node = new AudioWorkletNode(ctx, 'pcm');
  node.port.onmessage = (e) => onChunk(e.data);
  ctx.createMediaStreamSource(stream).connect(node);
  return () => { stream.getTracks().forEach((t) => t.stop()); ctx.close(); };
}

export function createPlayer() {
  const ctx = new AudioContext({ sampleRate: 24000 });
  let at = 0;
  let sources: AudioBufferSourceNode[] = [];
  return {
    play(pcm: ArrayBuffer) {
      const i16 = new Int16Array(pcm);
      const buf = ctx.createBuffer(1, i16.length, 24000);
      const ch = buf.getChannelData(0);
      for (let i = 0; i < i16.length; i++) ch[i] = i16[i] / 0x8000;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(ctx.destination);
      at = Math.max(at, ctx.currentTime);
      src.start(at);
      at += buf.duration;
      sources.push(src);
      src.onended = () => { sources = sources.filter((s) => s !== src); };
    },
    // Barge-in / danger: drop everything queued.
    stop() { sources.forEach((s) => s.stop()); sources = []; at = 0; },
    get playing() { return sources.length > 0; },
    resume: () => ctx.resume(),
    close: () => ctx.close(),
  };
}

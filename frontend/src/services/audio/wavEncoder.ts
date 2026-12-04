/**
 * Encode mono Float32 PCM samples into standard RIFF PCM-16 WAV Blob/File.
 * Used for browser microphone captures and client-side resampling to 16 kHz mono.
 */
export function encodeMonoFloat32ToWav(
  samples: Float32Array,
  sampleRate: number,
  filename: string
): File {
  const numSamples = samples.length;
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i += 1) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 2, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM subchunk size
  view.setUint16(20, 1, true); // AudioFormat = 1 (PCM)
  view.setUint16(22, 1, true); // NumChannels = 1 (Mono)
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // ByteRate
  view.setUint16(32, 2, true); // BlockAlign
  view.setUint16(34, 16, true); // BitsPerSample
  writeString(36, 'data');
  view.setUint32(40, numSamples * 2, true);

  let offset = 44;
  for (let i = 0; i < numSamples; i += 1) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }

  const safeName = filename.toLowerCase().endsWith('.wav')
    ? filename
    : `${filename.replace(/\.[^/.]+$/, '')}.wav`;
  return new File([buffer], safeName, { type: 'audio/wav' });
}

/**
 * Resample an AudioBuffer cleanly to targetSampleRate mono using OfflineAudioContext.
 */
export async function resampleToMonoWavFile(
  audioBuffer: AudioBuffer,
  filename: string,
  targetSampleRate = 16000
): Promise<{ file: File; monoSamples: Float32Array; sampleRate: number }> {
  const monoInput = new Float32Array(audioBuffer.length);
  if (audioBuffer.numberOfChannels === 1) {
    monoInput.set(audioBuffer.getChannelData(0));
  } else {
    // Channel 0 parity with backend default_channel=0 (or downmix if single capture)
    monoInput.set(audioBuffer.getChannelData(0));
  }

  if (audioBuffer.sampleRate === targetSampleRate) {
    return {
      file: encodeMonoFloat32ToWav(monoInput, targetSampleRate, filename),
      monoSamples: monoInput,
      sampleRate: targetSampleRate,
    };
  }

  const targetLength = Math.max(1, Math.ceil(audioBuffer.duration * targetSampleRate));
  const offline = new OfflineAudioContext(1, targetLength, targetSampleRate);
  const srcBuffer = offline.createBuffer(1, monoInput.length, audioBuffer.sampleRate);
  srcBuffer.copyToChannel(monoInput, 0);
  const srcNode = offline.createBufferSource();
  srcNode.buffer = srcBuffer;
  srcNode.connect(offline.destination);
  srcNode.start(0);
  const rendered = await offline.startRendering();
  const outSamples = rendered.getChannelData(0);

  return {
    file: encodeMonoFloat32ToWav(outSamples, targetSampleRate, filename),
    monoSamples: outSamples,
    sampleRate: targetSampleRate,
  };
}

function linearResampleMono(
  samples: Float32Array,
  fromRate: number,
  toRate: number
): Float32Array {
  if (fromRate === toRate || samples.length === 0) return samples;
  const targetLen = Math.max(1, Math.round((samples.length * toRate) / fromRate));
  const out = new Float32Array(targetLen);
  const ratio = (samples.length - 1) / Math.max(1, targetLen - 1);
  for (let i = 0; i < targetLen; i += 1) {
    const pos = i * ratio;
    const lo = Math.floor(pos);
    const hi = Math.min(samples.length - 1, lo + 1);
    const frac = pos - lo;
    out[i] = samples[lo] * (1 - frac) + samples[hi] * frac;
  }
  return out;
}

/**
 * Parse uncompressed PCM (format=1) or IEEE float (format=3) RIFF/WAV files, extracting channel 0.
 * Handles 8-channel 16 kHz MIMII WAVs identically in both browsers and Node/jsdom tests.
 */
function tryParseRiffWavChannel0(
  buffer: ArrayBuffer
): { samples: Float32Array; sampleRate: number; duration: number; channels: number } | null {
  if (buffer.byteLength < 44) return null;
  const view = new DataView(buffer);
  const tag = (offset: number) =>
    String.fromCharCode(
      view.getUint8(offset),
      view.getUint8(offset + 1),
      view.getUint8(offset + 2),
      view.getUint8(offset + 3)
    );
  if (tag(0) !== 'RIFF' || tag(8) !== 'WAVE') return null;

  let offset = 12;
  let audioFormat = 0;
  let channels = 0;
  let sampleRate = 0;
  let bitsPerSample = 0;
  let dataOffset = -1;
  let dataSize = 0;

  while (offset + 8 <= buffer.byteLength) {
    const chunkId = tag(offset);
    const chunkSize = view.getUint32(offset + 4, true);
    const bodyStart = offset + 8;
    if (chunkId === 'fmt ' && chunkSize >= 16 && bodyStart + 16 <= buffer.byteLength) {
      audioFormat = view.getUint16(bodyStart, true);
      channels = view.getUint16(bodyStart + 2, true);
      sampleRate = view.getUint32(bodyStart + 4, true);
      bitsPerSample = view.getUint16(bodyStart + 14, true);
    } else if (chunkId === 'data') {
      dataOffset = bodyStart;
      dataSize = Math.min(chunkSize, buffer.byteLength - bodyStart);
      break;
    }
    offset = bodyStart + chunkSize + (chunkSize % 2);
  }

  if (
    dataOffset < 0 ||
    channels < 1 ||
    sampleRate < 1000 ||
    (audioFormat !== 1 && audioFormat !== 3)
  ) {
    return null;
  }

  const bytesPerSample = bitsPerSample / 8;
  const frameStride = bytesPerSample * channels;
  if (frameStride <= 0) return null;
  const nFrames = Math.floor(dataSize / frameStride);
  const ch0 = new Float32Array(nFrames);

  for (let i = 0; i < nFrames; i += 1) {
    const pos = dataOffset + i * frameStride;
    if (audioFormat === 1 && bitsPerSample === 16) {
      ch0[i] = view.getInt16(pos, true) / 32768.0;
    } else if (audioFormat === 1 && bitsPerSample === 24) {
      const b0 = view.getUint8(pos);
      const b1 = view.getUint8(pos + 1);
      const b2 = view.getUint8(pos + 2);
      const raw = b0 | (b1 << 8) | (b2 << 16);
      const signed = raw & 0x800000 ? raw | ~0xffffff : raw;
      ch0[i] = signed / 8388608.0;
    } else if (audioFormat === 1 && bitsPerSample === 32) {
      ch0[i] = view.getInt32(pos, true) / 2147483648.0;
    } else if (audioFormat === 3 && bitsPerSample === 32) {
      ch0[i] = view.getFloat32(pos, true);
    } else {
      return null;
    }
  }

  return {
    samples: ch0,
    sampleRate,
    duration: nFrames / sampleRate,
    channels,
  };
}

export async function decodeAudioBlobToWav(
  blob: Blob,
  filename: string,
  targetSampleRate = 16000
): Promise<{
  file: File;
  audioBuffer: { duration: number; sampleRate: number };
  monoSamples: Float32Array;
  sampleRate: number;
}> {
  const arr = await blob.arrayBuffer();
  const parsedWav = tryParseRiffWavChannel0(arr);
  if (parsedWav) {
    const resampled = linearResampleMono(parsedWav.samples, parsedWav.sampleRate, targetSampleRate);
    const outFile = encodeMonoFloat32ToWav(resampled, targetSampleRate, filename);
    return {
      file: outFile,
      audioBuffer: { duration: parsedWav.duration, sampleRate: parsedWav.sampleRate },
      monoSamples: resampled,
      sampleRate: targetSampleRate,
    };
  }

  if (typeof AudioContext === 'undefined') {
    throw new Error('Invalid or unsupported audio file.');
  }

  const ctx = new AudioContext();
  try {
    const audioBuffer = await ctx.decodeAudioData(arr);
    const { file, monoSamples, sampleRate } = await resampleToMonoWavFile(
      audioBuffer,
      filename,
      targetSampleRate
    );
    return {
      file,
      audioBuffer: { duration: audioBuffer.duration, sampleRate: audioBuffer.sampleRate },
      monoSamples,
      sampleRate,
    };
  } finally {
    await ctx.close().catch(() => undefined);
  }
}

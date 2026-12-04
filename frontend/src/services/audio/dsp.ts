import type { ExtractedAudioFeatures, FrequencyBin } from '@/types/api';

/**
 * In-place radix-2 Cooley-Tukey FFT on real+imag Float32Arrays of power-of-2 size N.
 */
function fftRadix2(real: Float32Array, imag: Float32Array): void {
  const n = real.length;
  let j = 0;
  for (let i = 0; i < n; i += 1) {
    if (i < j) {
      [real[i], real[j]] = [real[j], real[i]];
      [imag[i], imag[j]] = [imag[j], imag[i]];
    }
    let m = n >> 1;
    while (m >= 1 && j >= m) {
      j -= m;
      m >>= 1;
    }
    j += m;
  }

  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1;
    const step = (-2 * Math.PI) / size;
    for (let i = 0; i < n; i += size) {
      for (let k = 0; k < half; k += 1) {
        const angle = k * step;
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        const idx1 = i + k;
        const idx2 = idx1 + half;
        const tReal = real[idx2] * cos - imag[idx2] * sin;
        const tImag = real[idx2] * sin + imag[idx2] * cos;
        real[idx2] = real[idx1] - tReal;
        imag[idx2] = imag[idx1] - tImag;
        real[idx1] += tReal;
        imag[idx1] += tImag;
      }
    }
  }
}

/**
 * Compute real physical time-domain and STFT frequency-domain measurements directly from PCM audio.
 */
export function extractRealAudioFeatures(
  samples: Float32Array,
  sampleRate: number,
  fftSize = 1024
): ExtractedAudioFeatures {
  const n = samples.length;
  if (n === 0) {
    return {
      sampleRate,
      durationS: 0,
      nSamples: 0,
      rmsEnergy: 0,
      zeroCrossingRate: 0,
      spectralCentroidHz: 0,
      spectralBandwidthHz: 0,
      spectralRolloffHz: 0,
      peakAmplitude: 0,
      spectrogramDb: [],
      maxFreqHz: sampleRate / 2,
      rmsEnvelope: [],
      frequencySpectrum: [],
    };
  }

  let sumSq = 0;
  let zeroCrossings = 0;
  let peakAmplitude = 0;
  for (let i = 0; i < n; i += 1) {
    const v = samples[i];
    sumSq += v * v;
    const abs = Math.abs(v);
    if (abs > peakAmplitude) peakAmplitude = abs;
    if (i > 0 && ((samples[i - 1] >= 0 && v < 0) || (samples[i - 1] < 0 && v >= 0))) {
      zeroCrossings += 1;
    }
  }

  const rmsEnergy = Math.sqrt(sumSq / n);
  const zeroCrossingRate = zeroCrossings / Math.max(1, n - 1);

  // STFT capped to <= 220 frames for crisp interactive canvas rendering
  const hop = Math.max(256, Math.floor(n / 200));
  const halfBins = fftSize / 2;
  const hann = new Float32Array(fftSize);
  for (let i = 0; i < fftSize; i += 1) {
    hann[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (fftSize - 1)));
  }

  const real = new Float32Array(fftSize);
  const imag = new Float32Array(fftSize);
  const spectrogramDb: Float32Array[] = [];
  const rmsEnvelope: number[] = [];
  const meanPower = new Float64Array(halfBins);

  let centroidAccum = 0;
  let bandwidthAccum = 0;
  let rolloffAccum = 0;
  let validFrames = 0;

  for (let start = 0; start + fftSize <= n; start += hop) {
    real.fill(0);
    imag.fill(0);
    let frameSq = 0;
    for (let k = 0; k < fftSize; k += 1) {
      const s = samples[start + k];
      frameSq += s * s;
      real[k] = s * hann[k];
    }
    rmsEnvelope.push(Math.sqrt(frameSq / fftSize));

    fftRadix2(real, imag);

    const mags = new Float32Array(halfBins);
    const dbCol = new Float32Array(halfBins);
    let totalMag = 0;
    let totalPower = 0;
    for (let b = 0; b < halfBins; b += 1) {
      const power = real[b] * real[b] + imag[b] * imag[b];
      meanPower[b] += power;
      const mag = Math.sqrt(power);
      mags[b] = mag;
      totalMag += mag;
      totalPower += power;
      const db = 10 * Math.log10(Math.max(power / fftSize, 1e-10));
      dbCol[b] = Math.max(-90, Math.min(10, db));
    }
    spectrogramDb.push(dbCol);

    if (totalMag > 1e-9) {
      let weightedFreq = 0;
      for (let b = 0; b < halfBins; b += 1) {
        const hz = (b * sampleRate) / fftSize;
        weightedFreq += hz * mags[b];
      }
      const centroid = weightedFreq / totalMag;

      let spreadSum = 0;
      for (let b = 0; b < halfBins; b += 1) {
        const hz = (b * sampleRate) / fftSize;
        spreadSum += mags[b] * (hz - centroid) ** 2;
      }
      const bandwidth = Math.sqrt(spreadSum / totalMag);

      let cumPower = 0;
      let rolloff = sampleRate / 2;
      const targetPower = 0.85 * totalPower;
      for (let b = 0; b < halfBins; b += 1) {
        cumPower += mags[b] * mags[b];
        if (cumPower >= targetPower) {
          rolloff = (b * sampleRate) / fftSize;
          break;
        }
      }

      centroidAccum += centroid;
      bandwidthAccum += bandwidth;
      rolloffAccum += rolloff;
      validFrames += 1;
    }
  }

  const frequencySpectrum: FrequencyBin[] = [];
  const frameCount = spectrogramDb.length;
  if (frameCount > 0) {
    const bucketSize = Math.max(1, Math.floor(halfBins / 64));
    for (let startBin = 0; startBin < halfBins; startBin += bucketSize) {
      const endBin = Math.min(halfBins, startBin + bucketSize);
      let bandPowerSum = 0;
      for (let b = startBin; b < endBin; b += 1) {
        bandPowerSum += meanPower[b] / frameCount;
      }
      const avgPower = bandPowerSum / (endBin - startBin);
      const centerFreq = (((startBin + endBin) / 2) * sampleRate) / fftSize;
      const db = Math.max(-90, Math.min(10, 10 * Math.log10(Math.max(avgPower / fftSize, 1e-10))));
      frequencySpectrum.push({
        freqHz: Math.round(centerFreq),
        magnitudeDb: Number(db.toFixed(1)),
      });
    }
  }

  return {
    sampleRate,
    durationS: n / sampleRate,
    nSamples: n,
    rmsEnergy,
    zeroCrossingRate,
    spectralCentroidHz: validFrames > 0 ? centroidAccum / validFrames : 0,
    spectralBandwidthHz: validFrames > 0 ? bandwidthAccum / validFrames : 0,
    spectralRolloffHz: validFrames > 0 ? rolloffAccum / validFrames : 0,
    peakAmplitude,
    spectrogramDb,
    maxFreqHz: sampleRate / 2,
    rmsEnvelope,
    frequencySpectrum,
  };
}

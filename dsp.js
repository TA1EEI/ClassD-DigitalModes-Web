/**
 * ClassD-DigitalModes-Web DSP Engine
 *
 * Synthesizes sample-accurate Web Audio buffers for:
 *  1. Feld Hell (122.5 baud, 7-row OOK visual fax with MCW subcarrier)
 *  2. Robot 8 B&W SSTV (VIS 0x02, 160x120 grayscale, phase-continuous FM)
 *
 * Output Modes:
 *  - direct: Baseband audio signal m(t) for direct acoustic/cable decoder testing
 *  - rf:     Positive-envelope AM modulation on an ultrasonic carrier:
 *              s(t) = gain * 0.5 * (1 + mu * m(t)) * sin(2 * pi * fu * t)
 *            Keeping the envelope strictly non-negative prevents full-wave
 *            rectification frequency doubling at the AM radio envelope detector.
 */

(function (global) {
  "use strict";

 
  const FONT_5X7 = {
    " ": [".....", ".....", ".....", ".....", ".....", ".....", "....."],
    A: [".....", "..#..", ".#.#.", "#...#", "#####", "#...#", "#...#"],
    B: [".....", "####.", "#...#", "####.", "#...#", "#...#", "####."],
    C: [".....", ".####", "#....", "#....", "#....", "#....", ".####"],
    D: [".....", "####.", "#...#", "#...#", "#...#", "#...#", "####."],
    E: [".....", "#####", "#....", "####.", "#....", "#....", "#####"],
    F: [".....", "#####", "#....", "####.", "#....", "#....", "#...."],
    G: [".....", ".####", "#....", "#..##", "#...#", "#...#", ".####"],
    H: [".....", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
    I: [".....", ".###.", "..#..", "..#..", "..#..", "..#..", ".###."],
    J: [".....", "..###", "...#.", "...#.", "#..#.", "#..#.", ".##.."],
    K: [".....", "#...#", "#..#.", "###..", "#..#.", "#...#", "#...#"],
    L: [".....", "#....", "#....", "#....", "#....", "#....", "#####"],
    M: [".....", "#...#", "##.##", "#.#.#", "#...#", "#...#", "#...#"],
    N: [".....", "#...#", "##..#", "#.#.#", "#..##", "#...#", "#...#"],
    O: [".....", ".###.", "#...#", "#...#", "#...#", "#...#", ".###."],
    P: [".....", "####.", "#...#", "####.", "#....", "#....", "#...."],
    Q: [".....", ".###.", "#...#", "#...#", "#.#.#", "#..#.", ".##.#"],
    R: [".....", "####.", "#...#", "####.", "#..#.", "#...#", "#...#"],
    S: [".....", ".####", "#....", ".###.", "....#", "....#", "####."],
    T: [".....", "#####", "..#..", "..#..", "..#..", "..#..", "..#.."],
    U: [".....", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
    V: [".....", "#...#", "#...#", "#...#", ".#.#.", ".#.#.", "..#.."],
    W: [".....", "#...#", "#...#", "#...#", "#.#.#", "##.##", "#...#"],
    X: [".....", "#...#", ".#.#.", "..#..", ".#.#.", "#...#", "#...#"],
    Y: [".....", "#...#", ".#.#.", "..#..", "..#..", "..#..", "..#.."],
    Z: [".....", "#####", "...#.", "..#..", ".#...", "#....", "#####"],
    0: [".....", ".###.", "#..##", "#.#.#", "##..#", "#...#", ".###."],
    1: [".....", "..#..", ".##..", "..#..", "..#..", "..#..", ".###."],
    2: [".....", ".###.", "#...#", "...#.", "..#..", ".#...", "#####"],
    3: [".....", "####.", "....#", ".###.", "....#", "....#", "####."],
    4: [".....", "#..#.", "#..#.", "#####", "...#.", "...#.", "...#."],
    5: [".....", "#####", "#....", "####.", "....#", "....#", "####."],
    6: [".....", ".###.", "#....", "####.", "#...#", "#...#", ".###."],
    7: [".....", "#####", "....#", "...#.", "..#..", ".#...", ".#..."],
    8: [".....", ".###.", "#...#", ".###.", "#...#", "#...#", ".###."],
    9: [".....", ".###.", "#...#", ".####", "....#", "...#.", ".##.."],
    "/": [".....", "....#", "...#.", "..#..", ".#...", "#....", "....."],
    "-": [".....", ".....", ".....", "#####", ".....", ".....", "....."],
    ".": [".....", ".....", ".....", ".....", ".....", ".##..", ".##.."],
    ",": [".....", ".....", ".....", ".....", "..#..", "..#..", ".#..."],
    ":": [".....", ".....", "..#..", ".....", ".....", "..#..", "....."],
    "?": [".....", ".###.", "#...#", "..##.", "..#..", ".....", "..#.."],
    "!": [".....", "..#..", "..#..", "..#..", "..#..", ".....", "..#.."],
    "+": [".....", ".....", "..#..", "#####", "..#..", ".....", "....."],
    "=": [".....", ".....", "#####", ".....", "#####", ".....", "....."]
  };


  function textToHellColumns(text, repeat = 1) {
    const clean = (text || " ").toUpperCase().trim() || " ";
    const repeated = Array(Math.max(1, repeat)).fill(clean).join("   ");
    const columns = [];

   
    for (let k = 0; k < 4; k++) columns.push([0, 0, 0, 0, 0, 0, 0]);

    for (const ch of repeated) {
      const glyph = FONT_5X7[ch] || FONT_5X7[" "];
      const width = glyph[0].length;
      for (let col = 0; col < width; col++) {
        const colBits = [];
        for (let row = 0; row < 7; row++) {
          colBits.push(glyph[row][col] === "#" ? 1 : 0);
        }
        columns.push(colBits);
      }
      
      columns.push([0, 0, 0, 0, 0, 0, 0]);
    }

    // Trailing blank columns
    for (let k = 0; k < 4; k++) columns.push([0, 0, 0, 0, 0, 0, 0]);
    return columns;
  }

  
  function buildFeldHellBuffer(audioCtx, text, options = {}) {
    const {
      fu = 17500,
      fTone = 900,
      mu = 0.95,
      gain = 0.9,
      repeat = 1,
      invertVertical = false,
      directAudio = false
    } = options;

    const fs = audioCtx.sampleRate;
    const pixelSec = 1 / 122.5; // 8.163265 ms per pixel (17.5 col/s * 7 px/col) by the way if you see this can you mail me 2007efeisik@gmail.com because i will forget to delete this line
    const columns = textToHellColumns(text, repeat);

    
    const bits = [];
    for (const col of columns) {
      if (invertVertical) {
        for (let r = 0; r < 7; r++) bits.push(col[r]);
      } else {
        for (let r = 6; r >= 0; r--) bits.push(col[r]);
      }
    }

    const totalSamples = Math.ceil(bits.length * pixelSec * fs);
    const buffer = audioCtx.createBuffer(1, totalSamples, fs);
    const out = buffer.getChannelData(0);

    
    const alpha = 1 / (0.0007 * fs);
    let env = 0;
    const toneStep = (2 * Math.PI * fTone) / fs;
    const carrierStep = (2 * Math.PI * fu) / fs;
    let tonePhase = 0;
    let carrierPhase = 0;

    for (let i = 0; i < totalSamples; i++) {
      const bitIdx = Math.min(bits.length - 1, Math.floor((i / fs) / pixelSec));
      const target = bits[bitIdx];
      env += (target - env) * alpha;

      tonePhase += toneStep;
      if (tonePhase >= 2 * Math.PI) tonePhase -= 2 * Math.PI;

      const baseband = env * Math.sin(tonePhase);

      if (directAudio) {
        out[i] = baseband * gain;
      } else {
        carrierPhase += carrierStep;
        if (carrierPhase >= 2 * Math.PI) carrierPhase -= 2 * Math.PI;
        const amEnvelope = 0.5 * (1 + mu * baseband);
        out[i] = amEnvelope * Math.sin(carrierPhase) * gain;
      }
    }

    return buffer;
  }

  
  function buildRobot8Buffer(audioCtx, grayPixels, options = {}) {
    const {
      fu = 17500,
      mu = 0.95,
      gain = 0.9,
      lineTimeMs = 66.65,
      directAudio = false
    } = options;

    const fs = audioCtx.sampleRate;
    const W = 160;
    const H = 120;
    const syncSec = 0.010; // 10.0 ms horizontal sync @ 1200 Hz
    const scanSec = Math.max(0.050, lineTimeMs / 1000 - syncSec);
    const pixelDur = scanSec / W;

   
    const segments = [];

    
    segments.push({ f: 0, d: 0.150 });

   
    segments.push({ f: 1900, d: 0.300 });
    segments.push({ f: 1200, d: 0.010 });
    segments.push({ f: 1900, d: 0.300 });

   
    segments.push({ f: 1200, d: 0.030 }); // idk maybe Start bit (yes it is)
    const visBits = [0, 1, 0, 0, 0, 0, 0, 1]; // 7 data bits (LSB first) + even parity bit
    for (const bit of visBits) {
      segments.push({ f: bit ? 1100 : 1300, d: 0.030 });
    }
    segments.push({ f: 1200, d: 0.030 }); // Stop bit

    
    for (let y = 0; y < H; y++) {
      segments.push({ f: 1200, d: syncSec }); // Horizontal Sync
      const rowOffset = y * W;
      for (let x = 0; x < W; x++) {
        const lum = grayPixels[rowOffset + x];
        const freq = 1500 + (lum / 255) * 800; // 1500 Hz (black) .. 2300 Hz (white)
        segments.push({ f: freq, d: pixelDur });
      }
    }

  
    segments.push({ f: 0, d: 0.100 });

    
    let totalSec = 0;
    for (let i = 0; i < segments.length; i++) totalSec += segments[i].d;

    const totalSamples = Math.ceil(totalSec * fs);
    const buffer = audioCtx.createBuffer(1, totalSamples, fs);
    const out = buffer.getChannelData(0);

   
    let fmPhase = 0;
    let carrierPhase = 0;
    const carrierStep = (2 * Math.PI * fu) / fs;

    let segIdx = 0;
    let segEndTime = segments[0].d;

    for (let i = 0; i < totalSamples; i++) {
      const t = i / fs;
      while (segIdx < segments.length - 1 && t >= segEndTime) {
        segIdx++;
        segEndTime += segments[segIdx].d;
      }

      const fInst = segments[segIdx].f;
      let baseband = 0;

      if (fInst > 0) {
        fmPhase += (2 * Math.PI * fInst) / fs;
        if (fmPhase >= 2 * Math.PI) fmPhase -= 2 * Math.PI;
        baseband = Math.sin(fmPhase);
      }

      if (directAudio) {
        out[i] = baseband * gain;
      } else {
        carrierPhase += carrierStep;
        if (carrierPhase >= 2 * Math.PI) carrierPhase -= 2 * Math.PI;
        const amEnvelope = 0.5 * (1 + mu * baseband);
        out[i] = amEnvelope * Math.sin(carrierPhase) * gain;
      }
    }

    return buffer;
  }

 
  function audioBufferToWavBlob(audioBuffer) {
    const numChannels = 1;
    const sampleRate = audioBuffer.sampleRate;
    const samples = audioBuffer.getChannelData(0);
    const byteLength = 44 + samples.length * 2;
    const ab = new ArrayBuffer(byteLength);
    const view = new DataView(ab);

    const writeStr = (offset, str) => {
      for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
    };

    writeStr(0, "RIFF");
    view.setUint32(4, 36 + samples.length * 2, true);
    writeStr(8, "WAVE");
    writeStr(12, "fmt ");
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true); // PCM
    view.setUint16(22, numChannels, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * numChannels * 2, true);
    view.setUint16(32, numChannels * 2, true);
    view.setUint16(34, 16, true); // 16-bit
    writeStr(36, "data");
    view.setUint32(40, samples.length * 2, true);

    let offset = 44;
    for (let i = 0; i < samples.length; i++) {
      const clamped = Math.max(-1, Math.min(1, samples[i]));
      view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
      offset += 2;
    }

    return new Blob([ab], { type: "audio/wav" });
  }

  global.ClassDDSP = {
    textToHellColumns,
    buildFeldHellBuffer,
    buildRobot8Buffer,
    audioBufferToWavBlob
  };
})(window);

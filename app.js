/**
 * ClassD-DigitalModes-Web UI Controller
 */

(function () {
  "use strict";

  const {
    textToHellColumns,
    buildFeldHellBuffer,
    buildRobot8Buffer,
    audioBufferToWavBlob
  } = window.ClassDDSP;

  
  const tabButtons = document.querySelectorAll(".tab-btn");
  const panelHell = document.getElementById("panel-hell");
  const panelSstv = document.getElementById("panel-sstv");

  const hellText = document.getElementById("hell-text");
  const hellTone = document.getElementById("hell-tone");
  const hellToneVal = document.getElementById("hell-tone-val");
  const hellRepeat = document.getElementById("hell-repeat");
  const hellInvert = document.getElementById("hell-invert");
  const hellPreview = document.getElementById("hell-preview");

  const sstvFile = document.getElementById("sstv-file");
  const sstvCallsign = document.getElementById("sstv-callsign");
  const btnTestcard = document.getElementById("btn-testcard");
  const sstvContrast = document.getElementById("sstv-contrast");
  const sstvContrastVal = document.getElementById("sstv-contrast-val");
  const sstvLineTime = document.getElementById("sstv-linetime");
  const sstvLineTimeVal = document.getElementById("sstv-linetime-val");
  const sstvCanvas = document.getElementById("sstv-canvas");
  const sstvCtx = sstvCanvas.getContext("2d", { willReadFrequently: true });

  const outputMode = document.getElementById("output-mode");
  const carrierFreq = document.getElementById("carrier-freq");
  const carrierFreqVal = document.getElementById("carrier-freq-val");
  const bandwidthText = document.getElementById("bandwidth-text");
  const modDepth = document.getElementById("mod-depth");
  const modDepthVal = document.getElementById("mod-depth-val");
  const masterGain = document.getElementById("master-gain");
  const masterGainVal = document.getElementById("master-gain-val");

  const btnTx = document.getElementById("btn-tx");
  const btnStop = document.getElementById("btn-stop");
  const btnWav = document.getElementById("btn-wav");
  const statusText = document.getElementById("status-text");
  const durationText = document.getElementById("duration-text");
  const progressFill = document.getElementById("progress-fill");
  const scopeCanvas = document.getElementById("scope-canvas");
  const scopeCtx = scopeCanvas.getContext("2d");

 
  let activeMode = "hell"; // "hell" | "sstv"
  let audioCtx = null;
  let currentSource = null;
  let analyser = null;
  let animFrameId = null;
  let txStartTime = 0;
  let txDuration = 0;
  let loadedImage = null; 

  function ensureAudioContext() {
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      audioCtx = new Ctx();
    }
    if (audioCtx.state === "suspended") {
      audioCtx.resume();
    }
    return audioCtx;
  }

  
  tabButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      activeMode = btn.dataset.tab;
      tabButtons.forEach((b) => b.classList.toggle("active", b === btn));
      panelHell.classList.toggle("active", activeMode === "hell");
      panelSstv.classList.toggle("active", activeMode === "sstv");
      updateBandwidthHint();
    });
  });

  
  function updateBandwidthHint() {
    const fu = Number(carrierFreq.value);
    const maxBaseband = activeMode === "hell" ? Number(hellTone.value) + 125 : 2300;
    const upperSideband = fu + maxBaseband;
    const lowerSideband = fu - maxBaseband;

    if (outputMode.value === "direct") {
      bandwidthText.textContent = `Direct baseband output (up to ${maxBaseband} Hz). Ultrasonic carrier bypassed.`;
      bandwidthText.classList.remove("warn");
      return;
    }

    bandwidthText.textContent = `Occupied audio band: ${(lowerSideband / 1000).toFixed(2)} – ${(upperSideband / 1000).toFixed(2)} kHz`;
    if (upperSideband > 20500) {
      bandwidthText.textContent += " (Warning: upper sideband may attenuate on 48 kHz DAC roll-off)";
      bandwidthText.classList.add("warn");
    } else {
      bandwidthText.classList.remove("warn");
    }
  }

 
  function renderHellPreview() {
    const ctx = hellPreview.getContext("2d");
    const cols = textToHellColumns(hellText.value, 1);
    const w = hellPreview.width;
    const h = hellPreview.height;

    ctx.fillStyle = "#090d12";
    ctx.fillRect(0, 0, w, h);

    const cell = Math.max(2, Math.min(8, Math.floor(w / Math.max(1, cols.length))));
    const yOffset = Math.floor((h - cell * 7) / 2);

    ctx.fillStyle = "#3fb950";
    for (let x = 0; x < cols.length; x++) {
      for (let y = 0; y < 7; y++) {
        if (cols[x][y]) {
          ctx.fillRect(x * cell, yOffset + y * cell, cell - 1, cell - 1);
        }
      }
    }
  }

  // --- Robot 8 B&W SSTV Canvas & Test Card ---
  function applyGrayscaleAndContrast(contrast) {
    const imgData = sstvCtx.getImageData(0, 0, 160, 120);
    const d = imgData.data;
    for (let i = 0; i < d.length; i += 4) {
      let lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      lum = (lum - 128) * contrast + 128;
      lum = Math.max(0, Math.min(255, Math.round(lum)));
      d[i] = d[i + 1] = d[i + 2] = lum;
      d[i + 3] = 255;
    }
    sstvCtx.putImageData(imgData, 0, 0);
  }

  function renderTestCard() {
    loadedImage = null;
    const call = (sstvCallsign.value || "TA1EEI").toUpperCase();

    sstvCtx.fillStyle = "#000000";
    sstvCtx.fillRect(0, 0, 160, 120);

    
    sstvCtx.strokeStyle = "#ffffff";
    sstvCtx.lineWidth = 3;
    sstvCtx.strokeRect(3, 3, 154, 114);


    for (let i = 0; i < 8; i++) {
      const v = Math.round((i / 7) * 255);
      sstvCtx.fillStyle = `rgb(${v},${v},${v})`;
      sstvCtx.fillRect(8 + i * 18, 8, 18, 18);
    }

    
    sstvCtx.fillStyle = "#ffffff";
    sstvCtx.font = "bold 28px monospace";
    sstvCtx.textAlign = "center";
    sstvCtx.textBaseline = "middle";
    sstvCtx.fillText(call, 80, 56);

    
    sstvCtx.font = "bold 11px monospace";
    sstvCtx.fillText("CLASS-D VHF SSTV", 80, 84);

    
    for (let x = 0; x < 14; x++) {
      sstvCtx.fillStyle = x % 2 === 0 ? "#ffffff" : "#000000";
      sstvCtx.fillRect(10 + x * 10, 98, 10, 12);
    }

    applyGrayscaleAndContrast(Number(sstvContrast.value));
  }

  function renderUploadedImage() {
    if (!loadedImage) {
      renderTestCard();
      return;
    }
    sstvCtx.fillStyle = "#000000";
    sstvCtx.fillRect(0, 0, 160, 120);

    
    const scale = Math.max(160 / loadedImage.width, 120 / loadedImage.height);
    const drawW = loadedImage.width * scale;
    const drawH = loadedImage.height * scale;
    const dx = (160 - drawW) / 2;
    const dy = (120 - drawH) / 2;
    sstvCtx.drawImage(loadedImage, dx, dy, drawW, drawH);

    applyGrayscaleAndContrast(Number(sstvContrast.value));
  }

  function getSstvGrayPixels() {
    const data = sstvCtx.getImageData(0, 0, 160, 120).data;
    const gray = new Uint8Array(160 * 120);
    for (let i = 0; i < gray.length; i++) {
      gray[i] = data[i * 4];
    }
    return gray;
  }

 
  function synthesizeCurrentBuffer() {
    const ctx = ensureAudioContext();
    const shared = {
      fu: Number(carrierFreq.value),
      mu: Number(modDepth.value),
      gain: Number(masterGain.value),
      directAudio: outputMode.value === "direct"
    };

    if (activeMode === "hell") {
      return buildFeldHellBuffer(ctx, hellText.value, {
        ...shared,
        fTone: Number(hellTone.value),
        repeat: Number(hellRepeat.value),
        invertVertical: hellInvert.checked
      });
    }

    return buildRobot8Buffer(ctx, getSstvGrayPixels(), {
      ...shared,
      lineTimeMs: Number(sstvLineTime.value)
    });
  }

 
  function drawScope() {
    const w = scopeCanvas.width;
    const h = scopeCanvas.height;
    scopeCtx.fillStyle = "#090d12";
    scopeCtx.fillRect(0, 0, w, h);

    if (!analyser || !currentSource) {
      scopeCtx.strokeStyle = "#30363d";
      scopeCtx.beginPath();
      scopeCtx.moveTo(0, h / 2);
      scopeCtx.lineTo(w, h / 2);
      scopeCtx.stroke();
      return;
    }

    const bufLen = analyser.fftSize;
    const data = new Float32Array(bufLen);
    analyser.getFloatTimeDomainData(data);

    scopeCtx.strokeStyle = "#2f81f7";
    scopeCtx.lineWidth = 1.5;
    scopeCtx.beginPath();
    const sliceW = w / bufLen;
    for (let i = 0; i < bufLen; i++) {
      const y = (0.5 - data[i] * 0.45) * h;
      if (i === 0) scopeCtx.moveTo(0, y);
      else scopeCtx.lineTo(i * sliceW, y);
    }
    scopeCtx.stroke();

    const elapsed = audioCtx.currentTime - txStartTime;
    const pct = Math.min(100, Math.max(0, (elapsed / txDuration) * 100));
    progressFill.style.width = `${pct.toFixed(1)}%`;

    animFrameId = requestAnimationFrame(drawScope);
  }

  function stopTransmission() {
    if (currentSource) {
      try {
        currentSource.onended = null;
        currentSource.stop();
      } catch (_) {}
      currentSource.disconnect();
      currentSource = null;
    }
    if (animFrameId) {
      cancelAnimationFrame(animFrameId);
      animFrameId = null;
    }
    btnTx.disabled = false;
    btnStop.disabled = true;
    progressFill.style.width = "0%";
    statusText.textContent = "Stopped";
    drawScope();
  }

  function startTransmission() {
    stopTransmission();
    const ctx = ensureAudioContext();
    statusText.textContent = "Synthesizing buffer...";

    const buffer = synthesizeCurrentBuffer();
    txDuration = buffer.duration;
    durationText.textContent = `Duration: ${txDuration.toFixed(2)} s (${ctx.sampleRate} Hz)`;

    analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(analyser);
    analyser.connect(ctx.destination);

    src.onended = () => {
      currentSource = null;
      if (animFrameId) cancelAnimationFrame(animFrameId);
      btnTx.disabled = false;
      btnStop.disabled = true;
      progressFill.style.width = "100%";
      statusText.textContent = "Transmission complete";
    };

    currentSource = src;
    txStartTime = ctx.currentTime;
    src.start();

    btnTx.disabled = true;
    btnStop.disabled = false;
    statusText.textContent =
      outputMode.value === "rf"
        ? `TX Active [${activeMode.toUpperCase()} | Ultrasonic AM @ ${carrierFreq.value} Hz]`
        : `TX Active [${activeMode.toUpperCase()} | Direct Baseband Audio]`;

    drawScope();
  }

  
  btnWav.addEventListener("click", () => {
    const buffer = synthesizeCurrentBuffer();
    const blob = audioBufferToWavBlob(buffer);
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const suffix = outputMode.value === "rf" ? `rf_${carrierFreq.value}Hz` : "baseband";
    a.href = url;
    a.download = `classd_${activeMode}_${suffix}.wav`;
    a.click();
    URL.revokeObjectURL(url);
    durationText.textContent = `Exported WAV (${buffer.duration.toFixed(2)} s)`;
  });

 
  btnTx.addEventListener("click", startTransmission);
  btnStop.addEventListener("click", stopTransmission);

  hellText.addEventListener("input", renderHellPreview);
  hellTone.addEventListener("input", () => {
    hellToneVal.textContent = `${hellTone.value} Hz`;
    updateBandwidthHint();
  });

  carrierFreq.addEventListener("input", () => {
    carrierFreqVal.textContent = `${carrierFreq.value} Hz`;
    updateBandwidthHint();
  });

  modDepth.addEventListener("input", () => {
    modDepthVal.textContent = `${Math.round(Number(modDepth.value) * 100)}%`;
  });

  masterGain.addEventListener("input", () => {
    masterGainVal.textContent = `${Math.round(Number(masterGain.value) * 100)}%`;
  });

  outputMode.addEventListener("change", updateBandwidthHint);

  sstvContrast.addEventListener("input", () => {
    sstvContrastVal.textContent = `${Number(sstvContrast.value).toFixed(1)}x`;
    renderUploadedImage();
  });

  sstvLineTime.addEventListener("input", () => {
    sstvLineTimeVal.textContent = `${Number(sstvLineTime.value).toFixed(2)} ms`;
  });

  btnTestcard.addEventListener("click", renderTestCard);
  sstvCallsign.addEventListener("input", () => {
    if (!loadedImage) renderTestCard();
  });

  sstvFile.addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
      img.onload = () => {
        loadedImage = img;
        renderUploadedImage();
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  });


  renderHellPreview();
  renderTestCard();
  updateBandwidthHint();
  drawScope();
})();

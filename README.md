# ClassD-DigitalModes-Web

A zero-install, browser-based RF side-channel transmitter capable of sending **Feld Hell (122.5 baud)** text and **Robot 8 B&W SSTV** images over VHF AM using unintended electromagnetic emissions (EMI) from commodity Class-D audio amplifiers.

Built entirely with vanilla HTML, CSS, and the Web Audio API — no external libraries, no build step, and no additional RF hardware required.

## How It Works

Commodity laptops, smartphones, and USB speakers commonly drive their transducers with **Class-D (PWM) audio amplifiers**. High-speed switching edges inside the H-bridge output stage generate RF harmonics extending well into the VHF band (e.g., 144 MHz), radiating via the internal speaker leads acting as an unintended electrically short antenna.

Unlike simple on-off keyed Morse code (CW), digital modes such as Feld Hell and SSTV require tight sample-level timing and distortion-free envelope recovery:

1. **Sample-Accurate Offline Synthesis:** The entire transmission is pre-rendered into a 48 kHz `AudioBuffer` locked to the audio DAC crystal clock rather than JavaScript timers (`setTimeout`/`setInterval`), eliminating SSTV slant and Hellschreiber jitter.
2. **Positive-Envelope Ultrasonic AM:** Multiplying a bipolar baseband audio tone directly by an ultrasonic carrier causes an AM radio envelope detector to rectify $|m(t)|$, doubling audio frequencies and destroying SSTV/Hell decoding. This tool applies a DC-biased classical AM envelope:

$$s(t) = G \cdot \frac{1 + \mu \cdot m(t)}{2} \sin(2\pi f_u t)$$ [dont forget and edit this]

3. **20 kHz DAC Roll-Off Management:** Because Robot 8 SSTV reaches 2300 Hz for peak white, a 21 kHz ultrasonic carrier pushes the upper sideband to 23.3 kHz (where standard 48 kHz audio DAC low-pass filters attenuate heavily). The default carrier is set to **17.5 kHz** (upper sideband at 19.8 kHz) with a live slider to tune per device.

## Supported Modes

| Mode | Specification | Baseband Bandwidth | Typical Duration |
| :--- | :--- | :--- | :--- |
| **Feld Hell** | 122.5 baud, 17.5 col/s, 7-row OOK visual fax with MCW subcarrier | ~245 Hz around 900 Hz | ~2.5 s per word |
| **Robot 8 B&W SSTV** | VIS `0x02`, 160&times;120 grayscale, 1200 Hz sync, 1500–2300 Hz luminance FM | 1100–2300 Hz | ~9.1 s (incl. VIS) |

## Quick Start

### 1. Run Locally or via GitHub Pages
Clone the repository and open `index.html` directly in any modern browser, or enable **GitHub Pages** on the `main` branch.

### 2. Two-Stage Verification Protocol

#### Stage 1 — Direct Baseband Audio Verification
Verify your decoder setup before testing over RF:
1. Set **Output Mode** to `Direct Baseband Audio (Decoder Verification)`.
2. For **Feld Hell**, open `fldigi` (`Op Mode -> Hell -> Feld Hell`), tune the waterfall cursor to `900 Hz`, and click **Transmit**.
3. For **Robot 8 B&W SSTV**, open **Robot36** (Android) or **MMSSTV / QSSTV** (PC) near your speaker and click **Transmit**. Confirm automatic VIS `0x02` detection and zero image slant (adjust **Line Duration** if needed).

#### Stage 2 — Class-D VHF AM Transmission
1. Switch **Output Mode** to `Class-D Ultrasonic AM Envelope (VHF EMI)`.
2. Set device volume to **85–95%** (avoid 100% if OS dynamic limiters compress the AM envelope).
3. Tune a VHF AM receiver (e.g., handheld transceiver in AM mode or an SDR, squelch open) to your device's strongest Class-D harmonic near 144 MHz.
4. Place the receiver antenna close to the speaker enclosure or USB/speaker cable and transmit.
5. If SSTV whites appear grey/washed out, step the ultrasonic carrier ($f_u$) down in 500 Hz increments (e.g., `17500 -> 17000 -> 16500 Hz`) to stay below your DAC's anti-aliasing cutoff.

## WAV Export
Click **Export WAV** to download the synthesized 16-bit PCM mono waveform (either baseband or ultrasonic AM) for offline analysis in Audacity, GNU Radio, or reproducible research benchmarks.

## Disclaimer
This project is provided strictly for educational purposes, electromagnetic compatibility (EMC) analysis, and amateur radio experimentation. Users are responsible for complying with all applicable amateur radio and RF emission regulations in their jurisdiction.

## License
MIT License

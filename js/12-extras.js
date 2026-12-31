// Πραγματικοί χρόνοι λέξεων, μουσική/εφέ και κάρτες πληροφορίας.

    const cleanWord = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

    // ===== Χρόνοι λέξεων =====
    async function transcribeWords(blob) {
      const base = $("endpoint").value.trim().replace(/\/+$/, "").replace(/\/v1$/, "");
      const key = $("apiKey").value.trim(), form = new FormData();
      form.append("file", blob, "voice.mp3");
      form.append("model", "openai/whisper-large-v3");
      form.append("response_format", "verbose_json");
      form.append("timestamp_granularities[]", "word");
      const res = await fetchWithTimeout(base + "/v1/audio/transcriptions", { method: "POST", headers: key ? { Authorization: `Bearer ${key}` } : {}, body: form }, 60000);
      if (!res.ok) throw new Error(`Transcription HTTP ${res.status}`);
      const data = await res.json();
      return (data.words || []).filter((w) => Number.isFinite(w.start) && Number.isFinite(w.end));
    }

    // Κρατάμε τις λέξεις του σεναρίου και δανειζόμαστε τους χρόνους όσων ταιριάζουν (LCS)
    function alignWords(script, heard, secs) {
      const a = script.map((x) => cleanWord(x.w)), b = heard.map((x) => cleanWord(x.word || ""));
      const L = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
      for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--)
        L[i][j] = a[i] && a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
      const hit = new Array(a.length).fill(null);
      for (let i = 0, j = 0; i < a.length && j < b.length;) {
        if (a[i] && a[i] === b[j]) hit[i++] = heard[j++];
        else if (L[i + 1][j] >= L[i][j + 1]) i++; else j++;
      }
      const matched = hit.filter(Boolean).length;
      if (matched < a.length * 0.5) return null; // πολύ λίγα ταιριάζουν: μένουμε στην εκτίμηση
      const out = script.map((x, i) => hit[i] ? { w: x.w, start: hit[i].start, end: hit[i].end } : null);
      for (let i = 0; i < out.length; i++) {
        if (out[i]) continue;
        let j = i; while (j < out.length && !out[j]) j++;
        const from = i ? out[i - 1].end : 0, to = Math.max(from, j < out.length ? out[j].start : secs);
        const total = script.slice(i, j).reduce((n, x) => n + x.w.length + 2, 0);
        for (let k = i, t = from; k < j; k++) out[k] = { w: script[k].w, start: t, end: (t += (to - from) * (script[k].w.length + 2) / total) };
      }
      return out;
    }

    async function timedWords(text, blob, secs) {
      const estimate = timeWords(text, secs);
      try {
        const real = alignWords(estimate, await transcribeWords(blob), secs);
        if (real) { log("Word timing: from transcription."); return real; }
        log("Transcription did not match the script; using estimated timing.");
      } catch (e) { throwIfCancelled(); log(e.message + "; using estimated timing."); }
      return estimate;
    }

    // ===== Μουσική και εφέ: μιξάρονται στον ήχο, άρα περνούν και στο export =====
    async function mixAudio(voice, lead, words, beats) {
      const mode = $("soundMode").value;
      state.mixed = mode !== "voice";
      if (!state.mixed) return null;
      const rate = 44100, length = voice.duration + lead;
      const ac = new OfflineAudioContext(1, Math.ceil(length * rate), rate);
      const src = ac.createBufferSource(); src.buffer = voice; src.connect(ac.destination); src.start(lead);
      const tone = (freq, at, dur, peak, type = "sine", to = null, out = ac.destination) => {
        const o = ac.createOscillator(), g = ac.createGain();
        o.type = type; o.frequency.setValueAtTime(freq, at);
        if (to) o.frequency.exponentialRampToValueAtTime(to, at + dur);
        g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(peak, at + Math.min(0.3, dur * 0.2)); g.gain.linearRampToValueAtTime(0, at + dur);
        o.connect(g).connect(out); o.start(at); o.stop(at + dur);
      };
      if (mode === "full") {
        const bus = ac.createGain(); bus.connect(ac.destination);
        // η μουσική χαμηλώνει όσο ακούγεται η φωνή
        bus.gain.setValueAtTime(1, 0);
        for (const w of words) { bus.gain.setTargetAtTime(0.35, Math.max(0, w.start - 0.05), 0.05); bus.gain.setTargetAtTime(1, w.end + 0.2, 0.25); }
        const chords = [[261.6, 329.6, 392], [220, 261.6, 329.6], [174.6, 220, 261.6], [196, 246.9, 293.7]];
        for (let n = 0, t = 0; t < length; n++, t += 2.4) {
          for (const f of chords[n % 4]) tone(f, t, 2.6, 0.025, "triangle", null, bus);
          tone(chords[n % 4][0] / 2, t, 2.4, 0.05, "sine", null, bus);
          for (let k = 0; k < 4; k++) tone(chords[n % 4][k % 3] * 2, t + k * 0.6, 0.3, 0.018, "sine", null, bus);
        }
      }
      for (const [i, b] of beats.entries()) {
        if (i) tone(260, Math.max(0, b.start - 0.15), 0.3, 0.06, "sine", 900); // whoosh
        for (const x of [b.prop, b.prop2, b.info]) if (x) tone(520, x.at, 0.14, 0.12, "sine", 1100); // pop
      }
      const mixed = await ac.startRendering();
      return padStart(mixed, 0);
    }

    function speaking(t) { return state.words.some((w) => t >= w.start - 0.05 && t < w.end + 0.08); }

    // ===== Κάρτες πληροφορίας =====
    const INFO_TYPES = { "": "None", number: "Big number", list: "List", compare: "A vs B" };
    function normalizeInfo(raw) {
      if (!raw || !INFO_TYPES[raw.type]) return null;
      const items = (Array.isArray(raw.items) ? raw.items : []).map((x) => String(x).trim().slice(0, 28)).filter(Boolean).slice(0, 3);
      return items.length ? { type: raw.type, items } : null;
    }
    function timeInfo(beat, words) {
      if (!beat.info) return;
      const first = words.find((w) => w.start >= beat.start);
      beat.info = { ...beat.info, at: (first?.start ?? beat.start) + 0.2 };
    }

    function drawInfo() {
      const b = state.beats[beatIndex()];
      if (!b?.info || !state.audioEl) return;
      const { type, items, at } = b.info, t = state.audioEl.currentTime - at;
      if (t < 0) return;
      const k = smooth(0, 0.35, t), rows = type === "list" ? items.length : 2;
      const h = type === "list" ? 40 + rows * 62 : 220, y = 1125 - h + (1 - k) * 60;
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = k;
      ctx.fillStyle = "rgba(12,14,24,0.88)"; ctx.beginPath(); ctx.roundRect(60, y, 600, h, 28); ctx.fill();
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      const text = (s, x, ty, size, color, max = 540) => { ctx.fillStyle = color; ctx.font = `800 ${size}px system-ui, sans-serif`; ctx.fillText(s, x, ty, max); };
      if (type === "number") {
        const m = items[0].match(/\d+(?:[.,]\d+)?/);
        let shown = items[0];
        if (m && t < 1) {
          const sep = m[0].includes(",") ? "," : ".", digits = m[0].split(sep)[1]?.length || 0;
          shown = items[0].replace(m[0], (Number(m[0].replace(",", ".")) * smooth(0, 1, t)).toFixed(digits).replace(".", sep));
        }
        text(shown, 360, y + 90, 108, "#ffc247");
        text(items[1] || "", 360, y + 178, 36, "#fff");
      } else if (type === "list") {
        items.forEach((s, i) => {
          if (t < i * 0.45) return;
          const ty = y + 52 + i * 62;
          ctx.fillStyle = "#ffc247"; ctx.beginPath(); ctx.arc(108, ty, 22, 0, Math.PI * 2); ctx.fill();
          text(String(i + 1), 108, ty + 2, 26, "#221700");
          ctx.textAlign = "left"; text(s, 148, ty + 2, 36, "#fff", 480); ctx.textAlign = "center";
        });
      } else {
        text(items[0], 210, y + 110, 42, "#ff8a7a", 250);
        text("vs", 360, y + 110, 30, "#aba5be");
        text(items[1] || "", 510, y + 110, 42, "#7ee0a8", 250);
      }
      ctx.restore();
    }

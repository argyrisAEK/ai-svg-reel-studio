// Εξαγωγή MP4 (H.264 + AAC) καρέ προς καρέ με WebCodecs/Mediabunny. Δεν εξαρτάται από την ταχύτητα της συσκευής.

    const FPS = 30;
    const recordLive = $("btnExport").onclick; // η παλιά εγγραφή, μόνο ως εφεδρεία
    const liveMouthLevel = mouthLevel;

    // Χωρίς ζωντανό analyser: η ένταση βγαίνει από τα δείγματα του ήχου
    mouthLevel = function () {
      const o = state.offline;
      if (!o) return liveMouthLevel();
      if (!o.samples) return null;
      const end = Math.floor(state.audioEl.currentTime * o.rate), d = o.samples.subarray(Math.max(0, end - 2048), Math.max(1, end));
      let sum = 0;
      for (const v of d) sum += v * v;
      return Math.min(1, Math.sqrt(sum / d.length) * 128 / 30);
    };

    function loadScript(src) {
      return new Promise((resolve, reject) => {
        const s = Object.assign(document.createElement("script"), { src, onload: resolve, onerror: () => reject(new Error("Could not load " + src)) });
        document.head.appendChild(s);
      });
    }

    async function canMakeMp4() {
      if (!window.VideoEncoder || !window.Mediabunny) return false;
      if (!(await Mediabunny.canEncodeVideo("avc", { width: canvas.width, height: canvas.height }))) return false;
      if (!state.audioBlob || !state.audioEl) return true;
      if (await Mediabunny.canEncodeAudio("aac")) return true;
      // π.χ. Firefox ή Linux: κωδικοποιητής AAC σε WebAssembly
      if (!window.MediabunnyAacEncoder) await loadScript("js/vendor/mediabunny-aac-encoder.min.js");
      MediabunnyAacEncoder.registerAacEncoder();
      return Mediabunny.canEncodeAudio("aac");
    }

    function audioSlice(buffer, from, length) {
      const part = new AudioBuffer({ length, numberOfChannels: buffer.numberOfChannels, sampleRate: buffer.sampleRate });
      for (let c = 0; c < buffer.numberOfChannels; c++) part.copyToChannel(buffer.getChannelData(c).subarray(from, from + length), c);
      return part;
    }

    // Κάποιοι browsers δηλώνουν ότι κωδικοποιούν H.264 αλλά κολλάνε: δεν περιμένουμε για πάντα
    const STALL = "The MP4 encoder stopped responding";
    function within(promise, ms = 20000) {
      let timer;
      return Promise.race([promise, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(STALL)), ms); })])
        .finally(() => clearTimeout(timer));
    }

    async function renderMp4() {
      const M = Mediabunny, live = state.audioEl;
      const audio = live && state.audioBlob ? await audioContext().decodeAudioData(await state.audioBlob.arrayBuffer()) : null;
      const duration = audio ? audio.duration : state.rig.duration;
      const output = new M.Output({ format: new M.Mp4OutputFormat({ fastStart: "in-memory" }), target: new M.BufferTarget() });
      const video = new M.CanvasSource(canvas, { codec: "avc", fullCodecString: "avc1.42E01F", bitrate: 5e6, keyFrameInterval: 2 });
      output.addVideoTrack(video, { frameRate: FPS });
      const sound = audio ? new M.AudioBufferSource({ codec: "aac", bitrate: 128e3 }) : null;
      if (sound) output.addAudioTrack(sound);
      live?.pause();
      state.offline = audio ? { samples: audio.getChannelData(0), rate: audio.sampleRate } : {};
      const clock = { currentTime: 0, paused: false, duration }; // ό,τι διαβάζει η σχεδίαση από τον ήχο
      if (live) state.audioEl = clock;
      state.transition = state.test = null;
      state.smoothAt = undefined;
      try {
        await within(output.start());
        const frames = Math.ceil(duration * FPS);
        let sent = 0;
        for (let i = 0; i < frames; i++) {
          throwIfCancelled();
          const t = i / FPS;
          clock.currentTime = state.time = t;
          drawStage(t);
          await within(video.add(t, 1 / FPS));
          // ήχος σε κομμάτια του 1 δευτερολέπτου, παράλληλα με την εικόνα
          while (sound && sent < audio.length && sent / audio.sampleRate <= t) {
            const length = Math.min(audio.sampleRate, audio.length - sent);
            await within(sound.add(audioSlice(audio, sent, length)));
            sent += length;
          }
          if (i % 6 === 0) await new Promise((r) => setTimeout(r)); // να ανανεώνεται η οθόνη
        }
        await within(output.finalize(), 45000);
        return new Blob([output.target.buffer], { type: "video/mp4" });
      } catch (e) {
        within(output.cancel(), 3000).catch(() => {}); // δεν περιμένουμε κολλημένο κωδικοποιητή
        throw e;
      } finally {
        state.offline = null;
        if (live) { state.audioEl = live; live.currentTime = 0; live.play().catch(() => {}); }
      }
    }

    $("btnExport").onclick = () => busy(async () => {
      if (!state.rig) throw new Error("There is nothing to export yet.");
      if (state.exporting) return;
      setWorkflowStep(3);
      let ok = false;
      try { ok = $("exportMode").value !== "live" && await within(canMakeMp4()); } catch (e) { log("MP4 check failed: " + e.message); }
      if (!ok) {
        log("Recording live; the file may not play on every phone.");
        return recordLive();
      }
      state.exporting = true;
      try {
        setStatus("Creating your MP4… You can keep this tab open.");
        const blob = await renderMp4(), link = $("downloadLink");
        if (link.href.startsWith("blob:")) URL.revokeObjectURL(link.href);
        link.href = URL.createObjectURL(blob);
        link.download = "ai-reel.mp4";
        link.style.display = "inline-block";
        link.textContent = `Save ai-reel.mp4 (${(blob.size / 1048576).toFixed(1)} MB)`;
        setStatus("Export complete. Press “Save ai-reel.mp4”.", "ok");
      } catch (e) {
        if (e.message !== STALL) throw e;
        // θυμόμαστε ότι εδώ δεν δουλεύει και συνεχίζουμε με ζωντανή εγγραφή
        $("exportMode").value = "live";
        try { localStorage.setItem("reel-export", "live"); } catch {}
        log(STALL + ". Switching to live recording.");
        state.exporting = false;
        return recordLive();
      } finally {
        state.exporting = false;
      }
    }, $("btnExport"));

    try { if (localStorage.getItem("reel-export") === "live") $("exportMode").value = "live"; } catch {}
    $("exportMode").onchange = () => { try { localStorage.setItem("reel-export", $("exportMode").value); } catch {} };

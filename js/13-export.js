// Deterministic MP4 export with WebCodecs + Mediabunny.
// Canvas frames and the exact preview audio asset are encoded on one timeline.

const EXPORT_FPS = 30;
const liveExportHandler = $("btnExport").onclick;
const liveMouthLevel = mouthLevel;

mouthLevel = function () {
  const offline = state.offline;
  if (!offline) return liveMouthLevel();
  if (!offline.samples) return null;

  const end = Math.floor((state.audioEl?.currentTime || 0) * offline.rate);
  const from = Math.max(0, end - 2048);
  const to = Math.max(from + 1, end);
  const samples = offline.samples.subarray(from, to);

  if (!samples.length) return 0;

  let sum = 0;
  for (const sample of samples) sum += sample * sample;
  return Math.min(1, Math.sqrt(sum / samples.length) * 128 / 30);
};

function loadExportScript(src) {
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = src;
    script.onload = resolve;
    script.onerror = () => reject(new Error("Could not load " + src));
    document.head.appendChild(script);
  });
}

async function canExportMp4() {
  if (!window.VideoEncoder || !window.Mediabunny) return false;

  const M = window.Mediabunny;
  const videoSupported = await M.canEncodeVideo("avc", {
    width: canvas.width,
    height: canvas.height
  });

  if (!videoSupported) return false;

  // If a preview has audio, the exact Blob used by that preview is mandatory.
  if (state.audioEl && !(state.audioBlob instanceof Blob)) {
    throw new Error(
      "The preview audio source is missing. Rebuild the voice track before exporting."
    );
  }

  if (!state.audioEl) return true;

  if (await M.canEncodeAudio("aac")) return true;

  // AAC fallback for browsers without a native AAC WebCodecs encoder.
  if (!window.MediabunnyAacEncoder) {
    await loadExportScript("js/vendor/mediabunny-aac-encoder.min.js");
  }

  if (!window.MediabunnyAacEncoder) return false;

  window.MediabunnyAacEncoder.registerAacEncoder();
  return M.canEncodeAudio("aac");
}

function copyAudioSegment(buffer, start, length) {
  const segment = new AudioBuffer({
    length,
    numberOfChannels: buffer.numberOfChannels,
    sampleRate: buffer.sampleRate
  });

  for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
    const samples = buffer.getChannelData(channel).subarray(start, start + length);
    segment.copyToChannel(samples, channel);
  }

  return segment;
}

function withExportTimeout(promise, ms, message) {
  let timer;

  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(message)), ms);
    })
  ]).finally(() => clearTimeout(timer));
}

async function renderMobileMp4() {
  const M = window.Mediabunny;
  const liveAudio = state.audioEl;
  const snapshot = {
    audioEl: liveAudio,
    time: state.time,
    playing: state.playing,
    audioTime: liveAudio?.currentTime ?? 0,
    wasAudioPlaying: Boolean(liveAudio && !liveAudio.paused),
    transition: state.transition,
    test: state.test,
    smoothAt: state.smoothAt,
    offline: state.offline
  };

  let output = null;
  let outputStarted = false;

  try {
    let audio = null;

    if (liveAudio) {
      if (!(state.audioBlob instanceof Blob)) {
        throw new Error("The audio file required for MP4 export is unavailable.");
      }

      audio = await audioContext().decodeAudioData(
        await state.audioBlob.arrayBuffer()
      );

      if (!Number.isFinite(audio.duration) || audio.duration <= 0) {
        throw new Error("The audio track has an invalid duration.");
      }
    }

    const duration = audio ? audio.duration : Number(state.rig.duration);

    if (!Number.isFinite(duration) || duration <= 0 || duration > 90.5) {
      throw new Error("The video duration is invalid or exceeds 90 seconds.");
    }

    output = new M.Output({
      format: new M.Mp4OutputFormat({ fastStart: "in-memory" }),
      target: new M.BufferTarget()
    });

    const video = new M.CanvasSource(canvas, {
      codec: "avc",
      fullCodecString: "avc1.42E01F",
      bitrate: 5_000_000,
      keyFrameInterval: 2
    });

    output.addVideoTrack(video, { frameRate: EXPORT_FPS });

    const sound = audio
      ? new M.AudioBufferSource({ codec: "aac", bitrate: 192_000 })
      : null;

    if (sound) output.addAudioTrack(sound);

    liveAudio?.pause();

    state.offline = audio
      ? { samples: audio.getChannelData(0), rate: audio.sampleRate }
      : null;

    const clock = {
      currentTime: 0,
      paused: false,
      duration
    };

    if (liveAudio) state.audioEl = clock;

    state.time = 0;
    state.transition = null;
    state.test = null;
    state.smoothAt = undefined;
    state.exporting = true;
    state.frameExporting = true;

    await withExportTimeout(
      output.start(),
      20_000,
      "The MP4 output could not be initialized."
    );
    outputStarted = true;

    const totalFrames = Math.ceil(duration * EXPORT_FPS);
    let audioFramesSent = 0;

    for (let frame = 0; frame < totalFrames; frame++) {
      throwIfCancelled();

      const timestamp = frame / EXPORT_FPS;
      clock.currentTime = timestamp;
      state.time = timestamp;

      // Render exactly one deterministic frame before giving it to the encoder.
      drawStage(timestamp);

      await withExportTimeout(
        video.add(timestamp, 1 / EXPORT_FPS),
        20_000,
        "The H.264 video encoder stopped responding."
      );

      // Feed audio sequentially in one-second chunks on the same timeline.
      while (
        sound &&
        audioFramesSent < audio.length &&
        audioFramesSent / audio.sampleRate <= timestamp
      ) {
        const length = Math.min(
          audio.sampleRate,
          audio.length - audioFramesSent
        );

        await withExportTimeout(
          sound.add(copyAudioSegment(audio, audioFramesSent, length)),
          20_000,
          "The AAC audio encoder stopped responding."
        );

        audioFramesSent += length;
      }

      if (frame % EXPORT_FPS === 0) {
        const percent = Math.min(99, Math.round((frame / totalFrames) * 100));
        setStatus(`Encoding mobile MP4… ${percent}% · ${timestamp.toFixed(1)}s / ${duration.toFixed(1)}s`);
        await new Promise(resolve => setTimeout(resolve, 0));
      }
    }

    await withExportTimeout(
      output.finalize(),
      90_000,
      "The MP4 encoder did not finish in time."
    );

    const encoded = output.target?.buffer;

    if (!(encoded instanceof ArrayBuffer) || encoded.byteLength < 1024) {
      throw new Error("The MP4 encoder returned an empty or invalid file.");
    }

    return new Blob([encoded], { type: "video/mp4" });

  } catch (error) {
    if (output && outputStarted) {
      try {
        await withExportTimeout(
          output.cancel(),
          3_000,
          "MP4 encoder cancellation timed out."
        );
      } catch {}
    }

    throw error;

  } finally {
    state.audioEl = snapshot.audioEl;
    state.time = snapshot.time;
    state.playing = snapshot.playing;
    state.transition = snapshot.transition;
    state.test = snapshot.test;
    state.smoothAt = snapshot.smoothAt;
    state.offline = snapshot.offline;
    state.frameExporting = false;
    state.exporting = false;

    if (liveAudio) {
      try {
        liveAudio.currentTime = snapshot.audioTime;
      } catch {}

      if (snapshot.wasAudioPlaying) {
        liveAudio.play().catch(() => {});
      } else {
        liveAudio.pause();
      }
    }
  }
}

function downloadMp4(blob) {
  if (!(blob instanceof Blob) || blob.size < 1024) {
    throw new Error("The MP4 file is empty.");
  }

  const link = $("downloadLink");

  if (link.href && link.href.startsWith("blob:")) {
    URL.revokeObjectURL(link.href);
  }

  link.href = URL.createObjectURL(blob);
  link.download = "ai-reel-mobile.mp4";
  link.style.display = "inline-block";
  link.textContent =
    `Save ai-reel-mobile.mp4 (${(blob.size / 1048576).toFixed(2)} MB)`;

  setStatus("Mobile-compatible MP4 ready. Save the file to test it on your phone.", "ok");
}

// Cross-browser export: deterministic MP4 when WebCodecs is available;
// otherwise use the browser's native MediaRecorder format (normally WebM in Firefox).
async function recordWithMediaRecorder() {
  const audio = state.audioEl;
  if (!canvas.captureStream || !window.MediaRecorder) {
    throw new Error("This browser does not support canvas video recording.");
  }

  const candidates = [
    "video/mp4;codecs=avc1.42E01F,mp4a.40.2",
    "video/mp4;codecs=avc1,mp4a.40.2",
    "video/webm;codecs=vp9,opus",
    "video/webm;codecs=vp8,opus",
    "video/webm"
  ];
  const mimeType = candidates.find(type => {
    try { return MediaRecorder.isTypeSupported(type); } catch { return false; }
  });
  if (!mimeType) throw new Error("This browser does not expose a supported MP4 or WebM recording format.");

  const stream = canvas.captureStream(EXPORT_FPS);
  if (audio) {
    const audioTracks = state.dest?.stream?.getAudioTracks?.() || [];
    audioTracks.forEach(track => stream.addTrack(track));
  }

  const chunks = [];
  let recorder;
  try {
    recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 6_000_000 });
  } catch (error) {
    stream.getTracks().forEach(track => track.stop());
    throw new Error("The browser could not initialize its video recorder: " + error.message);
  }

  const actualType = recorder.mimeType || mimeType;
  const extension = actualType.toLowerCase().startsWith("video/mp4") ? "mp4" : "webm";
  const duration = audio && Number.isFinite(audio.duration) && audio.duration > 0
    ? audio.duration
    : Number(state.rig.duration);
  if (!Number.isFinite(duration) || duration <= 0) {
    stream.getTracks().forEach(track => track.stop());
    throw new Error("The video duration is invalid.");
  }

  const previous = {
    time: state.time,
    playing: state.playing,
    audioTime: audio?.currentTime ?? 0,
    audioPaused: audio?.paused ?? true,
    audioLoop: audio?.loop
  };

  let stopTimer;
  const completed = new Promise((resolve, reject) => {
    recorder.addEventListener("dataavailable", event => {
      if (event.data?.size) chunks.push(event.data);
    });
    recorder.addEventListener("stop", resolve, { once: true });
    recorder.addEventListener("error", event => {
      reject(new Error("Recording failed: " + (event.error?.message || "unknown error")));
    }, { once: true });
  });

  try {
    state.playing = true;
    state.time = 0;
    if (audio) {
      audio.loop = false;
      audio.currentTime = 0;
      try { await audio.play(); } catch {
        throw new Error("Audio playback was blocked. Press play once, then retry the export.");
      }
    }

    setStatus(`Recording ${extension.toUpperCase()} in real time for ${duration.toFixed(1)}s. Keep this tab active…`);
    recorder.start(1000);
    stopTimer = setTimeout(() => {
      if (recorder.state !== "inactive") recorder.stop();
    }, duration * 1000 + 300);

    await withExportTimeout(completed, (duration + 15) * 1000,
      "The recording did not finish. Keep the app in the foreground and try again.");
    const blob = new Blob(chunks, { type: actualType.split(";")[0] });
    if (blob.size < 1024) throw new Error("The recorder produced an empty or invalid video file.");

    const link = $("downloadLink");
    if (link.href?.startsWith("blob:")) URL.revokeObjectURL(link.href);
    link.href = URL.createObjectURL(blob);
    link.download = `ai-rigged-reel.${extension}`;
    link.style.display = "inline-block";
    link.textContent = `Download ${link.download} (${(blob.size / 1048576).toFixed(2)} MB)`;
    setStatus(`Export complete: ${extension.toUpperCase()} · ${(blob.size / 1048576).toFixed(2)} MB`, "ok");
    if (extension === "webm") {
      log("This browser exported WebM. For MP4, use a browser with H.264/AAC WebCodecs support.");
    }
  } finally {
    clearTimeout(stopTimer);
    if (recorder.state !== "inactive") {
      try { recorder.stop(); } catch {}
    }
    stream.getTracks().forEach(track => track.stop());
    state.time = previous.time;
    state.playing = previous.playing;
    if (audio) {
      audio.loop = previous.audioLoop;
      try { audio.currentTime = previous.audioTime; } catch {}
      if (previous.audioPaused) audio.pause();
      else audio.play().catch(() => {});
    }
  }
}

$("btnExport").onclick = () => busy(async () => {
  if (!state.rig) throw new Error("There is nothing to export yet.");
  if (state.exporting) return;

  setWorkflowStep(3);
  state.exporting = true;
  try {
    const mode = $("exportMode")?.value || "auto";
    let supported = false;

    if (mode !== "live" && window.VideoEncoder && window.Mediabunny) {
      setStatus("Checking H.264 and AAC encoder support…");
      try {
        supported = await withExportTimeout(
          canExportMp4(), 20_000, "Checking MP4 encoder support timed out."
        );
      } catch (error) {
        log("MP4 capability check: " + (error.message || error));
      }
    }

    if (supported) {
      setStatus("Preparing H.264 + AAC MP4…");
      const blob = await renderMobileMp4();
      downloadMp4(blob);
    } else {
      if (mode !== "live") {
        log("Frame-by-frame MP4 encoding is unavailable here; switching to native browser recording.");
      }
      await recordWithMediaRecorder();
    }
  } catch (error) {
    log("Video export: " + (error.message || error));
    throw error;
  } finally {
    state.exporting = false;
    state.frameExporting = false;
  }
}, $("btnExport"));

try {
  if (localStorage.getItem("reel-export") === "live") {
    $("exportMode").value = "live";
  }
} catch {}

$("exportMode").onchange = () => {
  try {
    localStorage.setItem("reel-export", $("exportMode").value);
  } catch {}
};

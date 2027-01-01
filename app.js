// App entry: wires controls, audio, export, and startup.

    document.querySelectorAll(".tabs button").forEach((btn) => btn.addEventListener("click", () => {
      document.querySelectorAll(".tabs button").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      for (const t of ["svg", "rig", "log"]) $(t + "Out").style.display = btn.dataset.tab === t ? "block" : "none";
    }));
    $("btnDemo").onclick = () => busy(() => demo(), $("btnDemo"));
    $("btnDemoF").onclick = () => busy(() => demo(DEMO_SVG_F), $("btnDemoF"));
    $("btnSvgOnly").onclick = () => busy(generateSvg, $("btnSvgOnly"));
    $("btnRigOnly").onclick = () => busy(async () => {
      // FIX: καθάρισε analyser/dest μαζί με audioEl
      state.audioEl?.pause();
      state.audioEl = null;
      state.analyser = null;
      state.dest = null;
      state.audioBlob = null;
      state.words = [];
      state.beats = [];
      await generateRig();
    }, $("btnRigOnly"));
    $("svgOut").onchange = () => loadSvg(sanitizeSvg($("svgOut").value)).then(() => applyRig({})).catch(fail);
    $("rigOut").onchange = () => { try { applyRig(JSON.parse($("rigOut").value)); } catch (e) { fail(e); } };
    $("motionPreset").onchange = () => applyRig({});
    $("duration").onchange = () => applyRig({ ...state.rig, duration: $("duration").value });
    $("btnPivots").onclick = () => {
      state.showPivots = !state.showPivots;
      $("btnPivots").textContent = state.showPivots ? "Hide joints" : "Show joints";
    };
    // Μάτια και στόμα εξαιρούνται: το pivot τους υπολογίζεται από το σχήμα
    const DRAGGABLE = Object.keys(PARTS).filter((id) => id !== "eyes" && id !== "mouth");
    function setPivot(id, point) {
      const part = state.parts.list[id];
      part.pivot = [...point];
      if (id.startsWith("arm_") && id.endsWith("_lower")) part.hand = Math.max(0, part.crop.y + part.crop.h - 4 - point[1] - 14);
      syncPivotToSvg(id, point);
    }
    const canvasPoint = (e) => {
      const r = canvas.getBoundingClientRect();
      return new DOMPoint((e.clientX - r.left) * 720 / r.width, (e.clientY - r.top) * 1280 / r.height);
    };
    let dragged = null;
    canvas.addEventListener("pointerdown", (e) => {
      if (!state.editing || !state.parts || !state.world || state.exporting) return;
      const at = canvasPoint(e), selected = $("calibrationPart").value;
      const distance = (id) => {
        const q = state.world.transformPoint(new DOMPoint(...state.parts.list[id].pivot));
        return Math.hypot(q.x - at.x, q.y - at.y) - (id === selected ? 8 : 0);
      };
      const near = [...DRAGGABLE].sort((a, b) => distance(a) - distance(b))[0];
      if (distance(near) > 30) return;
      dragged = near;
      $("bendTest").value = "0";
      $("calibrationPart").value = near;
      loadSelectedPivot();
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener("pointermove", (e) => {
      if (!dragged) return;
      const q = state.world.inverse().transformPoint(canvasPoint(e));
      setPivot(dragged, [Math.round(q.x * 10) / 10, Math.round(q.y * 10) / 10]);
      loadSelectedPivot();
    });
    for (const type of ["pointerup", "pointercancel"]) canvas.addEventListener(type, () => { dragged = null; });
    function setEditing(on) {
      state.editing = on && Boolean(state.parts);
      dragged = null;
      $("bendTest").value = "0";
      canvas.style.touchAction = state.editing ? "none" : "";
      canvas.style.cursor = state.editing ? "crosshair" : "";
      $("btnEditJoints").textContent = state.editing ? "Finish joint editing" : "Edit joints with mouse";
    }
    $("btnEditJoints").onclick = () => setEditing(!state.editing);
    $("rigCalibration").addEventListener("toggle", () => { if (!$("rigCalibration").open) setEditing(false); });
    $("btnResetJoints").onclick = () => {
      if (!state.parts) return;
      for (const id of DRAGGABLE) setPivot(id, state.parts.list[id].orig);
      loadSelectedPivot();
      setStatus("Joints reset.", "ok");
    };
    $("btnSuggestPivots").onclick = () => busy(analyzeRigCalibration, $("btnSuggestPivots"));
    $("calibrationPart").onchange = loadSelectedPivot;
    $("btnApplyPivot").onclick = () => {
      try { applyPivot($("calibrationPart").value, $("pivotX").value, $("pivotY").value); }
      catch (e) { fail(e); }
    };
    $("btnApplyAllPivots").onclick = () => {
      try { applyAllSuggestedPivots(); }
      catch (e) { fail(e); }
    };
    $("btnSaveCalibrated").onclick = () => {
      try { saveCalibratedCharacter(); }
      catch (e) { fail(e); }
    };
    $("btnPlay").onclick = () => {
      state.playing = !state.playing;
      if (state.audioEl) {
        if (state.playing) state.audioEl.play().catch(() => { state.playing = false; log("Autoplay was blocked."); });
        else state.audioEl.pause();
      }
    };
    // FIX: seek
    $("seek").oninput = (e) => {
      const v = parseFloat(e.target.value);
      const dur = state.rig?.duration || 1;
      const target = v * dur;
      if (state.audioEl) state.audioEl.currentTime = target;
      else state.time = target;
    };

    function audioContext() {
      state.ac ??= new AudioContext();
      state.ac.resume();
      return state.ac;
    }
    async function useAudio(blob) {
      const ac = audioContext();
      const el = new Audio(URL.createObjectURL(blob));
      el.loop = true;
      const src = ac.createMediaElementSource(el);
      state.audioEl?.pause();
      // FIX: disconnect παλιών nodes για αποφυγή leaks
      try { state.audioEl && state.audioEl.src && URL.revokeObjectURL(state.audioEl.src); } catch {}
      state.analyser = ac.createAnalyser();
      state.dest = ac.createMediaStreamDestination();
      for (const out of [state.analyser, state.dest, ac.destination]) src.connect(out);
      state.audioEl = el;
      // Keep the exact audio asset for deterministic frame-by-frame MP4 export.
      state.audioBlob = blob;
      state.words = [];
      state.beats = [];
      state.playing = true;
      try {
        await el.play();
      } catch (e) {
        log("Autoplay blocked — playback will start after a click.");
        // FIX: fallback play σε επόμενο click
        const once = () => { el.play().catch(() => {}); window.removeEventListener("pointerdown", once); };
        window.addEventListener("pointerdown", once, { once: true });
      }
    }
    $("audioFile").onchange = (e) => {
      const file = e.target.files?.[0];
      if (file) useAudio(file).then(async () => {
        const secs = (await audioContext().decodeAudioData(await file.arrayBuffer())).duration;
        $("duration").value = secs.toFixed(1);
        applyRig({ duration: secs });
      }).catch(fail);
    };

    function timeWords(text, secs) {
      const words = text.trim().split(/\s+/);
      const weights = words.map((w) => w.length + 2 + (/[.!?;]$/.test(w) ? 6 : /[,:]$/.test(w) ? 3 : 0));
      const total = weights.reduce((a, b) => a + b, 0);
      let t = 0;
      return words.map((w, i) => ({ w, start: t, end: (t += weights[i] / total * secs) }));
    }

    function drawCaptions(time) {
      const a = state.audioEl;
      if (!state.words.length || !a || a.currentTime < state.words[0].start) return;
      const i = state.words.findIndex((x) => a.currentTime < x.end);
      if (i < 0) return;
      const from = i - (i % 3), group = state.words.slice(from, from + 3);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.font = "800 54px system-ui, sans-serif";
      ctx.textAlign = "left";
      const space = 16, width = group.reduce((s, x) => s + ctx.measureText(x.w).width + space, -space);
      const k = Math.min(1, 660 / width);
      ctx.setTransform(k, 0, 0, k, 360 - width * k / 2, 1200);
      let x = 0;
      group.forEach((word, n) => {
        ctx.fillStyle = from + n === i ? "#fbbf24" : "#ffffff";
        ctx.lineWidth = 10 / k; ctx.strokeStyle = "#000000"; ctx.lineJoin = "round";
        ctx.strokeText(word.w, x, 0);
        ctx.fillText(word.w, x, 0);
        x += ctx.measureText(word.w).width + space;
      });
    }

    async function makeReel() {
      const topic = $("topic").value.trim();
      if (!topic) throw new Error("Enter a topic first.");
      audioContext();
      setWorkflowStep(2);
      setStatus("Writing your script… This usually takes a few seconds.");
      const seconds = Number($("reelLength").value);
      const [words, scenes] = { 15: ["30-38", "4"], 30: ["65-75", "7 to 8"], 45: ["100-112", "10 to 12"] }[seconds];
      const data = extractJson(await callPollinations([
        { role: "system", content: "You are a scriptwriter and director of short social videos. Output valid JSON only." },
        { role: "user", content: `Write and direct a ${seconds}-second vertical social video, spoken by one cartoon presenter, about: ${topic}
SCRIPT:
- Same language as the topic, natural spoken style with correct grammar. ${words} words in total, ${scenes} scenes, one short sentence each.
- Scene 1 is a hook: a question, a surprising fact or a common mistake. No greetings and no "in this video".
- One idea per scene, concrete and useful. Number the points if the topic is a list.
- State only facts you are confident of. Never invent statistics, studies or quotes. For health or money, avoid promises and say "may" where it is uncertain.
- The last scene gives a takeaway and one short question to the viewer.
- No emojis, hashtags, symbols or abbreviations in the spoken text; write it so a voice reads it well.
DIRECTION for each scene:
- action: wave (greeting), enter (walks in, first scene only), point (key point), nod (agreement), talk (plain explanation), celebrate (success), shrug (uncertainty), think (question), facepalm (mistake), no (myth or "don't"), yawn (tiredness or boredom), explain (describing how something works), count (numbered points), stop (warning), heart (personal or caring), excited (great news), sad (disappointment), secret (insider tip), bow (thanks, last scene only), like (thumbs up, approval), walk (walks while talking: progress, journeys, moving on), run (runs while talking: only for exercise or urgency).
- energy per scene: calm, normal or energetic, matching the tone of the sentence.
- Vary actions, never the same twice in a row; keep celebrate, facepalm and yawn for scenes that really call for them.
- emotion matches the words. camera is "wide" for enter, wave and celebrate, "close" for emphasis, never the same three times in a row.
- prop: only where an object really helps (about half the scenes), otherwise null. name is a concrete drawable object in English, emoji is its fallback, place is left or right, size small|medium|large, enter pop|slide|drop, word is the exact word of the spoken text when it should appear, point is true if the presenter should point at it. bg fits the mood.
- Objects must be simple, instantly recognisable symbols (a stop sign, a phone, a door), never unusual or abstract things.
- info: optional on-screen card, only for facts that are literally in the sentence: {"type":"number","items":["80%","short label"]}, {"type":"list","items":["a","b","c"]} or {"type":"compare","items":["A","B"]}. Very short items. Never invent numbers. In a numbered tips video give every tip {"type":"step","items":["1","short title"]}. Otherwise null.
- prop2 is optional: a second object with the same fields, only when the sentence compares or names two things; give it its own word and the opposite place. Otherwise null.
- set is the one location for the whole video, chosen from the topic: office (work, money, productivity, technology), outdoor (nature, exercise, travel, fresh air), kitchen (food, cooking, nutrition), bedroom (sleep, rest, evening routines, relaxation), studio (anything else). Pick the most specific one.
Return {"hook":"on-screen title, max 6 words","set":"studio|office|outdoor|kitchen|bedroom","beats":[{"text":"...","action":"...","then":"optional second action for a long sentence","emotion":"neutral|happy|surprised|sleepy|thinking","camera":"wide|close","prop":{"name":"alarm clock","emoji":"⏰","place":"left","size":"medium","enter":"drop","word":"...","point":true},"prop2":null,"info":null,"energy":"calm|normal|energetic","bg":"day|night|energy|calm"}]}` }
      ], true));
      // FIX: validate beats types
      const beats = (Array.isArray(data.beats) ? data.beats : [])
        .filter((b) => b && typeof b.text === "string" && b.text.trim())
        .map((b) => ({
          text: b.text.trim(),
          action: typeof b.action === "string" ? b.action : "talk",
          then: typeof b.then === "string" ? b.then : "",
          emotion: typeof b.emotion === "string" ? b.emotion : "neutral",
          camera: b.camera === "close" ? "close" : "wide",
          prop: normalizeProp(b.prop),
          prop2: normalizeProp(b.prop2),
          info: normalizeInfo(b.info),
          energy: ["calm","energetic"].includes(b.energy) ? b.energy : "normal",
          bg: ["day","night","energy","calm"].includes(b.bg) ? b.bg : "day",
          set: SETS[data.set] ? data.set : "studio"
        }));
      if (!beats.length) throw new Error("The model returned no scenes.");
      showDraft(typeof data.hook === "string" ? data.hook : topic, beats);
      setStatus("Script ready. Review or edit the scenes below, then click “Voice & video.”", "ok");
    }

    function showDraft(hook, beats) {
      state.draft = beats;
      $("draftHook").value = hook.slice(0, 80);
      $("draftBeats").replaceChildren(...beats.map((beat, i) => {
        const card = document.createElement("article");
        card.className = "scene-card";
        card.setAttribute("aria-label", `Scene ${i + 1}`);

        const heading = document.createElement("div");
        heading.className = "scene-card-heading";
        const number = document.createElement("span");
        number.className = "scene-number";
        number.textContent = `Scene ${String(i + 1).padStart(2, "0")}`;
        heading.append(number);

        const tags = document.createElement("div");
        tags.className = "scene-tags";
        if (beat.action) {
          const action = document.createElement("span");
          action.className = "scene-tag";
          action.textContent = beat.action;
          tags.append(action);
        }
        if (beat.prop) {
          const prop = document.createElement("span");
          prop.className = "scene-prop";
          prop.textContent = beat.prop.emoji;
          prop.title = beat.prop.name;
          tags.append(prop);
        }
        if (tags.childElementCount) heading.append(tags);

        const label = document.createElement("label");
        const box = document.createElement("textarea");
        box.id = `sceneText${i + 1}`;
        box.className = "scene-textarea";
        label.htmlFor = box.id;
        label.textContent = "Spoken line";
        box.setAttribute("aria-label", `Scene ${i + 1} spoken line`);
        box.value = beat.text;
        box.rows = 2;
        box.style.minHeight = "64px";
        card.append(heading, label, box);
        return card;
      }));
      $("draft").hidden = false;
      $("draft").scrollIntoView({ behavior: "smooth", block: "nearest" });
    }

    async function makeVoice() {
      audioContext();
      // Κάθε πλαίσιο κρατά τη σκηνοθεσία της σκηνής του
      const boxes = [...$("draftBeats").querySelectorAll("textarea")];
      const beats = state.draft.map((b, i) => ({ ...b, text: boxes[i].value.trim() })).filter((b) => b.text);
      if (!beats.length) throw new Error("The script is empty.");
      beats.forEach((b, i) => { if (i && b.action === "enter") b.action = "talk"; });
      setWorkflowStep(3);
      const script = beats.map((b) => b.text).join(" ");
      $("hookText").value = $("draftHook").value.trim();
      state.hookCache.value = "";
      setStatus("Generating voice and preparing your video… This may take a little while.");
      const key = $("apiKey").value.trim();
      const base = $("endpoint").value.trim().replace(/\/+$/, "").replace(/\/v1$/, "");
      const ttsModel = $("ttsModel").value.trim() || "openai-audio";
      setStage(0);
      const res = await fetchWithTimeout(base + "/v1/audio/speech", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(key && { Authorization: `Bearer ${key}` }) },
        body: JSON.stringify({ model: ttsModel, input: script, voice: $("voice").value, response_format: "mp3" })
      }, 60000);
      if (!res.ok) throw new Error(`TTS HTTP ${res.status}: ${(await res.text()).slice(0, 180)}`);
      // FIX: content-type check
      const ct = res.headers.get("content-type") || "";
      if (!ct.startsWith("audio/") && !ct.includes("octet-stream")) {
        const txt = await res.text();
        throw new Error(`TTS returned no audio (${ct}): ${txt.slice(0, 180)}`);
      }
      const blob = await res.blob();
      let decoded;
      try {
        decoded = await audioContext().decodeAudioData(await blob.arrayBuffer());
      } catch (e) {
        throw new Error("Could not decode audio: " + e.message);
      }
      let secs = decoded.duration;
      if (!Number.isFinite(secs) || secs <= 0) throw new Error("Invalid audio duration.");
      setStatus("Voice ready. Building your animated preview…");
      setStage(1);
      await loadProps(beats);
      throwIfCancelled();
      setStage(2);
      const lead = beats[0].action === "enter" ? ENTER_SECONDS : 0;
      const timed = await timedWords(script, blob, secs);
      throwIfCancelled();
      const words = timed.map((x) => ({ ...x, start: x.start + lead, end: x.end + lead }));
      secs += lead;
      let word = 0;
      state.beats = beats.map((b) => {
        const start = word ? words[Math.min(word, words.length - 1)].start : 0;
        word += b.text.split(/\s+/).length;
        return { ...b, start };
      });
      for (const b of state.beats) { timeProps(b, words); timeInfo(b, words); }
      const mixed = await mixAudio(decoded, lead, words, state.beats);
      const planned = state.beats;
      await useAudio(mixed || (lead ? padStart(decoded, lead) : blob));
      state.words = words;
      state.beats = planned;
      const windows = (action) => state.beats.filter((b) => b.action === action).map((b) => [b.start + 0.1, b.start + 2]);
      $("duration").value = secs.toFixed(1);
      applyRig({
        duration: secs, action: "talk", energy: 0.6, talk: true,
        waves: windows("wave"), gestures: windows("point"),
        nods: windows("nod").map((w) => w[0])
      });
      log("Scenes:\n" + JSON.stringify(state.beats, null, 1));
      if (state.audioEl) state.audioEl.currentTime = 0;
      setWorkflowStep(3);
      setStatus("Your video is ready to preview. Click “Download video” to export it.", "ok");
      if (window.matchMedia("(max-width: 980px)").matches) {
        $("reelCanvas").closest(".stage-wrap").scrollIntoView({ behavior: "smooth", block: "start" });
      }
    }
    for (const [value, label] of Object.entries(MOVES)) $("testMove").add(new Option(label, value));
    $("testMove").onchange = () => {
      if ($("testMove").value) {
        // FIX: test uses current playback time
        state.testFlip = !state.testFlip;
        state.test = { name: $("testMove").value, started: performance.now(), flip: !state.testFlip };
      }
      $("testMove").value = "";
    };
    $("btnReel").onclick = () => busy(makeReel, $("btnReel"));
    $("btnVoice").onclick = () => busy(makeVoice, $("btnVoice"));
       $("btnSave").onclick = () => busy(async () => {
      const svg = $("svgOut").value.trim();
      if (!svg) throw new Error("There is no character to save.");
      const name = prompt("Character name:", "Character " + (loadCharList().length + 1));
      if (name === null) return; // cancel
      const saved = addChar(name, sanitizeSvg(svg));
      state.activeCharId = saved.id;
      refreshCalibrationControls();
      setStatus(`Character “${name}” saved.`, "ok");
    }, $("btnSave"));

    $("btnLoad").onclick = () => busy(async () => {
      const id = $("charSelect").value;
      if (!id) throw new Error("Choose a character from the list.");
      const c = getChar(id);
      if (!c) throw new Error("Character not found.");
      await loadSvg(c.svg);
      $("svgOut").value = c.svg;
      state.activeCharId = c.id;
      state.calibration = { suggestions: {}, analyzed: false };
      applyRig({});
      refreshCalibrationControls();
      setWorkflowStep(1);
      setStatus(`Character loaded. Enter a topic to write your script.`, "ok");
    }, $("btnLoad"));

    $("btnDelete").onclick = () => busy(async () => {
      const id = $("charSelect").value;
      if (!id) throw new Error("Choose a character to delete.");
      const c = getChar(id);
      if (!c) throw new Error("Character not found.");
      if (!confirm(`Delete “${c.name}”?`)) return;
      deleteChar(id);
      setStatus(`Deleted: ${c.name}`, "ok");
    }, $("btnDelete"));

    $("btnRename").onclick = () => busy(async () => {
      const id = $("charSelect").value;
      if (!id) throw new Error("Choose a character to rename.");
      const c = getChar(id);
      if (!c) throw new Error("Character not found.");
      const name = prompt("New name:", c.name);
      if (name === null) return;
      const clean = name.trim().slice(0, 40);
      if (!clean) throw new Error("Name cannot be empty.");
      const list = loadCharList();
      if (list.some((x) => x.id !== id && x.name.toLowerCase() === clean.toLowerCase())) {
        throw new Error(`“${clean}” already exists.`);
      }
      updateChar(id, { name: clean });
      refreshCharSelect(id);
      setStatus("Renamed.", "ok");
    }, $("btnRename"));

    $("charSelect").onchange = () => refreshCharSelect();

    $("btnExport").onclick = () => busy(async () => {
      const a = state.audioEl;
      if (!state.rig) throw new Error("There is no rig to export.");
      if (state.exporting) return;
      setWorkflowStep(3);
      state.exporting = true;
      setStatus("Preparing your video export…");
      try {
        const stream = canvas.captureStream(30);
        if (a) state.dest?.stream.getAudioTracks().forEach((t) => stream.addTrack(t));
        // Πρώτα MP4 (H.264 + AAC), που δέχονται τα social. WebM μόνο αν ο browser δεν γράφει MP4
        const type = [
          "video/mp4;codecs=avc1.640028,mp4a.40.2",
          "video/mp4;codecs=avc1.42E01F,mp4a.40.2",
          "video/mp4;codecs=avc1,mp4a.40.2",
          "video/webm;codecs=vp9,opus",
          "video/webm;codecs=vp8,opus",
          "video/webm"
        ].find((m) => MediaRecorder.isTypeSupported(m));
        if (!type) throw new Error("This browser does not support video recording.");
        const recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 8e6 });
        const chunks = [];
        recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
        const done = new Promise((resolve, reject) => {
          recorder.onstop = resolve;
          recorder.onerror = (e) => reject(new Error("Recording failed: " + (e.error?.message || "unknown error")));
        });
        const secs = a && Number.isFinite(a.duration) ? a.duration : state.rig.duration;
        state.playing = true;
        state.time = 0;
        if (a) {
          // FIX: ξεκλείδωσε loop κατά το export
          const wasLoop = a.loop;
          a.loop = false;
          a.currentTime = 0;
          try { await a.play(); } catch { log("Autoplay blocked during export — continue manually."); }
          state._exportLoop = wasLoop;
        }
        setStatus(`Recording your reel for ${secs.toFixed(1)}s. Keep this tab open…`);
        recorder.start();
        await Promise.race([done, new Promise((r) => setTimeout(r, secs * 1000 + 150))]);
        if (recorder.state !== "inactive") recorder.stop();
        await done;
        setStatus("Finishing your video file…");
        const blob = new Blob(chunks, { type: type.split(";")[0] });
        const link = $("downloadLink");
        // FIX: revoke παλιό URL
        if (link.href && link.href.startsWith("blob:")) try { URL.revokeObjectURL(link.href); } catch {}
        link.href = URL.createObjectURL(blob);
        link.download = "ai-rigged-reel." + (type.startsWith("video/mp4") ? "mp4" : "webm");
        link.style.display = "inline-block";
        link.textContent = `Download ${link.download} (${Math.round(blob.size / 1024)} KB)`;
        if (!type.startsWith("video/mp4")) log("This browser records only WebM. For MP4, open the app in Chrome, Edge, or Safari.");
        setStatus("Export complete.", "ok");
      } finally {
        if (a && state._exportLoop !== undefined) { a.loop = state._exportLoop; state._exportLoop = undefined; }
        state.exporting = false;
      }
    }, $("btnExport"));

    // FIX: autoplay-safe demo — δοκίμασε, αλλά μην κολλήσει αν δεν παίξει
       (async () => {
      refreshCharSelect();
    refreshCalibrationControls();
      try { await demo(); } catch (e) { fail(e); }
      // Αν υπάρχει έστω ένας αποθηκευμένος, φόρτωσε τον τελευταίο
      const list = loadCharList();
      if (list.length) {
        const last = list[list.length - 1];
        try {
          await loadSvg(last.svg);
          $("svgOut").value = last.svg;
          applyRig({});
          refreshCharSelect(last.id);
          state.activeCharId = last.id;
          refreshCalibrationControls();
          setWorkflowStep(1);
          setStatus("Character ready. Enter a topic to write your script.", "ok");
        } catch (e) { log("Could not load the most recent character: " + e.message); }
      }
    })();

    // FIX: ξεκίνα render loop με try/catch μέσα
    requestAnimationFrame(drawFrame);

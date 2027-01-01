// Canvas rendering, captions, and rig application.

    function camera() {
      const i = beatIndex();
      if (i < 0) return 1;
      const zoom = (b) => (b?.camera === "close" ? 1.12 : 1);
      const from = zoom(state.beats[i - 1]);
      return from + (zoom(state.beats[i]) - from) * beatBlend(state.beats[i]);
    }

    // FIX: cache μέτρησης hook + shrink αν > 3 γραμμές
    function layoutHook() {
      const val = $("hookText").value;
      if (state.hookCache.value === val) return state.hookCache.lines;
      ctx.save();
      ctx.font = "700 46px system-ui, sans-serif";
      const lines = [""];
      for (const word of val.split(/\s+/)) {
        const next = (lines.at(-1) + " " + word).trim();
        if (ctx.measureText(next).width > 620 && lines.at(-1)) lines.push(word);
        else lines[lines.length - 1] = next;
      }
      ctx.restore();
      const out = lines.slice(0, 4);
      state.hookCache = { value: val, lines: out };
      return out;
    }
    function drawHook() {
      const lines = layoutHook();
      ctx.fillStyle = "#e2e8f0";
      const size = lines.length > 3 ? 36 : 46;
      ctx.font = `700 ${size}px system-ui, sans-serif`;
      ctx.textAlign = "center";
      lines.forEach((l, i) => ctx.fillText(l, 360, 130 + i * (size + 12), 660));
    }

    // FIX: ασφαλές render loop με try/catch — δεν πεθαίνει σε ένα σφάλμα
    function drawFrame(now) {
      requestAnimationFrame(drawFrame);
      // Frame-by-frame export owns the canvas; the preview loop must not overwrite
      // an encoded frame between drawStage() and Mediabunny's capture.
      if (state.frameExporting) return;
      try {
        if (!state.rig || !state.parts) { drawIdleFrame(); return; }
        const dt = Math.max(0, now - state.last) / 1000;
        state.last = now;
        const a = state.audioEl;
        // FIX: ένας χρόνος για όλα — audio.currentTime όταν υπάρχει audio
        let time;
        if (a) {
          time = a.currentTime;
        } else {
          if (state.playing) state.time += Math.min(0.1, dt);
          time = state.time;
        }
        // FIX: clamp χρόνος στο duration (αποφυγή τρελών τιμών μετά από tab switch)
        const dur = state.rig.duration;
        const safeTime = state.exporting ? Math.min(time, dur - 0.001) : ((time % dur) + dur) % dur;
        drawStage(safeTime);
        updateSeek(safeTime, dur);
      } catch (e) {
        // Πρόληψη άπειρου loop logs
        if (!state._errLogged || Date.now() - state._errLogged > 2000) {
          state._errLogged = Date.now();
          log("Render error: " + e.message);
        }
      }
    }

    function drawIdleFrame() {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      const bg = ctx.createLinearGradient(0, 0, 0, 1280);
      bg.addColorStop(0, "#0f172a"); bg.addColorStop(1, "#06090f");
      ctx.fillStyle = bg; ctx.fillRect(0, 0, 720, 1280);
      ctx.fillStyle = "#334155"; ctx.font = "600 36px system-ui, sans-serif"; ctx.textAlign = "center";
      ctx.fillText("Choose a demo or create a character", 360, 640, 660);
    }

    function drawStage(time) {
      const a = state.audioEl;
      const { list, vb } = state.parts;
      const editing = state.editing && !state.exporting;
      const p = editing ? { hip: {} } : pose(time);
      if (editing) p[$("calibrationPart").value] = { r: Number($("bendTest").value) };
      else {
        acting(p, time);
        sceneMotion(p);
        const first = state.beats[0];
        const now = state.audioEl?.currentTime;
        if (state.audioEl && ((first?.action === "enter" && now < ENTER_SECONDS) || (state.mixed && !speaking(now)))) p.mouth.sy = 0.3; // η μουσική δεν ανοίγει το στόμα
      }
      if (!editing) { coordinate(p, time); pointAtProp(p); smoothPose(p, time); }
      const zoom = editing ? 1 : camera();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      drawBackdrop(time, MOODS[state.beats[beatIndex()]?.bg] || ["#0f172a", "#06090f"], zoom);
      drawHook();

      // FIX: camera pivot στο κέντρο κεφαλιού/στήθους (360, 560) αντί (360, 800)
      const s = Math.min(640 / vb[2], 840 / vb[3]);
      const world = new DOMMatrix()
        .translate(360, 560).scale(zoom).translate(-360, -560)
        .translate((720 - vb[2] * s) / 2, 290).scale(s).translate(-vb[0], -vb[1]);

      const cache = {};
      const matrix = (id) => {
        if (cache[id]) return cache[id];
        const n = list[id];
        let o = p[id] || {};
        // FIX: μόνο clamp sy σε λογικά πλαίσια (surprised eyes να φαίνεται)
        if (id === "eyes") o = { sy: Math.min(o.sy ?? 1, JOINT_LIMITS.eyes.sy[1]) };
        if (id === "mouth") o = { sy: Math.min(o.sy ?? 1, JOINT_LIMITS.mouth.sy[1]) };
        const origin = n.parent ? list[n.parent].pivot : [0, 0];
        const px = n.pivot[0] - origin[0] + (o.x || 0) + (id === "hip" ? (o.slideX || 0) : 0);
        const py = n.pivot[1] - origin[1] + (o.y || 0);
        const base = (n.parent ? matrix(n.parent) : world).translate(px, py);
        const scaleY = id.endsWith("_lower") ? 1 / (p[n.parent]?.sy || 1) : 1;
        return (cache[id] = base
          .scale(1, scaleY)
          .rotate((o.r || 0) * 180 / Math.PI)
          .scale(o.sx ?? 1, o.sy ?? 1));
      };

      const fl = list.foot_l.pivot, fr = list.foot_r.pivot;
      ctx.setTransform(world);
      const shadowX = (fl[0] + fr[0]) / 2 + (p.hip.slideX || 0) + (p.hip.x || 0);
      ctx.fillStyle = "rgba(0,0,0,0.4)"; ctx.beginPath();
      ctx.ellipse(shadowX, Math.max(fl[1], fr[1]) + 40, (Math.abs(fr[0] - fl[0]) / 2 + 50) * (1 - Math.min(0.4, Math.max(0, -(p.hip.y || 0)) / 60)), 12, 0, 0, Math.PI * 2);
      ctx.fill();

      // FIX: sort με front bonus
      // Ένα χέρι περνά μπροστά μόνο όταν η παλάμη του έρχεται πάνω στον κορμό ή στο πρόσωπο
      const crosses = (side) => {
        const lower = list[`arm_${side}_lower`], torso = list.torso, box = torso.bbox;
        const tip = lower.wrist || [lower.pivot[0], lower.pivot[1] + (lower.hand || 70)];
        const hand = matrix(`arm_${side}_lower`).transformPoint(new DOMPoint(tip[0] - lower.pivot[0], tip[1] - lower.pivot[1]));
        const mid = matrix("torso").transformPoint(new DOMPoint(box.x + box.width / 2 - torso.pivot[0], box.y + box.height - torso.pivot[1]));
        const unit = Math.hypot(world.a, world.b);
        return Math.abs(hand.x - mid.x) < box.width * 0.36 * unit && hand.y < mid.y;
      };
      const forward = {};
      for (const side of ["l", "r"]) forward[side] = !p[`arm_${side}_upper`]?.behind && (Boolean(p[`arm_${side}_upper`]?.front) || crosses(side));
      const depth = ([id, n]) => {
        const arm = id.match(/^arm_(l|r)_(upper|lower)$/);
        if (!arm) return n.z;
        const lower = arm[2] === "lower" ? 1 : 0;
        if (lower && p[id]?.over) return 8 + (arm[1] === "r" ? 1.1 : 1);
        return forward[arm[1]] ? 8 + lower + (arm[1] === "r" ? 0.1 : 0) : 1 + lower * 0.5;
      };
      const order = Object.entries(list).sort((x, y) => depth(x) - depth(y));
      for (const [id, n] of order) {
        if (n.neck) {
          ctx.setTransform(matrix("torso"));
          ctx.drawImage(n.neck.img, n.neck.crop.x - list.torso.pivot[0], n.neck.crop.y - list.torso.pivot[1], n.neck.crop.w, n.neck.crop.h);
        }
        ctx.setTransform(matrix(id));
        // FIX: drawImage με cropped bitmap
        ctx.drawImage(n.img, n.crop.x - n.pivot[0], n.crop.y - n.pivot[1], n.crop.w, n.crop.h);
        if (n.wrist) drawHand(matrix(id), id, n, p[id] || {});
        ctx.setTransform(matrix(id));
        if (state.showPivots) { ctx.fillStyle = "#fbbf24"; ctx.beginPath(); ctx.arc(0, 0, 5, 0, Math.PI * 2); ctx.fill(); }
      }
      drawProp();
      drawInfo();
      drawCaptions(time);
      state.world = world;
      if (editing) {
        for (const id of DRAGGABLE) {
          const at = matrix(id).transformPoint(new DOMPoint(0, 0));
          const chosen = id === $("calibrationPart").value;
          ctx.setTransform(1, 0, 0, 1, at.x, at.y);
          ctx.fillStyle = chosen ? "#f43f5e" : "#fbbf24"; ctx.strokeStyle = "#000000"; ctx.lineWidth = 3;
          ctx.beginPath(); ctx.arc(0, 0, chosen ? 13 : 9, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        }
      }
      // Progress bar
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = "#5eead4"; ctx.fillRect(0, 1268, 720 * (time / state.rig.duration), 12);
    }

    function updateSeek(time, dur) {
      const seek = $("seek");
      if (document.activeElement !== seek) seek.value = String(time / dur);
      $("timeLabel").textContent = time.toFixed(1) + "s";
      $("durLabel").textContent = dur.toFixed(1) + "s";
    }

    function applyRig(data) {
      const previousRig = state.rig ? JSON.parse(JSON.stringify(state.rig)) : null;
      const base = PRESETS[$("motionPreset").value] || PRESETS["explainer talk & gesture"];
      const pairs = (v, f) => Array.isArray(v) ? v.filter((x) => Array.isArray(x) && x.length === 2 && x.every(Number.isFinite) && x[1] > x[0]) : f;
      const allowedParts = new Set(Object.keys(PARTS));
      const allowedProps = new Set(["r", "x", "y", "sx", "sy"]);
      const duration = Math.min(90, Math.max(1, Number(data.duration) || Number($("duration").value) || 3.6));
      const tracks = Array.isArray(data.tracks) ? data.tracks.filter(tr =>
        tr && typeof tr === "object" &&
        allowedParts.has(tr.part) && allowedProps.has(tr.property) &&
        Array.isArray(tr.keys) && tr.keys.length > 0 &&
        tr.keys.every(k => k && Number.isFinite(k.t) && Number.isFinite(k.v))
      ).map(tr => ({
        part: tr.part, property: tr.property, loop: tr.loop !== false,
        // FIX: clamp key times στο duration (όχι [0,40])
        keys: tr.keys.map(k => ({ t: clamp(k.t, [0, duration]), v: clamp(k.v, [-3, 3]) }))
      })) : [];
      state.rig = {
        version: 3,
        duration,
        energy: clamp(Number(data.energy ?? base.energy) || 0, [0, 1]),
        talk: Boolean(data.talk ?? base.talk),
        action: ["talk","idle","wave","walk","run","point"].includes(data.action) ? data.action : base.action,
        waves: pairs(data.waves, base.waves),
        gestures: pairs(data.gestures, base.gestures),
        nods: Array.isArray(data.nods) ? data.nods.filter(Number.isFinite).map(n => clamp(n, [0, duration])) : base.nods,
        tracks
      };
      $("rigOut").value = JSON.stringify(state.rig, null, 2);
      // FIX: transition και σε αλλαγή tracks/waves (όχι μόνο action)
      const actionChanged = previousRig && previousRig.action !== state.rig.action;
      const tracksChanged = previousRig && JSON.stringify(previousRig.tracks) !== JSON.stringify(state.rig.tracks);
      if (previousRig && (actionChanged || tracksChanged)) {
        state.transition = { from: previousRig, started: performance.now(), duration: 420 };
      }
      state.time = 0;
      // FIX: αν υπάρχει audio, reset currentTime
      if (state.audioEl) state.audioEl.currentTime = 0;
    }


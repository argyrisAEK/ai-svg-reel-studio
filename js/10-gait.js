// Βάδισμα/τρέξιμο (μετωπική όψη) και σιωπή όσο διαρκεί η είσοδος.

    const ENTER_SECONDS = 2.4; // η ομιλία ξεκινά εδώ
    const ENTER_WALK = 2.2;    // ο χαρακτήρας έχει σταθεί εδώ

    // Κάθε χέρι κινείται αντίθετα από το πόδι της ίδιας πλευράς της οθόνης.
    // Οθόνη αριστερά: arm_r + πόδι _l. Οθόνη δεξιά: arm_l + πόδι _r.
    function gait(p, phase, run, weight = 1) {
      const s = Math.sin(phase);
      if (weight > 0) { p.hip ??= {}; p.hip.raw = true; }
      const set = (part, prop, v) => {
        p[part] ??= {};
        const cur = p[part][prop] ?? (prop === "sy" ? 1 : 0);
        p[part][prop] = cur + (v - cur) * weight;
        if (weight > 0) p[part].raw = true;
      };
      // out: +1 σημαίνει "προς τα έξω" για το arm_r, -1 για το arm_l
      for (const [arm, out, f] of [["r", 1, -s], ["l", -1, s]]) {
        const up = `arm_${arm}_upper`, low = `arm_${arm}_lower`;
        const fwd = Math.max(0, f), back = Math.max(0, -f);
        if (run) { // χέρια στα πλάγια, πίσω από τον κορμό: η αιώρηση γίνεται πάνω-κάτω
          set(up, "r", out * 0.3);
          set(up, "sy", 0.96);
          set(low, "r", -out * (0.1 + 0.22 * fwd - 0.15 * back)); // ευρεία αιώρηση
          set(low, "sy", 0.95 - 0.6 * fwd);
          if (weight > 0.5) { p[up] ??= {}; p[low] ??= {}; p[up].behind = p[low].behind = true; }
        } else { // το μπροστινό χέρι περνά μπροστά από το σώμα, το πίσω μένει πίσω και πιο κοντό
          set(up, "r", out * 0.1); // ο ώμος μένει σταθερός
          set(up, "sy", 1);
          set(low, "r", -out * (0.06 + 0.42 * fwd - 0.1 * back));
          set(low, "sy", 1 - 0.1 * fwd - 0.2 * back);
        }
        p[low] ??= {};
        if (weight > 0.5) p[low].hand = run ? "fist" : "relaxed";
        if (!run && fwd > 0.05 && weight > 0.5) p[low].over = true; // μόνο ο πήχης περνά μπροστά
      }
      const amp = run ? 40 : 20;
      for (const [leg, dir] of [["l", 1], ["r", -1]]) {
        const k = Math.max(0, dir * s) * weight;
        set(`shin_${leg}`, "y", -k * amp * 0.55);
        set(`foot_${leg}`, "y", -k * amp * 0.45);
        const thigh = 1 - (run ? 0.32 : 0.04) * k; // ο μηρός "έρχεται μπροστά" και κονταίνει
        set(`thigh_${leg}`, "sy", thigh);
        set(`foot_${leg}`, "sy", 1 / thigh); // το παπούτσι κρατά το σχήμα του
      }
    }

    // Προσθέτει σιωπή στην αρχή του ήχου, ώστε προεπισκόπηση και export να έχουν ένα ρολόι
    function padStart(buffer, lead) {
      const rate = buffer.sampleRate, data = buffer.getChannelData(0), skip = Math.round(lead * rate);
      const n = skip + data.length, view = new DataView(new ArrayBuffer(44 + n * 2));
      const text = (at, s) => [...s].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
      text(0, "RIFF"); view.setUint32(4, 36 + n * 2, true); text(8, "WAVEfmt ");
      view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
      view.setUint32(24, rate, true); view.setUint32(28, rate * 2, true);
      view.setUint16(32, 2, true); view.setUint16(34, 16, true); text(36, "data"); view.setUint32(40, n * 2, true);
      data.forEach((v, i) => view.setInt16(44 + (skip + i) * 2, Math.max(-1, Math.min(1, v)) * 32767, true));
      return new Blob([view], { type: "audio/wav" });
    }

    // Περπάτημα/τρέξιμο σε σκηνή με ομιλία. Επιστρέφει πόσο "προχωράει" ο χαρακτήρας.
    function sceneStride() {
      const i = beatIndex(), b = state.beats[i];
      if (!state.audioEl || !b) return null;
      const moving = (a) => a === "walk" || a === "run";
      const now = state.audioEl.currentTime, end = state.beats[i + 1]?.start ?? state.rig.duration;
      let gaitName = b.action, from = b.start;
      if (!moving(gaitName)) {
        gaitName = b.then;
        from += Math.max(1, Math.min(2.4, end - b.start));
        if (!moving(gaitName) || now < from || end - from < 0.8) return null;
      }
      const t = now - from, run = gaitName === "run";
      const weight = smooth(0, 0.35, t) * (1 - smooth(end - 0.35, end, now));
      return { t, run, weight, freq: run ? 1.9 : 1.0 };
    }

    function sceneMotion(p) {
      const b = state.beats[beatIndex()];
      if (!state.audioEl || !b) return;
      const target = { calm: 0.45, energetic: 1.7 }[b.energy] ?? 1;
      const k = 1 + (target - 1) * beatBlend(b);
      for (const part of ["torso", "head"]) if (p[part]?.r) p[part].r *= k;
      if (p.hip?.y) p.hip.y *= k;
      if (b.energy === "energetic") { p.hip ??= {}; p.hip.y = (p.hip.y || 0) - Math.abs(Math.sin(state.audioEl.currentTime * 6)) * 7 * beatBlend(b); }
      const s = sceneStride();
      if (!s) return;
      const phase = 2 * Math.PI * s.freq * s.t;
      gait(p, phase, s.run, s.weight);
      p.hip ??= {};
      p.hip.y = (p.hip.y || 0) - (s.run ? 28 : 3) * (0.5 - 0.5 * Math.cos(phase * 2)) * s.weight;
    }

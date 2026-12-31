// Pose, movement, and acting logic.

    // FIX: null guards σε analyser/audioEl (crash fix)
    function mouthLevel() {
      if (!state.analyser || !state.audioEl || state.audioEl.paused) return null;
      const d = new Uint8Array(state.analyser.fftSize);
      state.analyser.getByteTimeDomainData(d);
      let sum = 0;
      for (let i = 0; i < d.length; i++) { const v = d[i] - 128; sum += v * v; }
      const rms = Math.sqrt(sum / d.length);
      return Math.min(1, rms / 30);
    }

    function sampleTrack(track, t, duration) {
      if (!track.keys?.length) return 0;
      const keys = [...track.keys].sort((a,b) => a.t-b.t);
      const local = track.loop === false ? Math.min(t, duration) : (t % duration);
      if (local <= keys[0].t) return Number(keys[0].v) || 0;
      for (let i=1; i<keys.length; i++) {
        if (local <= keys[i].t) {
          const a=keys[i-1], b=keys[i], span=Math.max(0.0001,b.t-a.t);
          return easeValue(Number(a.v)||0, Number(b.v)||0, clamp((local-a.t)/span,[0,1]));
        }
      }
      return Number(keys[keys.length-1].v) || 0;
    }

    // Παλάμες σχεδιασμένες από την εφαρμογή. Τα δάχτυλα κοιτούν προς +y, ο αντίχειρας προς το σώμα.
    const FINGERS = { four: [1, 1, 1, 1], open: [1, 1, 1, 1], relaxed: [0.55, 0.6, 0.55, 0.45], fist: [0, 0, 0, 0], point: [1, 0, 0, 0], one: [1, 0, 0, 0], two: [1, 1, 0, 0], three: [1, 1, 1, 0], thumb: [0, 0, 0, 0] };
    // Ο αριθμός που λέει η πρόταση της σκηνής (1 έως 5)
    function spokenNumber() {
      const names = { one: 1, first: 1, two: 2, second: 2, three: 3, third: 3, four: 4, fourth: 4, five: 5, fifth: 5, "1": 1, "2": 2, "3": 3, "4": 4, "5": 5 };
      const words = (state.beats[beatIndex()]?.text || "").toLowerCase().split(/[^a-z0-9]+/);
      return names[words.find((w) => names[w])] || 1;
    }

    function drawHand(matrix, id, n, pose) {
      const shape = FINGERS[pose.hand] ? pose.hand : "relaxed";
      const at = matrix.transformPoint(new DOMPoint(n.wrist[0] - n.pivot[0], n.wrist[1] - n.pivot[1]));
      const scale = Math.hypot(matrix.a, matrix.b);
      const forearm = Math.atan2(matrix.b, matrix.a) + Math.atan2(-(n.wrist[0] - n.pivot[0]), n.wrist[1] - n.pivot[1]);
      ctx.setTransform(1, 0, 0, 1, at.x, at.y);
      // Ο αντίχειρας πάνω μένει όρθιος, όπως κι αν γυρίζει ο πήχης
      if (shape !== "thumb") ctx.rotate(forearm + (pose.wrist || 0));
      ctx.scale((id.startsWith("arm_r") ? 1.2 : -1.2) * scale, 1.2 * scale);
      const curled = shape === "fist" || shape === "thumb";
      const bones = [];
      FINGERS[shape].forEach((length, k) => {
        const x = 6.6 - k * 4.4;
        if (!curled && length) bones.push([x, 12, x * 1.12, 15 + 12 * length, 5.4]);
      });
      if (shape === "thumb") bones.push([3, 8, 4, -8, 7.5]);
      else if (!["fist", "one", "two", "three", "four"].includes(shape)) bones.push([5, 7, 13, shape === "open" ? 15 : 18, 6]);
      // Πρώτα το απαλό περίγραμμα και μετά το δέρμα, ώστε να μη φαίνονται εσωτερικές γραμμές
      for (const [color, extra] of [["rgba(120,60,30,0.55)", 2.6], [n.skin, 0]]) {
        ctx.strokeStyle = ctx.fillStyle = color; ctx.lineCap = "round";
        for (const [x1, y1, x2, y2, width] of bones) {
          ctx.lineWidth = width + extra;
          ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
        }
        ctx.beginPath();
        ctx.ellipse(0, curled ? 11 : 9, 10 + extra / 2, (curled ? 10.5 : 10) + extra / 2, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    function clampPose(p) {
      for (const [part, channels] of Object.entries(p)) {
        const limits = JOINT_LIMITS[part] || {};
        for (const [prop, range] of Object.entries(limits)) {
          if (Number.isFinite(channels[prop])) channels[prop] = clamp(channels[prop], range);
        }
      }
      return p;
    }

    function poseForRig(r, time) {
      const d = r.duration, t = ((time % d) + d) % d, e = r.energy;
      const cyc = (hz) => Math.max(1, Math.round(hz * d)) / d;
      const wave = (hz, phase = 0) => Math.sin(2 * Math.PI * cyc(hz) * t + phase);
      const sum = (list, fn) => Math.min(1, (list || []).reduce((s, v) => s + fn(v), 0));
      const w = sum(r.waves, ([a, b]) => win(t, a, b));
      const g = sum(r.gestures, ([a, b]) => win(t, a, b));
      const n = sum(r.nods, (a) => win(t, a, a + 0.7));
      const action = r.action || "talk";
      const locomotion = action === "walk" || action === "run";
      const frequency = cyc(action === "run" ? 1.9 : 1.0);
      const phase = 2 * Math.PI * frequency * t;
      const bounce = locomotion ? (action === "run" ? 28 : 3) * (0.5 - 0.5*Math.cos(phase*2)) : Math.abs(wave(1.6)) * 8 * e * w;
      const level = mouthLevel();
      const talk = level ?? (r.talk ? Math.abs(wave(3.1) * wave(1.3)) : 0);
      // FIX: blink με local t ώστε να είναι seamless στο loop
      const blinkT = t % 3.1;
      const p = {
        hip: { y: -bounce, r: 0, slideX: 0 },
        torso: { r: locomotion ? 0.01*Math.sin(phase) : 0.035 * e * wave(0.5), sy: 1 + 0.012 * wave(0.4) },
        head: { r: 0.045 * e * wave(0.5, 0.2) + n*0.08, y: n * 5 * Math.abs(wave(2)) },
        eyes: { sy: blinkT > 2.96 ? 0.12 : 1 },
        mouth: { sy: 0.3 + talk * 1.05 },
        arm_r_upper: { r: locomotion ? -Math.sin(phase)*0.42 : 0.12 + 0.08*wave(0.5,0.1) + w*1.65 + g*0.55 },
        arm_r_lower: { r: locomotion ? 0.18 + Math.max(0,Math.sin(phase))*0.22 : 0.1 + w*(0.5+0.45*wave(2)) + g*(0.8+0.15*wave(1.5,0.15)) },
        arm_l_upper: { r: locomotion ? Math.sin(phase)*0.42 : -0.12 - 0.08*wave(0.5,0.25) - g*0.3 },
        arm_l_lower: { r: locomotion ? 0.18 + Math.max(0,Math.sin(phase+Math.PI))*0.22 : -0.1 - g*0.6 }
      };
      for (const side of ["l", "r"]) {
        p[`thigh_${side}`] = { r: 0 };
        p[`shin_${side}`] = { r: 0, y: 0 };
        p[`foot_${side}`] = { r: 0, y: 0 };
      }
      if (locomotion) gait(p, phase, action === "run");
      if (action === "wave") { p.arm_r_upper.r += w * wave(1.1) * 0.25; p.arm_r_lower.r += w * wave(1.4) * 0.2; }
      if (action === "point") { p.arm_r_upper.r += g * 0.7; p.arm_r_lower.r -= g * 0.8; }
      for (const tr of (r.tracks || [])) {
        if (!p[tr.part]) p[tr.part] = {};
        const value = sampleTrack(tr, t, d);
        p[tr.part][tr.property] = (p[tr.part][tr.property] || 0) + value;
      }
      return clampPose(p);
    }

    function pose(time) {
      const current = poseForRig(state.rig, time);
      const tr = state.transition;
      if (!tr || !tr.from) return current;
      const alpha = clamp((performance.now()-tr.started)/tr.duration,[0,1]);
      if (alpha >= 1) { state.transition = null; return current; }
      const previous = poseForRig(tr.from, time);
      const out = {};
      for (const part of new Set([...Object.keys(previous),...Object.keys(current)])) {
        out[part] = {};
        for (const prop of new Set([...Object.keys(previous[part]||{}),...Object.keys(current[part]||{})])) {
          const a = previous[part]?.[prop] ?? (prop === "sx" || prop === "sy" ? 1 : 0);
          const b = current[part]?.[prop] ?? (prop === "sx" || prop === "sy" ? 1 : 0);
          out[part][prop] = a+(b-a)*smooth(0,1,alpha);
        }
      }
      return clampPose(out);
    }

    const MOODS = { day: ["#1e3a5f", "#0b1526"], night: ["#1e1b4b", "#05040f"], energy: ["#7c2d12", "#1c0a05"], calm: ["#134e4a", "#051614"] };
    // FIX: findLastIndex polyfill
    const beatIndex = () => state.audioEl ? findLastIndex(state.beats, (b) => b.start <= state.audioEl.currentTime) : -1;
    const beatBlend = (b) => smooth(0, 0.5, state.audioEl.currentTime - b.start);

    const MOVES = { celebrate: "Celebrate", shrug: "Shrug", think: "Think", facepalm: "Facepalm", no: "No", yawn: "Yawn", enter: "Enter", like: "Like 👍", explain: "Explain", count: "Count", stop: "Stop", heart: "Heartfelt", excited: "Excited", sad: "Sad", secret: "Secret", bow: "Bow" };

    // FIX: reachFace πιο κοντά στο πρόσωπο (μικρότερο elbow offset, μεγαλύτερο stretch)
    function reach(side, tx, ty) {
      const S = state.parts.list[`arm_${side}_upper`].pivot, E = state.parts.list[`arm_${side}_lower`].pivot;
      const m = side === "r" ? 1 : -1;
      const L = Math.hypot(E[0] - S[0], E[1] - S[1]);
      const L2 = Math.max(state.parts.list[`arm_${side}_lower`].hand || L * 0.85, L * 0.5);
      const dx = (tx - S[0]) * m, dy = ty - S[1];
      const d = Math.min(L + L2 - 1, Math.max(Math.abs(L - L2) + 1, Math.hypot(dx, dy)));
      const up = Math.atan2(-dx, dy) + Math.acos(clamp((L * L + d * d - L2 * L2) / (2 * L * d), [-1, 1]));
      const lo = Math.atan2(-(dx + L * Math.sin(up)), dy - L * Math.cos(up));
      const rest = Math.atan2(-(E[0] - S[0]) * m, E[1] - S[1]);
      return [m * (up - rest), m * Math.atan2(Math.sin(lo - up), Math.cos(lo - up))];
    }

    function reachFace(side, tx, ty) {
      const S = state.parts.list[`arm_${side}_upper`].pivot, E = state.parts.list[`arm_${side}_lower`].pivot;
      const L = Math.hypot(E[0] - S[0], E[1] - S[1]);
      const L2 = Math.max(state.parts.list[`arm_${side}_lower`].hand || L * 0.85, L * 0.5);
      // FIX: χαμηλότερος αγκώνας + μεγαλύτερο stretch ώστε να φτάνει στόμα/μάτια
      const ex = S[0] - 4, ey = S[1] + L * 0.62;
      const angle = (dx, dy) => Math.atan2(-dx, dy);
      const rest = angle(E[0] - S[0], E[1] - S[1]), up = angle(ex - S[0], ey - S[1]) - rest;
      const lo = angle(tx - ex, ty - ey) - rest - up;
      const clampTo = (v) => Math.min(1.35, Math.max(0.55, v));
      return [
        up,
        Math.atan2(Math.sin(lo), Math.cos(lo)),
        clampTo(Math.hypot(ex - S[0], ey - S[1]) / L),
        clampTo(Math.hypot(tx - ex, ty - ey) / L2)
      ];
    }

    function move(p, name, t, len, variant = {}) {
      // Παραλλαγές: άλλο χέρι (flip) και άλλος ρυθμός (speed)
      const flip = Boolean(variant.flip), speed = variant.speed || 1;
      const S = (side) => flip ? (side === "r" ? "l" : "r") : side;
      if (!MOVES[name] || t < 0 || t > len) return;
      const out = 1 - smooth(len - 0.35, len, t);
      const spring = (x) => { const u = Math.min(1, Math.max(0, x / 0.45)) - 1; return (1 + 2.7 * u ** 3 + 1.7 * u ** 2) * out; };
      const k = spring(t), k2 = spring(t - 0.08);
      const to = (part, prop, v, w = k) => {
        p[part] ??= {};
        const cur = p[part][prop] ?? (prop === "sy" ? 1 : 0);
        p[part][prop] = cur + (v - cur) * w;
      };
      const arm = (side, [up, lo, usy = 1, lsy = 1]) => {
        to(`arm_${side}_upper`, "r", up);
        to(`arm_${side}_lower`, "r", lo, k2);
        to(`arm_${side}_upper`, "sy", usy);
        to(`arm_${side}_lower`, "sy", lsy, k2);
      };
      const both = (up, lo) => { arm("r", [up, lo]); arm("l", [-up, -lo]); };
      const beat = (hz) => Math.sin(t * hz * speed);
      const list = state.parts.list, eyes = list.eyes.pivot, mouth = list.mouth.pivot, sh = list.arm_r_upper.pivot;
      const cx = (sh[0] + list.arm_l_upper.pivot[0]) / 2;
      if (name === "celebrate") {
        both(2.3 + 0.12 * beat(14), 0.4 + 0.3 * beat(14));
        p.hip.y -= Math.abs(beat(7)) * 34 * out; p.hip.air = out;
        to("mouth", "sy", 1.5); to("head", "r", 0.08 * beat(7));
      }
      if (name === "shrug") {
        both(0.4, 1.65);
        to("arm_r_upper", "y", -16); to("arm_l_upper", "y", -16);
        to("head", "r", 0.2); to("head", "y", 6);
      }
      const mx = (x) => flip ? 2 * cx - x : x;
      const turn = flip ? -1 : 1;
      const front = (side) => { if (side === "l") p.arm_l_upper.front = p.arm_l_lower.front = k > 0.3; };
      const raw = (side, up, lo) => arm(S(side), [up * turn, lo * turn]);
      if (name === "think") {
        arm(S("r"), reachFace(S("r"), mx(mouth[0] - 16), mouth[1] + 28 + 3 * beat(9)));
        arm(S("l"), reach(S("l"), mx(cx - 12), sh[1] + 88));
        front("l"); to("head", "r", -0.16 * turn);
      }
      if (name === "facepalm") {
        arm(S("r"), reachFace(S("r"), mx(eyes[0] - 10), eyes[1] + 2)); front(S("r"));
        to("head", "r", (0.14 + 0.04 * beat(5)) * turn); to("head", "y", 16); to("torso", "sy", 0.96); to("eyes", "sy", 0.12);
      }
      if (name === "no") {
        raw("r", 0.45, 2.2 + 0.35 * beat(12));
        p.head.x = beat(12) * 12 * out; p.head.r += beat(12) * 0.09 * out;
        to("eyes", "sy", 0.6);
      }
      if (name === "yawn") {
        arm("r", reachFace("r", mouth[0] - 8, mouth[1] + 4));
        arm("l", [-2.35 - 0.12 * beat(5), 0.5]);
        to("eyes", "sy", 0.12); to("mouth", "sy", 1.5);
        to("torso", "sy", 1.06); to("head", "r", -0.18); to("head", "y", -6);
      }
      if (name === "explain") { both(0.3 + 0.08 * beat(4), 1.15 + 0.2 * beat(5)); to("head", "r", 0.06 * beat(3)); }
      if (name === "count") { raw("r", 0.75, 2.15 + 0.3 * Math.abs(beat(7))); to("head", "r", -0.07 * turn); p.head.y += 5 * Math.abs(beat(7)) * out; }
      if (name === "stop") { raw("r", 1.25, 1.45); to("torso", "r", -0.04 * turn); to("head", "r", 0.05 * turn); }
      if (name === "heart") {
        arm("r", reach("r", cx + 4, sh[1] + 55)); arm("l", reach("l", cx - 4, sh[1] + 75));
        p.arm_l_upper.front = p.arm_l_lower.front = k > 0.3;
        to("head", "r", 0.14); to("eyes", "sy", 0.45);
      }
      if (name === "excited") { both(0.5 + 0.12 * beat(13), 2.1 + 0.2 * beat(13)); p.hip.y -= Math.abs(beat(9)) * 14 * out; to("mouth", "sy", 1.4); }
      if (name === "sad") { both(-0.04, -0.08); to("head", "y", 16); to("head", "r", 0.13); to("torso", "sy", 0.96); to("eyes", "sy", 0.55); to("mouth", "sy", 0.25); }
      if (name === "secret") { arm(S("r"), reachFace(S("r"), mx(mouth[0] - 30), mouth[1] + 6)); front(S("r")); to("torso", "r", 0.07 * turn); to("head", "r", 0.17 * turn); to("eyes", "sy", 0.7); }
      if (name === "bow") { to("torso", "sy", 0.86); to("head", "y", 34); to("eyes", "sy", 0.15); both(0.3, -0.1); }
      const hand = (side, shape, wrist = 0) => {
        if (k < 0.4) return;
        const part = p[`arm_${S(side)}_lower`];
        part.hand = shape; part.wrist = wrist * (flip ? -1 : 1);
      };
      const hands = (shape, wrist = 0) => { hand("r", shape, wrist); hand("l", shape, -wrist); };
      if (name === "like") { arm(S("r"), [0.55 * (flip ? -1 : 1), 1.9 * (flip ? -1 : 1)]); hand("r", "thumb"); to("head", "r", 0.08 * (flip ? -1 : 1)); }
      if (name === "explain" || name === "shrug") hands("open", 0.45);
      if (name === "celebrate" || name === "excited") hands("fist");
      if (name === "count") hand("r", ["one", "two", "three", "four", "open"][spokenNumber() - 1]);
      if (name === "stop") hand("r", "open", 0.35);
      if (name === "heart") hands("open");
      if (name === "no") hand("r", "point", 0.35 * beat(12));
      if (name === "secret") hand("r", "point");
      if (name === "think") hand("r", "fist");
      if (name === "facepalm" || name === "yawn") hand("r", "open");
      if (name === "enter") {
        const come = smooth(0, len, t);
        p.hip.slideX = -330 * (1 - come);
        const phase = 4 * Math.PI * come; // 4 βήματα δεμένα με την απόσταση, τελειώνει με τα δύο πόδια κάτω
        const weight = 1 - smooth(len - 0.35, len, t);
        p.hip.y -= Math.abs(Math.sin(phase)) * 7 * weight;
        gait(p, phase, false, weight);
      }
      // FIX: re-clamp μετά το acting (κρατάμε slideX ανάποδα — δεν είναι joint)
      const slideX = p.hip.slideX;
      clampPose(p);
      p.hip.slideX = slideX;
    }

    // Όλο το σώμα συμμετέχει: μεταφορά βάρους, σταθερά πέλματα, αντιστάθμιση κορμού και κεφαλιού
    function coordinate(p, time) {
      if (!state.parts) return;
      const list = state.parts.list;
      const at = (id) => (p[id] ??= {});
      const add = (id, prop, v) => { at(id)[prop] = (at(id)[prop] || 0) + v; };
      const liftL = Math.max(0, -(p.foot_l?.y || 0)) * 2, liftR = Math.max(0, -(p.foot_r?.y || 0)) * 2;
      const walking = liftL + liftR > 1;
      const dx = walking ? (liftL - liftR) * 0.35 : 5 * Math.sin(time * 1.5) + 2 * Math.sin(time * 0.6);
      add("hip", "slideX", dx);
      for (const side of ["l", "r"]) {
        const length = list[`foot_${side}`].pivot[1] - list[`thigh_${side}`].pivot[1];
        const tilt = Math.asin(Math.max(-0.3, Math.min(0.3, dx / (length || 160))));
        add(`thigh_${side}`, "r", tilt); add(`foot_${side}`, "r", -tilt);
        // Η λεκάνη χαμηλώνει και ανεβαίνει, τα πέλματα μένουν στο έδαφος (εκτός από άλμα)
        add(`thigh_${side}`, "y", Math.max(0, -(p.hip.y || 0)) * (1 - (p.hip.air || 0)));
      }
      add("torso", "r", -dx * 0.0025);
      const breath = Math.sin(time * 2.1);
      at("torso").sy = (at("torso").sy ?? 1) * (1 + 0.006 * breath);
      const talk = Math.max(0, (p.mouth?.sy ?? 0.3) - 0.3);
      add("head", "y", talk * 2.5);
      add("head", "r", -(p.torso.r || 0) * 0.6 + 0.035 * talk * Math.sin(time * 2.3));
      for (const side of ["l", "r"]) {
        add(`arm_${side}_upper`, "r", -(p.torso.r || 0) * 0.6);
        add(`arm_${side}_upper`, "y", -1.6 * breath - 2 * talk);
      }
      if (walking) { add("arm_r_lower", "y", -liftR * 0.3); add("arm_l_lower", "y", -liftL * 0.3); }
    }

    // Ομαλή μετάβαση ανάμεσα σε όλες τις κινήσεις και τις σκηνές
    function smoothPose(p, time) {
      if (state.noSmooth) return;
      // χρόνος του βίντεο: ίδια κίνηση σε οποιοδήποτε frame rate
      const dt = time - (state.smoothAt ?? time);
      state.smoothAt = time;
      const memory = (state.smooth ??= {}), alpha = dt > 0 && dt < 0.25 ? 1 - Math.exp(-dt / 0.08) : 1;
      for (const [id, pose] of Object.entries(p)) {
        if (id === "eyes" || id === "mouth") continue;
        for (const prop of ["r", "x", "y", "slideX", "sy", "wrist"]) {
          const key = id + prop, target = pose[prop] ?? (prop === "sy" ? 1 : 0), last = memory[key] ?? target;
          // το βάδισμα είναι ήδη συνεχές: η εξομάλυνση θα έκοβε το εύρος του
          pose[prop] = memory[key] = pose.raw || Math.abs(target - last) > 90 ? target : last + (target - last) * alpha;
        }
      }
    }

    function acting(p, time) {
      // FIX: test χρησιμοποιεί τον χρόνο αναπαραγωγής, όχι performance.now()
      if (state.test) {
        const t = (performance.now() - state.test.started) / 1000;
        if (t < 0) return;
        if (t > 2.4) state.test = null; else move(p, state.test.name, t, 2.4, { flip: state.test.flip });
        return;
      }
      const i = beatIndex();
      if (i >= 0) {
        const cur = state.beats[i], end = state.beats[i + 1]?.start ?? state.audioEl.duration;
        const len = cur.action === "enter" ? ENTER_WALK : Math.max(1, Math.min(2.4, end - cur.start));
        const since = state.audioEl.currentTime - cur.start;
        const variant = { flip: i % 2 === 1, speed: [1, 0.88, 1.14][i % 3] };
        move(p, cur.action, since, len, variant);
        if (since < 2 && cur.action === "point") p.arm_r_lower.hand = "point";
        if (since < 2 && cur.action === "wave") { p.arm_r_lower.hand = "open"; p.arm_r_lower.wrist = 0.45 * Math.sin(since * 11); }
        const rest = end - cur.start - len - 0.2;
        if (rest > 1.4) {
          const follow = MOVES[cur.then] && cur.then !== "enter" && cur.then !== cur.action ? cur.then : (cur.action === "explain" ? "count" : "explain");
          move(p, follow, since - len - 0.2, Math.min(2.4, rest), { flip: !variant.flip, speed: variant.speed });
        }
      }
      if (i < 0) return;
      const b = state.beats[i], k = beatBlend(b), t = state.audioEl.currentTime - b.start;
      if (b.emotion === "happy") p.hip.y -= Math.abs(Math.sin(t * 7)) * 7 * k;
      if (b.emotion === "surprised") { p.eyes.sy *= 1 + 0.35 * k; p.head.y -= 6 * k; }
      if (b.emotion === "sleepy") { p.eyes.sy *= 1 - 0.6 * k; p.head.r += 0.14 * k; }
      if (b.emotion === "thinking") p.head.r -= 0.16 * k;
      // emotion μπορεί να ξεφύγει λίγο — ok (είναι cosmetic)
    }

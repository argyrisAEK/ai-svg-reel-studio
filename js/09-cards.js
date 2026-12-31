// Κάρτες χαρακτήρων και σκηνών, παραδείγματα θεμάτων, λειτουργία προγραμματιστή.

    const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
    const btn = (text, onclick, label) => el("button", { type: "button", className: "secondary", textContent: text, onclick, ariaLabel: label || text });
    const isBusy = () => $("status").hasAttribute("aria-busy") || state.exporting;

    // ===== Χαρακτήρες =====
    function charCard(name, svg, active, load, tools = []) {
      const pick = el("button", { type: "button", className: "char-pick", onclick: () => { if (!isBusy()) load(); } },
        el("img", { src: "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg), alt: "" }), el("span", { textContent: name }));
      pick.setAttribute("aria-pressed", String(active));
      return el("div", { className: "char-card" }, pick, el("div", { className: "char-tools" }, ...tools));
    }
    function renderGallery() {
      const act = (id, button) => () => { if (isBusy()) return; $("charSelect").value = id; baseRefresh(id); $(button).click(); };
      const current = $("svgOut").value;
      $("gallery").replaceChildren(
        charCard("Nikos", DEMO_SVG, current === DEMO_SVG, () => $("btnDemo").click()),
        charCard("Eleni", DEMO_SVG_F, current === DEMO_SVG_F, () => $("btnDemoF").click()),
        ...loadCharList().map((c) => charCard(c.name, c.svg, c.id === state.activeCharId, act(c.id, "btnLoad"),
          [btn("✎", act(c.id, "btnRename"), "Rename " + c.name), btn("✕", act(c.id, "btnDelete"), "Delete " + c.name)])));
    }
    const baseRefresh = refreshCharSelect;
    refreshCharSelect = function (id) { baseRefresh(id); renderGallery(); };
    new MutationObserver(renderGallery).observe($("status"), { childList: true });

    // ===== Σκηνές =====
    const ACTION_NAMES = { talk: "Talking", walk: "Walking", run: "Running", wave: "Waving", point: "Pointing", nod: "Nodding", ...MOVES, enter: "Walking in", like: "Thumbs up", no: "Shaking head", stop: "Stop gesture", secret: "Telling a secret" };

    function select(label, options, value, onchange) {
      const s = el("select", { ariaLabel: label, onchange: () => onchange(s.value) }, ...Object.entries(options).map(([v, t]) => new Option(t, v)));
      s.value = options[value] ? value : Object.keys(options)[0];
      return el("label", { textContent: label }, s);
    }

    async function previewScene(i) {
      if (isBusy()) return;
      const beat = state.draft[i], made = state.beats[i];
      if (state.audioEl && made && made.text === beat.text.trim() && (made.action === "enter") === (beat.action === "enter")) {
        await loadProps([beat]);
        Object.assign(made, { action: beat.action, then: beat.then, energy: beat.energy, prop: beat.prop, prop2: beat.prop2, info: normalizeInfo(beat.info), set: beat.set });
        timeProps(made, state.words);
        timeInfo(made, state.words);
        state.audioEl.currentTime = made.start;
        await state.audioEl.play();
        return;
      }
      const span = [[0.2, 2.4]], a = beat.action;
      if (!state.audioEl) applyRig({ duration: 3, action: a === "walk" || a === "run" ? a : "talk", waves: a === "wave" ? span : [], gestures: a === "point" ? span : [], nods: a === "nod" ? [0.4] : [] });
      if (MOVES[a]) state.test = { name: a, started: performance.now() };
      setStatus("Movement preview only. Voice, captions and objects appear after “Voice & video”.");
    }

    showDraft = function (hook, beats) {
      state.draft = beats;
      if (hook !== null) $("draftHook").value = hook.slice(0, 80);
      const redraw = () => showDraft(null, beats);
      const swap = (i, j) => { if (beats[j]) { [beats[i], beats[j]] = [beats[j], beats[i]]; redraw(); } };
      const cards = beats.map((beat, i) => {
        const box = el("textarea", { className: "scene-textarea", value: beat.text, rows: 2, ariaLabel: `Scene ${i + 1} spoken line`, oninput: () => { beat.text = box.value; } });
        const objectRow = (key, label) => {
          const set = (patch) => {
            const next = { ...(beat[key] || { place: key === "prop" || beat.prop?.place === "left" ? "right" : "left", size: "medium", enter: "pop", point: true, emoji: "✨" }), ...patch };
            beat[key] = next.name?.trim() ? normalizeProp(next) : null;
          };
          const input = el("input", { value: beat[key]?.name || "", placeholder: "none", onchange: () => { set({ name: input.value }); redraw(); } });
          const name = el("label", { textContent: label }, input);
          if (key === "prop2" && beat.prop) return name; // πάει αυτόματα απέναντι
          return el("div", { className: "row" }, name, select("Side", { right: "Right", left: "Left" }, beat[key]?.place, (v) => beat[key] && set({ place: v })));
        };
        return el("article", { className: "scene-card" },
          el("div", { className: "scene-card-heading" }, el("span", { className: "scene-number", textContent: `Scene ${i + 1}` }),
            el("div", { className: "scene-tags" }, btn("↑", () => swap(i, i - 1), "Move up"), btn("↓", () => swap(i, i + 1), "Move down"),
              btn("✕", () => { beats.splice(i, 1); redraw(); }, "Remove scene"))),
          box,
          select("Movement", i ? Object.fromEntries(Object.entries(ACTION_NAMES).filter(([k]) => k !== "enter")) : ACTION_NAMES, beat.action, (v) => { beat.action = v; }),
          select("Then (optional)", { "": "None", ...MOVES, walk: "Walking", run: "Running" }, beat.then, (v) => { beat.then = v; }),
          select("Energy", { normal: "Normal", calm: "Calm", energetic: "Energetic" }, beat.energy, (v) => { beat.energy = v; }),
          objectRow("prop", "Object (English)"),
          objectRow("prop2", "Second object (optional)"),
          select("Info card", INFO_TYPES, beat.info?.type || "", (v) => { beat.info = v ? { type: v, items: beat.info?.items || [] } : null; redraw(); }),
          ...(beat.info ? [el("label", { textContent: "Card text (separate with |)" }, (() => {
            const input = el("input", { value: beat.info.items.join(" | "), placeholder: beat.info.type === "step" ? "1 | Set a boundary" : beat.info.type === "number" ? "80% | sleep too little" : "First | Second", onchange: () => { beat.info.items = input.value.split("|").map((x) => x.trim()).filter(Boolean).slice(0, 3); } });
            return input;
          })())] : []),
          select("Background", { studio: "Studio", office: "Office", outdoor: "Outdoors", kitchen: "Kitchen", bedroom: "Bedroom", plain: "Plain" }, beat.set, (v) => { beat.set = v; }),
          btn("▶ Preview scene", () => previewScene(i).catch(fail)));
      });
      $("draftBeats").replaceChildren(...cards, btn("+ Add scene", () => {
        beats.push({ text: "", action: "talk", then: "", emotion: "neutral", camera: "wide", prop: null, bg: "day", set: beats[0]?.set });
        redraw();
      }));
      $("draft").hidden = false;
    };

    // ===== Παραδείγματα και λειτουργία προγραμματιστή =====
    $("examples").append(...["3 habits that ruin your sleep", "How to focus for 25 minutes", "One money mistake to avoid", "Why plants help you relax"]
      .map((t) => btn(t, () => { $("topic").value = t; $("topic").focus(); })));
    const setDev = (on) => { document.body.classList.toggle("dev", on); $("devMode").checked = on; };
    try { setDev(localStorage.getItem("reelDev") === "1"); } catch { setDev(false); }
    $("devMode").onchange = () => { setDev($("devMode").checked); try { localStorage.setItem("reelDev", $("devMode").checked ? "1" : "0"); } catch {} };
    for (const id of ["model", "ttsModel"]) { // θυμάται την επιλογή
      try { const saved = localStorage.getItem("reel-" + id); if ([...$(id).options].some((o) => o.value === saved)) $(id).value = saved; } catch {}
      $(id).addEventListener("change", () => { try { localStorage.setItem("reel-" + id, $(id).value); } catch {} });
    }
    renderGallery();

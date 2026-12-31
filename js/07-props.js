// Αντικείμενα σκηνής: δεδομένα, σχεδίαση SVG από AI, κίνηση και δείξιμο.

    const PROP_SIZES = { small: 130, medium: 170, large: 210 };
    const propImages = new Map(); // όνομα -> Image (cache για όσο μένει ανοιχτή η σελίδα)

    function normalizeProp(raw) {
      if (!raw || typeof raw !== "object" || typeof raw.name !== "string" || !raw.name.trim()) return null;
      const first = [...new Intl.Segmenter().segment(String(raw.emoji || "").trim())][0];
      return {
        name: raw.name.trim().slice(0, 40).toLowerCase(),
        emoji: first ? first.segment : "✨",
        place: raw.place === "left" ? "left" : "right",
        size: PROP_SIZES[raw.size] ? raw.size : "medium",
        enter: ["pop", "slide", "drop"].includes(raw.enter) ? raw.enter : "pop",
        word: typeof raw.word === "string" ? raw.word : "",
        point: raw.point === true
      };
    }

    // Η στιγμή που ακούγεται η λέξη-κλειδί της σκηνής
    function propTime(beat, words) {
      const clean = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
      const key = clean(beat.prop?.word || "");
      const hit = key && words.find((w) => clean(w.w).startsWith(key));
      return hit ? hit.start : (words[0]?.start ?? beat.start) + 0.25;
    }

    const propsOf = (b) => [b?.prop, b?.prop2].filter(Boolean);

    // Το δεύτερο πάει απέναντι από το πρώτο και εμφανίζεται με δική του λέξη
    function timeProps(beat, words) {
      const mine = words.filter((w) => w.start >= beat.start);
      if (beat.prop) beat.prop = { ...beat.prop, at: propTime(beat, mine) };
      if (beat.prop2) {
        const other = beat.prop?.place === "left" ? "right" : "left";
        const at = propTime({ ...beat, prop: beat.prop2 }, mine) + (beat.prop2.word ? 0 : 1);
        beat.prop2 = { ...beat.prop2, place: beat.prop ? other : beat.prop2.place, at };
      }
    }

    // Μία κλήση για όλα τα αντικείμενα. Αν αποτύχει, μένουν τα emoji.
    async function loadProps(beats) {
      const names = [...new Set(beats.flatMap(propsOf).map((x) => x.name).filter((n) => n && !propImages.has(n)))];
      if (!names.length) return;
      const colors = [...new Set($("svgOut").value.match(/#[0-9a-f]{6}\b/gi) || [])].slice(0, 8).join(", ");
      try {
        const raw = await callPollinations([
          { role: "system", content: "You draw flat vector icons. Output only raw SVG elements, no explanation." },
          { role: "user", content: `Draw ${names.length} separate icons, one <svg> each, in this exact order:\n${names.map((n, i) => `${i + 1}. ${n}`).join("\n")}
Each: viewBox="0 0 100 100", one clearly recognisable object filling most of the box, no background, no text, no transform on the root. Style: clean flat cartoon, rounded shapes, dark outline 2-3 units, bright colours readable on dark navy, matching this character palette: ${colors}.` }
        ]);
        const found = raw.match(/<svg[\s\S]*?<\/svg>/gi) || [];
        await Promise.all(names.map(async (name, i) => {
          if (!found[i]) return;
          try {
            const doc = new DOMParser().parseFromString(sanitizeSvg(found[i]), "image/svg+xml");
            doc.documentElement.setAttribute("width", "420");
            doc.documentElement.setAttribute("height", "420");
            const img = new Image();
            img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(new XMLSerializer().serializeToString(doc.documentElement));
            await img.decode();
            propImages.set(name, img);
          } catch (e) { log(`Prop "${name}" failed, using emoji: ${e.message}`); }
        }));
      } catch (e) { log("Props failed, using emoji: " + e.message); }
    }

    function drawProp() {
      for (const prop of propsOf(state.beats[beatIndex()])) drawOneProp(prop);
    }

    function drawOneProp(prop) {
      const { name, emoji, place, size, enter, at } = prop;
      const t = state.audioEl.currentTime - at;
      if (t < 0) return;
      const u = Math.min(1, t / 0.45) - 1;
      const k = 1 + 2.7 * u ** 3 + 1.7 * u ** 2; // easeOutBack
      const side = place === "left" ? -1 : 1;
      let x = 360 + side * 232, y = 400 + Math.sin(t * 2.5) * 8, scale = 1;
      if (enter === "slide") x += side * (1 - k) * 260;
      else if (enter === "drop") y -= (1 - k) * 320;
      else scale = Math.max(0.01, k);
      const px = PROP_SIZES[size], img = propImages.get(name);
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, x, y);
      ctx.scale(scale, scale);
      ctx.rotate(Math.sin(t * 2) * 0.05);
      ctx.globalAlpha = Math.min(1, t / 0.15);
      ctx.shadowColor = "rgba(0,0,0,0.45)"; ctx.shadowBlur = 24; ctx.shadowOffsetY = 12;
      if (img) ctx.drawImage(img, -px / 2, -px / 2, px, px);
      else {
        ctx.font = `${px * 0.75}px system-ui, sans-serif`;
        ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.fillStyle = "#ffffff"; ctx.fillText(emoji, 0, 0);
      }
      ctx.restore();
    }

    // Το χέρι της ίδιας πλευράς δείχνει το αντικείμενο (μόνο όταν η σκηνή δεν έχει άλλη κίνηση)
    function pointAtProp(p) {
      const b = state.beats[beatIndex()];
      if (!b || !["talk", "point", "explain"].includes(b.action)) return;
      const now = state.audioEl.currentTime;
      // δείχνει αυτό που εμφανίστηκε τελευταίο
      const prop = propsOf(b).filter((x) => x.point && now >= x.at).sort((x, y) => y.at - x.at)[0];
      if (!prop) return;
      const w = win(now, prop.at, prop.at + 1.7);
      if (!w) return;
      const [arm, dir] = prop.place === "left" ? ["r", 1] : ["l", -1];
      for (const [part, target] of [[`arm_${arm}_upper`, 1.65 * dir], [`arm_${arm}_lower`, 0.35 * dir]]) {
        p[part] ??= {};
        p[part].r = (p[part].r || 0) + (target - (p[part].r || 0)) * w;
      }
    }

// SVG cleanup, parsing, and character loading.

    // Helper: bbox ενός SVG node off-screen
    function measureNode(doc, node) {
      const ns = "http://www.w3.org/2000/svg";
      const probe = document.createElementNS(ns, "svg"), wrap = document.createElementNS(ns, "g");
      probe.setAttribute("style", "position:absolute;left:-9999px;top:-9999px;width:1px;height:1px;overflow:hidden");
      wrap.appendChild(document.importNode(node, true));
      probe.appendChild(wrap);
      document.body.appendChild(probe);
      let box;
      try {
        box = wrap.getBBox();
        // Το getBBox αγνοεί το πάχος των γραμμών: το προσθέτουμε για να μην κόβονται τα μέλη
        let pad = 0;
        for (const el of wrap.querySelectorAll("*")) {
          const css = getComputedStyle(el);
          if (css.stroke !== "none") pad = Math.max(pad, parseFloat(css.strokeWidth) || 0);
        }
        if (pad) box = { x: box.x - pad, y: box.y - pad, width: box.width + 2 * pad, height: box.height + 2 * pad };
      } catch { box = { x: 0, y: 0, width: 0, height: 0 }; }
      probe.remove();
      return box;
    }

    async function loadSvg(svgString) {
      const doc = new DOMParser().parseFromString(svgString, "image/svg+xml");
      const svg = doc.documentElement;
      const vb = (svg.getAttribute("viewBox") || "0 0 400 600").trim().split(/[\s,]+/).map(Number);
      if (vb.length !== 4 || vb.some((n) => !Number.isFinite(n)) || vb[2] <= 0 || vb[3] <= 0) {
        throw new Error("Invalid viewBox.");
      }

      // Legacy migration: leg_l/leg_r -> thigh_l/thigh_r
      for (const side of ["l", "r"]) {
        const leg = svg.querySelector(`g[id="leg_${side}"]`);
        if (!leg || svg.querySelector(`g[id="thigh_${side}"]`)) continue;
        leg.setAttribute("id", `thigh_${side}`);
        const x = parseFloat(leg.getAttribute("data-pivot")) || 200;
        // FIX: γέμισε τα shin/foot με απλά σχήματα αντί κενά groups
        const thighBox = measureNode(doc, leg);
        const kneeY = thighBox.height ? thighBox.y + thighBox.height : 430;
        const shinH = 60, footH = 40;
        const ns = "http://www.w3.org/2000/svg";
        const shin = doc.createElementNS(ns, "g");
        shin.setAttribute("id", `shin_${side}`);
        shin.setAttribute("data-merged", "1");
        shin.setAttribute("data-pivot", `${x},${kneeY}`);
        const shinRect = doc.createElementNS(ns, "rect");
        for (const [k, v] of Object.entries({ x: x - 12, y: kneeY, width: 24, height: shinH, rx: 12, fill: "#475569" })) shinRect.setAttribute(k, v);
        shin.appendChild(shinRect);
        svg.appendChild(shin);
        const foot = doc.createElementNS(ns, "g");
        foot.setAttribute("id", `foot_${side}`);
        foot.setAttribute("data-merged", "1");
        foot.setAttribute("data-pivot", `${x},${kneeY + shinH}`);
        const footRect = doc.createElementNS(ns, "rect");
        for (const [k, v] of Object.entries({ x: x - 18, y: kneeY + shinH, width: 36, height: footH, rx: 14, fill: "#64748b" })) footRect.setAttribute(k, v);
        foot.appendChild(footRect);
        svg.appendChild(foot);
      }

      const missing = Object.keys(PARTS).filter((id) => !svg.querySelector(`g[id="${id}"][data-pivot]`));
      if (missing.length) throw new Error("Missing parts or data-pivot attributes: " + missing.join(", "));

      // FIX: hoist ΟΛΑ τα defs/style (και αυτά μέσα σε groups) στο root shared
      const sharedNodes = [...svg.querySelectorAll("defs, style")];
      const shared = sharedNodes.map((n) => new XMLSerializer().serializeToString(n)).join("");

      const parts = {};
      for (const [id, [parent, z]] of Object.entries(PARTS)) {
        const g = svg.querySelector(`g[id="${id}"]`);
        const pivot = g.getAttribute("data-pivot").split(/[\s,]+/).map(Number);
        if (pivot.length !== 2 || pivot.some((n) => !Number.isFinite(n))) {
          throw new Error(`${id} has an invalid data-pivot.`);
        }
        const clone = g.cloneNode(true);
        clone.querySelectorAll("g[id]").forEach((n) => { if (PARTS[n.getAttribute("id")]) n.remove(); });

        // FIX: eyes/mouth pivot από πραγματικό bbox
        if (id === "eyes" || id === "mouth") {
          const box = measureNode(doc, clone);
          if (box.width && box.height) pivot.splice(0, 2, box.x + box.width / 2, box.y + box.height / 2);
        }

        // FIX: auto-snap σε foot/shin/arm pivots αν λείπει ή είναι εκτός
        // (έλεγχος εδώ: αν pivot είναι εκτός bbox ±100, το κρατάμε ως έχει — ο AI έχει δώσει συντεταγμένες)

        // Shoe fallback αν foot άδειο και όχι merged
        if (id.startsWith("foot_") && !g.hasAttribute("data-merged")) {
          const box = measureNode(doc, clone);
          if (box.width < 4 || box.height < 4) {
            const ns = "http://www.w3.org/2000/svg";
            const shoe = doc.createElementNS(ns, "ellipse");
            for (const [k, v] of Object.entries({ cx: pivot[0], cy: pivot[1] + 16, rx: 22, ry: 18, fill: "#e2e8f0", stroke: "#475569", "stroke-width": 4 })) shoe.setAttribute(k, v);
            clone.appendChild(shoe);
            log(`${id} was empty; added a basic shoe shape.`);
          }
        }

        // Ο λαιμός βγαίνει από το κεφάλι και σχεδιάζεται δεμένος στον κορμό
        let neck = null;
        if (id === "head") {
          const whole = measureNode(doc, clone);
          const el = clone.querySelector('[id="neck"]') || [...clone.children].find((n) => {
            if (!/^(rect|path|polygon|ellipse)$/.test(n.localName)) return false;
            const b = measureNode(doc, n);
            return b.height > 15 && b.width < whole.width * 0.45 && Math.abs(b.x + b.width / 2 - pivot[0]) < 10 &&
              b.y < pivot[1] - 15 && b.y + b.height >= pivot[1] - 4;
          });
          if (el) {
            const b = measureNode(doc, el), holder = clone.cloneNode(false);
            const crop = { x: b.x - 4, y: b.y - 4, w: b.width + 8, h: b.height + 8 };
            holder.appendChild(el); // αφαιρείται από το κεφάλι
            const src = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${crop.x} ${crop.y} ${crop.w} ${crop.h}" width="${crop.w * 2}" height="${crop.h * 2}">${shared}${new XMLSerializer().serializeToString(holder)}</svg>`;
            const image = new Image();
            image.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(src);
            await image.decode();
            neck = { img: image, crop };
          }
        }

        // FIX: crop bitmap στο bbox κάθε part (τεράστιο memory win)
        const box = measureNode(doc, clone);
        const bx = Number.isFinite(box.x) ? box.x : vb[0];
        const by = Number.isFinite(box.y) ? box.y : vb[1];
        const bw = Number.isFinite(box.width) && box.width > 0 ? box.width : vb[2];
        const bh = Number.isFinite(box.height) && box.height > 0 ? box.height : vb[3];
        const pad = 4;
        const cx = bx - pad, cy = by - pad, cw = bw + pad * 2, ch = bh + pad * 2;

        // Render μόνο το cropped τμήμα του SVG
        const cropVb = `${cx} ${cy} ${cw} ${ch}`;
        const xml = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="${cropVb}" width="${cw}" height="${ch}">${shared}${new XMLSerializer().serializeToString(clone)}</svg>`;
        const img = new Image();
        img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(xml);
        await img.decode();

        // FIX: 2× oversample (αρκετό για 720p preview + zoom) αντί 3×
        const scale = 2;
        const bitmap = document.createElement("canvas");
        bitmap.width = Math.max(1, Math.round(cw * scale));
        bitmap.height = Math.max(1, Math.round(ch * scale));
        bitmap.getContext("2d").drawImage(img, 0, 0, bitmap.width, bitmap.height);

        // FIX: hand position — χρησιμοποίησε το bbox bottom του lower part (πιο αξιόπιστο)
        let hand = 0;
        if (id.startsWith("arm_") && id.endsWith("_lower")) {
          hand = Math.max(0, (by + bh) - pivot[1] - 14);
        }

        parts[id] = {
          parent, z, pivot, orig: [...pivot], img: bitmap, neck,
          crop: { x: cx, y: cy, w: cw, h: ch },
          wrist: g.getAttribute("data-wrist")?.split(",").map(Number), skin: g.getAttribute("data-skin") || "#f2bc94",
          bbox: { x: bx, y: by, width: bw, height: bh },
          hand
        };
        if (parts[id].wrist) parts[id].hand = Math.hypot(parts[id].wrist[0] - pivot[0], parts[id].wrist[1] - pivot[1]) + 14;
      }
      state.parts = { list: parts, vb };
      // FIX: reset test/transition αν ο νέος χαρακτήρας έρθει μετά από action
      state.transition = null;
    }



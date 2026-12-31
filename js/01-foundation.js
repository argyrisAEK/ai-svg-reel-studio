// Shared constants, utilities, storage, and app state.

// Rig hierarchy: each leg is a true three-part chain (thigh -> shin -> foot).
    const PARTS = {
      hip: [null, 4], thigh_l: ["hip", 2], shin_l: ["thigh_l", 2.2], foot_l: ["shin_l", 2.4],
      thigh_r: ["hip", 3], shin_r: ["thigh_r", 3.2], foot_r: ["shin_r", 3.4], torso: ["hip", 5],
      arm_l_upper: ["torso", 1], arm_l_lower: ["arm_l_upper", 1.5],
      head: ["torso", 6], eyes: ["head", 7], mouth: ["head", 7],
      arm_r_upper: ["torso", 8], arm_r_lower: ["arm_r_upper", 9]
    };
    const limb = (id, x, y, h, c) => `<g id="${id}" data-pivot="${x},${y}"><rect x="${x-15}" y="${y}" width="30" height="${h}" rx="15" fill="${c}"/></g>`;
    const DEMO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 600">
  <g id="hip" data-pivot="200,345"><path d="M162 325 H238 L236 368 Q200 380 164 368 Z" fill="#334155"/></g>
  <g id="thigh_l" data-pivot="180,355"><path d="M163.0 354.6 L161.0 441.6 A17.0 17.0 0 0 0 195.0 442.4 L197.0 355.4 A17.0 17.0 0 0 0 163.0 354.6 Z" fill="#3b475c"/></g>
  <g id="shin_l" data-pivot="178,440"><path d="M164.0 436.0 L164.0 520.0 A14.0 14.0 0 0 0 192.0 520.0 L192.0 436.0 A14.0 14.0 0 0 0 164.0 436.0 Z" fill="#3b475c"/></g>
  <g id="foot_l" data-pivot="178,520"><path d="M160 512 Q176 504 192 512 L198 538 Q198 550 184 550 H164 Q154 550 154 538 Z" fill="#f8fafc"/><path d="M156 540 H196" stroke="#f97316" stroke-width="5"/></g>
  <g id="thigh_r" data-pivot="220,355"><path d="M203.0 355.4 L205.0 442.4 A17.0 17.0 0 0 0 239.0 441.6 L237.0 354.6 A17.0 17.0 0 0 0 203.0 355.4 Z" fill="#3b475c"/></g>
  <g id="shin_r" data-pivot="222,440"><path d="M208.0 436.0 L208.0 520.0 A14.0 14.0 0 0 0 236.0 520.0 L236.0 436.0 A14.0 14.0 0 0 0 208.0 436.0 Z" fill="#3b475c"/></g>
  <g id="foot_r" data-pivot="222,520"><path d="M208 512 Q224 504 240 512 L246 538 Q246 550 232 550 H212 Q202 550 202 538 Z" fill="#f8fafc"/><path d="M204 540 H244" stroke="#f97316" stroke-width="5"/></g>
  <g id="torso" data-pivot="200,345"><path d="M166 205 Q200 192 234 205 Q256 216 253 248 L246 352 Q200 368 154 352 L147 248 Q144 216 166 205 Z" fill="#f97316"/><path d="M176 202 Q200 238 224 202" fill="none" stroke="#c2410c" stroke-width="9" stroke-linecap="round"/><path d="M176 300 H224 L234 334 H166 Z" fill="#ea580c"/><path d="M188 230 V266 M212 230 V266" stroke="#fff7ed" stroke-width="4" stroke-linecap="round"/></g>
  <g id="arm_r_upper" data-pivot="157,232"><path d="M142.3 229.1 L127.3 305.1 A15.0 15.0 0 0 0 156.7 310.9 L171.7 234.9 A15.0 15.0 0 0 0 142.3 229.1 Z" fill="#e8650d"/></g>
  <g id="arm_r_lower" data-wrist="136,372" data-skin="#f2bc94" data-pivot="142,308"><path d="M129.6 306.8 L123.6 370.8 A12.5 12.5 0 0 0 148.4 373.2 L154.4 309.2 A12.5 12.5 0 0 0 129.6 306.8 Z" fill="#e8650d"/></g>
  <g id="arm_l_upper" data-pivot="243,232"><path d="M228.3 234.9 L243.3 310.9 A15.0 15.0 0 0 0 272.7 305.1 L257.7 229.1 A15.0 15.0 0 0 0 228.3 234.9 Z" fill="#e8650d"/></g>
  <g id="arm_l_lower" data-wrist="264,372" data-skin="#f2bc94" data-pivot="258,308"><path d="M245.6 309.2 L251.6 373.2 A12.5 12.5 0 0 0 276.4 370.8 L270.4 306.8 A12.5 12.5 0 0 0 245.6 309.2 Z" fill="#e8650d"/></g>
  <g id="head" data-pivot="200,208"><rect x="186" y="172" width="28" height="48" rx="12" fill="#efb48c"/><circle cx="142" cy="142" r="12" fill="#f2bc94"/><circle cx="258" cy="142" r="12" fill="#f2bc94"/><ellipse cx="200" cy="135" rx="58" ry="62" fill="#f2bc94"/><path d="M142 128 Q134 62 205 64 Q270 66 258 130 Q244 100 228 94 Q196 112 150 106 Z" fill="#4a2f27"/><path d="M167 117 Q178 110 189 116 M211 116 Q222 110 233 117" fill="none" stroke="#4a2f27" stroke-width="4" stroke-linecap="round"/><path d="M200 140 Q194 156 204 157" fill="none" stroke="#c47f5c" stroke-width="3" stroke-linecap="round"/><circle cx="164" cy="158" r="8" fill="#ef8a7a" opacity=".45"/><circle cx="236" cy="158" r="8" fill="#ef8a7a" opacity=".45"/></g>
  <g id="eyes" data-pivot="200,136"><ellipse cx="178" cy="136" rx="10" ry="12" fill="#fff"/><circle cx="178" cy="138" r="6" fill="#3b2a24"/><circle cx="180" cy="135" r="2" fill="#fff"/><ellipse cx="222" cy="136" rx="10" ry="12" fill="#fff"/><circle cx="222" cy="138" r="6" fill="#3b2a24"/><circle cx="224" cy="135" r="2" fill="#fff"/></g>
  <g id="mouth" data-pivot="200,175"><path d="M184 170 Q200 176 216 170 Q212 186 200 186 Q188 186 184 170 Z" fill="#8a3b3b"/></g></svg>`;
    const PRESETS = {
      "explainer talk & gesture": { energy: 0.6, talk: true, action: "talk", waves: [], nods: [1.8], gestures: [[0.4, 1.6], [2.2, 3.2]] },
      "energetic bounce & wave": { energy: 1, talk: false, action: "wave", waves: [[0.3, 2.8]], nods: [], gestures: [] },
      "calm breathing & nod": { energy: 0.3, talk: false, action: "idle", waves: [], nods: [1, 2.6], gestures: [] },
      "walk cycle": { energy: 0.65, talk: false, action: "walk", waves: [], nods: [], gestures: [] },
      "run cycle": { energy: 1, talk: false, action: "run", waves: [], nods: [], gestures: [] },
      "present & point": { energy: 0.5, talk: true, action: "point", waves: [], nods: [1.2], gestures: [[0.5, 2.8]] }
    };
    const JOINT_LIMITS = {
      hip: { r: [-0.25, 0.25], x: [-24, 24], y: [-30, 30] },
      torso: { r: [-0.32, 0.32], x: [-18, 18], y: [-24, 24] },
      head: { r: [-0.65, 0.65], x: [-18, 18], y: [-24, 24] },
      arm_l_upper: { r: [-2.35, 2.35] }, arm_r_upper: { r: [-2.35, 2.35] },
      arm_l_lower: { r: [-2.55, 2.55] }, arm_r_lower: { r: [-2.55, 2.55] },
      thigh_l: { r: [-1.25, 1.25] }, thigh_r: { r: [-1.25, 1.25] },
      shin_l: { r: [-2.25, 2.25] }, shin_r: { r: [-2.25, 2.25] },
      foot_l: { r: [-1.0, 1.0] }, foot_r: { r: [-1.0, 1.0] },
      eyes: { sy: [0.08, 1.25] }, mouth: { sy: [0.15, 2.0] }
    };
    const clamp = (v, range) => Math.max(range[0], Math.min(range[1], v));
    const smooth = (a, b, t) => { const x = clamp((t-a)/(b-a), [0,1]); return x*x*(3-2*x); };
    const easeValue = (a, b, t) => a + (b-a) * smooth(0, 1, t);
    const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
    // FIX: safe findLastIndex (Safari < 15.4)
    const findLastIndex = (arr, fn) => { for (let i = arr.length - 1; i >= 0; i--) if (fn(arr[i], i, arr)) return i; return -1; };

    const $ = (id) => document.getElementById(id);
	    // ===== Multi-character storage =====
    const CHAR_KEY = "reelCharacters";       // νέο key (array)
    const LEGACY_KEY = "reelCharacter";      // παλιό single-slot
    const MAX_CHARS = 12;                     // όριο για localStorage quota

    function loadCharList() {
      try {
        const raw = localStorage.getItem(CHAR_KEY);
        if (raw) {
          const arr = JSON.parse(raw);
          if (Array.isArray(arr)) return arr.filter((c) => c && c.id && c.svg);
        }
      } catch (e) { log("Storage read error: " + e.message); }
      // Migration από παλιό single slot
      try {
        const legacy = localStorage.getItem(LEGACY_KEY);
        if (legacy && legacy.includes("<svg")) {
          const migrated = [{
            id: "legacy-" + Date.now(),
            name: "Legacy character",
            svg: legacy,
            createdAt: Date.now()
          }];
          localStorage.setItem(CHAR_KEY, JSON.stringify(migrated));
          localStorage.removeItem(LEGACY_KEY);
          log("Migrated legacy character to the library.");
          return migrated;
        }
      } catch (e) { log("Legacy migration error: " + e.message); }
      return [];
    }

    function saveCharList(list) {
      try {
        localStorage.setItem(CHAR_KEY, JSON.stringify(list));
        return true;
      } catch (e) {
        log("Could not save (storage quota?): " + e.message);
        return false;
      }
    }

    function refreshCharSelect(selectId = null) {
      const sel = $("charSelect");
      const list = loadCharList();
      const prev = selectId ?? sel.value;
      sel.innerHTML = '<option value="">— none —</option>';
      for (const c of list) {
        const opt = document.createElement("option");
        opt.value = c.id;
        opt.textContent = c.name + " · " + new Date(c.createdAt).toLocaleDateString("en-US");
        sel.appendChild(opt);
      }
      if (prev && list.some((c) => c.id === prev)) sel.value = prev;
      // Enable/disable κουμπιά ανάλογα με επιλογή
      const hasSel = Boolean(sel.value);
      $("btnLoad").disabled = !hasSel;
      $("btnDelete").disabled = !hasSel;
      $("btnRename").disabled = !hasSel;
    }

    function addChar(name, svg) {
      const list = loadCharList();
      if (list.length >= MAX_CHARS) {
        throw new Error(`You reached the ${MAX_CHARS}-character limit. Delete one before adding another.`);
      }
      const cleanName = (name || "").trim().slice(0, 40) || "Character " + (list.length + 1);
      if (list.some((c) => c.name.toLowerCase() === cleanName.toLowerCase())) {
        throw new Error(`A character named “${cleanName}” already exists.`);
      }
      const entry = { id: "c-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6), name: cleanName, svg, createdAt: Date.now() };
      list.push(entry);
      if (!saveCharList(list)) throw new Error("Could not save; local storage may be full.");
      refreshCharSelect(entry.id);
      return entry;
    }

    function getChar(id) {
      return loadCharList().find((c) => c.id === id) || null;
    }

    function updateChar(id, patch) {
      const list = loadCharList();
      const idx = list.findIndex((c) => c.id === id);
      if (idx < 0) throw new Error("Character not found.");
      list[idx] = { ...list[idx], ...patch };
      if (!saveCharList(list)) throw new Error("Could not save changes.");
    }

    function deleteChar(id) {
      const list = loadCharList().filter((c) => c.id !== id);
      if (!saveCharList(list)) throw new Error("Could not delete character.");
      refreshCharSelect();
    }
    const canvas = $("reelCanvas"), ctx = canvas.getContext("2d");
    const state = {
      parts: null, rig: null, playing: true, showPivots: false, time: 0, last: performance.now(),
      audioEl: null, ac: null, analyser: null, dest: null, words: [], beats: [], transition: null,
      test: null, exporting: false, aborter: null, activeCharId: null,
      calibration: { suggestions: {}, analyzed: false }, hookCache: { value: "", lines: [] }
    };

    function log(msg) {
      const el = $("logOut");
      el.textContent += `[${new Date().toLocaleTimeString()}] ${msg}\n`;
      // FIX: keep log bounded
      const lines = el.textContent.split("\n");
      if (lines.length > 220) el.textContent = lines.slice(-200).join("\n");
      el.scrollTop = el.scrollHeight;
    }
    function setStatus(msg, type = "") { $("status").textContent = msg; $("status").className = "status " + type; log(msg); }

    function setWorkflowStep(step) {
      const current = Math.max(1, Math.min(3, Number(step) || 1));
      document.querySelectorAll("[data-workflow-step]").forEach((item) => {
        const number = Number(item.dataset.workflowStep);
        item.classList.toggle("is-current", number === current);
        item.classList.toggle("is-complete", number < current);
        if (number === current) item.setAttribute("aria-current", "step");
        else item.removeAttribute("aria-current");
      });
    }

    function sanitizeSvg(raw) {
      const match = raw.match(/<svg[\s\S]*<\/svg>/i);
      const cleanRaw = match ? match[0] : raw;
      const parser = new DOMParser();
      const doc = parser.parseFromString(cleanRaw, "image/svg+xml");
      const svg = doc.querySelector("svg");
      if (!svg) throw new Error("No valid <svg> found.");
      svg.querySelectorAll("script, foreignObject").forEach((n) => n.remove());
      doc.querySelectorAll("*").forEach((el) => {
        [...el.attributes].forEach((attr) => {
          const name = attr.name.toLowerCase();
          const val = attr.value.trim();
          const badHref = (name === "href" || name === "xlink:href") && !(val.startsWith("data:") || val.startsWith("#"));
          if (name.startsWith("on") || badHref || (name === "href" && val.toLowerCase().startsWith("javascript:"))) {
            el.removeAttribute(attr.name);
          }
        });
      });
      if (!svg.getAttribute("viewBox")) svg.setAttribute("viewBox", "0 0 400 600");
      // FIX: validate viewBox numbers
      const vb = (svg.getAttribute("viewBox") || "").trim().split(/[\s,]+/).map(Number);
      if (vb.length !== 4 || vb.some((n) => !Number.isFinite(n)) || vb[2] <= 0 || vb[3] <= 0) {
        svg.setAttribute("viewBox", "0 0 400 600");
      }
      svg.setAttribute("xmlns", "http://www.w3.org/2000/svg");
      return new XMLSerializer().serializeToString(svg);
    }

    // FIX: fetch με timeout + abort
    async function fetchWithTimeout(url, opts, timeoutMs = 60000) {
      const ctrl = new AbortController();
      const tid = setTimeout(() => ctrl.abort(), timeoutMs);
      const cancel = state.aborter?.signal;
      if (cancel?.aborted) ctrl.abort();
      cancel?.addEventListener("abort", () => ctrl.abort(), { once: true });
      try {
        const res = await fetch(url, { ...opts, signal: ctrl.signal });
        return res;
      } finally {
        clearTimeout(tid);
      }
    }

    async function callPollinations(messages, jsonMode = false) {
      const base = $("endpoint").value.trim().replace(/\/+$/, "");
      const model = $("model").value.trim() || "openai";
      const apiKey = $("apiKey").value.trim();

      const headers = { "Content-Type": "application/json" };
      if (apiKey) headers["Authorization"] = `Bearer ${apiKey}`;

      const body = {
        model, messages,
        ...(jsonMode ? { response_format: { type: "json_object" } } : {})
      };

      const url = base.endsWith("/v1") ? `${base}/chat/completions` : `${base}/v1/chat/completions`;
      const res = await fetchWithTimeout(url, { method: "POST", headers, body: JSON.stringify(body) }, 60000);
      if (!res.ok) {
        const txt = await res.text();
        throw new Error(`Pollinations HTTP ${res.status}: ${txt.slice(0, 180)}`);
      }
      const data = await res.json();
      return data.choices?.[0]?.message?.content ?? "";
    }

    // FIX: brace-aware JSON extractor αντί greedy regex
    function extractJson(raw) {
      const text = String(raw || "");
      for (let start = 0; start < text.length; start++) {
        if (text[start] !== "{") continue;
        let depth = 0, inStr = false, esc = false;
        for (let i = start; i < text.length; i++) {
          const ch = text[i];
          if (inStr) {
            if (esc) esc = false;
            else if (ch === "\\") esc = true;
            else if (ch === '"') inStr = false;
            continue;
          }
          if (ch === '"') inStr = true;
          else if (ch === "{") depth++;
          else if (ch === "}") {
            depth--;
            if (depth === 0) {
              try { return JSON.parse(text.slice(start, i + 1)); } catch { break; }
            }
          }
        }
      }
      throw new Error("No valid JSON found.");
    }


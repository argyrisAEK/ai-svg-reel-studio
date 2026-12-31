// Character/reel generation and demo workflows.

    async function generateSvg() {
      const spec = Object.entries(PARTS).map(([id, [p]]) => `${id} (parent ${p})`).join(", ");
      let error = "";
      setWorkflowStep(1);
      for (let attempt = 1; attempt <= 2; attempt++) {
        setStatus(`Creating your character… (attempt ${attempt} of 2)`);
        let raw;
        try {
          raw = await callPollinations([
            { role: "system", content: "You are an expert character designer for 2D cut-out animation. Output only the raw SVG, with no explanation or code fences." },
            { role: "user", content: `Draw a full-body, front-facing cartoon character: ${$("charPrompt").value}

CANVAS: viewBox="0 0 400 600", symmetric around x=200.
STRUCTURE: exactly these sibling <g id> elements, never nested: ${spec}. Every group has data-pivot="x,y" in absolute coordinates.
BLUEPRINT (keep these joints within a few units; change only the look):
head pivot 200,208 (base of neck); head centre 200,135, about 115 wide; eyes pivot 200,136; mouth pivot 200,175.
torso covers y 200-355, pivot 200,345. hip covers y 325-370, pivot 200,345.
arm_r_* is on the LEFT of the screen: upper pivot 157,232, lower pivot 142,308, hand centre 136,386. arm_l_* mirrors it: 243,232 / 258,308 / 264,386.
thigh pivots 180,355 and 220,355; shin pivots 178,440 and 222,440; foot pivots 178,520 and 222,520. thigh_l, shin_l, foot_l are on the LEFT of the screen. Shoes end near y=550 and face the viewer.
DRAWING RULES:
- Each part overlaps its parent by at least 14 units around the joint, with rounded ends, so nothing opens when it bends.
- Limbs are filled closed shapes, not thick stroked lines.
- The head group holds neck, ears, hair, nose and eyebrows. The neck is its first shape, with id="neck". Eyes and mouth go only in their own groups; the mouth is one small closed shape.
- Arms hang slightly away from the body; hands are clear, with no jewellery or dots on joints.
STYLE: clean flat vector, one consistent dark outline (2-3 units), 4-6 harmonious colours that stand out on a dark navy background.
Do not use transform, script, text, image or a background. Gradients go in <defs>.${error ? "\nThe previous attempt failed, fix this: " + error : ""}` }
          ]);
        } catch (e) { error = e.message; log(error); continue; }
        try {
          const svg = sanitizeSvg(raw);
          await loadSvg(svg);
          // Έλεγχος επικάλυψης: με κενά ξαναζητάμε σχέδιο, στην τελευταία προσπάθεια το κρατάμε
          const gaps = Object.keys(PARTS).filter((id) => {
            const joint = jointCheck(id, state.parts.list[id].pivot);
            return joint && !joint.point;
          });
          if (gaps.length && attempt < 2) throw new Error("These parts do not overlap their parent: " + gaps.join(", ") + ". Each must overlap its parent by at least 14 units around the joint.");
          if (gaps.length) log("Joint gaps: " + gaps.join(", "));
          $("svgOut").value = svg;
          state.activeCharId = null;
          state.calibration = { suggestions: {}, analyzed: false };
          refreshCalibrationControls();
          // FIX: reset rig μετά από νέο SVG ώστε να μη μείνουν παλιά tracks
          applyRig({});
          try {
            const name = $("charPrompt").value.trim().slice(0, 26) + " " + Date.now().toString(36).slice(-4);
            state.activeCharId = addChar(name, svg).id;
            refreshCalibrationControls();
          } catch (err) { log("Not saved automatically: " + err.message); }
          setWorkflowStep(1);
          setStatus("Character ready. Enter a topic to write your script.", "ok");
          return;
        } catch (e) { error = e.message; log(error); }
      }
      throw new Error("SVG generation failed: " + error);
    }

    async function generateRig() {
      setStatus("Designing motion...");
      const d = Number($("duration").value) || 3.6;
      const raw = await callPollinations([
        { role: "system", content: "Output valid JSON only." },
        { role: "user", content: `Direct a ${d}s looping character clip. Style: ${$("motionPreset").value}. Caption: "${$("hookText").value}".
Return JSON: {"version":3,"duration":${d},"energy":0..1,"talk":bool,"action":"talk|idle|wave|walk|run|point","waves":[[start,end]],"gestures":[[start,end]],"nods":[start],"tracks":[{"part":"head|torso|arm_l_upper|arm_l_lower|arm_r_upper|arm_r_lower","property":"r","keys":[{"t":0,"v":0}]}]}
Rules: "action" follows the style. All times are seconds inside the clip. Windows last at least 0.8s and waves do not overlap gestures. The engine already animates the base motion, so add at most 3 tracks, only as accents. Rotations are radians: head and torso within 0.15, arms within 0.8. A positive value raises arm_r outward, a negative value raises arm_l outward. Each track starts and ends at 0 so the clip loops. Never animate legs, eyes or mouth.` }
      ], true);
      applyRig(extractJson(raw));
      setStatus("Motion applied.", "ok");
    }

    const fail = (e) => { log("Details: " + (e.message || e)); setStatus(friendlyError(e), "err"); };
    // FIX: busy με spinner + cancel token + disable inputs
    const busy = async (fn, btn) => {
      const buttons = document.querySelectorAll(".btns button, #btnExport, #btnPlay");
      const inputs = document.querySelectorAll("input, textarea, select");
      const prevDisabled = new Map();
      buttons.forEach((b) => { prevDisabled.set(b, b.disabled); b.disabled = true; });
      inputs.forEach((i) => { prevDisabled.set(i, i.disabled); i.disabled = true; });
      state.aborter = new AbortController();
      if (btn) btn.classList.add("busy");
      $("status").setAttribute("aria-busy", "true");
      try {
        await fn();
      } catch (e) {
        fail(e);
        if (btn?.id === "btnVoice") setWorkflowStep(2);
      } finally {
        if (btn) btn.classList.remove("busy");
        $("status").removeAttribute("aria-busy");
        prevDisabled.forEach((v, el) => { el.disabled = v; });
        refreshCalibrationControls();
      }
    };

    const DEMO_SVG_F = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 600">
  <g id="hip" data-pivot="200,345"><path d="M162 325 H238 L236 368 Q200 380 164 368 Z" fill="#4c3a6e"/></g>
  <g id="thigh_l" data-pivot="180,355"><path d="M163.0 354.6 L161.0 441.6 A17.0 17.0 0 0 0 195.0 442.4 L197.0 355.4 A17.0 17.0 0 0 0 163.0 354.6 Z" fill="#54417a"/></g>
  <g id="shin_l" data-pivot="178,440"><path d="M164.0 436.0 L164.0 520.0 A14.0 14.0 0 0 0 192.0 520.0 L192.0 436.0 A14.0 14.0 0 0 0 164.0 436.0 Z" fill="#54417a"/></g>
  <g id="foot_l" data-pivot="178,520"><path d="M160 512 Q176 504 192 512 L198 538 Q198 550 184 550 H164 Q154 550 154 538 Z" fill="#f8fafc"/><path d="M156 540 H196" stroke="#0d9488" stroke-width="5"/></g>
  <g id="thigh_r" data-pivot="220,355"><path d="M203.0 355.4 L205.0 442.4 A17.0 17.0 0 0 0 239.0 441.6 L237.0 354.6 A17.0 17.0 0 0 0 203.0 355.4 Z" fill="#54417a"/></g>
  <g id="shin_r" data-pivot="222,440"><path d="M208.0 436.0 L208.0 520.0 A14.0 14.0 0 0 0 236.0 520.0 L236.0 436.0 A14.0 14.0 0 0 0 208.0 436.0 Z" fill="#54417a"/></g>
  <g id="foot_r" data-pivot="222,520"><path d="M208 512 Q224 504 240 512 L246 538 Q246 550 232 550 H212 Q202 550 202 538 Z" fill="#f8fafc"/><path d="M204 540 H244" stroke="#0d9488" stroke-width="5"/></g>
  <g id="torso" data-pivot="200,345"><path d="M170 206 Q200 194 230 206 Q250 216 247 245 Q236 290 242 352 Q200 368 158 352 Q164 290 153 245 Q150 216 170 206 Z" fill="#0d9488"/><path d="M180 204 Q200 232 220 204" fill="#f2bc94"/><path d="M165 322 Q200 332 235 322" fill="none" stroke="#5eead4" stroke-width="5" stroke-linecap="round"/></g>
  <g id="arm_r_upper" data-pivot="157,232"><path d="M142.3 229.1 L127.3 305.1 A15.0 15.0 0 0 0 156.7 310.9 L171.7 234.9 A15.0 15.0 0 0 0 142.3 229.1 Z" fill="#0b7f75"/></g>
  <g id="arm_r_lower" data-wrist="136,372" data-skin="#f2bc94" data-pivot="142,308"><path d="M129.6 306.8 L123.6 370.8 A12.5 12.5 0 0 0 148.4 373.2 L154.4 309.2 A12.5 12.5 0 0 0 129.6 306.8 Z" fill="#0b7f75"/></g>
  <g id="arm_l_upper" data-pivot="243,232"><path d="M228.3 234.9 L243.3 310.9 A15.0 15.0 0 0 0 272.7 305.1 L257.7 229.1 A15.0 15.0 0 0 0 228.3 234.9 Z" fill="#0b7f75"/></g>
  <g id="arm_l_lower" data-wrist="264,372" data-skin="#f2bc94" data-pivot="258,308"><path d="M245.6 309.2 L251.6 373.2 A12.5 12.5 0 0 0 276.4 370.8 L270.4 306.8 A12.5 12.5 0 0 0 245.6 309.2 Z" fill="#0b7f75"/></g>
  <g id="head" data-pivot="200,208"><path d="M200 62 Q132 62 134 140 Q134 196 122 230 Q150 244 172 224 H228 Q250 244 278 230 Q266 196 266 140 Q268 62 200 62 Z" fill="#6b2d1f"/><rect x="188" y="172" width="24" height="48" rx="11" fill="#efb48c"/><ellipse cx="200" cy="138" rx="54" ry="60" fill="#f2bc94"/><path d="M146 132 Q140 72 204 74 Q262 76 256 132 Q232 118 222 96 Q196 124 146 132 Z" fill="#6b2d1f"/><path d="M167 119 Q178 112 189 118 M211 118 Q222 112 233 119" fill="none" stroke="#4a2018" stroke-width="3" stroke-linecap="round"/><path d="M200 144 Q196 155 204 157" fill="none" stroke="#c47f5c" stroke-width="3" stroke-linecap="round"/><circle cx="166" cy="160" r="9" fill="#ef8a7a" opacity=".5"/><circle cx="234" cy="160" r="9" fill="#ef8a7a" opacity=".5"/></g>
  <g id="eyes" data-pivot="200,136"><ellipse cx="178" cy="136" rx="10" ry="12" fill="#fff"/><circle cx="178" cy="138" r="6" fill="#3b2a24"/><circle cx="180" cy="135" r="2" fill="#fff"/><path d="M168 130 Q178 118 188 130" fill="none" stroke="#2a1a15" stroke-width="3"/><ellipse cx="222" cy="136" rx="10" ry="12" fill="#fff"/><circle cx="222" cy="138" r="6" fill="#3b2a24"/><circle cx="224" cy="135" r="2" fill="#fff"/><path d="M212 130 Q222 118 232 130" fill="none" stroke="#2a1a15" stroke-width="3"/></g>
  <g id="mouth" data-pivot="200,175"><path d="M184 170 Q200 176 216 170 Q212 186 200 186 Q188 186 184 170 Z" fill="#b83b4f"/></g>
</svg>`;

    async function demo(svg = DEMO_SVG) {
      await loadSvg(svg);
      $("svgOut").value = svg;
      state.activeCharId = null;
      state.calibration = { suggestions: {}, analyzed: false };
      applyRig({});
      refreshCalibrationControls();
      setWorkflowStep(1);
      setStatus("Character ready. Enter a topic to write your script.", "ok");
    }


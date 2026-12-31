// Joint calibration and pivot suggestions.

    // ===== Phase 1: Rig Calibration =====
    const CALIBRATION_PARTS = Object.keys(PARTS);
    const CALIBRATION_LABELS = {
      hip: "Pelvis", torso: "Torso", head: "Head",
      eyes: "Eyes", mouth: "Mouth",
      thigh_l: "Left thigh", shin_l: "Left shin", foot_l: "Left foot",
      thigh_r: "Right thigh", shin_r: "Right shin", foot_r: "Right foot",
      arm_l_upper: "Left upper arm", arm_l_lower: "Left forearm",
      arm_r_upper: "Right upper arm", arm_r_lower: "Right forearm"
    };

    function calibrationPoint(id, box) {
      const cx = box.x + box.width / 2;
      const cy = box.y + box.height / 2;
      if (id === "eyes" || id === "mouth" || id === "hip") return [cx, cy];
      if (id === "torso" || id === "head") return [cx, box.y + box.height];
      return [cx, box.y];
    }

    // Περιοχή όπου το μέρος πατάει πάνω στον γονέα του, και έλεγχος αν το pivot είναι μέσα και στα δύο
    function jointCheck(id, pivot) {
      const [parentId] = PARTS[id];
      if (!parentId || id === "eyes" || id === "mouth") return null;
      const { list, vb } = state.parts;
      const layer = (partId) => {
        const c = document.createElement("canvas");
        c.width = Math.ceil(vb[2]); c.height = Math.ceil(vb[3]);
        const g = c.getContext("2d", { willReadFrequently: true }), n = list[partId];
        g.drawImage(n.img, n.crop.x - vb[0], n.crop.y - vb[1], n.crop.w, n.crop.h);
        return g.getImageData(0, 0, c.width, c.height).data;
      };
      const a = layer(id), b = layer(parentId), w = Math.ceil(vb[2]);
      // Στους ώμους και στα ισχία μετράει μόνο το πάνω μέρος του μέλους
      const crop = list[id].crop;
      const limit = /upper|thigh/.test(id) ? crop.y - vb[1] + crop.h * 0.28 : Infinity;
      let n = 0, sx = 0, sy = 0;
      for (let i = 3; i < a.length; i += 4) {
        const y = Math.floor(i / 4 / w);
        if (a[i] > 40 && b[i] > 40 && y <= limit) { n++; sx += (i >> 2) % w; sy += y; }
      }
      const at = (Math.floor(pivot[1] - vb[1]) * w + Math.floor(pivot[0] - vb[0])) * 4 + 3;
      return {
        point: n > 12 ? [Math.round(sx / n + vb[0]), Math.round(sy / n + vb[1])] : null,
        inside: a[at] > 40 && b[at] > 40
      };
    }

    function getCalibrationGeometry() {
      const raw = $("svgOut").value.trim();
      if (!raw) throw new Error("No SVG available for calibration.");
      const doc = new DOMParser().parseFromString(raw, "image/svg+xml");
      if (doc.querySelector("parsererror")) throw new Error("The SVG is not valid XML.");
      const geometry = {};
      for (const id of CALIBRATION_PARTS) {
        const node = doc.querySelector(`g[id="${id}"]`);
        if (!node) throw new Error(`Missing SVG group: ${id}`);
        const own = node.cloneNode(true);
        own.querySelectorAll("g[id]").forEach((n) => { if (PARTS[n.getAttribute("id")]) n.remove(); });
        const box = measureNode(doc, own);
        if (!Number.isFinite(box.x) || !Number.isFinite(box.y) || box.width < 2 || box.height < 2) {
          throw new Error(`${id} has an empty or unmeasurable outline.`);
        }
        const current = (node.getAttribute("data-pivot") || "").split(/[\s,]+/).map(Number);
        if (current.length !== 2 || current.some(v => !Number.isFinite(v))) {
          throw new Error(`${id} has an invalid data-pivot.`);
        }
        const joint = jointCheck(id, current);
        const suggested = joint?.point || (id === "eyes" || id === "mouth" ? calibrationPoint(id, box) : current);
        const scale = Math.max(12, Math.min(box.width, box.height));
        const deviation = Math.hypot(current[0] - suggested[0], current[1] - suggested[1]);
        geometry[id] = {
          box: { x: box.x, y: box.y, width: box.width, height: box.height },
          current, suggested, deviation,
          confidence: !joint ? "No check needed"
            : !joint.point ? "⚠️ Does not overlap its parent; a gap may appear"
            : !joint.inside ? "⚠️ Pivot is outside the joint"
            : deviation <= scale * 0.45 ? "✅ Looks good" : "Check it: offset from the joint center"
        };
      }
      return { geometry };
    }

    function renderCalibrationReport() {
      const rows = Object.entries(state.calibration.suggestions);
      if (!rows.length) {
        $("calibrationReport").textContent = "No analysis yet.";
        return;
      }
      $("calibrationReport").innerHTML = rows.map(([id, v]) =>
        `<div style="padding:3px 0;border-bottom:1px solid #263244"><b>${CALIBRATION_LABELS[id] || id}</b><br>` +
        `Current: ${v.current.map(n => n.toFixed(1)).join(", ")} · Suggested: ${v.suggested.map(n => n.toFixed(1)).join(", ")}<br>` +
        `Offset: ${v.deviation.toFixed(1)} px · Confidence: ${v.confidence}</div>`
      ).join("");
    }

    function refreshCalibrationControls() {
      const sel = $("calibrationPart");
      const current = sel.value;
      sel.innerHTML = "";
      for (const id of CALIBRATION_PARTS) {
        const opt = document.createElement("option");
        opt.value = id;
        opt.textContent = CALIBRATION_LABELS[id] || id;
        sel.appendChild(opt);
      }
      if (current && CALIBRATION_PARTS.includes(current)) sel.value = current;
      const ready = Boolean(state.parts);
      $("rigCalibration").hidden = !ready;
      sel.disabled = !ready;
      $("pivotX").disabled = $("pivotY").disabled = $("btnApplyPivot").disabled = !ready;
      $("btnApplyAllPivots").disabled = !ready || !state.calibration.analyzed;
      $("btnSaveCalibrated").disabled = !ready || !state.activeCharId;
      if (ready) loadSelectedPivot();
    }

    function loadSelectedPivot() {
      const id = $("calibrationPart").value;
      $("selectedJointName").textContent = id ? (CALIBRATION_LABELS[id] || id) : "None";
      const part = state.parts?.list?.[id];
      if (!part) return;
      $("pivotX").value = Number(part.pivot[0].toFixed(2));
      $("pivotY").value = Number(part.pivot[1].toFixed(2));
    }

    function syncPivotToSvg(id, pivot) {
      const doc = new DOMParser().parseFromString($("svgOut").value, "image/svg+xml");
      if (doc.querySelector("parsererror")) throw new Error("Could not update the SVG.");
      const node = doc.querySelector(`g[id="${id}"]`);
      if (!node) throw new Error(`${id} was not found in the SVG.`);
      node.setAttribute("data-pivot", `${Number(pivot[0].toFixed(2))},${Number(pivot[1].toFixed(2))}`);
      const serialized = new XMLSerializer().serializeToString(doc.documentElement);
      $("svgOut").value = serialized;
      return serialized;
    }

    function applyPivot(id, x, y) {
      if (!state.parts?.list?.[id]) throw new Error("Load a character first.");
      const [vx, vy, vw, vh] = state.parts.vb;
      const px = Number(x), py = Number(y);
      if (!Number.isFinite(px) || !Number.isFinite(py)) throw new Error("Pivot coordinates must be numbers.");
      if (px < vx - vw * 0.15 || px > vx + vw * 1.15 || py < vy - vh * 0.15 || py > vy + vh * 1.15) {
        throw new Error("The pivot is too far outside the viewBox. Check the coordinates.");
      }
      syncPivotToSvg(id, [px, py]);
      state.parts.list[id].pivot = [px, py];
      state.calibration.analyzed = false;
      $("btnApplyAllPivots").disabled = true;
      state.transition = null;
      renderCalibrationReport();
      refreshCalibrationControls();
      setStatus(`Updated pivot: ${id}`, "ok");
    }

    function analyzeRigCalibration() {
      if (!state.parts) throw new Error("Load or create a character first.");
      const { geometry } = getCalibrationGeometry();
      state.calibration.suggestions = geometry;
      state.calibration.analyzed = true;
      state.showPivots = true;
      $("btnPivots").textContent = "Hide joints";
      renderCalibrationReport();
      $("btnApplyAllPivots").disabled = false;
      refreshCalibrationControls();
      setStatus("Rig analysis complete. Review the suggestions before applying them.", "ok");
    }

    function applyAllSuggestedPivots() {
      if (!state.calibration.analyzed) throw new Error("Analyze pivots first.");
      const suggestions = state.calibration.suggestions;
      for (const id of CALIBRATION_PARTS) {
        const point = suggestions[id]?.suggested;
        if (!point) continue;
        setPivot(id, point);
      }
      state.calibration.analyzed = false;
      renderCalibrationReport();
      refreshCalibrationControls();
      setStatus("Suggested positions applied. Review the joints visually.", "ok");
    }

    function saveCalibratedCharacter() {
      if (!state.activeCharId) throw new Error("Save the character to the library first.");
      updateChar(state.activeCharId, { svg: $("svgOut").value.trim(), updatedAt: Date.now() });
      setStatus("Calibration saved to the selected character.", "ok");
    }

    const win = (t, a, b) => { const k = Math.max(0, Math.min(1, (t - a) / 0.35, (b - t) / 0.35)); return k * k * (3 - 2 * k); };


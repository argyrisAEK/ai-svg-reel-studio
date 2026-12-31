// Οδηγός 3 βημάτων, πρόοδος με ακύρωση και κατανοητά λάθη.

    const panels = [...document.querySelectorAll("[data-panel]")];
    const stepItems = [...document.querySelectorAll("[data-workflow-step]")];
    const hasVideo = () => state.words.length > 0;
    const markStep = setWorkflowStep;
    setWorkflowStep = function (step) {
      markStep(step);
      document.body.classList.toggle("has-video", hasVideo());
      panels.forEach((p) => { p.hidden = Number(p.dataset.panel) !== Number(step); });
      document.querySelector(".editor-card").scrollTop = 0;
    };
    function goStep(n) {
      if ($("status").hasAttribute("aria-busy") || state.exporting) return;
      if (n === 3 && !hasVideo()) return setStatus("Create the voice and video first (step 2).", "err");
      setWorkflowStep(n);
    }
    stepItems.forEach((item) => {
      item.tabIndex = 0; item.setAttribute("role", "button"); item.style.cursor = "pointer";
      const n = Number(item.dataset.workflowStep);
      item.onclick = () => goStep(n);
      item.onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); goStep(n); } };
    });
    document.querySelectorAll("[data-go]").forEach((b) => { b.onclick = () => goStep(Number(b.dataset.go)); });
    $("apiKey").addEventListener("change", () => { if ($("apiKey").value.trim()) $("connect").open = false; });
    $("apiKey").addEventListener("input", () => { $("connect").classList.toggle("is-set", Boolean($("apiKey").value.trim())); });

    // Όσο υπάρχει βίντεο με σενάριο, η "loop" κίνηση δεν πρέπει να το αντικαταστήσει
    function lockLoopTools() {
      for (const id of ["motionPreset", "duration", "btnRigOnly"]) $(id).disabled = hasVideo();
      $("loopNote").hidden = !hasVideo();
    }

    const STAGES = ["Voice", "Scene objects", "Preview"];
    function setStage(i) {
      $("stages").replaceChildren(...(i < 0 ? [] : STAGES.map((name, n) => {
        const li = document.createElement("li");
        li.textContent = (n < i ? "✓ " : n === i ? "● " : "○ ") + name;
        return li;
      })));
    }

    function throwIfCancelled() {
      if (state.aborter?.signal.aborted) throw new Error("Cancelled");
    }

    function friendlyError(e) {
      const m = e.message || String(e);
      if (state.aborter?.signal.aborted) return "Cancelled.";
      if (/HTTP 40[13]/.test(m)) return "Your API key was not accepted. Check the key at the top and try again.";
      if (/HTTP 402/.test(m)) return "Your account balance is too low. Top up at your API provider and try again.";
      if (/HTTP 429/.test(m)) return "Too many requests. Wait a minute and try again.";
      if (/HTTP 5\d\d/.test(m)) return "The AI service has a problem right now. Try again shortly.";
      if (e.name === "AbortError") return "The request took too long. Try again.";
      if (/failed to fetch|networkerror|load failed/i.test(m)) return "Could not reach the AI service. Check your connection.";
      return m;
    }

    function updateProgress() {
      document.body.classList.toggle("has-video", hasVideo());
      if (!$("status").hasAttribute("aria-busy")) lockLoopTools();
      const busyNow = $("status").hasAttribute("aria-busy"), err = $("status").classList.contains("err");
      if (err && $("status").textContent.includes("API key")) $("connect").open = true;
      $("progress").hidden = !(busyNow || state.exporting || err);
      $("progress").classList.toggle("err", err);
      $("btnCancel").hidden = !busyNow || state.exporting;
      if (!busyNow) setStage(-1);
      if (state.exporting) {
        const t = state.audioEl ? state.audioEl.currentTime : state.time;
        const pct = Math.min(99, Math.round(100 * t / state.rig.duration));
        $("progressText").textContent = `Exporting video… ${pct}%. Keep this tab open and visible.`;
      } else $("progressText").textContent = $("status").textContent;
    }
    new MutationObserver(updateProgress).observe($("status"), { attributes: true, childList: true });
    setInterval(() => { if (state.exporting || !$("progress").hidden) updateProgress(); }, 300);
    $("btnCancel").onclick = () => state.aborter?.abort();

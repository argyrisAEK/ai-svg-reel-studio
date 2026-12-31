// 2.5D σκηνικά. Κάθε σκηνικό: χρώματα δαπέδου, far() (τοίχος/ουρανός) και mid() (έπιπλα/δέντρα).
// Ο χρόνος έρχεται μόνο από το βίντεο, ώστε preview και export να ταυτίζονται.

    const box = (x, y, w, h, color, r = 14) => { ctx.fillStyle = color; ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill(); };
    const oval = (x, y, rx, ry, color, a = 0) => { ctx.fillStyle = color; ctx.beginPath(); ctx.ellipse(x, y, rx, ry, a, 0, Math.PI * 2); ctx.fill(); };

    // Παραλλαγή ώρας ανά διάθεση σκηνής (beat.bg)
    const TIMES = {
      day:    { tint: null, sky: ["#3f86bd", "#a9ccd9"], orb: "#f2d27a", orbY: 420, stars: false },
      energy: { tint: "rgba(255,120,50,0.16)", sky: ["#5b3a7a", "#f08a4b"], orb: "#ffb057", orbY: 640, stars: false },
      night:  { tint: "rgba(20,10,60,0.30)", sky: ["#0b1030", "#2a3563"], orb: "#e5e9f5", orbY: 420, stars: true },
      calm:   { tint: "rgba(40,160,140,0.12)", sky: ["#4a8f95", "#c7dfd0"], orb: "#f7e8b0", orbY: 480, stars: false }
    };

    function plant(t) {
      box(70, 850, 70, 75, "#7a4a3a");
      for (const [dx, dy, a] of [[-28, -45, -0.6], [0, -70, 0], [28, -45, 0.6]]) oval(105 + dx, 850 + dy, 22, 55, "#2f6b55", a + Math.sin(t * 1.3 + dx) * 0.04);
    }

    const SETS = {
      studio: {
        floor: ["#2a2f3d", "#0b0e15"], lines: true,
        far(t, time) {
          for (let x = -60; x < 780; x += 120) box(x, 330, 104, 570, "rgba(255,255,255,0.035)");
          box(40, 560, 170, 14, "rgba(0,0,0,0.45)", 6);
          box(62, 512, 26, 48, "#3f6f8f", 5); box(92, 524, 22, 36, "#a85b4a", 5); box(118, 505, 20, 55, "#8a7a45", 5);
          box(520, 390, 150, 190, "rgba(0,0,0,0.4)"); box(532, 402, 126, 166, t.sky[0], 8);
          if (t.stars) for (const [x, y] of [[552, 430], [630, 455], [570, 520]]) oval(x, y, 3, 3, "#fff");
          box(592, 402, 6, 166, "rgba(0,0,0,0.4)", 0);
        },
        mid(t, time) {
          plant(time);
          box(622, 660, 8, 265, "#1f2937", 3);
          oval(626, 648, 70, 60, `rgba(255,214,130,${(t.stars ? 0.16 : 0.07) + Math.sin(time * 2) * 0.012})`);
          box(590, 620, 72, 56, "#c9a96a", 18);
        }
      },
      office: {
        floor: ["#4a3b32", "#14100e"], lines: true,
        far(t, time) {
          box(150, 360, 420, 330, "#111827");
          const sky = ctx.createLinearGradient(0, 372, 0, 678);
          sky.addColorStop(0, t.sky[0]); sky.addColorStop(1, t.sky[1]);
          box(162, 372, 396, 306, sky, 8);
          for (const [x, h] of [[180, 130], [250, 200], [330, 100], [400, 170], [480, 120]]) {
            box(x, 678 - h, 58, h, "#213a50", 4);
            if (t.stars) for (let y = 690 - h; y < 660; y += 30) box(x + 10 + (y % 3) * 12, y, 8, 10, "#f2d27a", 1);
          }
          box(356, 372, 8, 306, "#111827", 0);
          box(20, 520, 100, 380, "#2b303d", 8);
          for (const y of [545, 635, 725]) { box(32, y + 52, 76, 8, "#171b24", 3); box(40, y, 18, 52, "#3f6f8f", 3); box(64, y + 8, 16, 44, "#a85b4a", 3); box(84, y + 4, 18, 48, "#8a7a45", 3); }
        },
        mid(t, time) {
          plant(time);
          box(540, 780, 200, 24, "#6b4f3a", 6); box(560, 804, 14, 125, "#4a3628", 3); box(700, 804, 14, 125, "#4a3628", 3);
          box(585, 700, 100, 66, "#111827", 8); box(593, 708, 84, 50, "#4b8aa8", 4); box(628, 766, 14, 14, "#111827", 2);
          for (let n = 0; n < 3; n++) box(601, 718 + n * 12, 30 + 22 * (0.5 + 0.5 * Math.sin(time * 1.7 + n * 2)), 5, "rgba(255,255,255,0.55)", 2);
        }
      },
      kitchen: {
        floor: ["#6b5a4a", "#1d1712"], lines: true,
        far(t, time) {
          for (let x = -40; x < 760; x += 62) for (let y = 620; y < 780; y += 42) box(x, y, 58, 38, "rgba(255,255,255,0.07)", 4); // πλακάκια
          for (const x of [20, 112]) { box(x, 350, 88, 170, "#35606b", 8); box(x + (x < 100 ? 70 : 8), 430, 9, 34, "#d8c690", 4); }
          box(515, 370, 170, 180, "#2b2018");
          const sky = ctx.createLinearGradient(0, 382, 0, 538);
          sky.addColorStop(0, t.sky[0]); sky.addColorStop(1, t.sky[1]);
          box(527, 382, 146, 156, sky, 8); box(596, 382, 8, 156, "#2b2018", 0);
        },
        mid(t, time) {
          box(-60, 780, 270, 150, "#31545e", 8); box(-60, 768, 282, 22, "#c9a96a", 6); // πάγκος αριστερά
          box(510, 780, 270, 150, "#31545e", 8); box(498, 768, 282, 22, "#c9a96a", 6); // πάγκος δεξιά
          box(70, 718, 78, 50, "#a85b4a", 10); box(62, 710, 94, 12, "#7d4035", 5); // κατσαρόλα
          for (let n = 0; n < 3; n++) { const u = (time * 0.45 + n / 3) % 1; oval(108 + Math.sin(u * 7) * 10, 700 - u * 90, 10 + u * 14, 10 + u * 14, `rgba(255,255,255,${0.22 * (1 - u)})`); }
          oval(625, 752, 58, 18, "#8a7a45");
          oval(602, 736, 20, 20, "#c4523f"); oval(636, 732, 21, 21, "#d98c3f"); oval(662, 740, 17, 17, "#5f8f4a");
        }
      },
      bedroom: {
        floor: ["#41334a", "#130f19"], lines: true,
        far(t, time) {
          box(60, 370, 170, 220, "#1a1426");
          const sky = ctx.createLinearGradient(0, 382, 0, 578);
          sky.addColorStop(0, t.sky[0]); sky.addColorStop(1, t.sky[1]);
          box(72, 382, 146, 196, sky, 8);
          oval(180, 425, 20, 20, t.orb);
          if (t.stars) for (const [x, y] of [[95, 415], [130, 470], [100, 530], [190, 505]]) oval(x, y, 3, 3, `rgba(255,255,255,${0.6 + 0.3 * Math.sin(time * 2 + x)})`);
          const sway = Math.sin(time * 0.8) * 4;
          box(44, 358, 42 + sway, 250, "#7a4a6a", 16); box(204 - sway, 358, 42 + sway, 250, "#7a4a6a", 16); // κουρτίνες
          box(540, 420, 110, 130, "#8a6a4a", 8); box(550, 430, 90, 110, "#3f6f8f", 4); // κάδρο
        },
        mid(t, time) {
          box(505, 690, 40, 235, "#4a3628", 10); box(520, 815, 260, 80, "#6d5a8c", 18); box(540, 780, 90, 50, "#e8e2d6", 18); // κρεβάτι
          box(525, 885, 14, 45, "#4a3628", 3);
          box(40, 830, 110, 100, "#4a3628", 8); box(52, 852, 86, 8, "#2b2018", 3); // κομοδίνο
          oval(95, 778, 66, 58, `rgba(255,214,130,${(t.stars ? 0.2 : 0.07) + Math.sin(time * 1.5) * 0.01})`);
          box(90, 778, 10, 52, "#1f2937", 3); box(64, 748, 62, 42, "#c9a96a", 16);
        }
      },
      outdoor: {
        floor: ["#35684a", "#0f2118"], lines: false,
        far(t, time) {
          const sky = ctx.createLinearGradient(0, 0, 0, 915);
          sky.addColorStop(0, t.sky[0]); sky.addColorStop(1, t.sky[1]);
          ctx.fillStyle = sky; ctx.fillRect(-100, -100, 920, 1020);
          if (t.stars) for (let n = 0; n < 30; n++) oval((n * 137) % 720, 320 + (n * 89) % 320, 2.5, 2.5, `rgba(255,255,255,${0.5 + 0.4 * Math.sin(time * 2 + n)})`);
          oval(590, t.orbY, 46, 46, t.orb);
          for (const [x0, y, v] of [[120, 430, 14], [470, 350, 9]]) {
            const x = ((x0 + time * v + 150) % 1020) - 150;
            oval(x, y, 70, 26, "rgba(255,255,255,0.3)"); oval(x + 30, y - 18, 40, 28, "rgba(255,255,255,0.3)");
          }
          oval(120, 930, 360, 190, "#2b5a56"); oval(600, 940, 380, 160, "#244c49");
        },
        mid(t, time) {
          for (const [x, y] of [[75, 720], [655, 770]]) {
            const sway = Math.sin(time * 1.1 + x) * 5;
            box(x - 11, y, 22, 930 - y, "#5b4033", 4);
            oval(x + sway, y - 40, 70, 90, "#2f6b4a"); oval(x - 35 + sway, y + 10, 48, 50, "#2a5f43"); oval(x + 35 + sway, y + 5, 50, 54, "#357552");
          }
        }
      }
    };

    function drawBackdrop(time, mood, zoom) {
      const i = beatIndex(), beat = state.beats[i];
      const t = TIMES[beat?.bg] || TIMES.day;
      const layer = (depth, pan = 0) => {
        const z = 1 + (zoom - 1) * depth;
        ctx.setTransform(z, 0, 0, z, 360 * (1 - z) + pan, 560 * (1 - z));
      };
      const paint = (x, y, w, h, color) => { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = color; ctx.fillRect(x, y, w, h); };
      const wall = ctx.createLinearGradient(0, 0, 0, 1280);
      wall.addColorStop(0, mood[0]); wall.addColorStop(1, mood[1]);
      paint(0, 0, 720, 1280, wall);
      if (beat?.set !== "plain") {
        const set = SETS[beat?.set] || SETS.studio;
        const side = (n) => (n < 0 ? 0 : n % 2 ? -18 : 18);
        const pan = Math.sin(time * 0.3) * 10 + (beat ? side(i - 1) + (side(i) - side(i - 1)) * beatBlend(beat) : 0);
        layer(0.35, pan); set.far(t, time);
        layer(0.65, pan * 0.5); set.mid(t, time);
        layer(1); // δάπεδο: χωρίς pan, ώστε τα πόδια να πατούν σταθερά
        const floor = ctx.createLinearGradient(0, 915, 0, 1280);
        floor.addColorStop(0, set.floor[0]); floor.addColorStop(1, set.floor[1]);
        ctx.fillStyle = floor; ctx.fillRect(-100, 915, 920, 480);
        if (set.lines) {
          ctx.strokeStyle = "rgba(255,255,255,0.06)"; ctx.lineWidth = 3; ctx.beginPath();
          for (let x = -600; x <= 1320; x += 160) { ctx.moveTo(360 + (x - 360) * 0.45, 915); ctx.lineTo(x, 1400); }
          ctx.stroke();
        }
        const s = sceneStride();
        if (s) {
          layer(1);
          const travel = s.t * s.freq * (s.run ? 0.9 : 0.5);
          for (let n = 0; n < 6; n++) {
            const u = (((n / 6 - travel) % 1) + 1) % 1;
            ctx.fillStyle = `rgba(255,255,255,${0.16 * u * s.weight})`;
            ctx.fillRect(-100, 915 + 420 * u * u, 920, 2 + 8 * u);
          }
        }
        if (s?.run) { // γραμμές ταχύτητας στα άκρα, μακριά από τον παρουσιαστή
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          for (let n = 0; n < 10; n++) {
            const u = (s.t * 2.2 + n * 0.37) % 1, left = n % 2 === 0;
            ctx.fillStyle = `rgba(255,255,255,${0.3 * Math.sin(Math.PI * u) * s.weight})`;
            ctx.fillRect(left ? 14 + (n % 3) * 34 : 700 - (n % 3) * 34, 940 - u * 520 + (n % 4) * 40, 6, 70 + u * 60);
          }
        }
        if (t.tint) paint(0, 0, 720, 1280, t.tint);
      }
      const glow = ctx.createRadialGradient(360, 700, 40, 360, 700, 520);
      glow.addColorStop(0, "rgba(94,234,212,0.14)"); glow.addColorStop(1, "rgba(94,234,212,0)");
      paint(0, 0, 720, 1280, glow);
    }
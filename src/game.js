(function () {
  "use strict";

  const CFG = window.CONFIG;
  const STATES = CFG.STATES;
  const RIG = CFG.RIG;

  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  const ui = {
    hudLevel: document.getElementById("hud-level"),
    hudState: document.getElementById("hud-state"),
    hudDot: document.getElementById("hud-dot"),
    hudTime: document.getElementById("hud-time"),
    hudSurge: document.getElementById("hud-surge"),
    hudFlow: document.getElementById("hud-flow"),
    batARow: document.getElementById("battery-row-a"),
    batBRow: document.getElementById("battery-row-b"),
    batAVal: document.getElementById("bat-a-val"),
    batBVal: document.getElementById("bat-b-val"),
    batAFill: document.getElementById("bat-a-fill"),
    batBFill: document.getElementById("bat-b-fill"),
    hintStrip: document.getElementById("hint-strip"),
    levelSelect: document.getElementById("level-select"),
    controlsLegend: document.getElementById("controls-legend"),
    btnLevels: document.getElementById("btn-levels"),
    btnOverlayLevels: document.getElementById("btn-overlay-levels"),
    levelsModal: document.getElementById("levels-modal"),
    levelsModalList: document.getElementById("levels-modal-list"),
    btnCloseLevels: document.getElementById("btn-close-levels"),
    btnHowTo: document.getElementById("btn-howto"),
    btnOverlayHowTo: document.getElementById("btn-overlay-howto"),
    howtoModal: document.getElementById("howto-modal"),
    btnCloseHowTo: document.getElementById("btn-close-howto"),
    btnMute: document.getElementById("btn-mute"),
    btnRestart: document.getElementById("btn-restart"),
    overlay: document.getElementById("overlay"),
    overlayTag: document.getElementById("overlay-tag"),
    overlayTitle: document.getElementById("overlay-title"),
    overlaySub: document.getElementById("overlay-sub"),
    overlayHint: document.getElementById("overlay-hint"),
    btnPlay: document.getElementById("btn-play"),
  };

  // Exposed global state so later phases can safely add levels and interrupts
  const gameState = {
    state: STATES.MENU,
    level: 1,
    elapsed: 0,
    totalTime: 0,
    depth: CFG.BASE_DEPTH_METERS,
    depthPressure: 0,
    venting: false,
    dcFlow: CFG.FLOW.start,
    batteries: {
      a: CFG.BATTERY.start,
      b: CFG.BATTERY.start,
      displayA: CFG.BATTERY.start,
      displayB: CFG.BATTERY.start,
      overheating: false,
      idleTimer: 0,
    },
    muted: false,
    paused: false,
    amberFlash: 0,
    pulseOffset: 0,
    dash: {
      active: false,
      timer: 0,
      cooldown: 0,
      intensity: 0,
      invulnTimer: 0,
      lowPowerFlash: 0,
      afterimages: [],
    },
    arcFlash: {
      timer: 0,
      lockedNode: -1,
      lockTimer: 0,
      lockDuration: 2.0,
      stunTimer: 0,
      shakeTimer: 0,
    },
    ventSurge: {
      timer: 0,
      warningTimer: 0,
      warnDuration: 1.2,
      waveActive: false,
      waveY: CFG.HEIGHT,
    },
    pistons: {
      extension: 0,
      maxExtension: 495,
      active: false,
    },
    loseReason: "FLOW LOST",
    finalSurge: false,
    reversal: {
      timer: 0,
      warningTimer: 0,
      warnDuration: 1.0,
      dir: 1,
    },
    interrupts: [],
    levels: CFG.LEVELS.slice(),
    currentLevelConfig: CFG.LEVELS[0],
    hintTimer: 0,
    rig: {
      x: RIG.x,
      y: RIG.y,
      angle: 0,
      spinSpeed: RIG.spinSpeed,
      // brushPolarity: 0 -> left is cyan (+), right is amber (-)
      // brushPolarity: 1 -> left is amber (-), right is cyan (+)
      brushPolarity: 0,
      aligned: true,
      flipFlash: 0,
      flipDir: 1,
    },
    entities: {
      vents: CFG.VENTS.map((v, i) => ({
        id: i,
        x: v.x,
        y: v.y,
        width: v.width,
        height: v.height,
        intensity: v.intensity,
        pulseOffset: i * 1.7,
      })),
    },
    setState,
    restart,
    flipPolarity,
    triggerDash,
    triggerWin: () => setState(STATES.WIN),
    triggerLose: () => setState(STATES.LOSE),
    registerInterrupt(interrupt) {
      if (interrupt && typeof interrupt === "object") {
        this.interrupts.push(interrupt);
      }
    },
  };

  window.gameState = gameState;

  // Ambient particles, flip spark arcs, burst particles & floating popups
  const ventParticles = [];
  const marineSnow = [];
  const sparkArcs = [];
  const burstParticles = [];
  const floatingPopups = [];
  const capacitorOrbs = [];
  const sparkRings = [];
  let orbSpawnTimer = 4.5;
  let audioCtx = null;
  let humOsc = null;
  let humGain = null;
  let alarmCooldown = 0;

  function ensureAudio() {
    try {
      if (!audioCtx) {
        audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      }
      if (audioCtx.state === "suspended") {
        audioCtx.resume().catch(() => {});
      }
      if (!humOsc && audioCtx) {
        humOsc = audioCtx.createOscillator();
        humGain = audioCtx.createGain();
        humOsc.type = "sine";
        humOsc.frequency.setValueAtTime(62, audioCtx.currentTime);
        humGain.gain.setValueAtTime(0, audioCtx.currentTime);
        humOsc.connect(humGain);
        humGain.connect(audioCtx.destination);
        humOsc.start();
      }
    } catch (_) {
      // Ignore audio errors when autoplay is blocked
    }
  }

  function playTone(freq, duration, type = "sine", volume = 0.06) {
    if (gameState.muted) return;
    ensureAudio();
    if (!audioCtx) return;
    try {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
      gain.gain.setValueAtTime(volume, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + duration);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + duration);
    } catch (_) {
      // Ignore audio errors
    }
  }

  function playDashWhoosh() {
    if (gameState.muted) return;
    ensureAudio();
    if (!audioCtx) return;
    try {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(220, audioCtx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(640, audioCtx.currentTime + 0.14);
      osc.frequency.exponentialRampToValueAtTime(140, audioCtx.currentTime + 0.32);
      gain.gain.setValueAtTime(0.001, audioCtx.currentTime);
      gain.gain.linearRampToValueAtTime(0.08, audioCtx.currentTime + 0.08);
      gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + 0.34);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + 0.35);
    } catch (_) {
      // Ignore audio errors
    }
  }

  function spawnBurst(x, y, color, count = 14) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 75 + Math.random() * 190;
      burstParticles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        r: 1.5 + Math.random() * 2.5,
        color,
        life: 1,
        decay: 2.2 + Math.random() * 1.4,
      });
    }
  }

  function spawnCapacitorOrb() {
    const fromLeft = Math.random() < 0.5;
    capacitorOrbs.push({
      x: fromLeft ? -24 : CFG.WIDTH + 24,
      y: 165 + Math.random() * 340,
      vx: (fromLeft ? 1 : -1) * (58 + Math.random() * 38),
      r: 14,
      phase: Math.random() * Math.PI * 2,
      life: 1,
    });
  }

  function collectOrb(orb) {
    const bats = gameState.batteries;
    // Restore +25 to whichever battery cell is lower
    if (bats.a <= bats.b) {
      bats.a = clampBattery(bats.a + 25);
      spawnPopup(orb.x, orb.y - 16, "+25 BAT A", CFG.COLORS.posCyan);
    } else {
      bats.b = clampBattery(bats.b + 25);
      spawnPopup(orb.x, orb.y - 16, "+25 BAT B", CFG.COLORS.copperHot);
    }
    gameState.dcFlow = Math.min(100, gameState.dcFlow + 8);
    spawnBurst(orb.x, orb.y, CFG.COLORS.posCyan, 16);
    sparkRings.push({ x: orb.x, y: orb.y, r: orb.r, maxR: 62, life: 1 });
    playTone(840, 0.16, "sine", 0.065);
  }

  function spawnPopup(x, y, text, color) {
    floatingPopups.push({
      x,
      y,
      text,
      color,
      vy: -42,
      life: 1,
      decay: 1.25,
    });
  }

  function initParticles() {
    ventParticles.length = 0;
    for (let i = 0; i < CFG.PARTICLE_COUNT; i++) {
      const vent = gameState.entities.vents[i % gameState.entities.vents.length];
      ventParticles.push(spawnVentParticle(vent, true));
    }

    marineSnow.length = 0;
    for (let i = 0; i < CFG.MARINE_SNOW_COUNT; i++) {
      marineSnow.push({
        x: Math.random() * CFG.WIDTH,
        y: Math.random() * CFG.HEIGHT,
        r: 1 + Math.random() * 2,
        vy: 10 + Math.random() * 20,
        vx: (Math.random() - 0.5) * 8,
        alpha: 0.12 + Math.random() * 0.25,
      });
    }
  }

  function spawnVentParticle(vent, randomY) {
    return {
      ventId: vent.id,
      x: vent.x + (Math.random() - 0.5) * vent.width * 0.45,
      y: randomY ? Math.random() * CFG.HEIGHT : vent.y - vent.height * 0.62,
      r: 2 + Math.random() * 4.5,
      vy: 42 + Math.random() * 76 * vent.intensity,
      drift: (Math.random() - 0.5) * 20,
      life: randomY ? Math.random() : 1,
      decay: 0.16 + Math.random() * 0.2,
    };
  }

  function spawnSparkArc(dir) {
    const side = dir < 0 ? -1 : 1;
    const isCyan = (side === -1 && gameState.rig.brushPolarity === 0) ||
                   (side === 1 && gameState.rig.brushPolarity === 1);
    const color = isCyan ? CFG.COLORS.posCyan : CFG.COLORS.negAmber;

    // Create two soft arcs fanning from the left and right copper brushes
    [-1, 1].forEach((s) => {
      const brushX = RIG.x + s * (RIG.brushOffset - 16);
      const startAngle = s < 0 ? Math.PI : 0;
      sparkArcs.push({
        x: brushX,
        y: RIG.y,
        side: s,
        startAngle,
        color: s === side ? color : (color === CFG.COLORS.posCyan ? CFG.COLORS.negAmber : CFG.COLORS.posCyan),
        life: 1,
        decay: 3.4,
        points: buildArcPoints(s),
      });
    });
  }

  function buildArcPoints(side) {
    const pts = [];
    const steps = 6;
    const radius = RIG.rotorRadius + 2;
    const baseAngle = side < 0 ? Math.PI : 0;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const a = baseAngle + (t - 0.5) * 0.92;
      const jitter = i === 0 || i === steps ? 0 : (Math.random() - 0.5) * 14;
      pts.push({
        x: RIG.x + Math.cos(a) * (radius + jitter),
        y: RIG.y + Math.sin(a) * (radius + jitter),
      });
    }
    return pts;
  }

  function clampBattery(val) {
    return Math.max(0, Math.min(100, val));
  }

  function triggerDash() {
    if (gameState.state !== STATES.PLAY || gameState.paused) return;
    if (gameState.dash.cooldown > 0 || gameState.dash.active) return;

    const bats = gameState.batteries;
    // Block dash activation when both batteries are empty
    if (bats.a <= 0 && bats.b <= 0) {
      gameState.dash.lowPowerFlash = 1.1;
      playTone(170, 0.14, "square", 0.05);
      return;
    }

    // Drain Battery A first, then Battery B
    let remaining = CFG.DASH.batteryCost;
    if (bats.a > 0) {
      const taken = Math.min(bats.a, remaining);
      bats.a = clampBattery(bats.a - taken);
      remaining -= taken;
    }
    if (remaining > 0 && bats.b > 0) {
      bats.b = clampBattery(bats.b - remaining);
    }

    // Record afterimage trail snapshots before snapping brush contacts
    for (let i = 0; i < 3; i++) {
      gameState.dash.afterimages.push({
        polarity: gameState.rig.brushPolarity,
        angle: gameState.rig.angle - i * 0.18,
        life: 1 - i * 0.18,
      });
    }

    // Snap brush contacts across nodes
    gameState.rig.brushPolarity = gameState.rig.brushPolarity === 0 ? 1 : 0;
    gameState.rig.flipFlash = 1;

    gameState.dash.active = true;
    gameState.dash.timer = CFG.DASH.duration;
    gameState.dash.cooldown = CFG.DASH.cooldown;
    gameState.dash.invulnTimer = CFG.DASH.duration;
    gameState.dash.intensity = 1;
    bats.idleTimer = 0;

    gameState.dcFlow = Math.min(100, gameState.dcFlow + CFG.DASH.flowBoost);
    spawnSparkArc(-1);
    spawnSparkArc(1);
    spawnBurst(RIG.x - RIG.brushOffset, RIG.y, CFG.COLORS.posCyan, 16);
    spawnBurst(RIG.x + RIG.brushOffset, RIG.y, CFG.COLORS.copperHot, 16);
    spawnPopup(RIG.x, RIG.y - RIG.outerRadius - 12, `+${CFG.DASH.flowBoost} DC`, CFG.COLORS.posCyan);
    spawnPopup(RIG.x, RIG.y - RIG.outerRadius + 12, `-${CFG.DASH.batteryCost} BAT`, CFG.COLORS.negAmber);
    playDashWhoosh();
  }

  function flipPolarity(dir = 1) {
    if (gameState.arcFlash.stunTimer > 0) return;

    const lvlCfg = gameState.currentLevelConfig || CFG.LEVELS[0];
    gameState.rig.brushPolarity = gameState.rig.brushPolarity === 0 ? 1 : 0;
    gameState.rig.flipFlash = 1;
    gameState.rig.flipDir = dir >= 0 ? 1 : -1;
    gameState.batteries.idleTimer = 0;

    // Slight draw on the active battery side for tactile dual-battery interplay
    if (gameState.rig.brushPolarity === 0) {
      gameState.batteries.a = clampBattery(gameState.batteries.a - CFG.BATTERY.flipCost);
    } else {
      gameState.batteries.b = clampBattery(gameState.batteries.b - CFG.BATTERY.flipCost);
    }

    // Check if flipping onto a locked amber overload node
    if (lvlCfg.arcFlashInterval && gameState.arcFlash.lockedNode >= 0) {
      const hitNode = gameState.rig.brushPolarity % lvlCfg.nodes;
      if (hitNode === gameState.arcFlash.lockedNode) {
        gameState.dcFlow = Math.max(0, gameState.dcFlow - lvlCfg.arcFlashFlowPenalty);
        gameState.arcFlash.stunTimer = lvlCfg.arcFlashStunDuration;
        gameState.arcFlash.shakeTimer = 0.28;
        gameState.amberFlash = 0.65;
        playTone(150, 0.22, "sawtooth", 0.08);
      }
    }

    spawnSparkArc(gameState.rig.flipDir);
    const burstColor = gameState.rig.brushPolarity === 0 ? CFG.COLORS.posCyan : CFG.COLORS.negAmber;
    const burstX = RIG.x + gameState.rig.flipDir * RIG.brushOffset;
    spawnBurst(burstX, RIG.y, burstColor, 12);
    spawnPopup(burstX, RIG.y - 34, `-${CFG.BATTERY.flipCost} BAT`, CFG.COLORS.negAmber);
    playTone(dir >= 0 ? 520 : 440, 0.06, "triangle", 0.05);
  }

  function toggleMute() {
    gameState.muted = !gameState.muted;
    ui.btnMute.textContent = gameState.muted ? "🔇" : "🔊";
    ui.btnMute.classList.toggle("muted", gameState.muted);
  }

  const STORAGE_KEY = "nautilus_commutator_progress_v1";

  function loadProgress() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          return {
            unlocked: Math.max(1, Number(parsed.unlocked) || 1),
            bestTimes: parsed.bestTimes || {},
            stars: parsed.stars || {},
          };
        }
      }
    } catch (_) {
      // Ignore storage errors
    }
    return { unlocked: 1, bestTimes: {}, stars: {} };
  }

  function saveProgress(prog) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(prog));
    } catch (_) {
      // Ignore storage errors
    }
  }

  const progress = loadProgress();
  gameState.progress = progress;

  function renderLevelSelect() {
    if (!ui.levelSelect) return;
    ui.levelSelect.innerHTML = "";
    CFG.LEVELS.forEach((lvl) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "lvl-btn" + (gameState.level === lvl.id ? " active" : "");
      const s = progress.stars[lvl.id] || 0;
      const starText = "★".repeat(s) + "☆".repeat(3 - s);
      const best = progress.bestTimes[lvl.id];
      btn.title = best ? `Level ${lvl.id}: Best ${best.toFixed(1)}s` : `Level ${lvl.id}: ${lvl.name}`;
      btn.innerHTML = `<span>${lvl.id}</span><span class="lvl-stars">${starText}</span>`;
      btn.addEventListener("click", () => {
        gameState.level = lvl.id;
        restart();
      });
      ui.levelSelect.appendChild(btn);
    });
  }

  function computeStars() {
    const avgBat = (gameState.batteries.a + gameState.batteries.b) * 0.5;
    const score = avgBat * 0.5 + gameState.dcFlow * 0.5;
    if (score >= 72) return 3;
    if (score >= 45) return 2;
    return 1;
  }

  function setState(nextState) {
    if (!STATES[nextState]) return;
    // Prevent double-triggering WIN/LOSE in the same frame
    if (
      (gameState.state === STATES.WIN || gameState.state === STATES.LOSE) &&
      (nextState === STATES.WIN || nextState === STATES.LOSE)
    ) {
      return;
    }
    gameState.state = nextState;

    if (nextState === STATES.PLAY) {
      const lvlCfg = getLevelConfig(gameState.level);
      gameState.currentLevelConfig = lvlCfg;
      gameState.elapsed = 0;
      gameState.dcFlow = lvlCfg.flowStart;
      gameState.rig.spinSpeed = lvlCfg.spinSpeed;
      gameState.hintTimer = lvlCfg.hintDuration;
      gameState.amberFlash = 0;
      ui.hintStrip.textContent = lvlCfg.hintText;
      ui.hintStrip.classList.add("visible");
      ui.overlay.classList.remove("visible");
    } else {
      ui.hintStrip.classList.remove("visible");
      ui.overlay.classList.add("visible");
      if (nextState === STATES.MENU) {
        ui.overlayTag.textContent = "G1099";
        ui.overlayTitle.textContent = "NAUTILUS COMMUTATOR";
        ui.overlaySub.textContent = "Abyssal Trench Sector";
        ui.levelSelect.classList.remove("hidden");
        if (ui.controlsLegend) ui.controlsLegend.classList.remove("hidden");
        renderLevelSelect();
        ui.btnPlay.textContent = "PLAY";
        ui.overlayHint.textContent = "A / D or Click to flip · R to restart";
      } else if (nextState === STATES.WIN) {
        if (ui.controlsLegend) ui.controlsLegend.classList.add("hidden");
        const earned = computeStars();
        const prevStars = progress.stars[gameState.level] || 0;
        const prevBest = progress.bestTimes[gameState.level];
        progress.stars[gameState.level] = Math.max(prevStars, earned);
        if (!prevBest || gameState.elapsed < prevBest) {
          progress.bestTimes[gameState.level] = gameState.elapsed;
        }
        if (gameState.level < CFG.LEVELS.length) {
          progress.unlocked = Math.max(progress.unlocked, gameState.level + 1);
        }
        saveProgress(progress);

        ui.overlayTag.textContent = `SECTOR CLEAR · ${"★".repeat(earned)}${"☆".repeat(3 - earned)}`;
        ui.overlayTitle.textContent = "DC FLOW LOCKED";
        ui.overlaySub.textContent = `Time ${gameState.elapsed.toFixed(1)}s · Best ${progress.bestTimes[gameState.level].toFixed(1)}s`;
        ui.levelSelect.classList.remove("hidden");
        renderLevelSelect();
        ui.btnPlay.textContent = gameState.level < CFG.LEVELS.length ? "NEXT LEVEL" : "PLAY AGAIN";
        ui.overlayHint.textContent = "Press R for instant restart";
      } else if (nextState === STATES.LOSE) {
        if (ui.controlsLegend) ui.controlsLegend.classList.add("hidden");
        ui.overlayTag.textContent = gameState.loseReason || "FLOW LOST";
        ui.overlayTitle.textContent = "COMMUTATOR LOST";
        ui.overlaySub.textContent = `Flow ${Math.round(gameState.dcFlow)}% · Depth ${Math.round(gameState.depthPressure)}%`;
        ui.levelSelect.classList.add("hidden");
        ui.btnPlay.textContent = "RETRY LEVEL";
        ui.overlayHint.textContent = "Press R for instant restart";
      }
    }

    syncHUD();
  }

  function getLevelConfig(levelNum) {
    return CFG.LEVELS.find((l) => l.id === levelNum) || CFG.LEVELS[0];
  }

  function restart() {
    const lvlCfg = getLevelConfig(gameState.level);
    gameState.currentLevelConfig = lvlCfg;
    gameState.elapsed = 0;
    gameState.depthPressure = 0;
    gameState.venting = false;
    gameState.dcFlow = lvlCfg.flowStart;
    gameState.batteries.a = CFG.BATTERY.start;
    gameState.batteries.b = CFG.BATTERY.start;
    gameState.batteries.displayA = CFG.BATTERY.start;
    gameState.batteries.displayB = CFG.BATTERY.start;
    gameState.batteries.overheating = false;
    gameState.batteries.idleTimer = 0;
    gameState.amberFlash = 0;
    gameState.dash.active = false;
    gameState.dash.timer = 0;
    gameState.dash.cooldown = 0;
    gameState.dash.intensity = 0;
    gameState.dash.invulnTimer = 0;
    gameState.dash.lowPowerFlash = 0;
    gameState.dash.afterimages.length = 0;
    gameState.arcFlash.timer = lvlCfg.arcFlashInterval || 0;
    gameState.arcFlash.lockedNode = -1;
    gameState.arcFlash.lockTimer = 0;
    gameState.arcFlash.lockDuration = lvlCfg.arcFlashDuration || 2.0;
    gameState.arcFlash.stunTimer = 0;
    gameState.arcFlash.shakeTimer = 0;
    gameState.ventSurge.timer = lvlCfg.ventSurgeInterval || 0;
    gameState.ventSurge.warningTimer = 0;
    gameState.ventSurge.warnDuration = lvlCfg.ventSurgeWarnDuration || 1.2;
    gameState.ventSurge.waveActive = false;
    gameState.ventSurge.waveY = CFG.HEIGHT;
    gameState.pistons.extension = 0;
    gameState.pistons.active = false;
    gameState.loseReason = "FLOW LOST";
    gameState.finalSurge = false;
    alarmCooldown = 0;
    gameState.reversal.timer = lvlCfg.reversalInterval || 0;
    gameState.reversal.warningTimer = 0;
    gameState.reversal.warnDuration = lvlCfg.reversalWarnDuration || 1.0;
    gameState.reversal.dir = 1;
    gameState.rig.angle = 0;
    gameState.rig.spinSpeed = lvlCfg.spinSpeed;
    gameState.rig.brushPolarity = 0;
    gameState.rig.flipFlash = 0;
    sparkArcs.length = 0;
    burstParticles.length = 0;
    floatingPopups.length = 0;
    capacitorOrbs.length = 0;
    sparkRings.length = 0;
    orbSpawnTimer = 4.5;
    setState(STATES.PLAY);
  }

  function syncHUD() {
    const lvlCfg = gameState.currentLevelConfig || CFG.LEVELS[0];
    const remaining = Math.max(0, lvlCfg.duration - gameState.elapsed);
    ui.hudLevel.textContent = `${gameState.level}`;
    ui.hudState.textContent = gameState.state;
    ui.hudTime.textContent = `${remaining.toFixed(1).padStart(4, "0")}s`;
    if (ui.hudSurge) {
      ui.hudSurge.classList.toggle("hidden", !gameState.finalSurge);
    }
    ui.hudFlow.textContent = `${Math.round(gameState.dcFlow)}%`;
    ui.hudFlow.className = "hud-value " + (gameState.dcFlow >= 60 ? "cyan" : "copper");

    const batA = gameState.batteries.displayA;
    const batB = gameState.batteries.displayB;
    ui.batAVal.textContent = `${Math.round(batA)}%`;
    ui.batBVal.textContent = `${Math.round(batB)}%`;
    ui.batAFill.style.width = `${batA.toFixed(1)}%`;
    ui.batBFill.style.width = `${batB.toFixed(1)}%`;
    ui.batARow.classList.toggle("low", batA < CFG.BATTERY.lowThreshold);
    ui.batBRow.classList.toggle("low", batB < CFG.BATTERY.lowThreshold);

    ui.hudDot.className = "status-dot";
    if (gameState.state === STATES.PLAY) ui.hudDot.classList.add("play");
    else if (gameState.state === STATES.WIN) ui.hudDot.classList.add("win");
    else if (gameState.state === STATES.LOSE) ui.hudDot.classList.add("lose");
  }

  function openHowTo() {
    if (!ui.howtoModal) return;
    gameState.paused = true;
    ui.howtoModal.classList.add("visible");
  }

  function closeHowTo() {
    if (!ui.howtoModal) return;
    ui.howtoModal.classList.remove("visible");
    gameState.paused = false;
  }

  function openLevels() {
    if (!ui.levelsModal || !ui.levelsModalList) return;
    closeHowTo();
    gameState.paused = true;
    ui.levelsModalList.innerHTML = "";
    CFG.LEVELS.forEach((lvl) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "lvl-card-btn" + (gameState.level === lvl.id ? " active" : "");
      const s = progress.stars[lvl.id] || 0;
      const starText = "★".repeat(s) + "☆".repeat(3 - s);
      const best = progress.bestTimes[lvl.id];
      btn.innerHTML = `
        <div class="lvl-card-info">
          <div class="lvl-card-title">Level ${lvl.id} — ${lvl.name}</div>
          <div class="lvl-card-meta">${lvl.nodes} Nodes · ${lvl.duration}s</div>
        </div>
        <div class="lvl-card-right">
          <span class="lvl-stars">${starText}</span>
          <span class="lvl-card-meta">${best ? `Best ${best.toFixed(1)}s` : "Not cleared"}</span>
        </div>
      `;
      btn.addEventListener("click", () => {
        closeLevels();
        gameState.level = lvl.id;
        restart();
      });
      ui.levelsModalList.appendChild(btn);
    });
    ui.levelsModal.classList.add("visible");
  }

  function closeLevels() {
    if (!ui.levelsModal) return;
    ui.levelsModal.classList.remove("visible");
    gameState.paused = false;
  }

  // Input listeners
  if (ui.btnLevels) ui.btnLevels.addEventListener("click", openLevels);
  if (ui.btnOverlayLevels) ui.btnOverlayLevels.addEventListener("click", openLevels);
  if (ui.btnCloseLevels) ui.btnCloseLevels.addEventListener("click", closeLevels);
  if (ui.btnHowTo) ui.btnHowTo.addEventListener("click", openHowTo);
  if (ui.btnOverlayHowTo) ui.btnOverlayHowTo.addEventListener("click", openHowTo);
  if (ui.btnCloseHowTo) ui.btnCloseHowTo.addEventListener("click", closeHowTo);
  ui.btnPlay.addEventListener("click", () => {
    closeHowTo();
    if (gameState.state === STATES.WIN && gameState.level < CFG.LEVELS.length) {
      gameState.level += 1;
    }
    restart();
  });
  ui.btnRestart.addEventListener("click", () => restart());
  ui.btnMute.addEventListener("click", () => toggleMute());

  canvas.addEventListener("contextmenu", (e) => {
    e.preventDefault();
  });

  canvas.addEventListener("pointerdown", (e) => {
    if (gameState.state !== STATES.PLAY) return;
    if (e.button === 2) {
      triggerDash();
      return;
    }
    const rect = canvas.getBoundingClientRect();
    const clickX = ((e.clientX - rect.left) / rect.width) * CFG.WIDTH;
    const clickY = ((e.clientY - rect.top) / rect.height) * CFG.HEIGHT;

    // Collect drifting capacitor orb if clicked
    for (let i = capacitorOrbs.length - 1; i >= 0; i--) {
      const orb = capacitorOrbs[i];
      const dx = clickX - orb.x;
      const dy = clickY - orb.y;
      if (dx * dx + dy * dy <= (orb.r + 16) * (orb.r + 16)) {
        collectOrb(orb);
        capacitorOrbs.splice(i, 1);
        return;
      }
    }

    flipPolarity(clickX < RIG.x ? -1 : 1);
  });

  window.addEventListener("keydown", (e) => {
    if (e.code === "KeyS" || e.code === "ArrowDown") {
      gameState.venting = true;
    }
    if (e.repeat) return;
    if (e.code === "KeyR") {
      restart();
    } else if (e.code === "KeyA" || e.code === "KeyQ" || e.code === "ArrowLeft") {
      if (gameState.state === STATES.PLAY) flipPolarity(-1);
    } else if (e.code === "KeyD" || e.code === "KeyE" || e.code === "ArrowRight") {
      if (gameState.state === STATES.PLAY) flipPolarity(1);
    } else if (e.code === "Space") {
      e.preventDefault();
      if (gameState.state === STATES.PLAY) triggerDash();
      else restart();
    } else if (e.code === "Enter" && gameState.state !== STATES.PLAY) {
      e.preventDefault();
      restart();
    }
  });

  window.addEventListener("keyup", (e) => {
    if (e.code === "KeyS" || e.code === "ArrowDown") {
      gameState.venting = false;
    }
  });

  // Update simulation
  function update(dt) {
    gameState.totalTime += dt;

      if (gameState.dash.cooldown > 0) {
      gameState.dash.cooldown = Math.max(0, gameState.dash.cooldown - dt);
    }
    if (gameState.dash.invulnTimer > 0) {
      gameState.dash.invulnTimer = Math.max(0, gameState.dash.invulnTimer - dt);
    }
    if (gameState.dash.lowPowerFlash > 0) {
      gameState.dash.lowPowerFlash = Math.max(0, gameState.dash.lowPowerFlash - dt * 1.8);
    }
    for (let i = gameState.dash.afterimages.length - 1; i >= 0; i--) {
      gameState.dash.afterimages[i].life -= dt * 3.0;
      if (gameState.dash.afterimages[i].life <= 0) {
        gameState.dash.afterimages.splice(i, 1);
      }
    }
    if (gameState.dash.active) {
      gameState.dash.timer -= dt;
      if (gameState.dash.timer <= 0) {
        gameState.dash.active = false;
        gameState.dash.timer = 0;
      }
    }
    const targetIntensity = gameState.dash.active ? 1 : 0;
    gameState.dash.intensity += (targetIntensity - gameState.dash.intensity) * Math.min(1, dt * 12);

    const lvlForSpin = gameState.currentLevelConfig || CFG.LEVELS[0];
    const remainingForSurge = Math.max(0, lvlForSpin.duration - gameState.elapsed);
    gameState.finalSurge =
      gameState.state === STATES.PLAY &&
      gameState.level >= 3 &&
      remainingForSurge <= 20;

    const oscFactor = lvlForSpin.oscillateSpeed
      ? 1 + 0.32 * Math.sin(gameState.totalTime * 1.4)
      : 1;
    const surgeBoost = gameState.finalSurge ? 1.2 : 1.0;
    const spinMult = (gameState.state === STATES.PLAY ? 1.0 : 0.45) *
      oscFactor *
      surgeBoost *
      (1 + gameState.dash.intensity * (CFG.DASH.spinMultiplier - 1));
    gameState.rig.angle = (gameState.rig.angle + gameState.rig.spinSpeed * spinMult * gameState.reversal.dir * dt) % (Math.PI * 2);
    if (gameState.rig.flipFlash > 0) {
      gameState.rig.flipFlash = Math.max(0, gameState.rig.flipFlash - dt * 3.8);
    }

    // Polarity alignment check:
    // Rotor half with cos(angle) >= 0 is cyan (+) on the right side by default;
    // align right-side brush with whichever rotor pole faces right.
    const rightFacingCos = Math.cos(gameState.rig.angle);
    const rotorRightIsPos = rightFacingCos >= 0;
    const brushRightIsPos = gameState.rig.brushPolarity === 1;
    gameState.rig.aligned = rotorRightIsPos === brushRightIsPos;

    if (gameState.amberFlash > 0) {
      gameState.amberFlash = Math.max(0, gameState.amberFlash - dt * 1.9);
    }

    if (gameState.state === STATES.PLAY && !gameState.paused) {
      const lvlCfg = gameState.currentLevelConfig || CFG.LEVELS[0];
      gameState.elapsed += dt;

      if (gameState.hintTimer > 0) {
        gameState.hintTimer = Math.max(0, gameState.hintTimer - dt);
        if (gameState.hintTimer <= 0) {
          ui.hintStrip.classList.remove("visible");
        }
      }

      const isInvuln = gameState.dash.invulnTimer > 0;
      const rate = gameState.rig.aligned ? lvlCfg.flowGainRate : (isInvuln ? 0 : -lvlCfg.flowDrainRate);
      gameState.dcFlow = Math.max(0, Math.min(100, gameState.dcFlow + rate * dt));

      // Passive trickle recharge when idle and not overheating
      const bats = gameState.batteries;
      bats.idleTimer += dt;
      if (bats.idleTimer >= CFG.BATTERY.idleDelay && !bats.overheating) {
        bats.a = clampBattery(bats.a + CFG.BATTERY.trickleRate * dt);
        bats.b = clampBattery(bats.b + CFG.BATTERY.trickleRate * dt);
      }

      if (gameState.rig.aligned || gameState.dash.active) {
        const speedBoost = gameState.dash.active ? 3.2 : 1.0;
        gameState.pulseOffset = (gameState.pulseOffset + dt * speedBoost * (1.1 + gameState.dcFlow * 0.012)) % 1;
      }

      // Arc Flash Interrupt (Level 3+)
      if (lvlCfg.arcFlashInterval > 0) {
        const af = gameState.arcFlash;
        if (af.stunTimer > 0) af.stunTimer = Math.max(0, af.stunTimer - dt);
        if (af.shakeTimer > 0) af.shakeTimer = Math.max(0, af.shakeTimer - dt);

        if (af.lockedNode >= 0) {
          af.lockTimer -= dt;
          if (af.lockTimer <= 0) {
            af.lockedNode = -1;
            af.lockTimer = 0;
            af.timer = lvlCfg.arcFlashInterval;
          }
        } else {
          af.timer -= dt;
          if (af.timer <= 0) {
            af.lockedNode = Math.floor(Math.random() * lvlCfg.nodes);
            af.lockDuration = lvlCfg.arcFlashDuration;
            af.lockTimer = lvlCfg.arcFlashDuration;
            playTone(210, 0.25, "square", 0.055);
          }
        }
      }

      // Vent Surge & Pressure Wave Interrupt (Level 4+)
      if (lvlCfg.ventSurgeInterval > 0) {
        const vs = gameState.ventSurge;
        if (vs.waveActive) {
          vs.waveY -= 560 * dt;
          if (vs.waveY < -80) {
            vs.waveActive = false;
          }
        }
        if (vs.warningTimer > 0) {
          vs.warningTimer -= dt;
          if (vs.warningTimer <= 0) {
            vs.warningTimer = 0;
            vs.waveActive = true;
            vs.waveY = CFG.HEIGHT + 20;
            vs.timer = lvlCfg.ventSurgeInterval;

            // Drain -10 Battery (A first, then B) and nudge depth line up
            let drain = lvlCfg.ventSurgeBatteryDrain || 10;
            const bats = gameState.batteries;
            if (bats.a > 0) {
              const taken = Math.min(bats.a, drain);
              bats.a = clampBattery(bats.a - taken);
              drain -= taken;
            }
            if (drain > 0 && bats.b > 0) {
              bats.b = clampBattery(bats.b - drain);
            }
            gameState.depthPressure = Math.min(
              100,
              gameState.depthPressure + (lvlCfg.ventSurgeDepthNudge || 10)
            );
            spawnPopup(RIG.x, RIG.y + RIG.outerRadius + 24, `-${lvlCfg.ventSurgeBatteryDrain || 10} BAT`, CFG.COLORS.negAmber);
            playTone(190, 0.34, "sawtooth", 0.06);
          }
        } else {
          vs.timer -= dt;
          if (vs.timer <= 0) {
            vs.warningTimer = vs.warnDuration;
            playTone(320, 0.16, "triangle", 0.045);
          }
        }
      }

      // Rotor direction reversal with 1.0s radial warning tick (Level 4+)
      if (lvlCfg.reversalInterval > 0) {
        const rev = gameState.reversal;
        if (rev.warningTimer > 0) {
          rev.warningTimer -= dt;
          if (rev.warningTimer <= 0) {
            rev.warningTimer = 0;
            rev.dir = -rev.dir;
            rev.timer = lvlCfg.reversalInterval;
            spawnBurst(RIG.x, RIG.y, CFG.COLORS.copperHot, 10);
            playTone(480, 0.12, "triangle", 0.05);
          }
        } else {
          rev.timer -= dt;
          if (rev.timer <= 0) {
            rev.warningTimer = rev.warnDuration;
            playTone(620, 0.07, "sine", 0.04);
          }
        }
      }

      // Crushing depth gradient & ballast vent (Level 2+)
      if (lvlCfg.depthGradient > 0) {
        gameState.depthPressure = Math.min(100, gameState.depthPressure + lvlCfg.depthRiseRate * dt);
        if (gameState.venting && gameState.dcFlow > 1) {
          gameState.dcFlow = Math.max(0, gameState.dcFlow - lvlCfg.ventFlowCost * dt);
          gameState.depthPressure = Math.max(0, gameState.depthPressure - lvlCfg.ventPushRate * dt);
        }
      }

      // Hydraulic trench pistons pressing inward during high-depth surges
      const pis = gameState.pistons;
      const shouldPress =
        lvlCfg.depthGradient > 0 &&
        (gameState.depthPressure >= 55 || gameState.ventSurge.waveActive);
      pis.active = shouldPress;
      if (shouldPress) {
        const pressureFactor = Math.max(0, (gameState.depthPressure - 55) / 45);
        const targetExt = 110 + pressureFactor * (pis.maxExtension - 110) +
          (gameState.ventSurge.waveActive ? 95 : 0);
        pis.extension += (Math.min(pis.maxExtension, targetExt) - pis.extension) * Math.min(1, dt * 2.2);
      } else {
        pis.extension = Math.max(0, pis.extension - 110 * dt);
      }

      // AABB collision check against the rig chassis
      const rigLeft = RIG.x - RIG.outerRadius;
      const rigRight = RIG.x + RIG.outerRadius;
      const pistonCrushed =
        lvlCfg.depthGradient > 0 &&
        gameState.dash.invulnTimer <= 0 &&
        (pis.extension >= rigLeft || CFG.WIDTH - pis.extension <= rigRight);

      if (gameState.dcFlow <= 0) {
        gameState.loseReason = "FLOW LOST";
        gameState.amberFlash = 1;
        spawnSparkArc(-1);
        spawnSparkArc(1);
        playTone(135, 0.42, "sawtooth", 0.08);
        setState(STATES.LOSE);
      } else if (pistonCrushed || (lvlCfg.depthGradient > 0 && gameState.depthPressure >= 100)) {
        gameState.loseReason = "CRUSHED";
        gameState.amberFlash = 1;
        spawnSparkArc(-1);
        spawnSparkArc(1);
        playTone(110, 0.48, "sawtooth", 0.09);
        setState(STATES.LOSE);
      } else if (
        lvlCfg.dashPenaltyEnabled &&
        gameState.batteries.a <= 0 &&
        gameState.batteries.b <= 0 &&
        gameState.dcFlow < 15
      ) {
        gameState.loseReason = "BATTERY DEPLETED";
        gameState.amberFlash = 1;
        playTone(130, 0.4, "square", 0.075);
        setState(STATES.LOSE);
      } else if (gameState.elapsed >= lvlCfg.duration) {
        playTone(660, 0.28, "sine", 0.07);
        setState(STATES.WIN);
      }
    }

    // Smoothly interpolate & clamp displayed battery values
    const lerp = Math.min(1, CFG.BATTERY.lerpSpeed * dt);
    gameState.batteries.a = clampBattery(gameState.batteries.a);
    gameState.batteries.b = clampBattery(gameState.batteries.b);
    gameState.batteries.displayA = clampBattery(
      gameState.batteries.displayA + (gameState.batteries.a - gameState.batteries.displayA) * lerp
    );
    gameState.batteries.displayB = clampBattery(
      gameState.batteries.displayB + (gameState.batteries.b - gameState.batteries.displayB) * lerp
    );

    for (let i = sparkArcs.length - 1; i >= 0; i--) {
      sparkArcs[i].life -= sparkArcs[i].decay * dt;
      if (sparkArcs[i].life <= 0) sparkArcs.splice(i, 1);
    }

    for (let i = burstParticles.length - 1; i >= 0; i--) {
      const bp = burstParticles[i];
      bp.x += bp.vx * dt;
      bp.y += bp.vy * dt;
      bp.vx *= 0.94;
      bp.vy *= 0.94;
      bp.life -= bp.decay * dt;
      if (bp.life <= 0) burstParticles.splice(i, 1);
    }

    for (let i = floatingPopups.length - 1; i >= 0; i--) {
      const fp = floatingPopups[i];
      fp.y += fp.vy * dt;
      fp.life -= fp.decay * dt;
      if (fp.life <= 0) floatingPopups.splice(i, 1);
    }

    // Collectible capacitor orbs
    if (gameState.state === STATES.PLAY && !gameState.paused) {
      orbSpawnTimer -= dt;
      if (orbSpawnTimer <= 0 && capacitorOrbs.length < 2) {
        spawnCapacitorOrb();
        orbSpawnTimer = 7.5 + Math.random() * 4;
      }
      for (let i = capacitorOrbs.length - 1; i >= 0; i--) {
        const orb = capacitorOrbs[i];
        orb.x += orb.vx * dt;
        orb.y += Math.sin(gameState.totalTime * 2.4 + orb.phase) * 22 * dt;

        // Gentle magnetic pull toward the rig when player dashes nearby
        if (gameState.dash.active) {
          const dx = RIG.x - orb.x;
          const dy = RIG.y - orb.y;
          const dist = Math.hypot(dx, dy) || 1;
          if (dist < 420) {
            const pull = 360 * dt;
            orb.x += (dx / dist) * pull;
            orb.y += (dy / dist) * pull;
          }
          if (dist < RIG.outerRadius + 24) {
            collectOrb(orb);
            capacitorOrbs.splice(i, 1);
            continue;
          }
        }

        if (orb.x < -50 || orb.x > CFG.WIDTH + 50) {
          capacitorOrbs.splice(i, 1);
        }
      }
    }

    for (let i = sparkRings.length - 1; i >= 0; i--) {
      const sr = sparkRings[i];
      sr.r += (sr.maxR - sr.r) * Math.min(1, dt * 8);
      sr.life -= dt * 2.6;
      if (sr.life <= 0) sparkRings.splice(i, 1);
    }

    // Electric hum & depth alarm audio update
    if (humGain && humOsc && audioCtx) {
      const targetVol = gameState.muted || gameState.state !== STATES.PLAY ? 0 : 0.018 + (gameState.dcFlow / 100) * 0.022;
      humGain.gain.setTargetAtTime(targetVol, audioCtx.currentTime, 0.1);
      humOsc.frequency.setTargetAtTime(58 + (gameState.dcFlow / 100) * 32, audioCtx.currentTime, 0.1);
    }
    if (alarmCooldown > 0) alarmCooldown -= dt;
    const activeLvl = gameState.currentLevelConfig || CFG.LEVELS[0];
    // Tense sonar-style tick only when DC Flow < 30 or depth > 80%
    if (
      gameState.state === STATES.PLAY &&
      (gameState.dcFlow < 30 || (activeLvl.depthGradient > 0 && gameState.depthPressure > 80)) &&
      alarmCooldown <= 0
    ) {
      playTone(880, 0.08, "sine", 0.04);
      alarmCooldown = gameState.finalSurge ? 0.65 : 1.1;
    }

    for (let i = 0; i < ventParticles.length; i++) {
      const p = ventParticles[i];
      p.y -= p.vy * dt;
      p.x += (p.drift + Math.sin(gameState.totalTime * 1.5 + i) * 9) * dt;
      p.life -= p.decay * dt;
      if (p.life <= 0 || p.y < -20) {
        ventParticles[i] = spawnVentParticle(gameState.entities.vents[p.ventId], false);
      }
    }

    for (const s of marineSnow) {
      s.y += s.vy * dt;
      s.x += (s.vx + Math.sin(gameState.totalTime * 0.45 + s.y * 0.01) * 6) * dt;
      if (s.y > CFG.HEIGHT + 6) {
        s.y = -6;
        s.x = Math.random() * CFG.WIDTH;
      }
      if (s.x < -10) s.x = CFG.WIDTH + 10;
      if (s.x > CFG.WIDTH + 10) s.x = -10;
    }

    // Hook for later phases' interrupts
    if (gameState.state === STATES.PLAY && gameState.interrupts.length > 0) {
      for (const interrupt of gameState.interrupts) {
        if (typeof interrupt.update === "function") interrupt.update(dt, gameState);
      }
    }

    syncHUD();
  }

  // Rendering
  function drawTrenchLayers() {
    // Abyssal gradient
    const bg = ctx.createLinearGradient(0, 0, 0, CFG.HEIGHT);
    bg.addColorStop(0, CFG.COLORS.abyssTop);
    bg.addColorStop(0.5, CFG.COLORS.abyssMid);
    bg.addColorStop(1, CFG.COLORS.abyssBottom);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, CFG.WIDTH, CFG.HEIGHT);

    // Soft caustic light shafts
    ctx.save();
    for (let i = 0; i < 3; i++) {
      const sway = Math.sin(gameState.totalTime * 0.28 + i * 1.8) * 38;
      const x = 250 + i * 390 + sway;
      const shaft = ctx.createLinearGradient(x, 0, x + 70, CFG.HEIGHT * 0.9);
      shaft.addColorStop(0, "rgba(44, 246, 232, 0.05)");
      shaft.addColorStop(1, "rgba(44, 246, 232, 0)");
      ctx.fillStyle = shaft;
      ctx.beginPath();
      ctx.moveTo(x - 70, 0);
      ctx.lineTo(x + 80, 0);
      ctx.lineTo(x + 210, CFG.HEIGHT);
      ctx.lineTo(x - 160, CFG.HEIGHT);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Far trench walls
    ctx.fillStyle = CFG.COLORS.wallFar;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(250, 0);
    ctx.lineTo(175, 220);
    ctx.lineTo(215, 430);
    ctx.lineTo(130, 720);
    ctx.lineTo(0, 720);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(CFG.WIDTH, 0);
    ctx.lineTo(CFG.WIDTH - 250, 0);
    ctx.lineTo(CFG.WIDTH - 175, 235);
    ctx.lineTo(CFG.WIDTH - 210, 445);
    ctx.lineTo(CFG.WIDTH - 125, 720);
    ctx.lineTo(CFG.WIDTH, 720);
    ctx.closePath();
    ctx.fill();

    // Mid-depth ridge silhouette
    ctx.fillStyle = CFG.COLORS.wallMid;
    ctx.beginPath();
    ctx.moveTo(0, 560);
    ctx.lineTo(190, 535);
    ctx.lineTo(380, 588);
    ctx.lineTo(640, 610);
    ctx.lineTo(900, 584);
    ctx.lineTo(1090, 530);
    ctx.lineTo(CFG.WIDTH, 558);
    ctx.lineTo(CFG.WIDTH, CFG.HEIGHT);
    ctx.lineTo(0, CFG.HEIGHT);
    ctx.closePath();
    ctx.fill();

    // Foreground seabed floor
    ctx.fillStyle = CFG.COLORS.wallNear;
    ctx.beginPath();
    ctx.moveTo(0, 650);
    ctx.lineTo(220, 636);
    ctx.lineTo(440, 668);
    ctx.lineTo(640, 676);
    ctx.lineTo(840, 668);
    ctx.lineTo(1060, 634);
    ctx.lineTo(CFG.WIDTH, 652);
    ctx.lineTo(CFG.WIDTH, CFG.HEIGHT);
    ctx.lineTo(0, CFG.HEIGHT);
    ctx.closePath();
    ctx.fill();
  }

  function drawVents() {
    for (const v of gameState.entities.vents) {
      const pulse = 0.72 + 0.28 * Math.sin(gameState.totalTime * 2.2 + v.pulseOffset);
      const topY = v.y - v.height * 0.62;

      // Soft bioluminescent cyan plume
      const plume = ctx.createRadialGradient(v.x, topY, 6, v.x, topY - 40, v.width * 2.1);
      plume.addColorStop(0, `rgba(44, 246, 232, ${0.32 * pulse})`);
      plume.addColorStop(0.5, `rgba(44, 246, 232, ${0.09 * pulse})`);
      plume.addColorStop(1, "rgba(44, 246, 232, 0)");
      ctx.fillStyle = plume;
      ctx.beginPath();
      ctx.arc(v.x, topY - 12, v.width * 2.1, 0, Math.PI * 2);
      ctx.fill();

      // Chimney body
      ctx.fillStyle = "#061926";
      ctx.beginPath();
      ctx.moveTo(v.x - v.width * 0.56, v.y + 30);
      ctx.lineTo(v.x - v.width * 0.28, topY);
      ctx.lineTo(v.x + v.width * 0.28, topY);
      ctx.lineTo(v.x + v.width * 0.56, v.y + 30);
      ctx.closePath();
      ctx.fill();

      // Rim highlight
      ctx.strokeStyle = `rgba(44, 246, 232, ${0.8 * pulse})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(v.x - v.width * 0.26, topY + 2);
      ctx.lineTo(v.x + v.width * 0.26, topY + 2);
      ctx.stroke();
    }

    for (const p of ventParticles) {
      ctx.fillStyle = `rgba(44, 246, 232, ${Math.max(0, p.life * 0.6)})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawTwoNodeRig() {
    const lvlCfg = gameState.currentLevelConfig || CFG.LEVELS[0];
    if (lvlCfg.nodes >= 4) {
      drawFourNodeRig();
      return;
    }
    if (lvlCfg.nodes >= 3) {
      drawThreeNodeRig();
      return;
    }

    const { x, y, angle, brushPolarity, aligned, flipFlash } = gameState.rig;
    const leftColor = brushPolarity === 0 ? CFG.COLORS.posCyan : CFG.COLORS.negAmber;
    const rightColor = brushPolarity === 0 ? CFG.COLORS.negAmber : CFG.COLORS.posCyan;

    ctx.save();
    ctx.translate(x, y);

    // Ambient alignment halo behind the rig
    const haloColor = aligned ? "rgba(44, 246, 232, 0.14)" : "rgba(245, 166, 35, 0.14)";
    const halo = ctx.createRadialGradient(0, 0, RIG.rotorRadius * 0.6, 0, 0, RIG.outerRadius * 1.45);
    halo.addColorStop(0, haloColor);
    halo.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, 0, RIG.outerRadius * 1.45, 0, Math.PI * 2);
    ctx.fill();

    // Subtle stator housing ring
    ctx.strokeStyle = "rgba(223, 120, 48, 0.28)";
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(0, 0, RIG.outerRadius, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = "rgba(44, 246, 232, 0.18)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, RIG.outerRadius + 10, 0, Math.PI * 2);
    ctx.stroke();

    // Spinning two-node rotor
    ctx.save();
    ctx.rotate(angle);

    // Positive (cyan) semicircle arc
    ctx.strokeStyle = CFG.COLORS.posCyan;
    ctx.lineWidth = 16;
    ctx.lineCap = "round";
    ctx.shadowColor = CFG.COLORS.posGlow;
    ctx.shadowBlur = 18;
    ctx.beginPath();
    ctx.arc(0, 0, RIG.rotorRadius, -Math.PI * 0.44, Math.PI * 0.44);
    ctx.stroke();

    // Negative (amber) semicircle arc
    ctx.strokeStyle = CFG.COLORS.negAmber;
    ctx.shadowColor = CFG.COLORS.negGlow;
    ctx.beginPath();
    ctx.arc(0, 0, RIG.rotorRadius, Math.PI * 0.56, Math.PI * 1.44);
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Inner copper commutator spokes
    ctx.strokeStyle = CFG.COLORS.copper;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-RIG.rotorRadius + 10, 0);
    ctx.lineTo(RIG.rotorRadius - 10, 0);
    ctx.stroke();

    // Two node caps inside the rotor with colorblind-friendly shape markers
    ctx.fillStyle = CFG.COLORS.posCyan;
    ctx.beginPath();
    ctx.arc(RIG.rotorRadius - 10, 0, 12, 0, Math.PI * 2);
    ctx.fill();
    drawShapeMarker(ctx, 0, RIG.rotorRadius - 10, 0, 4.5);

    ctx.fillStyle = CFG.COLORS.negAmber;
    ctx.beginPath();
    ctx.arc(-(RIG.rotorRadius - 10), 0, 12, 0, Math.PI * 2);
    ctx.fill();
    drawShapeMarker(ctx, 1, -(RIG.rotorRadius - 10), 0, 4.5);

    // Center copper hub
    const hub = ctx.createRadialGradient(0, 0, 4, 0, 0, RIG.hubRadius);
    hub.addColorStop(0, "#fff0cc");
    hub.addColorStop(0.5, CFG.COLORS.copperHot);
    hub.addColorStop(1, CFG.COLORS.copperDark);
    ctx.fillStyle = hub;
    ctx.beginPath();
    ctx.arc(0, 0, RIG.hubRadius, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = aligned ? CFG.COLORS.posCyan : CFG.COLORS.negAmber;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, RIG.hubRadius * 0.52, 0, Math.PI * 2);
    ctx.stroke();

    ctx.restore();

    // Left & Right glowing copper brush contacts
    drawBrushContact(-RIG.brushOffset, leftColor, -1, flipFlash);
    drawBrushContact(RIG.brushOffset, rightColor, 1, flipFlash);

    ctx.restore();
  }

  function drawFourNodeRig() {
    const { x, y, angle, brushPolarity, aligned, flipFlash } = gameState.rig;
    const leftColor = brushPolarity === 0 ? CFG.COLORS.posCyan : CFG.COLORS.negAmber;
    const rightColor = brushPolarity === 0 ? CFG.COLORS.negAmber : CFG.COLORS.posCyan;
    const nodeColors = [
      { color: CFG.COLORS.posCyan, glow: CFG.COLORS.posGlow },
      { color: CFG.COLORS.negAmber, glow: CFG.COLORS.negGlow },
      { color: CFG.COLORS.posCyan, glow: CFG.COLORS.posGlow },
      { color: CFG.COLORS.negAmber, glow: CFG.COLORS.negGlow },
    ];
    const step = Math.PI / 2;

    ctx.save();
    ctx.translate(x, y);

    // Subtle stator housing ring
    ctx.strokeStyle = "rgba(223, 120, 48, 0.34)";
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.arc(0, 0, RIG.outerRadius, 0, Math.PI * 2);
    ctx.stroke();

    // Radial warning tick 1.0s before direction reversal
    if (gameState.reversal.warningTimer > 0) {
      const pulse = 0.6 + 0.4 * Math.sin(gameState.totalTime * 18);
      const frac = Math.max(0, gameState.reversal.warningTimer / gameState.reversal.warnDuration);
      ctx.save();
      ctx.strokeStyle = `rgba(255, 193, 120, ${0.95 * pulse})`;
      ctx.lineWidth = 4;
      ctx.shadowColor = CFG.COLORS.negGlow;
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.arc(0, 0, RIG.outerRadius + 16, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac);
      ctx.stroke();
      ctx.restore();
    }

    // Spinning 4-node rotor spaced at 90° intervals
    ctx.save();
    ctx.rotate(angle);

    // Diagonal ballast conduit cables linking opposite nodes
    for (let d = 0; d < 2; d++) {
      const a0 = d * step + Math.PI / 4;
      const a1 = a0 + Math.PI;
      const r = RIG.rotorRadius - 10;
      ctx.strokeStyle = d === 0 ? "rgba(44, 246, 232, 0.35)" : "rgba(245, 166, 35, 0.35)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a0) * r, Math.sin(a0) * r);
      ctx.lineTo(Math.cos(a1) * r, Math.sin(a1) * r);
      ctx.stroke();
    }

    for (let i = 0; i < 4; i++) {
      const w = nodeColors[i];
      const mid = i * step + Math.PI / 4;
      const a0 = mid - step * 0.34;
      const a1 = mid + step * 0.34;

      ctx.strokeStyle = w.color;
      ctx.lineWidth = 13;
      ctx.lineCap = "round";
      ctx.shadowColor = w.glow;
      ctx.shadowBlur = 15;
      ctx.beginPath();
      ctx.arc(0, 0, RIG.rotorRadius, a0, a1);
      ctx.stroke();
      ctx.shadowBlur = 0;

      const nx = Math.cos(mid) * (RIG.rotorRadius - 10);
      const ny = Math.sin(mid) * (RIG.rotorRadius - 10);
      const isLocked = gameState.arcFlash.lockedNode === i;
      ctx.fillStyle = isLocked ? CFG.COLORS.negAmber : w.color;
      ctx.beginPath();
      ctx.arc(nx, ny, isLocked ? 13 : 11, 0, Math.PI * 2);
      ctx.fill();
      drawShapeMarker(ctx, i, nx, ny, 4);

      if (isLocked && gameState.arcFlash.lockDuration > 0) {
        const frac = Math.max(0, gameState.arcFlash.lockTimer / gameState.arcFlash.lockDuration);
        ctx.save();
        ctx.strokeStyle = CFG.COLORS.copperHot;
        ctx.lineWidth = 3.5;
        ctx.shadowColor = CFG.COLORS.negGlow;
        ctx.shadowBlur = 14;
        ctx.beginPath();
        ctx.arc(nx, ny, 22, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac);
        ctx.stroke();
        ctx.restore();
        drawLockedBadge(ctx, nx, ny - 32);
      }
    }

    // Center copper hub
    const hub = ctx.createRadialGradient(0, 0, 4, 0, 0, RIG.hubRadius);
    hub.addColorStop(0, "#fff0cc");
    hub.addColorStop(0.5, CFG.COLORS.copperHot);
    hub.addColorStop(1, CFG.COLORS.copperDark);
    ctx.fillStyle = hub;
    ctx.beginPath();
    ctx.arc(0, 0, RIG.hubRadius, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = aligned ? CFG.COLORS.posCyan : CFG.COLORS.negAmber;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, RIG.hubRadius * 0.52, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    drawBrushContact(-RIG.brushOffset, leftColor, -1, flipFlash);
    drawBrushContact(RIG.brushOffset, rightColor, 1, flipFlash);
    ctx.restore();
  }

  function drawThreeNodeRig() {
    const { x, y, angle, brushPolarity, aligned, flipFlash } = gameState.rig;
    const leftColor = brushPolarity === 0 ? CFG.COLORS.posCyan : CFG.COLORS.negAmber;
    const rightColor = brushPolarity === 0 ? CFG.COLORS.negAmber : CFG.COLORS.posCyan;
    const windows = [
      { color: CFG.COLORS.posCyan, glow: CFG.COLORS.posGlow, label: "+" },
      { color: CFG.COLORS.negAmber, glow: CFG.COLORS.negGlow, label: "−" },
      { color: CFG.COLORS.neutralSlate, glow: CFG.COLORS.neutralGlow, label: "○" },
    ];
    const step = (Math.PI * 2) / 3;

    ctx.save();
    ctx.translate(x, y);

    // Distinct glowing edge ring telegraphing upcoming polarity windows
    for (let i = 0; i < 3; i++) {
      const start = angle + i * step - step * 0.44;
      const end = angle + i * step + step * 0.44;
      ctx.strokeStyle = windows[i].color;
      ctx.globalAlpha = 0.28;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 0, RIG.outerRadius + 10, start, end);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // Stator housing ring
    ctx.strokeStyle = "rgba(223, 120, 48, 0.32)";
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.arc(0, 0, RIG.outerRadius, 0, Math.PI * 2);
    ctx.stroke();

    // Spinning 3-node rotor spaced at 120° intervals
    ctx.save();
    ctx.rotate(angle);
    for (let i = 0; i < 3; i++) {
      const w = windows[i];
      const a0 = i * step - step * 0.38;
      const a1 = i * step + step * 0.38;
      const mid = i * step;

      // Polarity window arc
      ctx.strokeStyle = w.color;
      ctx.lineWidth = 14;
      ctx.lineCap = "round";
      ctx.shadowColor = w.glow;
      ctx.shadowBlur = 16;
      ctx.beginPath();
      ctx.arc(0, 0, RIG.rotorRadius, a0, a1);
      ctx.stroke();
      ctx.shadowBlur = 0;

      // Copper spoke
      const nx = Math.cos(mid) * (RIG.rotorRadius - 10);
      const ny = Math.sin(mid) * (RIG.rotorRadius - 10);
      ctx.strokeStyle = CFG.COLORS.copper;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(nx, ny);
      ctx.stroke();

      // Node cap with shape marker
      const isLocked = gameState.arcFlash.lockedNode === i;
      ctx.fillStyle = isLocked ? CFG.COLORS.negAmber : w.color;
      ctx.beginPath();
      ctx.arc(nx, ny, isLocked ? 13 : 11.5, 0, Math.PI * 2);
      ctx.fill();
      drawShapeMarker(ctx, i, nx, ny, 4.2);

      // Shrinking countdown ring & LOCKED badge around overloaded node
      if (isLocked && gameState.arcFlash.lockDuration > 0) {
        const frac = Math.max(0, gameState.arcFlash.lockTimer / gameState.arcFlash.lockDuration);
        ctx.save();
        ctx.strokeStyle = CFG.COLORS.copperHot;
        ctx.lineWidth = 3.5;
        ctx.shadowColor = CFG.COLORS.negGlow;
        ctx.shadowBlur = 14;
        ctx.beginPath();
        ctx.arc(nx, ny, 22, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac);
        ctx.stroke();
        ctx.restore();
        drawLockedBadge(ctx, nx, ny - 32);
      }
    }

    // Center copper hub
    const hub = ctx.createRadialGradient(0, 0, 4, 0, 0, RIG.hubRadius);
    hub.addColorStop(0, "#fff0cc");
    hub.addColorStop(0.5, CFG.COLORS.copperHot);
    hub.addColorStop(1, CFG.COLORS.copperDark);
    ctx.fillStyle = hub;
    ctx.beginPath();
    ctx.arc(0, 0, RIG.hubRadius, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = aligned ? CFG.COLORS.posCyan : CFG.COLORS.negAmber;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, RIG.hubRadius * 0.52, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Left & Right glowing copper brush contacts
    drawBrushContact(-RIG.brushOffset, leftColor, -1, flipFlash);
    drawBrushContact(RIG.brushOffset, rightColor, 1, flipFlash);

    ctx.restore();
  }

  function drawFourNodeRig() {
    const { x, y, angle, brushPolarity, aligned, flipFlash } = gameState.rig;
    const leftColor = brushPolarity === 0 ? CFG.COLORS.posCyan : CFG.COLORS.negAmber;
    const rightColor = brushPolarity === 0 ? CFG.COLORS.negAmber : CFG.COLORS.posCyan;
    const nodeColors = [
      { color: CFG.COLORS.posCyan, glow: CFG.COLORS.posGlow },
      { color: CFG.COLORS.negAmber, glow: CFG.COLORS.negGlow },
      { color: CFG.COLORS.posCyan, glow: CFG.COLORS.posGlow },
      { color: CFG.COLORS.negAmber, glow: CFG.COLORS.negGlow },
    ];
    const step = Math.PI / 2;

    ctx.save();
    ctx.translate(x, y);

    // Subtle stator housing ring
    ctx.strokeStyle = "rgba(223, 120, 48, 0.34)";
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.arc(0, 0, RIG.outerRadius, 0, Math.PI * 2);
    ctx.stroke();

    // Radial warning tick 1.0s before direction reversal
    if (gameState.reversal.warningTimer > 0) {
      const pulse = 0.6 + 0.4 * Math.sin(gameState.totalTime * 18);
      const frac = Math.max(0, gameState.reversal.warningTimer / gameState.reversal.warnDuration);
      ctx.save();
      ctx.strokeStyle = `rgba(255, 193, 120, ${0.95 * pulse})`;
      ctx.lineWidth = 4;
      ctx.shadowColor = CFG.COLORS.negGlow;
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.arc(0, 0, RIG.outerRadius + 16, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac);
      ctx.stroke();
      ctx.restore();
    }

    // Spinning 4-node rotor spaced at 90° intervals
    ctx.save();
    ctx.rotate(angle);

    // Diagonal ballast conduit cables linking opposite nodes
    for (let d = 0; d < 2; d++) {
      const a0 = d * step + Math.PI / 4;
      const a1 = a0 + Math.PI;
      const r = RIG.rotorRadius - 10;
      ctx.strokeStyle = d === 0 ? "rgba(44, 246, 232, 0.35)" : "rgba(245, 166, 35, 0.35)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a0) * r, Math.sin(a0) * r);
      ctx.lineTo(Math.cos(a1) * r, Math.sin(a1) * r);
      ctx.stroke();
    }

    for (let i = 0; i < 4; i++) {
      const w = nodeColors[i];
      const mid = i * step + Math.PI / 4;
      const a0 = mid - step * 0.34;
      const a1 = mid + step * 0.34;

      ctx.strokeStyle = w.color;
      ctx.lineWidth = 13;
      ctx.lineCap = "round";
      ctx.shadowColor = w.glow;
      ctx.shadowBlur = 15;
      ctx.beginPath();
      ctx.arc(0, 0, RIG.rotorRadius, a0, a1);
      ctx.stroke();
      ctx.shadowBlur = 0;

      const nx = Math.cos(mid) * (RIG.rotorRadius - 10);
      const ny = Math.sin(mid) * (RIG.rotorRadius - 10);
      const isLocked = gameState.arcFlash.lockedNode === i;
      ctx.fillStyle = isLocked ? CFG.COLORS.negAmber : w.color;
      ctx.beginPath();
      ctx.arc(nx, ny, isLocked ? 13 : 11, 0, Math.PI * 2);
      ctx.fill();
      drawShapeMarker(ctx, i, nx, ny, 4);

      if (isLocked && gameState.arcFlash.lockDuration > 0) {
        const frac = Math.max(0, gameState.arcFlash.lockTimer / gameState.arcFlash.lockDuration);
        ctx.save();
        ctx.strokeStyle = CFG.COLORS.copperHot;
        ctx.lineWidth = 3.5;
        ctx.shadowColor = CFG.COLORS.negGlow;
        ctx.shadowBlur = 14;
        ctx.beginPath();
        ctx.arc(nx, ny, 22, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac);
        ctx.stroke();
        ctx.restore();
        drawLockedBadge(ctx, nx, ny - 32);
      }
    }

    // Center copper hub
    const hub = ctx.createRadialGradient(0, 0, 4, 0, 0, RIG.hubRadius);
    hub.addColorStop(0, "#fff0cc");
    hub.addColorStop(0.5, CFG.COLORS.copperHot);
    hub.addColorStop(1, CFG.COLORS.copperDark);
    ctx.fillStyle = hub;
    ctx.beginPath();
    ctx.arc(0, 0, RIG.hubRadius, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = aligned ? CFG.COLORS.posCyan : CFG.COLORS.negAmber;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, RIG.hubRadius * 0.52, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    drawBrushContact(-RIG.brushOffset, leftColor, -1, flipFlash);
    drawBrushContact(RIG.brushOffset, rightColor, 1, flipFlash);
    ctx.restore();
  }

  function drawBrushContact(bx, polarityColor, side, flipFlash) {
    const bw = RIG.brushWidth;
    const bh = RIG.brushHeight;
    const glowStrength = 14 + flipFlash * 20;

    ctx.save();
    ctx.translate(bx, 0);

    // Outer polarity arc on the brush side
    ctx.strokeStyle = polarityColor;
    ctx.lineWidth = 4;
    ctx.shadowColor = polarityColor;
    ctx.shadowBlur = glowStrength;
    ctx.beginPath();
    if (side < 0) {
      ctx.arc(RIG.brushOffset, 0, RIG.outerRadius + 22, Math.PI * 0.82, Math.PI * 1.18);
    } else {
      ctx.arc(-RIG.brushOffset, 0, RIG.outerRadius + 22, -Math.PI * 0.18, Math.PI * 0.18);
    }
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Copper brush block
    const grad = ctx.createLinearGradient(-bw / 2, 0, bw / 2, 0);
    grad.addColorStop(0, side < 0 ? CFG.COLORS.copperDark : CFG.COLORS.copperHot);
    grad.addColorStop(0.5, CFG.COLORS.copper);
    grad.addColorStop(1, side < 0 ? CFG.COLORS.copperHot : CFG.COLORS.copperDark);

    ctx.fillStyle = grad;
    ctx.strokeStyle = polarityColor;
    ctx.lineWidth = 2.5;
    roundRect(ctx, -bw / 2, -bh / 2, bw, bh, 8);
    ctx.fill();
    ctx.stroke();

    // Minimal polarity sign inside brush (+ or -)
    ctx.fillStyle = "#04121d";
    ctx.font = "800 22px 'Segoe UI', system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(polarityColor === CFG.COLORS.posCyan ? "+" : "−", 0, 1);

    ctx.restore();
  }

  function drawSparkArcs() {
    for (const arc of sparkArcs) {
      ctx.save();
      ctx.strokeStyle = arc.color;
      ctx.globalAlpha = Math.max(0, arc.life);
      ctx.lineWidth = 2.5 + arc.life * 2.5;
      ctx.shadowColor = arc.color;
      ctx.shadowBlur = 16;
      ctx.beginPath();
      arc.points.forEach((pt, idx) => {
        if (idx === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      });
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawMarineSnow() {
    for (const s of marineSnow) {
      ctx.fillStyle = `rgba(195, 246, 255, ${s.alpha})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawShapeMarker(context, index, x, y, size) {
    context.save();
    context.fillStyle = "#03121c";
    context.beginPath();
    const shape = index % 4;
    if (shape === 0) {
      context.arc(x, y, size, 0, Math.PI * 2);
    } else if (shape === 1) {
      context.moveTo(x, y - size * 1.15);
      context.lineTo(x + size * 1.1, y + size * 0.9);
      context.lineTo(x - size * 1.1, y + size * 0.9);
      context.closePath();
    } else if (shape === 2) {
      context.moveTo(x, y - size * 1.2);
      context.lineTo(x + size * 1.1, y);
      context.lineTo(x, y + size * 1.2);
      context.lineTo(x - size * 1.1, y);
      context.closePath();
    } else {
      context.rect(x - size, y - size, size * 2, size * 2);
    }
    context.fill();
    context.restore();
  }

  function drawLockedBadge(context, x, y) {
    context.save();
    const bw = 62;
    const bh = 20;
    context.fillStyle = "rgba(38, 12, 6, 0.9)";
    context.strokeStyle = CFG.COLORS.copperHot;
    context.lineWidth = 1.5;
    roundRect(context, x - bw / 2, y - bh / 2, bw, bh, 10);
    context.fill();
    context.stroke();
    context.fillStyle = "#ffdca8";
    context.font = "800 10px 'Segoe UI', system-ui, sans-serif";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText("LOCKED", x, y + 0.5);
    context.restore();
  }

  function roundRect(context, x, y, w, h, r) {
    context.beginPath();
    context.moveTo(x + r, y);
    context.lineTo(x + w - r, y);
    context.quadraticCurveTo(x + w, y, x + w, y + r);
    context.lineTo(x + w, y + h - r);
    context.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    context.lineTo(x + r, y + h);
    context.quadraticCurveTo(x, y + h, x, y + h - r);
    context.lineTo(x, y + r);
    context.quadraticCurveTo(x, y, x + r, y);
    context.closePath();
  }

  function drawBallastCables() {
    const leftBrushX = RIG.x - RIG.brushOffset;
    const rightBrushX = RIG.x + RIG.brushOffset;
    const y0 = RIG.y;
    const floorY = 656;

    const leftPath = [
      { x: leftBrushX, y: y0 + 26 },
      { x: leftBrushX - 72, y: y0 + 135 },
      { x: leftBrushX - 185, y: y0 + 215 },
      { x: leftBrushX - 275, y: floorY },
    ];
    const rightPath = [
      { x: rightBrushX, y: y0 + 26 },
      { x: rightBrushX + 72, y: y0 + 135 },
      { x: rightBrushX + 185, y: y0 + 215 },
      { x: rightBrushX + 275, y: floorY },
    ];

    const leftColor = gameState.rig.brushPolarity === 0 ? CFG.COLORS.posCyan : CFG.COLORS.negAmber;
    const rightColor = gameState.rig.brushPolarity === 0 ? CFG.COLORS.negAmber : CFG.COLORS.posCyan;

    [
      { pts: leftPath, color: leftColor },
      { pts: rightPath, color: rightColor },
    ].forEach(({ pts, color }) => {
      // Base copper cable
      ctx.save();
      ctx.strokeStyle = "rgba(92, 43, 18, 0.85)";
      ctx.lineWidth = 10;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      ctx.bezierCurveTo(pts[1].x, pts[1].y, pts[2].x, pts[2].y, pts[3].x, pts[3].y);
      ctx.stroke();

      // Inner conductive line
      ctx.strokeStyle = gameState.rig.aligned ? color : "rgba(245, 166, 35, 0.35)";
      ctx.lineWidth = 3;
      ctx.globalAlpha = gameState.rig.aligned ? 0.65 : 0.4;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      ctx.bezierCurveTo(pts[1].x, pts[1].y, pts[2].x, pts[2].y, pts[3].x, pts[3].y);
      ctx.stroke();
      ctx.restore();

      // Traveling electric pulse dots when current flows smoothly
      if (gameState.rig.aligned && gameState.dcFlow > 1) {
        const dotCount = 4;
        for (let i = 0; i < dotCount; i++) {
          const t = (gameState.pulseOffset + i / dotCount) % 1;
          const pos = sampleCubicBezier(pts[0], pts[1], pts[2], pts[3], t);
          ctx.save();
          ctx.fillStyle = color;
          ctx.shadowColor = color;
          ctx.shadowBlur = 14;
          ctx.beginPath();
          ctx.arc(pos.x, pos.y, 4.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }
    });
  }

  function sampleCubicBezier(p0, p1, p2, p3, t) {
    const u = 1 - t;
    const tt = t * t;
    const uu = u * u;
    const uuu = uu * u;
    const ttt = tt * t;
    return {
      x: uuu * p0.x + 3 * uu * t * p1.x + 3 * u * tt * p2.x + ttt * p3.x,
      y: uuu * p0.y + 3 * uu * t * p1.y + 3 * u * tt * p2.y + ttt * p3.y,
    };
  }

  function drawDCFlowGauge() {
    const w = 360;
    const h = 14;
    const x = RIG.x - w / 2;
    const y = RIG.y + RIG.outerRadius + 56;
    const pct = Math.max(0, Math.min(1, gameState.dcFlow / 100));

    ctx.save();
    // Glass track
    ctx.fillStyle = "rgba(4, 18, 30, 0.72)";
    ctx.strokeStyle = "rgba(44, 246, 232, 0.28)";
    ctx.lineWidth = 1.5;
    roundRect(ctx, x, y, w, h, 7);
    ctx.fill();
    ctx.stroke();

    // Fill bar
    if (pct > 0.005) {
      const grad = ctx.createLinearGradient(x, 0, x + w, 0);
      grad.addColorStop(0, CFG.COLORS.negAmber);
      grad.addColorStop(0.55, CFG.COLORS.copperHot);
      grad.addColorStop(1, CFG.COLORS.posCyan);
      ctx.fillStyle = grad;
      ctx.shadowColor = gameState.rig.aligned ? CFG.COLORS.posGlow : CFG.COLORS.negGlow;
      ctx.shadowBlur = 12;
      roundRect(ctx, x + 2, y + 2, Math.max(8, (w - 4) * pct), h - 4, 5);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawAmberFlash() {
    if (gameState.amberFlash <= 0) return;
    ctx.save();
    const alpha = gameState.amberFlash * 0.42;
    const grad = ctx.createRadialGradient(RIG.x, RIG.y, 40, RIG.x, RIG.y, 700);
    grad.addColorStop(0, `rgba(255, 190, 90, ${alpha * 1.2})`);
    grad.addColorStop(0.55, `rgba(245, 166, 35, ${alpha})`);
    grad.addColorStop(1, `rgba(245, 166, 35, 0)`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, CFG.WIDTH, CFG.HEIGHT);
    ctx.restore();
  }

  function drawLowBatteryPulse() {
    const low =
      gameState.batteries.displayA < CFG.BATTERY.lowThreshold ||
      gameState.batteries.displayB < CFG.BATTERY.lowThreshold;
    if (!low) return;

    const pulse = (Math.sin(gameState.totalTime * 5.2) * 0.5 + 0.5) * 0.16;
    ctx.save();
    const grad = ctx.createRadialGradient(RIG.x, RIG.y, 260, RIG.x, RIG.y, 760);
    grad.addColorStop(0, "rgba(255, 77, 109, 0)");
    grad.addColorStop(1, `rgba(255, 77, 109, ${pulse})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, CFG.WIDTH, CFG.HEIGHT);
    ctx.restore();
  }

  function drawDashWave() {
    // Afterimage trail from snapped brush contacts
    for (const img of gameState.dash.afterimages) {
      const a = Math.max(0, img.life * 0.35);
      const lc = img.polarity === 0 ? CFG.COLORS.posCyan : CFG.COLORS.negAmber;
      const rc = img.polarity === 0 ? CFG.COLORS.negAmber : CFG.COLORS.posCyan;
      ctx.save();
      ctx.translate(RIG.x, RIG.y);
      ctx.globalAlpha = a;
      ctx.strokeStyle = lc;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(0, 0, RIG.outerRadius + 22, Math.PI * 0.82, Math.PI * 1.18);
      ctx.stroke();
      ctx.strokeStyle = rc;
      ctx.beginPath();
      ctx.arc(0, 0, RIG.outerRadius + 22, -Math.PI * 0.18, Math.PI * 0.18);
      ctx.stroke();
      ctx.restore();
    }

    if (gameState.dash.intensity > 0.02) {
      const k = gameState.dash.intensity;
      ctx.save();
      ctx.strokeStyle = `rgba(44, 246, 232, ${0.48 * k})`;
      ctx.lineWidth = 4 * k;
      ctx.shadowColor = CFG.COLORS.posGlow;
      ctx.shadowBlur = 18;
      ctx.beginPath();
      ctx.arc(RIG.x, RIG.y, RIG.outerRadius + 28 + (1 - k) * 44, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // LOW POWER badge flashed near the rig when dash is blocked
    if (gameState.dash.lowPowerFlash > 0) {
      const alpha = Math.min(1, gameState.dash.lowPowerFlash);
      ctx.save();
      ctx.globalAlpha = alpha;
      const bw = 128;
      const bh = 28;
      const bx = RIG.x - bw / 2;
      const by = RIG.y - RIG.outerRadius - 44;
      ctx.fillStyle = "rgba(40, 10, 18, 0.82)";
      ctx.strokeStyle = CFG.COLORS.danger;
      ctx.lineWidth = 1.8;
      ctx.shadowColor = CFG.COLORS.danger;
      ctx.shadowBlur = 14;
      roundRect(ctx, bx, by, bw, bh, 14);
      ctx.fill();
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.fillStyle = "#ff859d";
      ctx.font = "800 12px 'Segoe UI', system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("LOW POWER", RIG.x, by + bh / 2 + 0.5);
      ctx.restore();
    }
  }

  function drawDepthGradient() {
    const lvlCfg = gameState.currentLevelConfig || CFG.LEVELS[0];
    if (!lvlCfg.depthGradient || gameState.depthPressure <= 0.1) return;

    const p = Math.max(0, Math.min(1, gameState.depthPressure / 100));
    const lineY = CFG.HEIGHT - p * (CFG.HEIGHT - 96);
    const isWarn = gameState.depthPressure >= (lvlCfg.warningThreshold || 65);
    const pulse = 0.65 + 0.35 * Math.sin(gameState.totalTime * 6.5);

    ctx.save();
    // Rising abyssal pressure wash
    const wash = ctx.createLinearGradient(0, lineY, 0, CFG.HEIGHT);
    if (isWarn) {
      wash.addColorStop(0, `rgba(245, 166, 35, ${0.22 * pulse})`);
      wash.addColorStop(0.28, "rgba(245, 166, 35, 0.08)");
    } else {
      wash.addColorStop(0, "rgba(44, 246, 232, 0.16)");
      wash.addColorStop(0.28, "rgba(44, 246, 232, 0.04)");
    }
    wash.addColorStop(1, "rgba(2, 8, 16, 0.32)");
    ctx.fillStyle = wash;
    ctx.fillRect(0, lineY, CFG.WIDTH, CFG.HEIGHT - lineY);

    // Threshold line
    ctx.strokeStyle = isWarn
      ? `rgba(245, 166, 35, ${0.85 * pulse})`
      : "rgba(44, 246, 232, 0.55)";
    ctx.lineWidth = isWarn ? 3 : 2;
    ctx.setLineDash([12, 10]);
    ctx.beginPath();
    ctx.moveTo(0, lineY);
    ctx.lineTo(CFG.WIDTH, lineY);
    ctx.stroke();
    ctx.setLineDash([]);

    // Amber chevrons telegraphing pressure > 65%
    if (isWarn) {
      ctx.strokeStyle = `rgba(255, 193, 120, ${0.9 * pulse})`;
      ctx.lineWidth = 2.5;
      for (let x = 140; x <= CFG.WIDTH - 140; x += 200) {
        ctx.beginPath();
        ctx.moveTo(x - 12, lineY + 14);
        ctx.lineTo(x, lineY + 4);
        ctx.lineTo(x + 12, lineY + 14);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function drawStatusVignettes() {
    if (gameState.dcFlow >= 90) {
      const pulse = (Math.sin(gameState.totalTime * 4.2) * 0.5 + 0.5) * 0.16;
      ctx.save();
      const grad = ctx.createRadialGradient(RIG.x, RIG.y, 260, RIG.x, RIG.y, 760);
      grad.addColorStop(0, "rgba(44, 246, 232, 0)");
      grad.addColorStop(1, `rgba(44, 246, 232, ${pulse})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, CFG.WIDTH, CFG.HEIGHT);
      ctx.restore();
    } else if (gameState.dcFlow < 20 && gameState.state === STATES.PLAY) {
      const pulse = (Math.sin(gameState.totalTime * 7.5) * 0.5 + 0.5) * 0.28;
      ctx.save();
      ctx.strokeStyle = `rgba(255, 77, 109, ${pulse + 0.18})`;
      ctx.lineWidth = 14;
      ctx.strokeRect(7, 7, CFG.WIDTH - 14, CFG.HEIGHT - 14);
      ctx.restore();
    }
  }

  function drawBurstAndPopups() {
    for (const bp of burstParticles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, bp.life);
      ctx.fillStyle = bp.color;
      ctx.shadowColor = bp.color;
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.arc(bp.x, bp.y, bp.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    for (const fp of floatingPopups) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, fp.life);
      ctx.font = "800 13px 'Segoe UI', system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = fp.color;
      ctx.shadowColor = fp.color;
      ctx.shadowBlur = 8;
      ctx.fillText(fp.text, fp.x, fp.y);
      ctx.restore();
    }
  }

  function drawRotorNeedle() {
    ctx.save();
    ctx.translate(RIG.x, RIG.y);
    ctx.rotate(gameState.rig.angle);
    ctx.strokeStyle = "#fff5dc";
    ctx.lineWidth = 2.5;
    ctx.lineCap = "round";
    ctx.shadowColor = gameState.rig.aligned ? CFG.COLORS.posGlow : CFG.COLORS.negGlow;
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(RIG.rotorRadius - 22, 0);
    ctx.stroke();
    ctx.restore();
  }

  function drawVentSurge() {
    const lvlCfg = gameState.currentLevelConfig || CFG.LEVELS[0];
    if (!lvlCfg.ventSurgeInterval) return;

    const vs = gameState.ventSurge;
    // Horizontal dashed warning band 1.2s before impact
    if (vs.warningTimer > 0 && gameState.state === STATES.PLAY) {
      const pulse = 0.55 + 0.45 * Math.sin(gameState.totalTime * 14);
      const bandY = CFG.HEIGHT - 120;
      ctx.save();
      ctx.fillStyle = `rgba(44, 246, 232, ${0.08 * pulse})`;
      ctx.fillRect(0, bandY - 22, CFG.WIDTH, 44);
      ctx.strokeStyle = `rgba(255, 193, 120, ${0.9 * pulse})`;
      ctx.lineWidth = 2.5;
      ctx.setLineDash([16, 12]);
      ctx.beginPath();
      ctx.moveTo(0, bandY - 22);
      ctx.lineTo(CFG.WIDTH, bandY - 22);
      ctx.moveTo(0, bandY + 22);
      ctx.lineTo(CFG.WIDTH, bandY + 22);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    // Rising thermal pressure wave
    if (vs.waveActive) {
      ctx.save();
      const grad = ctx.createLinearGradient(0, vs.waveY - 60, 0, vs.waveY + 80);
      grad.addColorStop(0, "rgba(44, 246, 232, 0)");
      grad.addColorStop(0.5, "rgba(44, 246, 232, 0.34)");
      grad.addColorStop(1, "rgba(245, 166, 35, 0)");
      ctx.fillStyle = grad;
      ctx.fillRect(0, vs.waveY - 60, CFG.WIDTH, 140);
      ctx.restore();
    }
  }

  function drawCapacitorOrbs() {
    for (const orb of capacitorOrbs) {
      const pulse = 0.78 + 0.22 * Math.sin(gameState.totalTime * 5 + orb.phase);
      ctx.save();
      ctx.translate(orb.x, orb.y);
      const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, orb.r * 2.2);
      glow.addColorStop(0, `rgba(44, 246, 232, ${0.42 * pulse})`);
      glow.addColorStop(1, "rgba(44, 246, 232, 0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, orb.r * 2.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#e6ffff";
      ctx.strokeStyle = CFG.COLORS.posCyan;
      ctx.lineWidth = 2.5;
      ctx.shadowColor = CFG.COLORS.posGlow;
      ctx.shadowBlur = 14;
      ctx.beginPath();
      ctx.arc(0, 0, orb.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.shadowBlur = 0;
      ctx.fillStyle = "#04202c";
      ctx.font = "800 13px 'Segoe UI', system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("⚡", 0, 1);
      ctx.restore();
    }

    // Expanding spark rings on pickup
    for (const sr of sparkRings) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, sr.life);
      ctx.strokeStyle = CFG.COLORS.posCyan;
      ctx.lineWidth = 3 * sr.life;
      ctx.shadowColor = CFG.COLORS.posGlow;
      ctx.shadowBlur = 14;
      ctx.beginPath();
      ctx.arc(sr.x, sr.y, sr.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawHydraulicPistons() {
    const ext = gameState.pistons.extension;
    if (ext <= 1) return;

    const topY = 92;
    const botY = CFG.HEIGHT - 78;
    const h = botY - topY;
    const isWarn = ext > RIG.x - RIG.outerRadius - 90;

    ctx.save();
    // Left basalt piston
    ctx.fillStyle = "#081c2c";
    ctx.strokeStyle = isWarn ? CFG.COLORS.negAmber : "rgba(44, 246, 232, 0.4)";
    ctx.lineWidth = 3;
    ctx.fillRect(0, topY, ext, h);
    ctx.strokeRect(0, topY, ext, h);

    // Hazard stripe edge on left piston face
    ctx.fillStyle = isWarn ? "rgba(245, 166, 35, 0.72)" : "rgba(223, 120, 48, 0.45)";
    ctx.fillRect(ext - 10, topY, 10, h);

    // Right basalt piston
    const rx = CFG.WIDTH - ext;
    ctx.fillStyle = "#081c2c";
    ctx.fillRect(rx, topY, ext, h);
    ctx.strokeRect(rx, topY, ext, h);

    ctx.fillStyle = isWarn ? "rgba(245, 166, 35, 0.72)" : "rgba(223, 120, 48, 0.45)";
    ctx.fillRect(rx, topY, 10, h);
    ctx.restore();
  }

  function render() {
    ctx.clearRect(0, 0, CFG.WIDTH, CFG.HEIGHT);
    ctx.save();
    if (gameState.arcFlash.shakeTimer > 0) {
      const mag = 6 * (gameState.arcFlash.shakeTimer / 0.28);
      ctx.translate((Math.random() - 0.5) * mag * 2, (Math.random() - 0.5) * mag * 2);
    }
    drawTrenchLayers();
    drawVents();
    drawVentSurge();
    drawDepthGradient();
    drawHydraulicPistons();
    drawBallastCables();
    drawTwoNodeRig();
    drawRotorNeedle();
    drawDashWave();
    drawCapacitorOrbs();
    drawDCFlowGauge();
    drawSparkArcs();
    drawBurstAndPopups();
    drawMarineSnow();
    drawLowBatteryPulse();
    drawStatusVignettes();
    drawAmberFlash();
    ctx.restore();
  }

  // Main loop with clamped dt <= 0.05s & tab-switch guard
  let lastTime = performance.now();
  let rafId = null;

  document.addEventListener("visibilitychange", () => {
    lastTime = performance.now();
    if (document.hidden && humGain && audioCtx) {
      humGain.gain.setTargetAtTime(0, audioCtx.currentTime, 0.05);
    }
  });

  function frame(now) {
    const rawDt = (now - lastTime) / 1000;
    lastTime = now;
    const dt = Math.min(Math.max(rawDt, 0), CFG.MAX_DT);

    update(dt);
    render();
    rafId = requestAnimationFrame(frame);
  }

  initParticles();
  setState(STATES.MENU);
  if (rafId !== null) cancelAnimationFrame(rafId);
  rafId = requestAnimationFrame(frame);
})();

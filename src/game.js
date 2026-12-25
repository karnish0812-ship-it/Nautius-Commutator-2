(function () {
  "use strict";

  const CFG = window.CONFIG;
  const STATES = CFG.STATES;

  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  const ui = {
    hudDepth: document.getElementById("hud-depth"),
    hudLevel: document.getElementById("hud-level"),
    hudState: document.getElementById("hud-state"),
    hudDot: document.getElementById("hud-dot"),
    hudFlux: document.getElementById("hud-flux"),
    hudTime: document.getElementById("hud-time"),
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
    flux: 0,
    paused: false,
    interrupts: [],
    levels: [],
    entities: {
      rotors: CFG.ROTORS.map((r, i) => ({
        id: i,
        x: r.x,
        y: r.y,
        radius: r.radius,
        speed: r.speed,
        blades: r.blades,
        angle: r.phase,
        glow: 0.75,
      })),
      vents: CFG.VENTS.map((v, i) => ({
        id: i,
        x: v.x,
        y: v.y,
        width: v.width,
        height: v.height,
        intensity: v.intensity,
        pulseOffset: i * 1.9,
      })),
    },
    setState,
    restart,
    triggerWin: () => setState(STATES.WIN),
    triggerLose: () => setState(STATES.LOSE),
    registerInterrupt(interrupt) {
      if (interrupt && typeof interrupt === "object") {
        this.interrupts.push(interrupt);
      }
    },
  };

  window.gameState = gameState;

  // Ambient particles
  const ventParticles = [];
  const marineSnow = [];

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
        r: 1 + Math.random() * 2.1,
        vy: 12 + Math.random() * 24,
        vx: (Math.random() - 0.5) * 10,
        alpha: 0.14 + Math.random() * 0.3,
      });
    }
  }

  function spawnVentParticle(vent, randomY) {
    return {
      ventId: vent.id,
      x: vent.x + (Math.random() - 0.5) * vent.width * 0.55,
      y: randomY ? Math.random() * CFG.HEIGHT : vent.y - 26,
      r: 2 + Math.random() * 5,
      vy: 48 + Math.random() * 92 * vent.intensity,
      drift: (Math.random() - 0.5) * 28,
      life: randomY ? Math.random() : 1,
      decay: 0.18 + Math.random() * 0.24,
    };
  }

  function setState(nextState) {
    if (!STATES[nextState]) return;
    gameState.state = nextState;

    if (nextState === STATES.PLAY) {
      gameState.elapsed = 0;
      gameState.flux = 0;
      ui.overlay.classList.remove("visible");
    } else {
      ui.overlay.classList.add("visible");
      if (nextState === STATES.MENU) {
        ui.overlayTag.textContent = "G1099";
        ui.overlayTitle.textContent = "NAUTILUS COMMUTATOR";
        ui.overlaySub.textContent = "Abyssal Trench Sector";
        ui.btnPlay.textContent = "PLAY";
        ui.overlayHint.textContent = "Press R to restart";
      } else if (nextState === STATES.WIN) {
        ui.overlayTag.textContent = "SECTOR CLEAR";
        ui.overlayTitle.textContent = "RESONANCE LOCKED";
        ui.overlaySub.textContent = `Time ${gameState.elapsed.toFixed(1)}s`;
        ui.btnPlay.textContent = "PLAY AGAIN";
        ui.overlayHint.textContent = "Press R for instant restart";
      } else if (nextState === STATES.LOSE) {
        ui.overlayTag.textContent = "HULL BREACH";
        ui.overlayTitle.textContent = "COMMUTATOR LOST";
        ui.overlaySub.textContent = `Depth ${gameState.depth}m`;
        ui.btnPlay.textContent = "RETRY";
        ui.overlayHint.textContent = "Press R for instant restart";
      }
    }

    syncHUD();
  }

  function restart() {
    gameState.elapsed = 0;
    gameState.flux = 0;
    gameState.depth = CFG.BASE_DEPTH_METERS + (gameState.level - 1) * 180;
    gameState.entities.rotors.forEach((r, i) => {
      r.angle = CFG.ROTORS[i].phase;
      r.glow = 0.75;
    });
    setState(STATES.PLAY);
  }

  function syncHUD() {
    ui.hudDepth.textContent = `${gameState.depth}m`;
    ui.hudLevel.textContent = `${gameState.level}`;
    ui.hudState.textContent = gameState.state;
    ui.hudFlux.textContent = `${Math.round(gameState.flux)}%`;
    ui.hudTime.textContent = gameState.elapsed.toFixed(1).padStart(4, "0");

    ui.hudDot.className = "status-dot";
    if (gameState.state === STATES.PLAY) ui.hudDot.classList.add("play");
    else if (gameState.state === STATES.WIN) ui.hudDot.classList.add("win");
    else if (gameState.state === STATES.LOSE) ui.hudDot.classList.add("lose");
  }

  // Input listeners
  ui.btnPlay.addEventListener("click", () => {
    restart();
  });

  ui.btnRestart.addEventListener("click", () => {
    restart();
  });

  window.addEventListener("keydown", (e) => {
    if (e.repeat) return;
    if (e.code === "KeyR") {
      restart();
    } else if (
      (e.code === "Enter" || e.code === "Space") &&
      gameState.state !== STATES.PLAY
    ) {
      e.preventDefault();
      restart();
    }
  });

  // Update simulation
  function update(dt) {
    gameState.totalTime += dt;

    if (gameState.state === STATES.PLAY && !gameState.paused) {
      gameState.elapsed += dt;
      // Gentle placeholder flux pulse during Phase 1
      gameState.flux = Math.min(100, (Math.sin(gameState.totalTime * 0.7) * 0.5 + 0.5) * 100);
    }

    const speedFactor = gameState.state === STATES.PLAY ? 1.45 : 0.7;
    for (const r of gameState.entities.rotors) {
      r.angle += r.speed * speedFactor * dt;
      r.glow = 0.68 + 0.28 * Math.sin(gameState.totalTime * 2.2 + r.id * 1.3);
    }

    for (let i = 0; i < ventParticles.length; i++) {
      const p = ventParticles[i];
      p.y -= p.vy * dt;
      p.x += (p.drift + Math.sin(gameState.totalTime * 1.7 + i) * 12) * dt;
      p.life -= p.decay * dt;
      if (p.life <= 0 || p.y < -20) {
        const vent = gameState.entities.vents[p.ventId];
        ventParticles[i] = spawnVentParticle(vent, false);
      }
    }

    for (const s of marineSnow) {
      s.y += s.vy * dt;
      s.x += (s.vx + Math.sin(gameState.totalTime * 0.5 + s.y * 0.01) * 8) * dt;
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
        if (typeof interrupt.update === "function") {
          interrupt.update(dt, gameState);
        }
      }
    }

    syncHUD();
  }

  // Rendering
  function drawBackground() {
    const grad = ctx.createLinearGradient(0, 0, 0, CFG.HEIGHT);
    grad.addColorStop(0, CFG.COLORS.abyssTop);
    grad.addColorStop(0.55, CFG.COLORS.abyssMid);
    grad.addColorStop(1, CFG.COLORS.abyssBottom);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, CFG.WIDTH, CFG.HEIGHT);

    // Subtle volumetric caustic shafts from above
    ctx.save();
    for (let i = 0; i < 4; i++) {
      const sway = Math.sin(gameState.totalTime * 0.35 + i * 1.4) * 45;
      const x = 180 + i * 310 + sway;
      const shaft = ctx.createLinearGradient(x, 0, x + 90, CFG.HEIGHT * 0.85);
      shaft.addColorStop(0, "rgba(44, 246, 232, 0.055)");
      shaft.addColorStop(1, "rgba(44, 246, 232, 0)");
      ctx.fillStyle = shaft;
      ctx.beginPath();
      ctx.moveTo(x - 60, 0);
      ctx.lineTo(x + 90, 0);
      ctx.lineTo(x + 210, CFG.HEIGHT);
      ctx.lineTo(x - 140, CFG.HEIGHT);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Far trench rock walls
    ctx.fillStyle = CFG.COLORS.wallFar;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(220, 0);
    ctx.lineTo(145, 220);
    ctx.lineTo(190, 440);
    ctx.lineTo(115, 720);
    ctx.lineTo(0, 720);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(CFG.WIDTH, 0);
    ctx.lineTo(CFG.WIDTH - 230, 0);
    ctx.lineTo(CFG.WIDTH - 140, 240);
    ctx.lineTo(CFG.WIDTH - 195, 455);
    ctx.lineTo(CFG.WIDTH - 110, 720);
    ctx.lineTo(CFG.WIDTH, 720);
    ctx.closePath();
    ctx.fill();

    // Near seabed ridge
    ctx.fillStyle = CFG.COLORS.wallNear;
    ctx.beginPath();
    ctx.moveTo(0, 650);
    ctx.lineTo(150, 635);
    ctx.lineTo(270, 668);
    ctx.lineTo(490, 652);
    ctx.lineTo(640, 676);
    ctx.lineTo(800, 650);
    ctx.lineTo(1010, 665);
    ctx.lineTo(1160, 632);
    ctx.lineTo(CFG.WIDTH, 652);
    ctx.lineTo(CFG.WIDTH, CFG.HEIGHT);
    ctx.lineTo(0, CFG.HEIGHT);
    ctx.closePath();
    ctx.fill();
  }

  function drawVents() {
    for (const v of gameState.entities.vents) {
      const pulse = 0.72 + 0.28 * Math.sin(gameState.totalTime * 2.5 + v.pulseOffset);

      // Cyan hydrothermal glow column
      const plume = ctx.createRadialGradient(
        v.x,
        v.y - 35,
        10,
        v.x,
        v.y - 110,
        v.width * 2.4
      );
      plume.addColorStop(0, `rgba(44, 246, 232, ${0.34 * pulse})`);
      plume.addColorStop(0.5, `rgba(44, 246, 232, ${0.1 * pulse})`);
      plume.addColorStop(1, "rgba(44, 246, 232, 0)");
      ctx.fillStyle = plume;
      ctx.beginPath();
      ctx.arc(v.x, v.y - 60, v.width * 2.4, 0, Math.PI * 2);
      ctx.fill();

      // Vent chimney silhouette
      ctx.fillStyle = "#061a28";
      ctx.beginPath();
      ctx.moveTo(v.x - v.width * 0.56, v.y + 30);
      ctx.lineTo(v.x - v.width * 0.3, v.y - 38);
      ctx.lineTo(v.x + v.width * 0.3, v.y - 38);
      ctx.lineTo(v.x + v.width * 0.56, v.y + 30);
      ctx.closePath();
      ctx.fill();

      // Glowing rim
      ctx.strokeStyle = `rgba(44, 246, 232, ${0.75 * pulse})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(v.x - v.width * 0.28, v.y - 36);
      ctx.lineTo(v.x + v.width * 0.28, v.y - 36);
      ctx.stroke();
    }

    // Rising bioluminescent particles
    for (const p of ventParticles) {
      ctx.fillStyle = `rgba(44, 246, 232, ${Math.max(0, p.life * 0.65)})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawRotorConduits() {
    const rotors = gameState.entities.rotors;
    ctx.save();
    ctx.strokeStyle = "rgba(44, 246, 232, 0.24)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(rotors[0].x, rotors[0].y);
    ctx.lineTo(rotors[1].x, rotors[1].y);
    ctx.lineTo(rotors[2].x, rotors[2].y);
    ctx.stroke();

    // Animated copper pulse line
    ctx.strokeStyle = "rgba(255, 193, 120, 0.5)";
    ctx.lineWidth = 2;
    ctx.setLineDash([14, 22]);
    ctx.lineDashOffset = -gameState.totalTime * 68;
    ctx.beginPath();
    ctx.moveTo(rotors[0].x, rotors[0].y);
    ctx.lineTo(rotors[1].x, rotors[1].y);
    ctx.lineTo(rotors[2].x, rotors[2].y);
    ctx.stroke();
    ctx.restore();
  }

  function drawRotors() {
    for (const r of gameState.entities.rotors) {
      ctx.save();
      ctx.translate(r.x, r.y);

      // Outer ambient copper aura
      const aura = ctx.createRadialGradient(0, 0, r.radius * 0.25, 0, 0, r.radius * 1.65);
      aura.addColorStop(0, `rgba(240, 138, 60, ${0.26 * r.glow})`);
      aura.addColorStop(0.55, `rgba(240, 138, 60, ${0.08 * r.glow})`);
      aura.addColorStop(1, "rgba(240, 138, 60, 0)");
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(0, 0, r.radius * 1.65, 0, Math.PI * 2);
      ctx.fill();

      // Rotating copper blades & ring
      ctx.rotate(r.angle);

      ctx.strokeStyle = CFG.COLORS.copper;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(0, 0, r.radius, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = "rgba(255, 193, 120, 0.65)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, r.radius * 0.84, 0, Math.PI * 2);
      ctx.stroke();

      for (let i = 0; i < r.blades; i++) {
        ctx.save();
        ctx.rotate((Math.PI * 2 * i) / r.blades);
        ctx.fillStyle = i % 2 === 0 ? CFG.COLORS.copper : CFG.COLORS.copperDark;
        ctx.strokeStyle = CFG.COLORS.copperHot;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(r.radius * 0.28, -9);
        ctx.lineTo(r.radius * 0.9, -4);
        ctx.lineTo(r.radius * 0.9, 6);
        ctx.lineTo(r.radius * 0.28, 10);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      // Glowing core hub
      const hub = ctx.createRadialGradient(0, 0, 3, 0, 0, r.radius * 0.3);
      hub.addColorStop(0, "#fff2cf");
      hub.addColorStop(0.45, CFG.COLORS.copperHot);
      hub.addColorStop(1, CFG.COLORS.copperDark);
      ctx.fillStyle = hub;
      ctx.beginPath();
      ctx.arc(0, 0, r.radius * 0.28, 0, Math.PI * 2);
      ctx.fill();

      // Tiny cyan center lock ring
      ctx.strokeStyle = CFG.COLORS.cyan;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, r.radius * 0.14, 0, Math.PI * 2);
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

  function render() {
    ctx.clearRect(0, 0, CFG.WIDTH, CFG.HEIGHT);
    drawBackground();
    drawVents();
    drawRotorConduits();
    drawRotors();
    drawMarineSnow();
  }

  // Main loop with clamped dt <= 0.05s
  let lastTime = performance.now();
  function frame(now) {
    const rawDt = (now - lastTime) / 1000;
    lastTime = now;
    const dt = Math.min(Math.max(rawDt, 0), CFG.MAX_DT);

    update(dt);
    render();
    requestAnimationFrame(frame);
  }

  initParticles();
  setState(STATES.MENU);
  requestAnimationFrame(frame);
})();

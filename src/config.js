(function () {
  "use strict";

  window.CONFIG = Object.freeze({
    TITLE: "G1099: Nautilus Commutator",
    WIDTH: 1280,
    HEIGHT: 720,
    MAX_DT: 0.05,
    BASE_DEPTH_METERS: 3840,

    STATES: Object.freeze({
      MENU: "MENU",
      PLAY: "PLAY",
      WIN: "WIN",
      LOSE: "LOSE",
    }),

    COLORS: Object.freeze({
      abyssTop: "#020912",
      abyssMid: "#041626",
      abyssBottom: "#010810",
      wallFar: "#051929",
      wallMid: "#041320",
      wallNear: "#020c15",
      // Polarity colors
      posCyan: "#2cf6e8",
      posGlow: "rgba(44, 246, 232, 0.55)",
      negAmber: "#f5a623",
      negGlow: "rgba(245, 166, 35, 0.55)",
      neutralSlate: "#8faec4",
      neutralGlow: "rgba(143, 174, 196, 0.45)",
      // Hardware
      copper: "#df7830",
      copperHot: "#ffbe73",
      copperDark: "#5c2b12",
      danger: "#ff4d6d",
    }),

    // Spaciously placed hydrothermal vent chimneys along the trench floor
    VENTS: Object.freeze([
      { x: 165, y: 690, width: 84, height: 155, intensity: 1.0 },
      { x: 355, y: 702, width: 58, height: 105, intensity: 0.72 },
      { x: 925, y: 702, width: 58, height: 105, intensity: 0.72 },
      { x: 1115, y: 690, width: 88, height: 160, intensity: 1.05 },
    ]),

    // Centered two-node commutator rig (calm speed in Level 1)
    RIG: Object.freeze({
      x: 640,
      y: 360,
      outerRadius: 152,
      rotorRadius: 114,
      hubRadius: 34,
      spinSpeed: 0.72,
      brushOffset: 144,
      brushWidth: 34,
      brushHeight: 54,
    }),

    // Direct Current Flow tuning
    FLOW: Object.freeze({
      start: 55,
      gainRate: 18,
      drainRate: 14,
    }),

    // Dual-Battery tuning (Battery A & Battery B)
    BATTERY: Object.freeze({
      start: 100,
      lowThreshold: 25,
      idleDelay: 0.65,
      trickleRate: 4.5,
      flipCost: 6,
      lerpSpeed: 8.5,
    }),

    // High-Speed Ballast Dash tuning
    DASH: Object.freeze({
      duration: 0.42,
      cooldown: 0.9,
      spinMultiplier: 2.3,
      flowBoost: 12,
      batteryCost: 10,
    }),

    // Level Definitions
    LEVELS: Object.freeze([
      Object.freeze({
        id: 1,
        name: "Guided Starter",
        duration: 40,
        nodes: 2,
        spinSpeed: 0.72,
        depthGradient: 0,
        depthRiseRate: 0,
        ventPushRate: 0,
        ventFlowCost: 0,
        warningThreshold: 65,
        dashPenaltyEnabled: false,
        flowStart: 60,
        flowGainRate: 18,
        flowDrainRate: 12,
        hintText: "A/D or Click Flip · Match Arcs · Keep DC High",
        hintDuration: 3.0,
      }),
      Object.freeze({
        id: 2,
        name: "Abyssal Pressure",
        duration: 50,
        nodes: 2,
        spinSpeed: 0.92,
        depthGradient: 1,
        depthRiseRate: 3.4,
        ventPushRate: 14,
        ventFlowCost: 11,
        warningThreshold: 65,
        dashPenaltyEnabled: true,
        flowStart: 62,
        flowGainRate: 19,
        flowDrainRate: 13,
        hintText: "Hold S to Vent Depth · Space/Right-Click to Dash",
        hintDuration: 3.5,
      }),
      Object.freeze({
        id: 3,
        name: "Tri-Node Harmonic",
        duration: 60,
        nodes: 3,
        spinSpeed: 0.98,
        depthGradient: 1,
        depthRiseRate: 3.5,
        ventPushRate: 15,
        ventFlowCost: 12,
        warningThreshold: 65,
        dashPenaltyEnabled: true,
        arcFlashInterval: 14,
        arcFlashDuration: 2.0,
        arcFlashFlowPenalty: 12,
        arcFlashStunDuration: 0.3,
        flowStart: 65,
        flowGainRate: 20,
        flowDrainRate: 13,
        hintText: "Q/E or A/D Flip · Avoid Locked Amber Node",
        hintDuration: 3.5,
      }),
      Object.freeze({
        id: 4,
        name: "Four-Node Array",
        duration: 70,
        nodes: 4,
        spinSpeed: 1.12,
        depthGradient: 1,
        depthRiseRate: 4.2,
        ventPushRate: 16,
        ventFlowCost: 12,
        warningThreshold: 65,
        dashPenaltyEnabled: true,
        arcFlashInterval: 14,
        arcFlashDuration: 2.0,
        arcFlashFlowPenalty: 12,
        arcFlashStunDuration: 0.3,
        ventSurgeInterval: 15,
        ventSurgeWarnDuration: 1.2,
        ventSurgeBatteryDrain: 10,
        ventSurgeDepthNudge: 10,
        reversalInterval: 10,
        reversalWarnDuration: 1.0,
        flowStart: 70,
        flowGainRate: 21,
        flowDrainRate: 13,
        hintText: "4-Node Array · Watch Reversal Tick & Vent Surges",
        hintDuration: 3.5,
      }),
    ]),

    PARTICLE_COUNT: 52,
    MARINE_SNOW_COUNT: 42,
  });
})();

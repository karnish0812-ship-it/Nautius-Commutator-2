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

    // Centered two-node commutator rig
    RIG: Object.freeze({
      x: 640,
      y: 376,
      outerRadius: 156,
      rotorRadius: 118,
      hubRadius: 34,
      spinSpeed: 1.35,
      brushOffset: 148,
      brushWidth: 34,
      brushHeight: 54,
    }),

    PARTICLE_COUNT: 52,
    MARINE_SNOW_COUNT: 42,
  });
})();

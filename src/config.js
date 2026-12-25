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
      abyssTop: "#020a14",
      abyssMid: "#041626",
      abyssBottom: "#020b14",
      wallFar: "#051929",
      wallNear: "#030f1a",
      cyan: "#2cf6e8",
      cyanSoft: "rgba(44, 246, 232, 0.22)",
      copper: "#e87a2d",
      copperHot: "#ffc178",
      copperDark: "#5e2b11",
      danger: "#ff4d6d",
    }),

    VENTS: Object.freeze([
      { x: 190, y: 690, width: 88, height: 150, intensity: 1.0 },
      { x: 640, y: 702, width: 124, height: 170, intensity: 1.15 },
      { x: 1090, y: 688, width: 92, height: 145, intensity: 0.95 },
    ]),

    ROTORS: Object.freeze([
      { x: 350, y: 390, radius: 68, speed: 0.85, blades: 6, phase: 0.0 },
      { x: 640, y: 340, radius: 104, speed: -0.62, blades: 8, phase: 0.35 },
      { x: 930, y: 390, radius: 68, speed: 0.85, blades: 6, phase: 0.7 },
    ]),

    PARTICLE_COUNT: 56,
    MARINE_SNOW_COUNT: 48,
  });
})();

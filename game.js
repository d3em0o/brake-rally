const TRACK_PATH =
  "M 168 356 C 110 224 237 108 407 128 C 557 146 587 265 711 211 C 850 151 940 284 850 392 C 764 496 620 499 522 424 C 421 347 365 526 239 471 C 134 425 197 389 168 356 Z";

const MAX_EVENTS = 12;
const HAZARD_KINDS = ["fire", "barrier", "oil", "rocks"];
const HAZARD_LABELS = {
  fire: "Fire",
  barrier: "Barricade",
  oil: "Oil spill",
  rocks: "Rock fall",
};

const DIFFICULTY_SETTINGS = {
  easy: {
    label: "Easy",
    speed: 196,
    firstDelay: [1350, 2600],
    nextDelay: [1700, 4300],
    distanceRange: [300, 390],
    crashDistance: 38,
    anchorCount: 56,
  },
  intermediate: {
    label: "Intermediate",
    speed: 265,
    firstDelay: [1150, 2150],
    nextDelay: [1250, 3000],
    distanceRange: [185, 250],
    crashDistance: 48,
    anchorCount: 72,
  },
  hard: {
    label: "Hard",
    speed: 345,
    firstDelay: [1050, 1750],
    nextDelay: [1050, 2100],
    distanceRange: [92, 136],
    crashDistance: 58,
    anchorCount: 96,
  },
};

const els = {
  trackCard: document.querySelector("#track-card"),
  trackRoad: document.querySelector("#track-road"),
  trackShoulder: document.querySelector("#track-shoulder"),
  trackLine: document.querySelector("#track-line"),
  car: document.querySelector("#race-car"),
  hazard: document.querySelector("#hazard"),
  burst: document.querySelector("#burst"),
  readyPanel: document.querySelector("#ready-panel"),
  startPractice: document.querySelector("#start-practice"),
  restart: document.querySelector("#restart"),
  gasButton: document.querySelector("#gas-button"),
  gasLabel: document.querySelector("#gas-label"),
  message: document.querySelector("#message"),
  eventLabel: document.querySelector("#event-label"),
  stops: document.querySelector("#stops"),
  crashes: document.querySelector("#crashes"),
  avgStop: document.querySelector("#avg-stop"),
  accuracy: document.querySelector("#accuracy"),
  progressBar: document.querySelector("#progress-bar"),
  levelButtons: [...document.querySelectorAll("[data-level]")],
};

els.trackRoad.setAttribute("d", TRACK_PATH);
els.trackShoulder.setAttribute("d", TRACK_PATH);
els.trackLine.setAttribute("d", TRACK_PATH);

const state = {
  gameState: "idle",
  difficulty: "easy",
  length: 1,
  progress: 0,
  speed: 0,
  holding: false,
  hazard: null,
  nextHazardAt: 0,
  lastTime: null,
  falseBrakeAt: 0,
  recentAnchorIndexes: [],
  anchorPhase: 0,
  metrics: {
    stops: 0,
    crashes: 0,
    falseBrakes: 0,
    events: 0,
    reactionTotal: 0,
  },
};

function randomBetween([min, max]) {
  return min + Math.random() * Math.max(0, max - min);
}

function hazardDistance(from, to, length) {
  return (to - from + length) % length;
}

function formatReaction() {
  if (state.metrics.stops === 0) {
    return "--";
  }
  return `${Math.round(state.metrics.reactionTotal / state.metrics.stops)} ms`;
}

function setMessage(text) {
  els.message.textContent = text;
}

function updateMetrics() {
  const completion = Math.min(100, Math.round((state.metrics.events / MAX_EVENTS) * 100));
  const accuracy =
    state.metrics.events === 0
      ? 100
      : Math.round((state.metrics.stops / state.metrics.events) * 100);
  const liveEvent = state.hazard && state.hazard.status === "live" ? 1 : 0;
  const level = DIFFICULTY_SETTINGS[state.difficulty].label;

  els.stops.textContent = state.metrics.stops;
  els.crashes.textContent = state.metrics.crashes;
  els.avgStop.textContent = formatReaction();
  els.accuracy.textContent = `${accuracy}%`;
  els.progressBar.style.width = `${completion}%`;
  els.progressBar.parentElement.setAttribute("aria-label", `${completion}% complete`);
  els.eventLabel.textContent = `${level} - Event ${Math.min(
    state.metrics.events + liveEvent,
    MAX_EVENTS,
  )} of ${MAX_EVENTS}`;
}

function scheduleHazard(now, first = false) {
  const settings = DIFFICULTY_SETTINGS[state.difficulty];
  state.nextHazardAt = now + randomBetween(first ? settings.firstDelay : settings.nextDelay);
}

function pickHazardDistance(progress, length) {
  const settings = DIFFICULTY_SETTINGS[state.difficulty];
  const [minDistance, maxDistance] = settings.distanceRange;
  const step = length / settings.anchorCount;
  const allPotentialSpots = Array.from({ length: settings.anchorCount }, (_, index) => {
    const baseDistance = (state.anchorPhase + index * step) % length;
    return {
      index,
      baseDistance,
      ahead: hazardDistance(progress, baseDistance, length),
    };
  }).filter((spot) => spot.ahead >= minDistance && spot.ahead <= maxDistance);

  const freshSpots = allPotentialSpots.filter(
    (spot) => !state.recentAnchorIndexes.includes(spot.index),
  );
  const spots = freshSpots.length > 0 ? freshSpots : allPotentialSpots;

  if (spots.length > 0) {
    const chosen = spots[Math.floor(Math.random() * spots.length)];
    const jitter = (Math.random() * 2 - 1) * step * 0.42;
    state.recentAnchorIndexes = [chosen.index, ...state.recentAnchorIndexes].slice(0, 8);
    return (chosen.baseDistance + jitter + length) % length;
  }

  return (progress + randomBetween(settings.distanceRange)) % length;
}

function resetMetrics() {
  state.metrics = {
    stops: 0,
    crashes: 0,
    falseBrakes: 0,
    events: 0,
    reactionTotal: 0,
  };
}

function positionElement(el, point, angle = 0) {
  el.style.left = `${point.x / 10}%`;
  el.style.top = `${point.y / 6.2}%`;
  el.style.transform = `translate(-50%, -50%) rotate(${angle}deg)`;
}

function showHazard() {
  if (!state.hazard) {
    els.hazard.className = "hazard";
    els.hazard.setAttribute("aria-hidden", "true");
    return;
  }

  const point = els.trackRoad.getPointAtLength(state.hazard.distance % state.length);
  const ahead = els.trackRoad.getPointAtLength((state.hazard.distance + 4) % state.length);
  const angle = (Math.atan2(ahead.y - point.y, ahead.x - point.x) * 180) / Math.PI;

  els.hazard.className = `hazard visible hazard-${state.hazard.kind} hazard-${state.hazard.status}`;
  els.hazard.setAttribute("aria-hidden", "false");
  els.hazard.setAttribute("aria-label", `${HAZARD_LABELS[state.hazard.kind]} hazard`);
  positionElement(els.hazard, point, angle);
}

function clearHazardSoon(delay) {
  window.setTimeout(() => {
    state.hazard = null;
    els.hazard.className = "hazard";
    els.hazard.setAttribute("aria-hidden", "true");
    els.burst.classList.remove("visible");

    if (state.metrics.events >= MAX_EVENTS) {
      state.gameState = "finished";
      state.holding = false;
      state.speed = 0;
      els.readyPanel.classList.remove("hidden");
      els.readyPanel.querySelector("h2").textContent = "Session complete";
      els.readyPanel.querySelector("p").textContent =
        `${state.metrics.stops} safe stops, ${state.metrics.crashes} crashes, ` +
        `${state.metrics.falseBrakes} early releases.`;
      els.startPractice.textContent = "Play again";
      setMessage("Session complete. Nice brakes.");
    } else {
      scheduleHazard(performance.now());
    }

    updateMetrics();
  }, delay);
}

function resetGame() {
  state.length = els.trackRoad.getTotalLength();
  state.progress = state.length * 0.03;
  state.speed = 0;
  state.holding = false;
  state.hazard = null;
  state.falseBrakeAt = 0;
  state.recentAnchorIndexes = [];
  state.anchorPhase = Math.random() * state.length;
  state.lastTime = null;
  state.gameState = "playing";
  resetMetrics();
  scheduleHazard(performance.now(), true);
  els.readyPanel.classList.add("hidden");
  els.startPractice.textContent = "Start practice";
  els.restart.textContent = "Restart";
  setMessage(`${DIFFICULTY_SETTINGS[state.difficulty].label} level. Hold to drive.`);
  updateMetrics();
  showHazard();
}

function setDifficulty(level) {
  state.difficulty = level;
  state.gameState = "idle";
  state.holding = false;
  state.hazard = null;
  state.speed = 0;
  state.recentAnchorIndexes = [];
  state.anchorPhase = Math.random() * state.length;
  resetMetrics();

  for (const button of els.levelButtons) {
    const selected = button.dataset.level === level;
    button.classList.toggle("selected", selected);
    button.setAttribute("aria-pressed", selected ? "true" : "false");
  }

  els.readyPanel.classList.remove("hidden");
  els.readyPanel.querySelector("h2").textContent = "Hold the track to drive.";
  els.readyPanel.querySelector("p").textContent =
    "When a real road hazard appears, let go before the car reaches it.";
  els.restart.textContent = "Start";
  setMessage(`${DIFFICULTY_SETTINGS[level].label} level selected.`);
  updateMetrics();
  showHazard();
}

function startHold() {
  if (state.gameState === "idle" || state.gameState === "finished") {
    resetGame();
  }

  state.holding = true;
  els.trackCard.classList.add("is-driving");
  els.gasButton.classList.add("pressed");
  els.car.classList.add("car-running");
  els.gasLabel.textContent = "Driving";
}

function stopHold() {
  if (!state.holding) {
    return;
  }

  const now = performance.now();
  state.holding = false;
  els.trackCard.classList.remove("is-driving");
  els.gasButton.classList.remove("pressed");
  els.car.classList.remove("car-running");
  els.gasLabel.textContent = "Hold to drive";

  if (state.gameState === "playing" && state.hazard && state.hazard.status === "live") {
    const reaction = now - state.hazard.createdAt;
    state.hazard.status = "saved";
    state.metrics.stops += 1;
    state.metrics.events += 1;
    state.metrics.reactionTotal += reaction;
    setMessage(`Good stop: ${Math.round(reaction)} ms`);
    showHazard();
    updateMetrics();
    clearHazardSoon(850);
    return;
  }

  if (
    state.gameState === "playing" &&
    now - state.falseBrakeAt > 1200 &&
    state.metrics.events < MAX_EVENTS
  ) {
    state.falseBrakeAt = now;
    state.metrics.falseBrakes += 1;
    setMessage("Coast is clear. Keep holding when it is safe.");
    updateMetrics();
  }
}

function tick(now) {
  const lastTime = state.lastTime ?? now;
  const dt = Math.min(0.04, (now - lastTime) / 1000);
  const activeSettings = DIFFICULTY_SETTINGS[state.difficulty];
  const canDrive =
    state.gameState === "playing" &&
    state.holding &&
    (!state.hazard || (state.hazard.status !== "saved" && state.hazard.status !== "crashed"));
  const targetSpeed = canDrive ? activeSettings.speed : 0;

  state.lastTime = now;
  state.speed += (targetSpeed - state.speed) * Math.min(1, dt * 8);
  state.progress = (state.progress + state.speed * dt) % state.length;

  if (
    state.gameState === "playing" &&
    state.metrics.events < MAX_EVENTS &&
    !state.hazard &&
    state.holding &&
    now >= state.nextHazardAt
  ) {
    const kind = HAZARD_KINDS[Math.floor(Math.random() * HAZARD_KINDS.length)];
    state.hazard = {
      id: now,
      kind,
      distance: pickHazardDistance(state.progress, state.length),
      createdAt: now,
      status: "live",
    };
    setMessage(`${HAZARD_LABELS[kind]} ahead. Release now.`);
    showHazard();
    updateMetrics();
  }

  if (state.gameState === "playing" && state.hazard && state.hazard.status === "live") {
    const remaining = hazardDistance(state.progress, state.hazard.distance, state.length);

    if (remaining < activeSettings.crashDistance && state.holding) {
      const point = els.trackRoad.getPointAtLength(state.hazard.distance % state.length);
      state.hazard.status = "crashed";
      state.metrics.crashes += 1;
      state.metrics.events += 1;
      state.holding = false;
      state.speed = 0;
      els.trackCard.classList.remove("is-driving");
      els.gasButton.classList.remove("pressed");
      els.car.classList.remove("car-running");
      els.gasLabel.textContent = "Hold to drive";
      els.burst.classList.add("visible");
      positionElement(els.burst, point);
      setMessage("Crash. Release sooner next time.");
      showHazard();
      updateMetrics();
      clearHazardSoon(1150);
    }
  }

  const point = els.trackRoad.getPointAtLength(state.progress);
  const ahead = els.trackRoad.getPointAtLength((state.progress + 5) % state.length);
  const angle = (Math.atan2(ahead.y - point.y, ahead.x - point.x) * 180) / Math.PI;
  positionElement(els.car, point, angle);

  requestAnimationFrame(tick);
}

function handlePointerDown(event) {
  event.preventDefault();
  startHold();
}

els.trackCard.addEventListener("pointerdown", handlePointerDown);
els.gasButton.addEventListener("pointerdown", handlePointerDown);
els.restart.addEventListener("click", resetGame);
els.startPractice.addEventListener("pointerdown", (event) => event.stopPropagation());
els.startPractice.addEventListener("click", resetGame);
window.addEventListener("pointerup", stopHold);
window.addEventListener("pointercancel", stopHold);

for (const button of els.levelButtons) {
  button.addEventListener("click", () => setDifficulty(button.dataset.level));
}

state.length = els.trackRoad.getTotalLength();
state.progress = state.length * 0.03;
state.anchorPhase = Math.random() * state.length;
updateMetrics();
requestAnimationFrame(tick);

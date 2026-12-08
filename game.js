(() => {
  "use strict";

  const canvas = document.querySelector("#game");
  const ctx = canvas.getContext("2d");
  const ui = {
    score: document.querySelector("#score"),
    best: document.querySelector("#best-score"),
    combo: document.querySelector("#combo"),
    comboHint: document.querySelector("#combo-hint"),
    wave: document.querySelector("#wave"),
    timer: document.querySelector("#timer"),
    health: document.querySelector("#health-pips"),
    menuControls: document.querySelector("#menu-controls"),
    colorOptions: document.querySelector("#color-options"),
    difficultyOptions: document.querySelector("#difficulty-options"),
    boostHud: document.querySelector("#boost-hud"),
    boostBar: document.querySelector("#boost-bar"),
    boostTime: document.querySelector("#boost-time"),
    overlay: document.querySelector("#overlay"),
    title: document.querySelector("#overlay-title"),
    credit: document.querySelector("#overlay-credit"),
    copy: document.querySelector("#overlay-copy"),
    primary: document.querySelector("#primary-button"),
    primaryLabel: document.querySelector("#primary-label"),
    menuButton: document.querySelector("#menu-button"),
    sound: document.querySelector("#sound-button"),
    soundLabel: document.querySelector("#sound-label"),
    pause: document.querySelector("#pause-button"),
    toast: document.querySelector("#toast")
  };
  const colors = {
    cyan: "#62f5e3",
    pink: "#ff4d9d",
    blue: "#7998ff",
    red: "#FF2A4B",
    gold: "#FFD700",
    green: "#00FF88",
    white: "#eaf3ff"
  };
  const bikeColors = [
    { id: "blue", label: "Blue", hex: "#56a8ff" },
    { id: "green", label: "Green", hex: "#65ff9a" },
    { id: "yellow", label: "Yellow", hex: "#ffe05a" },
    { id: "pink", label: "Pink", hex: "#ff4d9d" },
    { id: "red", label: "Red", hex: "#ff5252" }
  ];
  const difficultyProfiles = {
    easy: { maxEnemies: 15, intervalScale: 1.16, speedScale: 0.98, sizeScale: 0.98, bombsPerWave: 4 },
    medium: { maxEnemies: 24, intervalScale: 0.92, speedScale: 1.13, sizeScale: 1.04, bombsPerWave: 6 },
    hard: { maxEnemies: 34, intervalScale: 0.72, speedScale: 1.28, sizeScale: 1.13, bombsPerWave: 8 }
  };
  const settingsKey = "neon-breach-settings";
  const keys = new Set();
  const particles = [];
  const enemies = [];
  const pickups = [];
  const popups = [];
  const spawnWarnings = [];
  const bestKey = "neon-breach-best";
  const savedSettings = readSettings();
  let width = 0;
  let height = 0;
  let pixelRatio = 1;
  let state = "ready";
  let muted = false;
  let audioContext = null;
  let lastTime = 0;
  let elapsed = 0;
  let score = 0;
  let bestScore = readBestScore();
  let selectedColor = savedSettings.color;
  let selectedDifficulty = savedSettings.difficulty;
  let comboCount = 0;
  let comboTimer = 0;
  let spawnTimer = 0;
  let bombWaveTimer = 0;
  let bombWavePulse = 0;
  let nextSpawnEdge = 0;
  let pickupTimer = 0;
  let goldTimer = 0;
  let doubleScoreTimer = 0;
  let shake = 0;
  let toastTimer = 0;
  let player = makePlayer();

  function makePlayer() {
    return {
      x: width / 2,
      y: height / 2,
      vx: 0,
      vy: 0,
      radius: 11,
      health: 3,
      invulnerable: 0,
      dashTime: 0,
      dashCooldown: 0,
      dashX: 0,
      dashY: -1,
      angle: -Math.PI / 2,
      trail: []
    };
  }

  function readBestScore() {
    try {
      return Number(localStorage.getItem(bestKey)) || 0;
    } catch {
      return 0;
    }
  }

  function readSettings() {
    try {
      const saved = JSON.parse(localStorage.getItem(settingsKey) || "{}");
      return {
        color: bikeColors.some((option) => option.id === saved.color) ? saved.color : "blue",
        difficulty: Object.prototype.hasOwnProperty.call(difficultyProfiles, saved.difficulty) ? saved.difficulty : "medium"
      };
    } catch {
      return { color: "blue", difficulty: "medium" };
    }
  }

  function saveSettings() {
    try {
      localStorage.setItem(settingsKey, JSON.stringify({
        color: selectedColor,
        difficulty: selectedDifficulty
      }));
    } catch {
      showToast("SETTINGS COULD NOT BE SAVED");
    }
  }

  function bikeColor() {
    return bikeColors.find((option) => option.id === selectedColor)?.hex ?? bikeColors[0].hex;
  }

  function rgba(hex, alpha) {
    const value = Number.parseInt(hex.slice(1), 16);
    const red = (value >> 16) & 255;
    const green = (value >> 8) & 255;
    const blue = value & 255;
    return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
  }

  function syncMenuControls() {
    ui.colorOptions.querySelectorAll("[data-color]").forEach((button) => {
      const selected = button.dataset.color === selectedColor;
      button.classList.toggle("selected", selected);
      button.setAttribute("aria-pressed", String(selected));
    });
    const accent = bikeColor();
    document.documentElement.style.setProperty("--bike-accent", accent);
    document.documentElement.style.setProperty("--bike-accent-soft", rgba(accent, 0.34));
    document.documentElement.style.setProperty("--bike-accent-glow", rgba(accent, 0.12));
    ui.difficultyOptions.querySelectorAll("[data-difficulty]").forEach((button) => {
      const selected = button.dataset.difficulty === selectedDifficulty;
      button.classList.toggle("selected", selected);
      button.setAttribute("aria-pressed", String(selected));
    });
  }

  function saveBestScore() {
    try {
      localStorage.setItem(bestKey, String(bestScore));
    } catch {
      showToast("BEST SCORE COULD NOT BE SAVED");
    }
  }

  function resize() {
    const rect = canvas.getBoundingClientRect();
    pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    width = Math.max(1, rect.width);
    height = Math.max(1, rect.height);
    canvas.width = Math.round(width * pixelRatio);
    canvas.height = Math.round(height * pixelRatio);
    ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    if (state === "ready") {
      player.x = width / 2;
      player.y = height / 2;
    } else {
      player.x = clamp(player.x, player.radius, width - player.radius);
      player.y = clamp(player.y, player.radius, height - player.radius);
    }
    draw();
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function random(min, max) {
    return min + Math.random() * (max - min);
  }

  function setState(next) {
    state = next;
    ui.overlay.classList.toggle("hidden", next === "running");
    ui.menuControls.hidden = next !== "ready";
    ui.menuButton.hidden = next !== "paused" && next !== "gameover";
    ui.credit.hidden = next !== "ready";
    if (next === "ready") {
      ui.title.innerHTML = "AUEB<br><em>CONTAINMENT</em>";
      ui.copy.textContent = "The lab is overrun. Stay moving, collect energy cells, and make it out in one piece.";
      ui.primaryLabel.textContent = "START RUN";
    } else if (next === "paused") {
      ui.title.innerHTML = "TIME<br><em>FROZEN.</em>";
      ui.copy.textContent = "Catch your breath, runner. The breach will still be here when you are ready.";
      ui.primaryLabel.textContent = "RESUME RUN";
    } else if (next === "gameover") {
      ui.title.innerHTML = "RUN<br><em>TERMINATED.</em>";
      ui.copy.textContent = `You scored ${formatScore(score)}. The lab has a new record to beat.`;
      ui.primaryLabel.textContent = "RUN IT BACK";
    }
    ui.pause.innerHTML = next === "paused"
      ? "▶ <span>RESUME</span>"
      : "Ⅱ <span>PAUSE</span>";
    ui.pause.setAttribute("aria-label", next === "paused" ? "Resume game" : "Pause game");
    draw();
  }

  function formatScore(value) {
    return String(Math.floor(value)).padStart(6, "0");
  }

  function startRun() {
    score = 0;
    elapsed = 0;
    comboCount = 0;
    comboTimer = 0;
    spawnTimer = 0.85;
    bombWaveTimer = 10;
    bombWavePulse = 0;
    nextSpawnEdge = Math.floor(random(0, 4));
    pickupTimer = 4;
    goldTimer = random(13, 19);
    doubleScoreTimer = 0;
    shake = 0;
    enemies.length = 0;
    pickups.length = 0;
    spawnWarnings.length = 0;
    particles.length = 0;
    popups.length = 0;
    player = makePlayer();
    updateHud();
    setState("running");
  }

  function returnToMenu() {
    score = 0;
    elapsed = 0;
    comboCount = 0;
    comboTimer = 0;
    spawnTimer = 0;
    bombWaveTimer = 0;
    bombWavePulse = 0;
    pickupTimer = 0;
    goldTimer = 0;
    doubleScoreTimer = 0;
    shake = 0;
    enemies.length = 0;
    pickups.length = 0;
    spawnWarnings.length = 0;
    particles.length = 0;
    popups.length = 0;
    player = makePlayer();
    ui.toast.classList.remove("show");
    toastTimer = 0;
    updateHud();
    setState("ready");
  }

  function togglePause() {
    if (state === "running") setState("paused");
    else if (state === "paused") setState("running");
  }

  function dash(targetX, targetY) {
    if (state !== "running" || player.dashCooldown > 0) return;
    let dx = targetX ?? movementX();
    let dy = targetY ?? movementY();
    if (targetX === undefined && dx === 0 && dy === 0) dy = -1;
    let length = Math.hypot(dx, dy);
    if (length === 0) {
      dx = 0;
      dy = -1;
      length = 1;
    }
    player.dashX = dx / length;
    player.dashY = dy / length;
    player.dashTime = 0.18;
    player.dashCooldown = 1.05;
    player.invulnerable = Math.max(player.invulnerable, 0.55);
    player.vx = player.dashX * 690;
    player.vy = player.dashY * 690;
    burst(player.x, player.y, bikeColor(), 12, 150);
    soundEffect(420, 0.12, "triangle", 0.18);
  }

  function movementX() {
    return (keys.has("ArrowRight") || keys.has("KeyD") ? 1 : 0)
      - (keys.has("ArrowLeft") || keys.has("KeyA") ? 1 : 0);
  }

  function movementY() {
    return (keys.has("ArrowDown") || keys.has("KeyS") ? 1 : 0)
      - (keys.has("ArrowUp") || keys.has("KeyW") ? 1 : 0);
  }

  function scheduleEnemySpawn(edgeOverride, isBombWave = false) {
    const edge = edgeOverride ?? nextSpawnEdge;
    nextSpawnEdge = (nextSpawnEdge + 1) % 4;
    const inset = 18;
    const warning = {
      edge,
      x: edge < 2 ? random(inset, Math.max(inset + 1, width - inset)) : edge === 2 ? inset : width - inset,
      y: edge >= 2 ? random(inset, Math.max(inset + 1, height - inset)) : edge === 0 ? inset : height - inset,
      life: 0.72,
      maxLife: 0.72,
      phase: random(0, Math.PI * 2),
      isBombWave
    };
    spawnWarnings.push(warning);
  }

  function triggerBombWave(profile) {
    const waveBombCount = Math.min(profile.bombsPerWave + Math.floor(elapsed / 20), profile.bombsPerWave + 8);
    for (let i = 0; i < waveBombCount; i += 1) {
      scheduleEnemySpawn(i % 4, true);
    }
    bombWavePulse = 0.9;
    showToast("BOMB WAVE INBOUND");
    soundEffect(280, 0.2, "sawtooth", 0.08);
    soundEffect(560, 0.24, "square", 0.055);
  }

  function spawnEnemy(warning) {
    const edgeInset = 12;
    const x = warning.edge === 2 ? -edgeInset : warning.edge === 3 ? width + edgeInset : warning.x;
    const y = warning.edge === 0 ? -edgeInset : warning.edge === 1 ? height + edgeInset : warning.y;
    const wave = Math.floor(elapsed / 12) + 1;
    const profile = difficultyProfiles[selectedDifficulty];
    const radius = Math.min(28, random(9, 12) + (wave - 1) * 0.62 + elapsed / 72) * profile.sizeScale;
    const speed = (random(50, 64) + wave * 3.4 + elapsed * 0.13) * profile.speedScale;
    const direction = Math.atan2(player.y - y, player.x - x);
    enemies.push({
      x,
      y,
      vx: Math.cos(direction) * speed * 0.42,
      vy: Math.sin(direction) * speed * 0.42,
      radius,
      speed,
      phase: random(0, Math.PI * 2)
    });
  }

  function updateSpawnWarnings(dt, maxEnemies) {
    for (let i = spawnWarnings.length - 1; i >= 0; i -= 1) {
      const warning = spawnWarnings[i];
      warning.life -= dt;
      warning.phase += dt * 10;
      if (warning.life <= 0) {
        spawnWarnings.splice(i, 1);
        if (warning.isBombWave && enemies.length >= 56) enemies.shift();
        if (warning.isBombWave || enemies.length < maxEnemies) spawnEnemy(warning);
      }
    }
  }

  function spawnPickup(type = "heart") {
    const margin = 32;
    pickups.push({
      x: random(margin, Math.max(margin + 1, width - margin)),
      y: random(margin, Math.max(margin + 1, height - margin)),
      phase: random(0, Math.PI * 2),
      radius: type === "gold" ? 11 : 9,
      type
    });
  }

  function burst(x, y, color, amount, speed = 100) {
    for (let i = 0; i < amount; i += 1) {
      const angle = random(0, Math.PI * 2);
      const velocity = random(speed * 0.25, speed);
      particles.push({
        x,
        y,
        vx: Math.cos(angle) * velocity,
        vy: Math.sin(angle) * velocity,
        life: random(0.2, 0.55),
        maxLife: 0.55,
        size: random(1.5, 3.5),
        color
      });
    }
  }

  function addPopup(x, y, text, color = colors.cyan) {
    popups.push({ x, y, text, color, life: 0.85 });
  }

  function showToast(message) {
    ui.toast.textContent = message;
    ui.toast.classList.add("show");
    toastTimer = 1.25;
  }

  function soundEffect(frequency, duration = 0.12, type = "sine", volume = 0.12) {
    if (muted) return;
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return;
      audioContext ||= new AudioContextClass();
      if (audioContext.state === "suspended") void audioContext.resume();
      const oscillator = audioContext.createOscillator();
      const gain = audioContext.createGain();
      const now = audioContext.currentTime;
      oscillator.type = type;
      oscillator.frequency.setValueAtTime(frequency, now);
      oscillator.frequency.exponentialRampToValueAtTime(Math.max(45, frequency * 0.55), now + duration);
      gain.gain.setValueAtTime(volume, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
      oscillator.connect(gain);
      gain.connect(audioContext.destination);
      oscillator.start(now);
      oscillator.stop(now + duration);
    } catch (error) {
      console.warn("Web Audio sound effect could not play.", error);
    }
  }

  function update(dt) {
    if (state !== "running") return;
    elapsed += dt;
    const wave = Math.floor(elapsed / 12) + 1;
    const profile = difficultyProfiles[selectedDifficulty];
    const maxEnemies = Math.min(50, profile.maxEnemies + Math.floor(elapsed / 12) * 2);
    bombWaveTimer -= dt;
    while (bombWaveTimer <= 0) {
      triggerBombWave(profile);
      bombWaveTimer += 10;
    }
    bombWavePulse = Math.max(0, bombWavePulse - dt);
    spawnTimer -= dt;
    if (spawnTimer <= 0 && enemies.length + spawnWarnings.length < maxEnemies) {
      scheduleEnemySpawn();
      const interval = Math.max(0.24, (1.6 - (wave - 1) * 0.065) * profile.intervalScale / (1 + elapsed / 115));
      spawnTimer = interval * random(0.82, 1.18);
    }
    updateSpawnWarnings(dt, maxEnemies);
    pickupTimer -= dt;
    if (pickupTimer <= 0 && pickups.length < 2) {
      spawnPickup();
      pickupTimer = random(7, 10);
    }
    goldTimer -= dt;
    if (goldTimer <= 0) {
      if (!pickups.some((pickup) => pickup.type === "gold")) spawnPickup("gold");
      goldTimer = random(16, 23);
    }
    doubleScoreTimer = Math.max(0, doubleScoreTimer - dt);
    if (comboTimer > 0) {
      comboTimer -= dt;
      if (comboTimer <= 0) comboCount = 0;
    }

    updatePlayer(dt);
    updateEnemies(dt);
    updatePickups(dt);
    updateEffects(dt);
    score += dt * (8 + Math.min(comboCount, 10) * 0.7) * (doubleScoreTimer > 0 ? 2 : 1);
    shake = Math.max(0, shake - dt * 30);
    updateHud();
  }

  function updatePlayer(dt) {
    const inputLength = Math.hypot(movementX(), movementY()) || 1;
    const inputX = movementX() / inputLength;
    const inputY = movementY() / inputLength;
    player.dashCooldown = Math.max(0, player.dashCooldown - dt);
    player.invulnerable = Math.max(0, player.invulnerable - dt);
    player.dashTime = Math.max(0, player.dashTime - dt);

    if (player.dashTime > 0) {
      player.vx = player.dashX * 690;
      player.vy = player.dashY * 690;
      if (Math.random() < 0.8) {
        particles.push({
          x: player.x + random(-4, 4),
          y: player.y + random(-4, 4),
          vx: random(-22, 22),
          vy: random(-22, 22),
          life: 0.2,
          maxLife: 0.2,
          size: random(2, 4),
          color: bikeColor()
        });
      }
    } else {
      const targetX = inputX * 215;
      const targetY = inputY * 215;
      const blend = 1 - Math.exp(-dt * 11);
      player.vx += (targetX - player.vx) * blend;
      player.vy += (targetY - player.vy) * blend;
    }

    player.x = clamp(player.x + player.vx * dt, player.radius + 3, width - player.radius - 3);
    player.y = clamp(player.y + player.vy * dt, player.radius + 3, height - player.radius - 3);
    const speed = Math.hypot(player.vx, player.vy);
    if (speed > 8) {
      const targetAngle = Math.atan2(player.vy, player.vx);
      const turn = Math.atan2(Math.sin(targetAngle - player.angle), Math.cos(targetAngle - player.angle));
      player.angle += turn * (1 - Math.exp(-dt * 13));
    }
    const lastTrailPoint = player.trail[player.trail.length - 1];
    if (!lastTrailPoint || Math.hypot(player.x - lastTrailPoint.x, player.y - lastTrailPoint.y) >= 3) {
      player.trail.push({ x: player.x, y: player.y, life: 2.5, maxLife: 2.5 });
    }
  }

  function updateEnemies(dt) {
    for (let i = enemies.length - 1; i >= 0; i -= 1) {
      const enemy = enemies[i];
      enemy.phase += dt * 5;
      const dx = player.x - enemy.x;
      const dy = player.y - enemy.y;
      const length = Math.hypot(dx, dy) || 1;
      enemy.vx += (dx / length * enemy.speed - enemy.vx) * Math.min(1, dt * 2.5);
      enemy.vy += (dy / length * enemy.speed - enemy.vy) * Math.min(1, dt * 2.5);
      enemy.x += enemy.vx * dt;
      enemy.y += enemy.vy * dt;

      const collision = player.radius + enemy.radius + 3;
      if (Math.hypot(player.x - enemy.x, player.y - enemy.y) < collision) {
        if (player.dashTime > 0) {
          enemies.splice(i, 1);
          const gained = 40 * scoreMultiplier();
          score += gained;
          comboCount += 1;
          comboTimer = 3.2;
          burst(enemy.x, enemy.y, colors.red, 15, 155);
          addPopup(enemy.x, enemy.y, `+${gained}`, colors.red);
          soundEffect(190, 0.16, "square", 0.09);
          shake = Math.max(shake, 3);
        } else if (player.invulnerable <= 0) {
          damagePlayer(enemy);
        }
      }
    }
  }

  function updatePickups(dt) {
    for (let i = pickups.length - 1; i >= 0; i -= 1) {
      const pickup = pickups[i];
      pickup.phase += dt * 3;
      if (Math.hypot(player.x - pickup.x, player.y - pickup.y) < player.radius + pickup.radius + 4) {
        pickups.splice(i, 1);
        if (pickup.type === "gold") {
          doubleScoreTimer = 5;
          const gained = 100 * scoreMultiplier();
          score += gained;
          burst(pickup.x, pickup.y, colors.gold, 22, 145);
          addPopup(pickup.x, pickup.y, "2X ACTIVE!", colors.gold);
          soundEffect(960, 0.3, "triangle", 0.15);
        } else {
          const gained = 50 * scoreMultiplier();
          score += gained;
          comboCount += 1;
          comboTimer = 4;
          player.dashCooldown = 0;
          if (player.health < 3) player.health += 1;
          burst(pickup.x, pickup.y, colors.green, 18, 135);
          addPopup(pickup.x, pickup.y, `+${gained} HEAL`, colors.green);
          soundEffect(740, 0.22, "sine", 0.14);
        }
        updateHud();
      }
    }
  }

  function damagePlayer(source) {
    player.health -= 1;
    player.invulnerable = 1.15;
    shake = 10;
    const dx = player.x - source.x;
    const dy = player.y - source.y;
    const length = Math.hypot(dx, dy) || 1;
    player.vx = dx / length * 260;
    player.vy = dy / length * 260;
    comboCount = 0;
    comboTimer = 0;
    burst(player.x, player.y, colors.pink, 20, 165);
    soundEffect(125, 0.25, "sawtooth", 0.16);
    if (player.health <= 0) {
      player.health = 0;
      endRun();
    }
    updateHud();
  }

  function endRun() {
    if (Math.floor(score) > bestScore) {
      bestScore = Math.floor(score);
      saveBestScore();
    }
    soundEffect(260, 0.4, "triangle", 0.16);
    setState("gameover");
  }

  function multiplier() {
    return Math.min(5, 1 + Math.floor(comboCount / 3));
  }

  function scoreMultiplier() {
    return multiplier() * (doubleScoreTimer > 0 ? 2 : 1);
  }

  function updateEffects(dt) {
    for (let i = particles.length - 1; i >= 0; i -= 1) {
      const particle = particles[i];
      particle.life -= dt;
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
      particle.vx *= Math.exp(-dt * 2);
      particle.vy *= Math.exp(-dt * 2);
      if (particle.life <= 0) particles.splice(i, 1);
    }
    for (let i = popups.length - 1; i >= 0; i -= 1) {
      popups[i].life -= dt;
      popups[i].y -= dt * 28;
      if (popups[i].life <= 0) popups.splice(i, 1);
    }
    for (let i = player.trail.length - 1; i >= 0; i -= 1) {
      player.trail[i].life -= dt;
      if (player.trail[i].life <= 0) player.trail.splice(i, 1);
    }
    if (toastTimer > 0) {
      toastTimer -= dt;
      if (toastTimer <= 0) ui.toast.classList.remove("show");
    }
  }

  function updateHud() {
    ui.score.textContent = formatScore(score);
    ui.best.textContent = formatScore(bestScore);
    ui.combo.textContent = `x${multiplier()}`;
    ui.comboHint.textContent = comboCount > 0 ? `${comboCount} IN A ROW` : "BUILD IT UP";
    ui.wave.textContent = String(Math.floor(elapsed / 12) + 1).padStart(2, "0");
    const seconds = Math.floor(elapsed);
    ui.timer.textContent = `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
    [...ui.health.children].forEach((pip, index) => {
      pip.classList.toggle("empty", index >= player.health);
    });
    ui.boostHud.hidden = doubleScoreTimer <= 0;
    ui.boostBar.style.transform = `scaleX(${Math.max(0, doubleScoreTimer / 5)})`;
    ui.boostTime.textContent = `${doubleScoreTimer.toFixed(1)}s`;
  }

  function draw() {
    if (!ctx || !width || !height) return;
    ctx.clearRect(0, 0, width, height);
    const shakeX = shake > 0 ? random(-shake, shake) : 0;
    const shakeY = shake > 0 ? random(-shake, shake) : 0;
    ctx.save();
    ctx.translate(shakeX, shakeY);
    drawBackground();
    drawEdgeWarnings();
    drawTrail();
    pickups.forEach(drawPickup);
    enemies.forEach(drawEnemy);
    particles.forEach(drawParticle);
    drawPlayer();
    popups.forEach(drawPopup);
    ctx.restore();
  }

  function drawRadialBloom(x, y, color, radius, intensity) {
    const bloom = ctx.createRadialGradient(x, y, 0, x, y, radius);
    bloom.addColorStop(0, rgba(color, intensity));
    bloom.addColorStop(0.35, rgba(color, intensity * 0.4));
    bloom.addColorStop(1, rgba(color, 0));
    ctx.fillStyle = bloom;
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }

  function drawEdgeWarnings() {
    if (bombWavePulse > 0) {
      const progress = 1 - bombWavePulse / 0.9;
      const pulse = 0.55 + Math.sin(progress * Math.PI * 6) * 0.35;
      ctx.save();
      ctx.globalAlpha = (0.18 + pulse * 0.28) * (1 - progress * 0.28);
      ctx.strokeStyle = colors.red;
      ctx.lineWidth = 1.5;
      ctx.shadowColor = colors.red;
      ctx.shadowBlur = 12;
      ctx.strokeRect(14.5, 14.5, width - 29, height - 29);
      ctx.restore();
    }
    for (const warning of spawnWarnings) {
      const progress = 1 - warning.life / warning.maxLife;
      const pulse = 0.78 + Math.sin(warning.phase) * 0.22;
      ctx.save();
      ctx.translate(warning.x, warning.y);
      const inward = [Math.PI / 2, -Math.PI / 2, 0, Math.PI][warning.edge];
      ctx.rotate(inward);
      ctx.globalAlpha = (0.18 + progress * 0.58) * pulse;
      ctx.fillStyle = colors.red;
      ctx.strokeStyle = rgba(colors.red, 0.75);
      ctx.lineWidth = 0.8;
      ctx.shadowColor = colors.red;
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.moveTo(9, 0);
      ctx.lineTo(-5, -5);
      ctx.lineTo(-3, 0);
      ctx.lineTo(-5, 5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawBackground() {
    ctx.fillStyle = "#05050a";
    ctx.fillRect(-20, -20, width + 40, height + 40);
    const grid = 40;
    const parallaxX = ((width / 2 - player.x) * 0.035 + elapsed * 1.7) % grid;
    const parallaxY = ((height / 2 - player.y) * 0.035 + elapsed * 1.1) % grid;
    ctx.lineWidth = 1;
    ctx.strokeStyle = rgba(bikeColor(), 0.055);
    ctx.beginPath();
    for (let x = parallaxX - grid; x <= width + grid; x += grid) {
      ctx.moveTo(Math.round(x) + 0.5, 0);
      ctx.lineTo(Math.round(x) + 0.5, height);
    }
    for (let y = parallaxY - grid; y <= height + grid; y += grid) {
      ctx.moveTo(0, Math.round(y) + 0.5);
      ctx.lineTo(width, Math.round(y) + 0.5);
    }
    ctx.stroke();
    ctx.strokeStyle = rgba(bikeColor(), 0.1);
    ctx.beginPath();
    const majorStep = grid * 4;
    const majorOffsetX = ((width / 2 - player.x) * 0.02 + elapsed * 0.7) % majorStep;
    const majorOffsetY = ((height / 2 - player.y) * 0.02 + elapsed * 0.45) % majorStep;
    for (let x = majorOffsetX - majorStep; x <= width + majorStep; x += majorStep) {
      ctx.moveTo(Math.round(x) + 0.5, 0);
      ctx.lineTo(Math.round(x) + 0.5, height);
    }
    for (let y = majorOffsetY - majorStep; y <= height + majorStep; y += majorStep) {
      ctx.moveTo(0, Math.round(y) + 0.5);
      ctx.lineTo(width, Math.round(y) + 0.5);
    }
    ctx.stroke();
    ctx.strokeStyle = rgba(bikeColor(), 0.25);
    ctx.lineWidth = 1;
    ctx.strokeRect(12.5, 12.5, width - 25, height - 25);
    ctx.fillStyle = rgba(bikeColor(), 0.45);
    for (const [x, y, sx, sy] of [
      [12, 12, 1, 1],
      [width - 12, 12, -1, 1],
      [12, height - 12, 1, -1],
      [width - 12, height - 12, -1, -1]
    ]) {
      ctx.fillRect(x + sx * 4, y + sy * 4, sx * 13, sy * 2);
      ctx.fillRect(x + sx * 4, y + sy * 4, sx * 2, sy * 13);
    }
    const ambient = ctx.createRadialGradient(player.x, player.y, 8, player.x, player.y, Math.max(width, height) * 0.48);
    ambient.addColorStop(0, rgba(bikeColor(), 0.085));
    ambient.addColorStop(0.35, rgba(bikeColor(), 0.035));
    ambient.addColorStop(1, rgba(bikeColor(), 0));
    ctx.fillStyle = ambient;
    ctx.fillRect(0, 0, width, height);
    const vignette = ctx.createRadialGradient(width * 0.5, height * 0.48, Math.min(width, height) * 0.15, width * 0.5, height * 0.48, Math.max(width, height) * 0.72);
    vignette.addColorStop(0, "rgba(0, 0, 0, 0)");
    vignette.addColorStop(0.62, "rgba(0, 0, 0, 0.12)");
    vignette.addColorStop(1, "rgba(0, 0, 0, 0.78)");
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, width, height);
  }

  function drawPlayer() {
    if (player.invulnerable > 0 && Math.floor(player.invulnerable * 16) % 2 === 0) return;
    drawRadialBloom(player.x, player.y, bikeColor(), player.dashTime > 0 ? 52 : 38, player.dashTime > 0 ? 0.32 : 0.22);
    ctx.save();
    ctx.translate(player.x, player.y);
    ctx.rotate(player.angle);
    const color = bikeColor();
    ctx.shadowColor = color;
    ctx.shadowBlur = player.dashTime > 0 ? 24 : 14;
    ctx.fillStyle = "#111a27";
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-9.8, -3.2);
    ctx.lineTo(9.8, -3.2);
    ctx.quadraticCurveTo(13, -3.2, 13, 0);
    ctx.quadraticCurveTo(13, 3.2, 9.8, 3.2);
    ctx.lineTo(-9.8, 3.2);
    ctx.quadraticCurveTo(-13, 3.2, -13, 0);
    ctx.quadraticCurveTo(-13, -3.2, -9.8, -3.2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#080d16";
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.7;
    ctx.beginPath();
    ctx.ellipse(-10, 0, 3, 7, 0, 0, Math.PI * 2);
    ctx.ellipse(10, 0, 3, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.shadowColor = color;
    ctx.shadowBlur = 10;
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(-10, 0, 1.4, 0, Math.PI * 2);
    ctx.arc(10, 0, 1.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#152532";
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(16, 0);
    ctx.lineTo(7, -5);
    ctx.lineTo(-8, -4);
    ctx.lineTo(-14, -2);
    ctx.lineTo(-14, 2);
    ctx.lineTo(-8, 4);
    ctx.lineTo(7, 5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1.4;
    ctx.shadowColor = color;
    ctx.shadowBlur = 9;
    ctx.beginPath();
    ctx.moveTo(-6, 0);
    ctx.lineTo(9, 0);
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.fillStyle = "#f3fbff";
    ctx.fillRect(8, -1.3, 6, 2.6);
    ctx.fillStyle = color;
    ctx.fillRect(-8, -1, 10, 2);
    ctx.restore();
  }

  function drawTrail() {
    if (player.trail.length < 2) return;
    const points = player.trail;
    const samples = [];
    const subdivisions = 3;
    const interpolate = (a, b, c, d, t) => {
      const t2 = t * t;
      const t3 = t2 * t;
      return 0.5 * (
        2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3
      );
    };
    for (let i = 0; i < points.length - 1; i += 1) {
      const p0 = points[Math.max(0, i - 1)];
      const p1 = points[i];
      const p2 = points[i + 1];
      const p3 = points[Math.min(points.length - 1, i + 2)];
      for (let step = 0; step < subdivisions; step += 1) {
        const t = step / subdivisions;
        samples.push({
          x: interpolate(p0.x, p1.x, p2.x, p3.x, t),
          y: interpolate(p0.y, p1.y, p2.y, p3.y, t),
          life: p1.life + (p2.life - p1.life) * t,
          maxLife: p1.maxLife
        });
      }
    }
    samples.push(points[points.length - 1]);
    const left = [];
    const right = [];
    for (let i = 0; i < samples.length; i += 1) {
      const previous = samples[Math.max(0, i - 1)];
      const next = samples[Math.min(samples.length - 1, i + 1)];
      const dx = next.x - previous.x;
      const dy = next.y - previous.y;
      const length = Math.hypot(dx, dy) || 1;
      const fade = clamp(samples[i].life / samples[i].maxLife, 0, 1);
      const halfWidth = 0.18 + 4.8 * Math.pow(fade, 1.15);
      const normalX = -dy / length;
      const normalY = dx / length;
      left.push({ x: samples[i].x + normalX * halfWidth, y: samples[i].y + normalY * halfWidth });
      right.push({ x: samples[i].x - normalX * halfWidth, y: samples[i].y - normalY * halfWidth });
    }

    const traceRibbon = () => {
      ctx.beginPath();
      ctx.moveTo(left[0].x, left[0].y);
      for (let i = 1; i < left.length; i += 1) ctx.lineTo(left[i].x, left[i].y);
      for (let i = right.length - 1; i >= 0; i -= 1) ctx.lineTo(right[i].x, right[i].y);
      ctx.closePath();
    };
    const color = bikeColor();
    ctx.save();
    ctx.lineJoin = "round";
    traceRibbon();
    ctx.globalAlpha = 0.15;
    ctx.fillStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = 32;
    ctx.fill();
    ctx.globalAlpha = 0.18;
    ctx.shadowBlur = 17;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.shadowBlur = 0;
    const tail = samples[0];
    const head = samples[samples.length - 1];
    const gradient = Math.hypot(head.x - tail.x, head.y - tail.y) > 1
      ? ctx.createLinearGradient(tail.x, tail.y, head.x, head.y)
      : null;
    if (gradient) {
      gradient.addColorStop(0, rgba(color, 0.015));
      gradient.addColorStop(0.25, rgba(color, 0.1));
      gradient.addColorStop(1, rgba(color, 0.58));
      ctx.fillStyle = gradient;
    } else {
      ctx.fillStyle = color;
    }
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(samples[0].x, samples[0].y);
    for (let i = 1; i < samples.length; i += 1) ctx.lineTo(samples[i].x, samples[i].y);
    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.48;
    ctx.lineWidth = 0.9;
    ctx.shadowColor = color;
    ctx.shadowBlur = 8;
    ctx.stroke();
    ctx.restore();
  }

  function drawEnemy(enemy) {
    drawRadialBloom(enemy.x, enemy.y, colors.red, enemy.radius * 2.8, 0.22);
    ctx.save();
    ctx.translate(enemy.x, enemy.y);
    ctx.rotate(enemy.phase * 0.12);
    const spikeCount = 8;
    const toothBaseRadius = enemy.radius - 1;
    const toothTipRadius = enemy.radius + 4;
    const toothHalfAngle = 0.12;
    ctx.shadowColor = colors.red;
    ctx.shadowBlur = 8;
    ctx.fillStyle = colors.red;
    ctx.beginPath();
    for (let i = 0; i < spikeCount; i += 1) {
      const angle = (i / spikeCount) * Math.PI * 2;
      ctx.moveTo(Math.cos(angle - toothHalfAngle) * toothBaseRadius, Math.sin(angle - toothHalfAngle) * toothBaseRadius);
      ctx.lineTo(Math.cos(angle) * toothTipRadius, Math.sin(angle) * toothTipRadius);
      ctx.lineTo(Math.cos(angle + toothHalfAngle) * toothBaseRadius, Math.sin(angle + toothHalfAngle) * toothBaseRadius);
      ctx.closePath();
    }
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = "#16060A";
    ctx.beginPath();
    ctx.arc(0, 0, enemy.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = colors.red;
    ctx.lineWidth = 1.2;
    ctx.shadowColor = colors.red;
    ctx.shadowBlur = 7;
    ctx.beginPath();
    ctx.arc(0, 0, enemy.radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  function drawPickup(pickup) {
    const bob = Math.sin(pickup.phase) * 2;
    const glowColor = pickup.type === "gold" ? colors.gold : colors.green;
    drawRadialBloom(pickup.x, pickup.y + bob, glowColor, pickup.type === "gold" ? 38 : 30, pickup.type === "gold" ? 0.22 : 0.18);
    ctx.save();
    ctx.translate(pickup.x, pickup.y + bob);
    if (pickup.type === "gold") {
      const pulse = Math.sin(pickup.phase * 2) * 1.3;
      ctx.shadowColor = colors.gold;
      ctx.shadowBlur = 15;
      ctx.strokeStyle = "#fff0a1";
      ctx.lineWidth = 1.5;
      const goldGradient = ctx.createRadialGradient(-4, -5, 1, 0, 0, pickup.radius + pulse);
      goldGradient.addColorStop(0, "#fff6bd");
      goldGradient.addColorStop(0.38, colors.gold);
      goldGradient.addColorStop(1, "#a96413");
      ctx.fillStyle = goldGradient;
      ctx.beginPath();
      ctx.arc(0, 0, pickup.radius + pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.fillStyle = "#51340b";
      ctx.font = "bold 9px Arial, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("2x", 0, 0.5);
      ctx.textAlign = "left";
      ctx.textBaseline = "alphabetic";
    } else {
      ctx.shadowColor = colors.green;
      ctx.shadowBlur = 14;
      ctx.fillStyle = "#064b30";
      ctx.strokeStyle = colors.green;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, 8);
      ctx.bezierCurveTo(-3, 5, -10, 0, -9, -5);
      ctx.bezierCurveTo(-8, -10, -2, -10, 0, -6);
      ctx.bezierCurveTo(2, -10, 8, -10, 9, -5);
      ctx.bezierCurveTo(10, 0, 3, 5, 0, 8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 2.2;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(-4, -1);
      ctx.lineTo(4, -1);
      ctx.moveTo(0, -5);
      ctx.lineTo(0, 3);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawParticle(particle) {
    ctx.globalAlpha = Math.max(0, particle.life / particle.maxLife);
    ctx.fillStyle = particle.color;
    ctx.shadowColor = particle.color;
    ctx.shadowBlur = 8;
    ctx.fillRect(particle.x, particle.y, particle.size, particle.size);
    ctx.globalAlpha = 1;
    ctx.shadowBlur = 0;
  }

  function drawPopup(popup) {
    ctx.globalAlpha = Math.min(1, popup.life * 2);
    ctx.fillStyle = popup.color;
    ctx.font = "bold 11px Courier New, monospace";
    ctx.textAlign = "center";
    ctx.shadowColor = popup.color;
    ctx.shadowBlur = 8;
    ctx.fillText(popup.text, popup.x, popup.y);
    ctx.globalAlpha = 1;
    ctx.shadowBlur = 0;
    ctx.textAlign = "left";
  }

  function frame(time) {
    const dt = lastTime === 0 ? 0 : Math.min((time - lastTime) / 1000, 0.04);
    lastTime = time;
    update(dt);
    draw();
    requestAnimationFrame(frame);
  }

  ui.primary.addEventListener("click", () => {
    if (state === "ready" || state === "gameover") startRun();
    else if (state === "paused") setState("running");
  });
  ui.menuButton.addEventListener("click", returnToMenu);
  ui.colorOptions.addEventListener("click", (event) => {
    const option = event.target.closest("[data-color]");
    if (!option) return;
    selectedColor = option.dataset.color;
    syncMenuControls();
    saveSettings();
    draw();
  });
  ui.difficultyOptions.addEventListener("click", (event) => {
    const option = event.target.closest("[data-difficulty]");
    if (!option) return;
    selectedDifficulty = option.dataset.difficulty;
    syncMenuControls();
    saveSettings();
  });
  ui.pause.addEventListener("click", togglePause);
  ui.sound.addEventListener("click", () => {
    muted = !muted;
    ui.soundLabel.textContent = muted ? "SOUND OFF" : "SOUND ON";
    ui.sound.setAttribute("aria-label", muted ? "Turn sound on" : "Turn sound off");
    if (!muted) soundEffect(520, 0.1);
  });

  window.addEventListener("keydown", (event) => {
    const key = event.code;
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(key)) event.preventDefault();
    if (keys.has(key)) return;
    keys.add(key);
    if (key === "KeyP" || key === "Escape") togglePause();
    if (key === "Space" || key === "ShiftLeft" || key === "ShiftRight") dash();
    if (state === "ready" && ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "KeyW", "KeyA", "KeyS", "KeyD"].includes(key)) {
      startRun();
    }
  });
  window.addEventListener("keyup", (event) => keys.delete(event.code));
  window.addEventListener("blur", () => keys.clear());
  canvas.addEventListener("pointerdown", (event) => {
    if (state !== "running") return;
    const rect = canvas.getBoundingClientRect();
    dash(event.clientX - rect.left - player.x, event.clientY - rect.top - player.y);
  });
  window.addEventListener("resize", resize);

  ui.best.textContent = formatScore(bestScore);
  syncMenuControls();
  updateHud();
  resize();
  requestAnimationFrame(frame);
})();

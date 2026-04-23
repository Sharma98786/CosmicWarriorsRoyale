(function () {
  "use strict";

  const canvas = document.getElementById("game-canvas");
  const ctx = canvas.getContext("2d");
  const healthValue = document.getElementById("health-value");
  const shardValue = document.getElementById("shard-value");
  const weaponIcon = document.getElementById("weapon-icon");
  const healthPanel = document.querySelector(".hud-health");

  const WORLD_WIDTH = 2400;
  const WORLD_HEIGHT = 1400;
  const PLAYER_TOTAL = 30;
  const BOT_FIRE_INTERVAL = 1.8;

  const keys = new Set();
  const bullets = [];
  const shardPickups = [];
  const players = [];
  const pointer = { x: 0, y: 0 };

  let gamePaused = false;
  let lastFrameTime = 0;
  let lastBotShotAt = 0;
  let selectionCountdownId = null;

  class Player {
    constructor(name, x, y, color, isHuman) {
      this.name = name;
      this.x = x;
      this.y = y;
      this.radius = 18;
      this.color = color;
      this.isHuman = isHuman;
      this.health = 100;
      this.shardCount = 0;
      this.weapon = {
        name: "Basic Laser",
        damage: 10,
        cooldown: 0.22,
        projectileSpeed: 900
      };
      this.shieldActive = false;
      this.speedBoostActive = false;
      this.weaponEvolved = false;
      this.baseSpeed = isHuman ? 260 : 140;
      this.directionX = Math.random() * 2 - 1;
      this.directionY = Math.random() * 2 - 1;
      this.fireCooldown = 0;
      this.alive = true;
      this.statusTimers = {
        shield: 0,
        speed: 0,
        evolve: 0
      };
    }

    get moveSpeed() {
      return this.speedBoostActive ? this.baseSpeed * 2 : this.baseSpeed;
    }

    collectShard() {
      if (!this.alive) return;
      this.shardCount += 1;

      if (this.isHuman && this.shardCount === 5) {
        openShardChoiceMenu();
      }
    }

    takeDamage(amount, attacker) {
      if (!this.alive || this.shieldActive) return;

      this.health = Math.max(0, this.health - amount);

      if (this.health === 0) {
        this.eliminate(attacker);
      }
    }

    eliminate(attacker) {
      if (!this.alive) return;

      this.alive = false;

      for (let index = 0; index < this.shardCount; index += 1) {
        const angle = (Math.PI * 2 * index) / Math.max(1, this.shardCount);
        const distance = 20 + (index % 3) * 12;
        shardPickups.push({
          x: this.x + Math.cos(angle) * distance,
          y: this.y + Math.sin(angle) * distance,
          radius: 8
        });
      }

      this.shardCount = 0;

      if (attacker && attacker.alive) {
        attacker.collectShard();
      }
    }

    updateTimers(deltaTime) {
      if (this.statusTimers.shield > 0) {
        this.statusTimers.shield = Math.max(0, this.statusTimers.shield - deltaTime);
        this.shieldActive = this.statusTimers.shield > 0;
      }

      if (this.statusTimers.speed > 0) {
        this.statusTimers.speed = Math.max(0, this.statusTimers.speed - deltaTime);
        this.speedBoostActive = this.statusTimers.speed > 0;
      }

      if (this.statusTimers.evolve > 0) {
        this.statusTimers.evolve = Math.max(0, this.statusTimers.evolve - deltaTime);

        if (this.statusTimers.evolve === 0) {
          this.weaponEvolved = false;
          this.weapon.name = "Basic Laser";
          this.weapon.damage = 10;
          this.weapon.cooldown = 0.22;
        }
      }

      this.fireCooldown = Math.max(0, this.fireCooldown - deltaTime);
    }

    fireAt(targetX, targetY) {
      if (!this.alive || this.fireCooldown > 0) return;

      const dx = targetX - this.x;
      const dy = targetY - this.y;
      const distance = Math.hypot(dx, dy) || 1;

      bullets.push({
        x: this.x,
        y: this.y,
        radius: 4,
        vx: (dx / distance) * this.weapon.projectileSpeed,
        vy: (dy / distance) * this.weapon.projectileSpeed,
        damage: this.weapon.damage,
        owner: this
      });

      this.fireCooldown = this.weapon.cooldown;
    }
  }

  function createStatusBars() {
    const healthWrapper = document.createElement("div");
    const healthBar = document.createElement("div");
    const shieldWrapper = document.createElement("div");
    const shieldBar = document.createElement("div");

    healthWrapper.id = "health-bar";
    healthWrapper.className = "status-bar";
    healthBar.id = "health-bar-fill";
    healthBar.className = "status-bar-fill";

    shieldWrapper.id = "shield-bar";
    shieldWrapper.className = "status-bar shield-bar";
    shieldBar.id = "shield-bar-fill";
    shieldBar.className = "status-bar-fill shield-bar-fill";

    healthWrapper.appendChild(healthBar);
    shieldWrapper.appendChild(shieldBar);
    healthPanel.appendChild(healthWrapper);
    healthPanel.appendChild(shieldWrapper);

    return { healthBar, shieldBar };
  }

  function createShardMenu() {
    const overlay = document.createElement("div");
    const panel = document.createElement("div");
    const title = document.createElement("h2");
    const subtitle = document.createElement("p");
    const countdown = document.createElement("p");
    const buttonRow = document.createElement("div");
    const options = [
      {
        label: "Evolve Weapon",
        description: "Laser damage becomes 50 for 30 seconds.",
        choose: () => {
          player.weaponEvolved = true;
          player.weapon.name = "Evolved Laser";
          player.weapon.damage = 50;
          player.weapon.cooldown = 0.18;
          player.statusTimers.evolve = 30;
        }
      },
      {
        label: "Legendary Shield",
        description: "Become immune to damage for 15 seconds.",
        choose: () => {
          player.shieldActive = true;
          player.statusTimers.shield = 15;
        }
      },
      {
        label: "Turbo Boost",
        description: "Double movement speed for 20 seconds.",
        choose: () => {
          player.speedBoostActive = true;
          player.statusTimers.speed = 20;
        }
      }
    ];

    overlay.id = "shard-menu";
    overlay.className = "shard-menu-overlay";
    overlay.hidden = true;
    panel.className = "shard-menu-panel";

    title.textContent = "Prism Shard Upgrade";
    title.className = "shard-menu-title";

    subtitle.textContent = "Choose one upgrade before the arena resumes.";
    subtitle.className = "shard-menu-subtitle";

    countdown.id = "shard-menu-countdown";
    countdown.className = "shard-menu-countdown";

    buttonRow.className = "shard-menu-actions";

    options.forEach((option) => {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = option.label;
      button.title = option.description;
      button.className = "shard-option";
      button.addEventListener("click", function () {
        applyShardUpgrade(option.choose);
      });
      buttonRow.appendChild(button);
    });

    panel.appendChild(title);
    panel.appendChild(subtitle);
    panel.appendChild(countdown);
    panel.appendChild(buttonRow);
    overlay.appendChild(panel);
    document.body.appendChild(overlay);

    return { overlay, countdown, options };
  }

  function resizeCanvas() {
    const rect = canvas.getBoundingClientRect();
    const pixelRatio = window.devicePixelRatio || 1;

    canvas.width = Math.max(1, Math.floor(rect.width * pixelRatio));
    canvas.height = Math.max(1, Math.floor(rect.height * pixelRatio));
    ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  }

  function randomRange(min, max) {
    return min + Math.random() * (max - min);
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function findNearestOpponent(source) {
    let closest = null;
    let closestDistance = Infinity;

    for (const other of players) {
      if (other === source || !other.alive) continue;

      const distance = Math.hypot(other.x - source.x, other.y - source.y);
      if (distance < closestDistance) {
        closest = other;
        closestDistance = distance;
      }
    }

    return closest;
  }

  const player = new Player("You", WORLD_WIDTH / 2, WORLD_HEIGHT / 2, "#7dd3fc", true);
  players.push(player);

  for (let count = 1; count < PLAYER_TOTAL; count += 1) {
    const bot = new Player(
      "Bot " + count,
      randomRange(120, WORLD_WIDTH - 120),
      randomRange(120, WORLD_HEIGHT - 120),
      "hsl(" + Math.floor(randomRange(0, 360)) + " 70% 60%)",
      false
    );

    bot.shardCount = Math.floor(randomRange(0, 4));
    players.push(bot);
  }

  const statusBars = createStatusBars();
  const shardMenu = createShardMenu();

  function collectShard() {
    player.collectShard();
  }

  function updateHud() {
    healthValue.textContent = String(player.health);
    shardValue.textContent = player.shardCount + "/5";
    weaponIcon.textContent = player.weaponEvolved ? "Evolved Laser" : player.weapon.name;
    statusBars.healthBar.style.width = player.health + "%";

    const shieldPercent = player.shieldActive
      ? (player.statusTimers.shield / 15) * 100
      : 0;
    statusBars.shieldBar.style.width = shieldPercent + "%";
  }

  function openShardChoiceMenu() {
    if (gamePaused || !player.alive) return;

    gamePaused = true;
    shardMenu.overlay.hidden = false;

    let remaining = 5;
    shardMenu.countdown.textContent = "Selection closes in " + remaining + "s";

    if (selectionCountdownId) {
      clearInterval(selectionCountdownId);
    }

    selectionCountdownId = window.setInterval(function () {
      remaining -= 1;

      if (remaining <= 0) {
        clearInterval(selectionCountdownId);
        selectionCountdownId = null;
        applyShardUpgrade(shardMenu.options[0].choose);
        return;
      }

      shardMenu.countdown.textContent = "Selection closes in " + remaining + "s";
    }, 1000);
  }

  function applyShardUpgrade(applyEffect) {
    applyEffect();
    player.shardCount = 0;
    shardMenu.overlay.hidden = true;
    gamePaused = false;

    if (selectionCountdownId) {
      clearInterval(selectionCountdownId);
      selectionCountdownId = null;
    }

    updateHud();
  }

  function updateHumanMovement(deltaTime) {
    let moveX = 0;
    let moveY = 0;

    if (keys.has("arrowup") || keys.has("w")) moveY -= 1;
    if (keys.has("arrowdown") || keys.has("s")) moveY += 1;
    if (keys.has("arrowleft") || keys.has("a")) moveX -= 1;
    if (keys.has("arrowright") || keys.has("d")) moveX += 1;

    if (moveX !== 0 || moveY !== 0) {
      const length = Math.hypot(moveX, moveY) || 1;
      player.x += (moveX / length) * player.moveSpeed * deltaTime;
      player.y += (moveY / length) * player.moveSpeed * deltaTime;
      player.x = clamp(player.x, player.radius, WORLD_WIDTH - player.radius);
      player.y = clamp(player.y, player.radius, WORLD_HEIGHT - player.radius);
    }
  }

  function updateBots(deltaTime, elapsedTime) {
    for (const bot of players) {
      if (bot.isHuman || !bot.alive) continue;

      if (Math.random() < 0.012) {
        bot.directionX = Math.random() * 2 - 1;
        bot.directionY = Math.random() * 2 - 1;
      }

      const directionLength = Math.hypot(bot.directionX, bot.directionY) || 1;
      bot.x += (bot.directionX / directionLength) * bot.moveSpeed * deltaTime;
      bot.y += (bot.directionY / directionLength) * bot.moveSpeed * deltaTime;

      if (bot.x <= bot.radius || bot.x >= WORLD_WIDTH - bot.radius) bot.directionX *= -1;
      if (bot.y <= bot.radius || bot.y >= WORLD_HEIGHT - bot.radius) bot.directionY *= -1;

      bot.x = clamp(bot.x, bot.radius, WORLD_WIDTH - bot.radius);
      bot.y = clamp(bot.y, bot.radius, WORLD_HEIGHT - bot.radius);

      if (elapsedTime - lastBotShotAt >= BOT_FIRE_INTERVAL + Math.random() * 0.4) {
        const target = findNearestOpponent(bot);
        if (target) {
          bot.fireAt(target.x, target.y);
        }
      }
    }

    if (elapsedTime - lastBotShotAt >= BOT_FIRE_INTERVAL) {
      lastBotShotAt = elapsedTime;
    }
  }

  function updateBullets(deltaTime) {
    for (let index = bullets.length - 1; index >= 0; index -= 1) {
      const bullet = bullets[index];
      bullet.x += bullet.vx * deltaTime;
      bullet.y += bullet.vy * deltaTime;

      if (
        bullet.x < -30 ||
        bullet.x > WORLD_WIDTH + 30 ||
        bullet.y < -30 ||
        bullet.y > WORLD_HEIGHT + 30
      ) {
        bullets.splice(index, 1);
        continue;
      }

      for (const target of players) {
        if (!target.alive || target === bullet.owner) continue;

        const distance = Math.hypot(target.x - bullet.x, target.y - bullet.y);
        if (distance <= target.radius + bullet.radius) {
          target.takeDamage(bullet.damage, bullet.owner);
          bullets.splice(index, 1);
          break;
        }
      }
    }
  }

  function updateShardPickups() {
    for (let index = shardPickups.length - 1; index >= 0; index -= 1) {
      const shard = shardPickups[index];
      const distance = Math.hypot(player.x - shard.x, player.y - shard.y);

      if (distance <= player.radius + shard.radius + 4) {
        collectShard();
        shardPickups.splice(index, 1);
      }
    }
  }

  function updateStatus(deltaTime) {
    for (const participant of players) {
      participant.updateTimers(deltaTime);
    }
  }

  function getCamera() {
    const rect = canvas.getBoundingClientRect();
    const viewportWidth = rect.width;
    const viewportHeight = rect.height;

    const x = clamp(player.x - viewportWidth / 2, 0, WORLD_WIDTH - viewportWidth);
    const y = clamp(player.y - viewportHeight / 2, 0, WORLD_HEIGHT - viewportHeight);

    return { x, y, viewportWidth, viewportHeight };
  }

  function drawWorld(camera) {
    const gradient = ctx.createLinearGradient(0, 0, camera.viewportWidth, camera.viewportHeight);
    gradient.addColorStop(0, "#081120");
    gradient.addColorStop(1, "#172a46");

    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, camera.viewportWidth, camera.viewportHeight);

    ctx.save();
    ctx.translate(-camera.x, -camera.y);

    ctx.strokeStyle = "rgba(255,255,255,0.05)";
    ctx.lineWidth = 1;
    for (let x = 0; x <= WORLD_WIDTH; x += 100) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, WORLD_HEIGHT);
      ctx.stroke();
    }
    for (let y = 0; y <= WORLD_HEIGHT; y += 100) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(WORLD_WIDTH, y);
      ctx.stroke();
    }

    for (const shard of shardPickups) {
      ctx.fillStyle = "#8b5cf6";
      ctx.beginPath();
      ctx.arc(shard.x, shard.y, shard.radius, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = "#f0abfc";
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    for (const bullet of bullets) {
      ctx.fillStyle = bullet.owner.isHuman ? "#fde68a" : "#fca5a5";
      ctx.beginPath();
      ctx.arc(bullet.x, bullet.y, bullet.radius, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const participant of players) {
      if (!participant.alive) continue;

      ctx.fillStyle = participant.color;
      ctx.beginPath();
      ctx.arc(participant.x, participant.y, participant.radius, 0, Math.PI * 2);
      ctx.fill();

      if (participant.shieldActive) {
        ctx.strokeStyle = "#22d3ee";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(participant.x, participant.y, participant.radius + 6, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.fillStyle = "#ffffff";
      ctx.font = "12px system-ui";
      ctx.textAlign = "center";
      ctx.fillText(participant.name, participant.x, participant.y - 26);

      ctx.fillStyle = "rgba(255,255,255,0.18)";
      ctx.fillRect(participant.x - 22, participant.y + 22, 44, 6);
      ctx.fillStyle = participant.isHuman ? "#4ade80" : "#fb7185";
      ctx.fillRect(participant.x - 22, participant.y + 22, 44 * (participant.health / 100), 6);
    }

    ctx.restore();
  }

  function drawOverlay() {
    ctx.fillStyle = "rgba(255,255,255,0.92)";
    ctx.font = "14px system-ui";
    ctx.textAlign = "left";
    ctx.fillText("Move: WASD / Arrow Keys", 16, 28);
    ctx.fillText("Shoot: Click or Tap", 16, 50);
    ctx.fillText("Alive: " + players.filter((entry) => entry.alive).length + "/" + PLAYER_TOTAL, 16, 72);

    if (!player.alive) {
      ctx.fillStyle = "rgba(3, 7, 18, 0.75)";
      ctx.fillRect(0, 0, canvas.getBoundingClientRect().width, canvas.getBoundingClientRect().height);
      ctx.fillStyle = "#ffffff";
      ctx.font = "700 32px system-ui";
      ctx.textAlign = "center";
      ctx.fillText("Eliminated", canvas.getBoundingClientRect().width / 2, canvas.getBoundingClientRect().height / 2);
    }
  }

  function step(timestamp) {
    if (!lastFrameTime) {
      lastFrameTime = timestamp;
    }

    const deltaTime = Math.min(0.033, (timestamp - lastFrameTime) / 1000);
    const elapsedTime = timestamp / 1000;
    lastFrameTime = timestamp;

    if (!gamePaused && player.alive) {
      updateStatus(deltaTime);
      updateHumanMovement(deltaTime);
      updateBots(deltaTime, elapsedTime);
      updateBullets(deltaTime);
      updateShardPickups();
    } else if (!gamePaused) {
      updateStatus(deltaTime);
    }

    updateHud();

    const camera = getCamera();
    drawWorld(camera);
    drawOverlay();

    window.requestAnimationFrame(step);
  }

  function getWorldPointer(event) {
    const rect = canvas.getBoundingClientRect();
    const camera = getCamera();
    const x = event.clientX - rect.left + camera.x;
    const y = event.clientY - rect.top + camera.y;

    pointer.x = x;
    pointer.y = y;

    return pointer;
  }

  window.addEventListener("keydown", function (event) {
    keys.add(event.key.toLowerCase());
  });

  window.addEventListener("keyup", function (event) {
    keys.delete(event.key.toLowerCase());
  });

  canvas.addEventListener("pointermove", function (event) {
    getWorldPointer(event);
  });

  canvas.addEventListener("pointerdown", function (event) {
    if (gamePaused || !player.alive) return;

    const target = getWorldPointer(event);
    player.fireAt(target.x, target.y);
  });

  window.addEventListener("resize", resizeCanvas);

  resizeCanvas();
  updateHud();
  window.collectShard = collectShard;
  window.dispatchEvent(new Event("cosmicwarriors:start"));
  window.requestAnimationFrame(step);
})();

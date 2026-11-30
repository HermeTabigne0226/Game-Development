import { loadAllAssets } from "./assets.js";
import { bgm, sfx } from "./audio.js";
import { castSpell, performDash, performMeleeAttack, upgradeSkillById } from "./combat.js";
import { DEFAULT_LOADOUT, GAME_VERSION } from "./data.js";
import {
  markHeroUpdatesSeen,
  markPatchNotesSeen,
  openConfirmDialog,
  openHeroDialog,
  openLoadoutDialog,
  openPvpDialog,
  openSkillDialog,
  quickPotion,
  renderCodex,
  renderPatchNotes,
  renderTitleSanctum,
  useShortcut,
} from "./dialogs.js";
import { clearPvpEndCountdown, pvpNet, returnToPvpLobbyFromMatch } from "./pvp.js";
import { render } from "./renderer.js";
import {
  archiveAbandonedRun,
  canvas,
  clearSavedRun,
  clientToTile,
  getActiveSpells,
  getEnteredHeroName,
  getSelectedDifficulty,
  isMobileLayout,
  isTouchOnlyDevice,
  keys,
  loadRunHistoryFromDb,
  loadSavedRun,
  mouse,
  runtime,
  saveMeta,
  saveRun,
  touchAim,
  touchMove,
} from "./state.js";
import { hideMainMenu, showMainMenu, syncSettingsUI, updatePerfHUD, updateUI, VOLUME_CYCLE } from "./ui.js";
import { createNewRun, descendFloor, enterEndlessMode, restoreRun, triggerNearbyInteract } from "./world.js";

function setupControls() {
  const unlockAudio = () => bgm.unlock();
  window.addEventListener("pointerdown", unlockAudio, { passive: true });
  window.addEventListener("keydown", unlockAudio, { passive: true });
  window.addEventListener("contextmenu", (e) => {
    if (e.target?.closest?.("input, textarea, [contenteditable]")) return;
    e.preventDefault();
  });

  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      const openDlgs = Array.from(document.querySelectorAll("dialog[open]"));
      if (openDlgs.length > 0) {
        const topDlg = openDlgs[openDlgs.length - 1];
        if (topDlg.id === "forge-dialog") {
          e.preventDefault();
          document.getElementById("btn-forge-close")?.click();
          return;
        }
        if (topDlg.id === "confirm-dialog") {
          e.preventDefault();
          document.getElementById("confirm-cancel-btn")?.click();
          return;
        }
        const closeBtn = topDlg.querySelector('button[value="close"], #btn-pvp-close, #btn-update-close');
        if (closeBtn && !closeBtn.hidden && !closeBtn.disabled) {
          e.preventDefault();
          closeBtn.click();
          return;
        }
      }
      if (document.getElementById("panel-bag")?.classList.contains("mobile-open")) {
        e.preventDefault();
        document.getElementById("btn-close-bag")?.click();
        return;
      }
      if (document.getElementById("panel-stats")?.classList.contains("mobile-open")) {
        e.preventDefault();
        document.getElementById("btn-close-stats")?.click();
        return;
      }
      if (document.getElementById("panel-logs")?.classList.contains("mobile-open")) {
        e.preventDefault();
        document.getElementById("btn-close-logs")?.click();
        return;
      }
    }
    if (document.querySelector("dialog[open]")) return;
    if (!document.getElementById("main-menu").hidden || !document.getElementById("loading-screen").hidden) return;
    if (!runtime.state || runtime.state.runEnded) return;

    const key = e.key.toLowerCase();
    if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(key)) {
      e.preventDefault();
    }
    keys.add(key);

    if (key === " ") performDash();
    else if (key === "j") performMeleeAttack();
    else if (key === "f") triggerNearbyInteract();
    else if (e.altKey && (/^Digit[1-4]$/.test(e.code) || ["1", "2", "3", "4"].includes(key))) {
      e.preventDefault();
      const slotIdx = /^Digit[1-4]$/.test(e.code) ? Number(e.code.slice(5)) - 1 : Number(key) - 1;
      const sp = getActiveSpells(runtime.state.player)[slotIdx];
      if (sp) upgradeSkillById(sp.id);
    } else if (["1", "2", "3", "4"].includes(key)) {
      const sp = getActiveSpells(runtime.state.player)[Number(key) - 1];
      if (sp) castSpell(sp.id);
    } else if (["z", "x", "c", "v", "b"].includes(key)) {
      const sIdx = ["z", "x", "c", "v", "b"].indexOf(key);
      if (sIdx >= 0) useShortcut(sIdx);
    }
  });

  window.addEventListener("keyup", (e) => keys.delete(e.key.toLowerCase()));
  window.addEventListener("blur", () => keys.clear());

  canvas.addEventListener("mousemove", (e) => {
    if (isTouchOnlyDevice()) {
      mouse.inside = false;
      mouse.down = false;
      return;
    }
    const pos = clientToTile(e.clientX, e.clientY);
    mouse.x = pos.x;
    mouse.y = pos.y;
    mouse.inside = true;
  });
  canvas.addEventListener("mouseleave", () => { mouse.inside = false; });
  canvas.addEventListener("mousedown", (e) => {
    if (isTouchOnlyDevice()) {
      mouse.inside = false;
      mouse.down = false;
      return;
    }
    if (e.button === 0) {
      const pos = clientToTile(e.clientX, e.clientY);
      mouse.x = pos.x;
      mouse.y = pos.y;
      mouse.inside = true;
      mouse.down = true;
      performMeleeAttack();
    }
  });
  window.addEventListener("mouseup", (e) => {
    if (e.button === 0) mouse.down = false;
  });
  window.addEventListener("blur", () => { mouse.down = false; });

  document.getElementById("btn-skills").addEventListener("click", openSkillDialog);
  document.getElementById("btn-attack").addEventListener("click", performMeleeAttack);
  document.getElementById("btn-dash").addEventListener("click", performDash);
  const interactBtn = document.getElementById("btn-interact-prompt");
  if (interactBtn) {
    interactBtn.addEventListener("pointerdown", (e) => e.stopPropagation());
    interactBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      triggerNearbyInteract();
    });
  }

  const panelStats = document.getElementById("panel-stats");
  const panelBag = document.getElementById("panel-bag");
  const panelLogs = document.getElementById("panel-logs");
  document.getElementById("btn-mobile-stats").addEventListener("click", () => {
    panelBag.classList.remove("mobile-open");
    panelLogs?.classList.remove("mobile-open");
    panelStats.classList.toggle("mobile-open");
    if (panelStats.classList.contains("mobile-open")) updateUI();
  });
  document.getElementById("btn-mobile-bag").addEventListener("click", () => {
    panelStats.classList.remove("mobile-open");
    panelLogs?.classList.remove("mobile-open");
    panelBag.classList.toggle("mobile-open");
    if (panelBag.classList.contains("mobile-open")) updateUI();
  });
  document.getElementById("btn-mobile-logs")?.addEventListener("click", () => {
    panelStats.classList.remove("mobile-open");
    panelBag.classList.remove("mobile-open");
    panelLogs?.classList.toggle("mobile-open");
  });
  document.getElementById("btn-close-stats").addEventListener("click", () => panelStats.classList.remove("mobile-open"));
  document.getElementById("btn-close-bag").addEventListener("click", () => panelBag.classList.remove("mobile-open"));
  document.getElementById("btn-close-logs")?.addEventListener("click", () => panelLogs?.classList.remove("mobile-open"));

  // Mobile Touch Joystick
  const joyZone = document.getElementById("touch-joy-zone");
  const joy = document.getElementById("touch-joystick");
  const knob = document.getElementById("touch-stick-knob");
  let joyPointerId = null;
  let joyOriginX = 0;
  let joyOriginY = 0;
  const getTouchCtrlScale = () => {
    const autoScale = Math.min(1.15, Math.max(0.72, (window.innerHeight || 415) / 415));
    const sz = runtime.meta?.settings?.mobileButtonSize;
    const userScale = sz === "big" ? 1.32 : sz === "medium" ? 1.16 : 1;
    return autoScale * userScale;
  };

  const updateJoystick = (clientX, clientY) => {
    const scale = getTouchCtrlScale();
    const maxR = 42;
    let dx = (clientX - joyOriginX) / scale;
    let dy = (clientY - joyOriginY) / scale;
    const dist = Math.hypot(dx, dy);
    if (dist > maxR) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
    }
    knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
    const norm = dist > 6 ? Math.min(1, dist / maxR) : 0;
    if (norm > 0) {
      touchMove.x = (dx / dist) * norm;
      touchMove.y = (dy / dist) * norm;
      touchMove.active = true;
    } else {
      touchMove.x = 0;
      touchMove.y = 0;
      touchMove.active = false;
    }
  };

  const resetJoystick = () => {
    joyPointerId = null;
    touchMove.x = 0;
    touchMove.y = 0;
    touchMove.active = false;
    joy.classList.remove("active");
    joy.style.left = "";
    joy.style.bottom = "";
    joy.style.top = "";
    knob.style.transform = "translate(-50%, -50%)";
  };

  joyZone.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    const zRect = joyZone.getBoundingClientRect();
    const pad = 52 * getTouchCtrlScale();
    joyPointerId = e.pointerId;
    joyZone.setPointerCapture(e.pointerId);
    const localX = Math.max(pad, Math.min(zRect.width - pad, e.clientX - zRect.left));
    const localY = Math.max(pad, Math.min(zRect.height - pad, e.clientY - zRect.top));
    joyOriginX = zRect.left + localX;
    joyOriginY = zRect.top + localY;
    joy.classList.add("active");
    joy.style.left = `${localX - 52}px`;
    joy.style.top = `${localY - 52}px`;
    joy.style.bottom = "auto";
    updateJoystick(e.clientX, e.clientY);
  });
  joyZone.addEventListener("pointermove", (e) => { if (e.pointerId === joyPointerId) updateJoystick(e.clientX, e.clientY); });
  joyZone.addEventListener("pointerup", (e) => { if (e.pointerId === joyPointerId) resetJoystick(); });
  joyZone.addEventListener("pointercancel", resetJoystick);

  // Mobile Directional Attack Wheel (Twin-Stick Aim + Auto-Attack)
  const atkWheel = document.getElementById("touch-atk-wheel");
  const atkKnob = document.getElementById("touch-atk-knob");
  let atkPointerId = null;
  let atkCenterX = 0;
  let atkCenterY = 0;

  const updateAttackWheel = (clientX, clientY) => {
    const scale = getTouchCtrlScale();
    const maxR = 34;
    let dx = (clientX - atkCenterX) / scale;
    let dy = (clientY - atkCenterY) / scale;
    const dist = Math.hypot(dx, dy);
    if (dist > maxR) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
    }
    if (atkKnob) {
      atkKnob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
    }
    if (dist > 8) {
      touchAim.x = dx / dist;
      touchAim.y = dy / dist;
      touchAim.angle = Math.atan2(dy, dx);
    } else if (runtime.state?.player) {
      // Quick tap / small nudge: keep current aim angle or auto-face nearest visible enemy in range
      const p = runtime.state.player;
      let nearest = null;
      let bestDist = 7.5;
      for (const e of runtime.state.level?.enemies || []) {
        if (e.isBoss && !runtime.state.bossFightStarted) continue;
        if (!runtime.state.level.visible[Math.floor(e.y)]?.[Math.floor(e.x)]) continue;
        const d = Math.hypot(e.x - p.x, e.y - p.y);
        if (d < bestDist) {
          bestDist = d;
          nearest = e;
        }
      }
      touchAim.angle = nearest ? Math.atan2(nearest.y - p.y, nearest.x - p.x) : p.aimAngle;
    }
    touchAim.active = true;
  };

  const resetAttackWheel = () => {
    atkPointerId = null;
    touchAim.active = false;
    touchAim.x = 0;
    touchAim.y = 0;
    atkWheel?.classList.remove("active");
    if (atkKnob) atkKnob.style.transform = "translate(-50%, -50%)";
  };

  if (atkWheel) {
    atkWheel.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      atkPointerId = e.pointerId;
      atkWheel.setPointerCapture(e.pointerId);
      const rect = atkWheel.getBoundingClientRect();
      atkCenterX = rect.left + rect.width / 2;
      atkCenterY = rect.top + rect.height / 2;
      atkWheel.classList.add("active");
      updateAttackWheel(e.clientX, e.clientY);
      performMeleeAttack();
    });
    atkWheel.addEventListener("pointermove", (e) => {
      if (e.pointerId === atkPointerId) updateAttackWheel(e.clientX, e.clientY);
    });
    atkWheel.addEventListener("pointerup", (e) => {
      if (e.pointerId === atkPointerId) resetAttackWheel();
    });
    atkWheel.addEventListener("pointercancel", resetAttackWheel);
  }

  document.getElementById("touch-btn-dash").addEventListener("pointerdown", (e) => { e.preventDefault(); performDash(); });
  for (const tBtn of document.querySelectorAll(".touch-skill-btn")) {
    tBtn.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      const spId = tBtn.dataset.spellId;
      if (spId) castSpell(spId);
    });
  }

  const handleMenuButtonClick = async () => {
    keys.clear();
    touchMove.active = false;
    touchMove.x = 0;
    touchMove.y = 0;
    touchAim.active = false;
    touchAim.x = 0;
    touchAim.y = 0;
    if (runtime.state?.isPvp) {
      const choice = await openConfirmDialog({
        eyebrow: "PvP Arena Menu",
        title: "Return to Lobby or Exit Match?",
        message: runtime.state.runEnded
          ? "Go back to the PvP Lobby or exit to the Main Menu."
          : "Return to the PvP Lobby or exit the match completely? Leaving mid-match forfeits the duel.",
        confirmLabel: "Go to PvP Lobby",
        altLabel: "Exit Match",
        cancelLabel: "Stay",
      });
      if (choice === "ok") {
        returnToPvpLobbyFromMatch({ leaveRoom: !runtime.state?.runEnded, openLobby: true });
      } else if (choice === "alt") {
        returnToPvpLobbyFromMatch({ leaveRoom: true, openLobby: false });
      }
      return;
    }
    saveRun();
    document.getElementById("ingame-menu-dialog")?.showModal();
  };

  document.getElementById("mhud-btn-skills").addEventListener("click", openSkillDialog);
  document.getElementById("mhud-btn-menu").addEventListener("click", handleMenuButtonClick);
  document.getElementById("btn-potion-hp").addEventListener("click", () => quickPotion("health_potion"));
  document.getElementById("btn-potion-mp").addEventListener("click", () => quickPotion("mana_potion"));

  document.getElementById("btn-mute").addEventListener("click", () => {
    runtime.meta.settings.sfxLevel = runtime.meta.settings.sfxLevel === "off" ? "high" : "off";
    saveMeta();
    syncSettingsUI();
  });

  document.getElementById("setting-music-btn").addEventListener("click", () => {
    const idx = VOLUME_CYCLE.indexOf(runtime.meta.settings.musicLevel || "low");
    runtime.meta.settings.musicLevel = VOLUME_CYCLE[(idx + 1) % VOLUME_CYCLE.length];
    saveMeta();
    syncSettingsUI();
  });

  document.getElementById("setting-sfx-btn").addEventListener("click", () => {
    const idx = VOLUME_CYCLE.indexOf(runtime.meta.settings.sfxLevel || "high");
    runtime.meta.settings.sfxLevel = VOLUME_CYCLE[(idx + 1) % VOLUME_CYCLE.length];
    saveMeta();
    syncSettingsUI();
  });

  document.getElementById("setting-shake-btn").addEventListener("click", () => {
    runtime.meta.settings.screenShake = !runtime.meta.settings.screenShake;
    saveMeta();
    syncSettingsUI();
  });

  document.getElementById("setting-perf-btn")?.addEventListener("click", () => {
    runtime.meta.settings.showPerf = runtime.meta.settings.showPerf === false;
    saveMeta();
    syncSettingsUI();
  });

  const GRAPHICS_CYCLE = ["high", "medium", "low"];
  document.getElementById("setting-graphics-btn")?.addEventListener("click", () => {
    const idx = GRAPHICS_CYCLE.indexOf(runtime.meta.settings.graphicsQuality || "high");
    runtime.meta.settings.graphicsQuality = GRAPHICS_CYCLE[(idx + 1) % GRAPHICS_CYCLE.length];
    saveMeta();
    syncSettingsUI();
  });

  const FLOAT_TEXT_CYCLE = ["all", "damage", "off"];
  document.getElementById("setting-float-btn")?.addEventListener("click", () => {
    const idx = FLOAT_TEXT_CYCLE.indexOf(runtime.meta.settings.floatingText || "all");
    runtime.meta.settings.floatingText = FLOAT_TEXT_CYCLE[(idx + 1) % FLOAT_TEXT_CYCLE.length];
    saveMeta();
    syncSettingsUI();
  });

  const BTN_SIZE_CYCLE = ["small", "medium", "big"];
  document.getElementById("setting-btn-size-btn")?.addEventListener("click", () => {
    const idx = BTN_SIZE_CYCLE.indexOf(runtime.meta.settings.mobileButtonSize || "small");
    runtime.meta.settings.mobileButtonSize = BTN_SIZE_CYCLE[(idx + 1) % BTN_SIZE_CYCLE.length];
    saveMeta();
    syncSettingsUI();
  });

  const HUD_LAYOUT_CYCLE = ["auto", "browser", "mobile"];
  document.getElementById("setting-hud-layout-btn")?.addEventListener("click", () => {
    const idx = HUD_LAYOUT_CYCLE.indexOf(runtime.meta.settings.hudLayout || "auto");
    runtime.meta.settings.hudLayout = HUD_LAYOUT_CYCLE[(idx + 1) % HUD_LAYOUT_CYCLE.length];
    saveMeta();
    syncSettingsUI();
  });

  // Periodic lightweight HTTP RTT ping check (replaced automatically by WebSocket RTT in Multiplayer)
  const probeHttpPing = async () => {
    if (document.hidden || runtime.meta?.settings?.showPerf === false) return;
    if (typeof runtime.netPingMs === "number") return;
    if (window.location.protocol === "capacitor:" || window.location.protocol === "file:" || !navigator.onLine) {
      runtime.httpPingMs = null;
      updatePerfHUD();
      return;
    }
    try {
      const t0 = performance.now();
      await fetch(`./manifest.webmanifest?ping=${Date.now()}`, { method: "HEAD", cache: "no-store" });
      runtime.httpPingMs = Math.max(1, performance.now() - t0);
    } catch {
      runtime.httpPingMs = null;
    }
    updatePerfHUD();
  };
  probeHttpPing();
  setInterval(probeHttpPing, 3500);

  document.getElementById("setting-controls-btn").addEventListener("click", () => {
    document.getElementById("settings-dialog").close();
    document.getElementById("help-dialog").showModal();
  });

  document.getElementById("btn-menu").addEventListener("click", handleMenuButtonClick);

  document.getElementById("btn-ingame-resume")?.addEventListener("click", () => {
    document.getElementById("ingame-menu-dialog")?.close("resume");
  });

  document.getElementById("btn-ingame-settings")?.addEventListener("click", () => {
    syncSettingsUI();
    document.getElementById("settings-dialog")?.showModal();
  });

  document.getElementById("btn-ingame-patch-notes")?.addEventListener("click", () => {
    markPatchNotesSeen();
    document.getElementById("patch-notes-dialog")?.showModal();
  });

  document.getElementById("btn-ingame-main-menu")?.addEventListener("click", () => {
    document.getElementById("ingame-menu-dialog")?.close("menu");
    saveRun();
    showMainMenu();
  });

  document.getElementById("menu-btn-play").addEventListener("click", () => {
    hideMainMenu();
    renderTitleSanctum();
    document.getElementById("title-dialog").showModal();
  });

  document.getElementById("menu-btn-pvp")?.addEventListener("click", () => {
    openPvpDialog();
  });

  document.getElementById("menu-btn-resume").addEventListener("click", () => {
    const saved = loadSavedRun();
    if (saved) {
      restoreRun(saved);
      hideMainMenu();
    }
  });

  document.getElementById("menu-btn-settings").addEventListener("click", () => {
    syncSettingsUI();
    document.getElementById("settings-dialog").showModal();
  });

  const openPatchModal = () => {
    markPatchNotesSeen();
    document.getElementById("patch-notes-dialog").showModal();
  };
  document.getElementById("menu-btn-patch-notes")?.addEventListener("click", openPatchModal);
  document.getElementById("menu-btn-patch-more")?.addEventListener("click", openPatchModal);
  document.getElementById("menu-btn-history")?.addEventListener("click", async () => {
    await loadRunHistoryFromDb();
    renderCodex("history");
    document.getElementById("codex-dialog")?.showModal();
  });
  document.getElementById("menu-btn-hero-updates")?.addEventListener("click", () => {
    markHeroUpdatesSeen();
    document.getElementById("hero-updates-dialog")?.showModal();
  });
  renderPatchNotes();

  const checkUpdateBtn = document.getElementById("menu-btn-check-update");
  const refreshUpdateBtnVisibility = () => {
    if (!checkUpdateBtn) return;
    const isNative = Boolean(window.Capacitor || window.AndroidApp);
    const isOnline = navigator.onLine && (!window.AndroidApp?.isOnline || window.AndroidApp.isOnline());
    checkUpdateBtn.hidden = !(isNative && isOnline);
  };
  window.addEventListener("online", refreshUpdateBtnVisibility);
  window.addEventListener("offline", refreshUpdateBtnVisibility);

  const parseSemver = (str) => {
    const raw = String(str || "");
    const m = raw.match(/(\d+)\.(\d+)(?:\.(\d+))?(?:\.(\d+))?/);
    if (!m) return null;
    const isBeta = /beta/i.test(raw);
    return {
      tier: isBeta ? 1 : 0,
      nums: [Number(m[1]), Number(m[2]), Number(m[3] || 0), Number(m[4] || 0)],
    };
  };
  const formatDisplayVer = (str) => {
    const raw = String(str || "").trim();
    const m = raw.match(/(\d+)\.(\d+)(?:\.(\d+))?(?:\.(\d+))?/);
    if (!m) return raw || GAME_VERSION;
    const base = m[4]
      ? `v.${m[1]}.${m[2]}.${m[3] || 0}.${m[4]}`
      : `v.${m[1]}.${m[2]}.${m[3] || 0}`;
    if (/beta/i.test(raw)) return `${base} Beta`;
    if (/alpha/i.test(raw)) return `${base} Alpha`;
    return base;
  };
  const isNewerVersion = (candidate, current) => {
    const a = parseSemver(candidate);
    const b = parseSemver(current);
    if (!a || !b) return false;
    if (a.tier !== b.tier) return a.tier > b.tier;
    for (let i = 0; i < 4; i++) {
      if (a.nums[i] !== b.nums[i]) return a.nums[i] > b.nums[i];
    }
    return false;
  };

  if (checkUpdateBtn) {
    const updDlg = document.getElementById("update-dialog");
    const curVerEl = document.getElementById("update-current-ver");
    const latestBadgeEl = document.getElementById("update-latest-badge");
    const statusEl = document.getElementById("update-status-msg");
    const progWrap = document.getElementById("update-progress-wrap");
    const progFill = document.getElementById("update-progress-fill");
    const dlBtn = document.getElementById("btn-update-download");
    const restartBtn = document.getElementById("btn-update-restart");
    const refreshUpdBtn = document.getElementById("btn-update-refresh");
    const laterBtn = document.getElementById("btn-update-later");

    let pendingApkUrl = "https://github.com/HermeTabigne0226/Game-Development/releases/latest/download/Chronicles-of-the-Shattered-Crown.apk";
    let pendingWebReload = false;

    window.__onApkUpdateEvent = (ev) => {
      if (!ev || !updDlg) return;
      if (progWrap) progWrap.hidden = ev.state !== "downloading" && ev.state !== "ready_install";
      if (progFill && typeof ev.pct === "number") progFill.style.width = `${ev.pct}%`;
      if (statusEl && ev.message) statusEl.textContent = ev.message;
      if (ev.state === "downloading") {
        if (dlBtn) { dlBtn.disabled = true; dlBtn.textContent = `Downloading ${ev.pct || 0}%...`; }
      } else if (ev.state === "need_permission") {
        if (dlBtn) { dlBtn.disabled = false; dlBtn.hidden = false; dlBtn.textContent = "Download & Update"; }
      } else if (ev.state === "ready_install") {
        if (dlBtn) dlBtn.hidden = true;
        if (restartBtn) restartBtn.hidden = false;
      } else if (ev.state === "error") {
        if (dlBtn) { dlBtn.disabled = false; dlBtn.textContent = "Retry Download"; }
      }
    };

    if (laterBtn) laterBtn.onclick = () => updDlg?.close("later");
    if (restartBtn) {
      restartBtn.onclick = () => {
        saveRun();
        if (window.AndroidApp?.restartApp) {
          window.AndroidApp.restartApp();
        } else {
          window.location.reload();
        }
      };
    }

    if (dlBtn) {
      dlBtn.onclick = async () => {
        if (window.AndroidApp?.downloadAndInstallUpdate) {
          dlBtn.disabled = true;
          dlBtn.textContent = "Starting Download...";
          if (progWrap) progWrap.hidden = false;
          if (progFill) progFill.style.width = "0%";
          window.AndroidApp.downloadAndInstallUpdate(pendingApkUrl);
          return;
        }
        if (pendingWebReload) {
          try {
            if ("serviceWorker" in navigator) {
              const regs = await navigator.serviceWorker.getRegistrations();
              await Promise.all(regs.map((r) => r.update()));
            }
          } catch {}
          window.location.reload();
          return;
        }
        window.open(pendingApkUrl, "_blank", "noopener");
        if (restartBtn) restartBtn.hidden = false;
      };
    }

    const triggerCheckUpdate = async () => {
      if (!updDlg) return;
      const isNative = Boolean(window.Capacitor || window.AndroidApp);
      let installedVer = GAME_VERSION;
      try {
        if (window.AndroidApp?.getAppVersion) {
          const info = JSON.parse(window.AndroidApp.getAppVersion());
          if (info?.versionName) installedVer = formatDisplayVer(info.versionName);
        }
      } catch {}

      pendingWebReload = false;
      if (curVerEl) curVerEl.textContent = installedVer;
      if (latestBadgeEl) latestBadgeEl.textContent = "Checking...";
      if (statusEl) statusEl.textContent = "Checking GitHub for the latest release...";
      if (progWrap) progWrap.hidden = true;
      if (progFill) progFill.style.width = "0%";
      if (dlBtn) { dlBtn.hidden = true; dlBtn.disabled = false; dlBtn.textContent = "Download & Update"; }
      if (restartBtn) restartBtn.hidden = true;
      if (refreshUpdBtn) { refreshUpdBtn.disabled = true; refreshUpdBtn.textContent = "Checking..."; }
      if (!updDlg.open) updDlg.showModal();

      try {
        const [relOut, pkgOut] = await Promise.allSettled([
          fetch("https://api.github.com/repos/HermeTabigne0226/Game-Development/releases/tags/latest-apk", { cache: "no-store" }),
          fetch("https://raw.githubusercontent.com/HermeTabigne0226/Game-Development/main/package.json", { cache: "no-store" }),
        ]);

        let apkVer = null;
        let pkgVer = null;
        let sizeText = "";
        if (relOut.status === "fulfilled" && relOut.value.ok) {
          const rel = await relOut.value.json();
          const m = String(rel.body || "").match(/Version:\s*(v?\.?\d+\.\d+(?:\.\d+)*(?:-[\w.]+)?)/i);
          if (m) apkVer = m[1];
          const apkAsset = Array.isArray(rel.assets)
            ? rel.assets.find((a) => String(a.name || "").endsWith(".apk"))
            : null;
          if (apkAsset?.browser_download_url) pendingApkUrl = apkAsset.browser_download_url;
          if (apkAsset?.size) sizeText = ` (${(apkAsset.size / 1048576).toFixed(1)} MB)`;
        }
        if (pkgOut.status === "fulfilled" && pkgOut.value.ok) {
          const pkg = await pkgOut.value.json();
          if (pkg?.version) pkgVer = `v.${pkg.version}`;
        }

        const latestRaw = apkVer && (!pkgVer || !isNewerVersion(pkgVer, apkVer)) ? apkVer : (pkgVer || apkVer);
        if (!latestRaw) {
          if (latestBadgeEl) latestBadgeEl.textContent = "Unavailable";
          if (statusEl) statusEl.textContent = "Could not verify version from GitHub right now. Check your connection and try again.";
          return;
        }

        const normApk = apkVer ? formatDisplayVer(apkVer) : null;
        const normLatest = formatDisplayVer(latestRaw);
        if (latestBadgeEl) latestBadgeEl.textContent = normLatest;

        if (normApk && isNewerVersion(normApk, installedVer)) {
          if (statusEl) {
            statusEl.textContent = isNative
              ? `New APK update ${normApk}${sizeText} is ready! Tap Download & Update to install and restart.`
              : `New update ${normApk}${sizeText} is available! Tap Download & Update to get the latest build.`;
          }
          pendingWebReload = !isNative;
          if (dlBtn) dlBtn.hidden = false;
        } else if (isNewerVersion(normLatest, installedVer)) {
          if (isNative) {
            if (statusEl) {
              statusEl.textContent = `Update ${normLatest} is building on GitHub right now — check again in 2–3 minutes to download the APK.`;
            }
          } else {
            if (statusEl) {
              statusEl.textContent = `New update ${normLatest} is available! Tap Download & Update to refresh.`;
            }
            pendingWebReload = true;
            if (dlBtn) dlBtn.hidden = false;
          }
        } else {
          if (statusEl) statusEl.textContent = `You already have the latest version (${installedVer})!`;
          if (dlBtn) {
            dlBtn.hidden = false;
            dlBtn.textContent = isNative ? "Redownload APK" : "Download APK";
          }
        }
      } catch {
        if (latestBadgeEl) latestBadgeEl.textContent = "Offline";
        if (statusEl) statusEl.textContent = "No Internet connection detected. Connect to Wi-Fi or Mobile Data to check for updates.";
      } finally {
        if (refreshUpdBtn) {
          refreshUpdBtn.disabled = false;
          refreshUpdBtn.textContent = "Refresh";
        }
      }
    };
    let lastBgHighlightAt = 0;
    const checkUpdateHighlight = async (force = false) => {
      if (checkUpdateBtn.hidden) return;
      const now = Date.now();
      if (!force && now - lastBgHighlightAt < 30000) return;
      lastBgHighlightAt = now;
      const isNative = Boolean(window.Capacitor || window.AndroidApp);
      let installedVer = GAME_VERSION;
      try {
        if (window.AndroidApp?.getAppVersion) {
          const info = JSON.parse(window.AndroidApp.getAppVersion());
          if (info?.versionName) installedVer = formatDisplayVer(info.versionName);
        }
      } catch {}
      try {
        const [relOut, pkgOut] = await Promise.allSettled([
          fetch("https://api.github.com/repos/HermeTabigne0226/Game-Development/releases/tags/latest-apk", { cache: "no-store" }),
          fetch("https://raw.githubusercontent.com/HermeTabigne0226/Game-Development/main/package.json", { cache: "no-store" }),
        ]);
        let candidate = null;
        if (relOut.status === "fulfilled" && relOut.value.ok) {
          const rel = await relOut.value.json();
          const m = String(rel.body || "").match(/Version:\s*(v?\.?\d+\.\d+(?:\.\d+)*(?:-[\w.]+)?)/i);
          if (m) candidate = m[1];
        }
        if (!isNative && pkgOut.status === "fulfilled" && pkgOut.value.ok) {
          const pkg = await pkgOut.value.json();
          if (pkg?.version && (!candidate || isNewerVersion(`v.${pkg.version}`, candidate))) {
            candidate = `v.${pkg.version}`;
          }
        }
        const hasNew = Boolean(candidate && isNewerVersion(formatDisplayVer(candidate), installedVer));
        checkUpdateBtn.classList.toggle("has-update", hasNew);
        const labelEl = document.getElementById("menu-check-update-label");
        const nextText = hasNew ? `Check Update (${formatDisplayVer(candidate)}!)` : "Check Update";
        if (labelEl) labelEl.textContent = nextText;
        else checkUpdateBtn.textContent = nextText;
      } catch {}
    };
    window.__checkUpdateHighlight = checkUpdateHighlight;
    window.__openCheckUpdateModal = triggerCheckUpdate;
    checkUpdateBtn.addEventListener("click", triggerCheckUpdate);
    if (refreshUpdBtn) refreshUpdBtn.addEventListener("click", triggerCheckUpdate);
  }

  document.getElementById("menu-btn-exit").addEventListener("click", () => {
    saveRun();
    if (window.AndroidApp && typeof window.AndroidApp.exitApp === "function") { window.AndroidApp.exitApp(); return; }
    const capApp = window.Capacitor?.Plugins?.App;
    if (capApp && typeof capApp.exitApp === "function") { capApp.exitApp(); return; }
    window.close();
    const status = document.querySelector("#main-menu .story-lead");
    if (status) status.textContent = "Progress saved. You may now safely close this window or tab.";
  });

  document.getElementById("btn-codex").addEventListener("click", () => {
    renderCodex("lore");
    document.getElementById("codex-dialog").showModal();
  });
  for (const tabBtn of document.querySelectorAll(".codex-tab")) {
    tabBtn.addEventListener("click", () => renderCodex(tabBtn.dataset.codexTab || "lore"));
  }

  document.getElementById("btn-help").addEventListener("click", () => document.getElementById("help-dialog").showModal());
  document.getElementById("btn-new-run").addEventListener("click", () => {
    renderTitleSanctum();
    document.getElementById("title-dialog").showModal();
  });
  document.getElementById("btn-title-back")?.addEventListener("click", () => {
    document.getElementById("title-dialog").close("back");
    if (runtime.state?.startedByUser && !runtime.state?.runEnded && !runtime.state?.isPvp) {
      saveRun();
    }
    showMainMenu();
  });
  document.getElementById("btn-stairs-stay").addEventListener("click", () => {
    runtime.state.stairsCooldown = 2.0;
    document.getElementById("stairs-dialog").close("stay");
  });
  document.getElementById("btn-stairs-proceed").addEventListener("click", () => {
    document.getElementById("stairs-dialog").close("proceed");
    descendFloor();
  });

  document.getElementById("btn-start-adventure").addEventListener("click", () => {
    document.getElementById("panel-stats").classList.remove("mobile-open");
    document.getElementById("panel-bag").classList.remove("mobile-open");
    document.getElementById("title-dialog").close("start");
    const startHeroAndSkills = () => {
      openHeroDialog((chosenHero) => {
        openLoadoutDialog(
          (chosenLoadout) => {
            const prevSaved = loadSavedRun();
            if (prevSaved) archiveAbandonedRun(prevSaved);
            createNewRun(getEnteredHeroName(), getSelectedDifficulty(), chosenLoadout, chosenHero);
          },
          startHeroAndSkills,
          null,
          chosenHero
        );
      });
    };
    startHeroAndSkills();
  });

  document.getElementById("btn-end-sanctum").addEventListener("click", () => {
    clearPvpEndCountdown();
    document.getElementById("end-dialog").close("sanctum");
    if (runtime.state?.isPvp) {
      returnToPvpLobbyFromMatch({ leaveRoom: false, openLobby: true });
      return;
    }
    renderTitleSanctum();
    document.getElementById("title-dialog").showModal();
  });

  const endlessBtn = document.getElementById("btn-end-endless");
  if (endlessBtn) {
    endlessBtn.addEventListener("click", () => {
      document.getElementById("end-dialog").close("endless");
      enterEndlessMode();
    });
  }

  const pauseAll = () => {
    saveRun();
    keys.clear();
    touchMove.active = false;
    touchMove.x = 0;
    touchMove.y = 0;
    touchAim.active = false;
    touchAim.x = 0;
    touchAim.y = 0;
    bgm.pauseForBackground();
    if (sfx.ctx && sfx.ctx.state === "running") sfx.ctx.suspend().catch(() => {});
  };
  const resumeAll = () => {
    runtime.lastFrameTime = performance.now();
    bgm.resumeFromBackground();
    if (sfx.ctx && sfx.ctx.state === "suspended") sfx.ctx.resume().catch(() => {});
  };

  window.addEventListener("pagehide", pauseAll);
  window.addEventListener("blur", pauseAll);
  window.addEventListener("focus", () => { if (!document.hidden) resumeAll(); });
  document.addEventListener("visibilitychange", () => { if (document.hidden) pauseAll(); else resumeAll(); });

  const canvasFrame = document.querySelector(".canvas-frame");
  if (canvasFrame) {
    canvasFrame.addEventListener("contentvisibilityautostatechange", (event) => {
      runtime.isCanvasVisible = !event.skipped;
      if (runtime.isCanvasVisible) runtime.lastFrameTime = performance.now();
    });
  }

  for (const dlg of document.querySelectorAll("dialog")) {
    dlg.addEventListener("close", () => {
      dlg.returnValue = "";
      dlg.classList.remove("kbd-focused");
      keys.clear();
      runtime.lastFrameTime = performance.now();
    });
  }

  // Keep focused text inputs visible above mobile virtual keyboards and guard IME Enter
  const scrollFocusedInputIntoView = (el) => {
    if (!el || typeof el.scrollIntoView !== "function") return;
    el.scrollIntoView({ block: "center", inline: "nearest", behavior: "smooth" });
  };
  document.addEventListener("focusin", (e) => {
    const input = e.target?.closest?.("input:not([type='hidden']):not([type='checkbox']):not([type='radio']), textarea");
    if (!input) return;
    const dlg = input.closest("dialog");
    if (dlg) dlg.classList.add("kbd-focused");
    if (isMobileLayout()) {
      setTimeout(() => scrollFocusedInputIntoView(input), 120);
      setTimeout(() => scrollFocusedInputIntoView(input), 320);
    }
  });
  document.addEventListener("focusout", (e) => {
    const input = e.target?.closest?.("input, textarea");
    if (!input) return;
    const dlg = input.closest("dialog");
    if (!dlg) return;
    setTimeout(() => {
      const active = document.activeElement;
      if (!active || !dlg.contains(active) || !active.matches("input, textarea")) {
        dlg.classList.remove("kbd-focused");
      }
    }, 60);
  });
  window.addEventListener("resize", () => {
    if (isTouchOnlyDevice()) {
      mouse.inside = false;
      mouse.down = false;
    }
  });
  window.visualViewport?.addEventListener("resize", () => {
    if (isTouchOnlyDevice()) {
      mouse.inside = false;
      mouse.down = false;
    }
    const active = document.activeElement;
    if (active?.matches?.("input:not([type='hidden']), textarea")) {
      setTimeout(() => scrollFocusedInputIntoView(active), 50);
    }
  });
  for (const nameEl of [document.getElementById("hero-name-input"), document.getElementById("pvp-hero-name")]) {
    nameEl?.addEventListener("keydown", (event) => {
      if (event.key === "Enter") {
        if (event.isComposing || event.keyCode === 229) return;
        event.preventDefault();
        nameEl.blur();
      }
    });
  }
}

async function init() {
  let deferredInstallPrompt = null;
  const mobileAppBox = document.getElementById("menu-mobile-app-box");
  const mobileAppHint = document.getElementById("menu-mobile-app-hint");
  const installBtn = document.getElementById("btn-install-pwa");
  const downloadApkBtn = document.getElementById("btn-download-apk");
  const isNativeApk = Boolean(window.Capacitor || window.AndroidApp);
  const isStandalone = window.matchMedia?.("(display-mode: standalone)")?.matches || window.navigator.standalone === true;
  const isIOS = /iPad|iPhone|iPod/i.test(navigator.userAgent || "") || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

  if (mobileAppBox && !isNativeApk) {
    mobileAppBox.hidden = false;
    if (isIOS && downloadApkBtn) downloadApkBtn.hidden = true;
    if (isIOS && installBtn && !isStandalone) installBtn.textContent = "Install on iOS";
    if (isIOS && mobileAppHint && !isStandalone) {
      mobileAppHint.textContent = "In Safari: tap Share, then 'Add to Home Screen' to play full-screen.";
    }
    if (installBtn && isStandalone) installBtn.hidden = true;
  }

  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    if (installBtn && !isNativeApk) installBtn.hidden = false;
  });

  window.addEventListener("appinstalled", () => {
    deferredInstallPrompt = null;
    if (installBtn) installBtn.hidden = true;
    if (mobileAppHint) mobileAppHint.textContent = "App installed! Launch from your home screen.";
  });

  if (installBtn) {
    installBtn.addEventListener("click", async () => {
      if (deferredInstallPrompt) {
        deferredInstallPrompt.prompt();
        const choice = await deferredInstallPrompt.userChoice.catch(() => null);
        deferredInstallPrompt = null;
        if (choice?.outcome === "accepted" && mobileAppHint) {
          mobileAppHint.textContent = "Installing Chronicles of the Shattered Crown...";
        }
        return;
      }
      const isIOS = /iPad|iPhone|iPod/i.test(navigator.userAgent || "");
      if (mobileAppHint) {
        mobileAppHint.textContent = isIOS
          ? "On iPhone/iPad: tap Share, then choose 'Add to Home Screen'."
          : "Open browser menu -> 'Install app' / 'Add to Home Screen', or download the Android APK.";
      }
    });
  }

  if ("serviceWorker" in navigator) {
    if (window.Capacitor) {
      navigator.serviceWorker.getRegistrations().then((regs) => regs.forEach((r) => r.unregister())).catch(() => {});
      if ("caches" in window) caches.keys().then((ks) => ks.forEach((k) => caches.delete(k))).catch(() => {});
    } else {
      navigator.serviceWorker.register("./sw.js").catch(() => {});
    }
  }
  syncSettingsUI();

  const studioIntro = document.getElementById("studio-intro");
  const loadingScreen = document.getElementById("loading-screen");

  await new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      if (studioIntro) studioIntro.hidden = true;
      resolve();
    };
    const timer = setTimeout(finish, 2100);
    if (studioIntro) {
      studioIntro.addEventListener("click", () => { clearTimeout(timer); finish(); }, { once: true });
    }
  });

  if (loadingScreen) loadingScreen.hidden = false;
  const barFill = document.getElementById("loading-bar-fill");
  const statusEl = document.getElementById("loading-status");
  let assetProgress = 0;
  let assetsReady = false;
  let loadedCount = 0;
  let totalCount = 1;

  const assetsPromise = loadAllAssets((loaded, total) => {
    loadedCount = loaded;
    totalCount = total;
    assetProgress = loaded / total;
  }).then((res) => {
    assetsReady = true;
    return res;
  });

  const minLoadMs = 150;
  const loadStart = performance.now();
  await new Promise((resolve) => {
    let settled = false;
    let fallbackTimer = null;
    let rafId = 0;
    const step = () => {
      if (settled) return;
      const elapsed = performance.now() - loadStart;
      const timeProgress = Math.min(1, elapsed / minLoadMs);
      const displayPct = assetsReady
        ? 100
        : Math.round(Math.min(0.99, assetProgress || timeProgress * 0.15) * 100);
      if (barFill) barFill.style.width = `${displayPct}%`;
      if (statusEl) {
        statusEl.textContent =
          !assetsReady || displayPct < 100
            ? `Loading realms & sprites... (${loadedCount}/${totalCount}) ${displayPct}%`
            : "Entering Oakhaven Bastion...";
      }
      if ((timeProgress >= 1 && assetsReady) || elapsed >= 15000) {
        settled = true;
        if (fallbackTimer) clearInterval(fallbackTimer);
        if (rafId) cancelAnimationFrame(rafId);
        if (barFill) barFill.style.width = "100%";
        if (statusEl) statusEl.textContent = "Entering Oakhaven Bastion...";
        resolve();
      }
    };
    const onRaf = () => {
      step();
      if (!settled) rafId = requestAnimationFrame(onRaf);
    };
    fallbackTimer = setInterval(step, 80);
    rafId = requestAnimationFrame(onRaf);
  });

  runtime.assets = await assetsPromise;

  try {
    setupControls();
    const saved = loadSavedRun();
    if (saved) {
      try {
        restoreRun(saved);
      } catch (err) {
        console.warn("Failed to restore saved run, starting fresh:", err);
        clearSavedRun();
        createNewRun(runtime.meta.heroName || "Sir Aldric", "normal", DEFAULT_LOADOUT, "gilded", true);
      }
    } else {
      createNewRun(runtime.meta.heroName || "Sir Aldric", "normal", DEFAULT_LOADOUT, "gilded", true);
    }
  } catch (err) {
    console.error("Init run error:", err);
  }

  await new Promise((r) => setTimeout(r, 200));
  if (loadingScreen) loadingScreen.hidden = true;
  showMainMenu();
  requestAnimationFrame(render);
}

init();

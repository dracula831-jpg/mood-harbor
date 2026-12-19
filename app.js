// ==========================================================================
// 心嶼晴雨表 — EQ 情緒探索島 (Mood Harbor v2.0 · 100 題完整版)｜互動核心引擎
// 依賴 window.MOOD_HARBOR_DATA (data.js)
// ==========================================================================
(function () {
  "use strict";

  const DATA = window.MOOD_HARBOR_DATA;
  if (!DATA) {
    console.error("MOOD_HARBOR_DATA 未載入，請確認 data.js 與 index.html 位於同一層目錄。");
    return;
  }

  const STORAGE_KEY = "mood_harbor_save_v1";

  function defaultSave() {
    return {
      track: "kids",
      xp: 0,
      soundOn: true,
      completed: {
        kids: { recognize: [], face: [], understand: [], stabilize: [], communicate: [] },
        adult: { recognize: [], face: [], understand: [], stabilize: [], communicate: [] }
      }
    };
  }

  function loadSave() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultSave();
      const parsed = JSON.parse(raw);
      const base = defaultSave();
      base.track = parsed.track === "adult" ? "adult" : "kids";
      base.xp = typeof parsed.xp === "number" ? parsed.xp : 0;
      base.soundOn = typeof parsed.soundOn === "boolean" ? parsed.soundOn : true;
      ["kids", "adult"].forEach((t) => {
        if (parsed.completed && parsed.completed[t]) {
          ["recognize", "face", "understand", "stabilize", "communicate"].forEach((isl) => {
            if (Array.isArray(parsed.completed[t][isl])) {
              base.completed[t][isl] = parsed.completed[t][isl];
            }
          });
        }
      });
      return base;
    } catch (e) {
      return defaultSave();
    }
  }

  // Fisher-Yates 洗牌，讓 100 題每個選項的正確位置每次皆自然分布
  function shuffleList(arr) {
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = copy[i];
      copy[i] = copy[j];
      copy[j] = tmp;
    }
    return copy;
  }

  const state = {
    save: loadSave(),
    view: "lobby",
    recIdx: 0,
    recAnswered: false,
    faceIdx: 0,
    faceSorted: {},
    faceAcceptDone: false,
    iceIdx: 0,
    iceLayerIdx: 0,
    iceRevealed: [],
    stabTab: "breath",
    breathRunning: false,
    breathTimerId: null,
    breathPhaseIdx: 0,
    breathSecondsLeft: 4,
    breathCycles: 0,
    groundChecked: {},
    nvcIdx: 0,
    nvcSelectedIdx: null,
    dictFamily: "ALL",
    dictQuery: "",
    resetArmed: false
  };

  function persist() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state.save));
    } catch (e) {
      // ignore storage quota errors
    }
  }

  // ========================================================================
  // Web Audio API 溫柔音效合成器（免外部音檔）
  // ========================================================================
  let audioCtx = null;

  function ensureAudio() {
    if (!state.save.soundOn) return null;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    if (!audioCtx) {
      audioCtx = new Ctx();
    }
    if (audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function playTone(freq, duration, type, volume, delay) {
    const ctx = ensureAudio();
    if (!ctx) return;
    const now = ctx.currentTime + (delay || 0);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type || "sine";
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(volume || 0.08, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + (duration || 0.35));
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + (duration || 0.35) + 0.05);
  }

  function playSfx(kind) {
    if (!state.save.soundOn) return;
    if (kind === "click") {
      playTone(523.25, 0.12, "sine", 0.05, 0);
    } else if (kind === "good") {
      playTone(523.25, 0.22, "sine", 0.07, 0);
      playTone(659.25, 0.25, "sine", 0.07, 0.09);
      playTone(783.99, 0.34, "triangle", 0.06, 0.18);
    } else if (kind === "softWarn") {
      playTone(329.63, 0.18, "sine", 0.05, 0);
      playTone(293.66, 0.22, "sine", 0.05, 0.1);
    } else if (kind === "breath") {
      playTone(392.0, 0.55, "sine", 0.05, 0);
      playTone(587.33, 0.6, "sine", 0.03, 0.08);
    } else if (kind === "celebrate") {
      [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
        playTone(f, 0.35, "triangle", 0.065, idx * 0.09);
      });
    }
  }

  // ========================================================================
  // Web Speech API 台灣國語朗讀
  // ========================================================================
  function stopSpeaking() {
    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
  }

  function speakText(text) {
    if (!("speechSynthesis" in window)) {
      showToast("此瀏覽器不支援語音朗讀功能");
      return;
    }
    stopSpeaking();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = "zh-TW";
    utter.rate = 0.96;
    const voices = window.speechSynthesis.getVoices();
    const twVoice = voices.find((v) => v.lang === "zh-TW") || voices.find((v) => v.lang.startsWith("zh"));
    if (twVoice) utter.voice = twVoice;
    window.speechSynthesis.speak(utter);
    showToast("🔊 正在朗讀…");
  }

  // ========================================================================
  // 輕提示與進度統計
  // ========================================================================
  let toastTimer = null;
  function showToast(msg) {
    const el = document.getElementById("toast");
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 2500);
  }

  function getTrack() {
    return state.save.track;
  }

  function getTitleForXp(xp) {
    const list = DATA.tracks[getTrack()].titles;
    let current = list[0].name;
    list.forEach((item) => {
      if (xp >= item.minXp) current = item.name;
    });
    return current;
  }

  function getIslandTotalItems(islandId, track) {
    if (islandId === "stabilize") return 2;
    return DATA[islandId][track].length;
  }

  function getTotalScenarioCount(track) {
    return (
      DATA.recognize[track].length +
      DATA.face[track].length +
      DATA.understand[track].length +
      DATA.communicate[track].length
    );
  }

  function getCompletedScenarioCount(track) {
    return ["recognize", "face", "understand", "communicate"].reduce((sum, isl) => {
      const validIds = new Set(DATA[isl][track].map((x) => x.id));
      const done = state.save.completed[track][isl].filter((id) => validIds.has(id)).length;
      return sum + done;
    }, 0);
  }

  function getIslandStars(islandId, track) {
    const done = state.save.completed[track][islandId].length;
    const total = getIslandTotalItems(islandId, track);
    if (done === 0) return 0;
    if (done >= total) return 3;
    const ratio = done / total;
    return ratio >= 0.5 ? 2 : 1;
  }

  function markCompleted(islandId, itemId, xpReward) {
    const track = getTrack();
    const arr = state.save.completed[track][islandId];
    if (!arr.includes(itemId)) {
      arr.push(itemId);
      state.save.xp += xpReward;
      persist();
      updateHeaderProgress();
      showToast("💎 獲得 +" + xpReward + " 平靜水晶！");
      return true;
    }
    return false;
  }

  // 隨機抽題（優先從尚未完成的題目中抽出）
  function pickRandomIndex(islandId, currentIdx) {
    const track = getTrack();
    const list = DATA[islandId][track];
    const doneSet = new Set(state.save.completed[track][islandId]);
    const undone = [];
    list.forEach((item, idx) => {
      if (!doneSet.has(item.id) && idx !== currentIdx) undone.push(idx);
    });
    if (undone.length > 0) {
      return undone[Math.floor(Math.random() * undone.length)];
    }
    if (list.length <= 1) return 0;
    let next = currentIdx;
    while (next === currentIdx) {
      next = Math.floor(Math.random() * list.length);
    }
    return next;
  }

  function populateSelect(selectId, islandId, currentIdx, labelFn) {
    const track = getTrack();
    const list = DATA[islandId][track];
    const doneSet = new Set(state.save.completed[track][islandId]);
    const sel = document.getElementById(selectId);
    sel.innerHTML = "";
    list.forEach((item, idx) => {
      const opt = document.createElement("option");
      opt.value = String(idx);
      const mark = doneSet.has(item.id) ? "✓ " : "○ ";
      opt.textContent = mark + "第 " + (idx + 1) + " 題｜" + labelFn(item);
      if (idx === currentIdx) opt.selected = true;
      sel.appendChild(opt);
    });
  }

  function updateHeaderProgress() {
    document.getElementById("xp-count").textContent = String(state.save.xp);
    document.getElementById("explorer-title").textContent = getTitleForXp(state.save.xp);
    const soundBtn = document.getElementById("btn-sound");
    soundBtn.textContent = state.save.soundOn ? "🔊" : "🔇";
    soundBtn.setAttribute("aria-pressed", String(state.save.soundOn));

    document.getElementById("track-kids").classList.toggle("active", getTrack() === "kids");
    document.getElementById("track-adult").classList.toggle("active", getTrack() === "adult");
  }

  // ========================================================================
  // 視圖切換
  // ========================================================================
  function switchView(viewName) {
    stopSpeaking();
    if (viewName !== "stabilize") {
      stopBreathing();
    }
    state.view = viewName;
    document.querySelectorAll(".view").forEach((el) => {
      el.classList.toggle("active", el.id === "view-" + viewName);
    });
    document.querySelectorAll("#island-nav .nav-pill").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.view === viewName);
    });
    window.scrollTo({ top: 0, behavior: "smooth" });

    if (viewName === "lobby") renderLobby();
    else if (viewName === "recognize") renderRecognize();
    else if (viewName === "face") renderFace();
    else if (viewName === "understand") renderIceberg();
    else if (viewName === "stabilize") renderStabilize();
    else if (viewName === "communicate") renderNvc();
    else if (viewName === "dictionary") renderDictionary();
  }

  // ========================================================================
  // 視圖 0：大廳渲染
  // ========================================================================
  function renderLobby() {
    const track = getTrack();
    const trackInfo = DATA.tracks[track];
    let totalStars = 0;
    DATA.islands.forEach((isl) => {
      totalStars += getIslandStars(isl.id, track);
    });
    const maxStars = DATA.islands.length * 3;

    const doneScenarios = getCompletedScenarioCount(track);
    const totalScenarios = getTotalScenarioCount(track);
    const allTrackScenarios = getTotalScenarioCount("kids") + getTotalScenarioCount("adult");
    const pct = totalScenarios > 0 ? Math.round((doneScenarios / totalScenarios) * 100) : 0;

    document.getElementById("hero-track-badge").textContent =
      trackInfo.shortLabel + " · " + trackInfo.badge;
    document.getElementById("hero-bank-badge").textContent =
      "📚 雙軌共 " + allTrackScenarios + " 題情境庫";
    document.getElementById("hero-stars-badge").textContent =
      "⭐ 已收集 " + totalStars + " / " + maxStars + " 顆心嶼之星";
    document.getElementById("hero-greeting").textContent = trackInfo.greeting;
    document.getElementById("lobby-progress-label").textContent =
      "本模式已完成 " + doneScenarios + " / " + totalScenarios + " 題情境";
    document.getElementById("lobby-progress-text").textContent = pct + "%";
    document.getElementById("lobby-progress-fill").style.width = pct + "%";

    const grid = document.getElementById("lobby-island-grid");
    grid.innerHTML = "";
    DATA.islands.forEach((isl) => {
      const stars = getIslandStars(isl.id, track);
      const done = state.save.completed[track][isl.id].length;
      const total = getIslandTotalItems(isl.id, track);
      const desc = track === "kids" ? isl.descKids : isl.descAdult;

      let starsHtml = "";
      for (let i = 1; i <= 3; i++) {
        starsHtml += '<span class="' + (i <= stars ? "lit" : "") + '">★</span>';
      }

      const card = document.createElement("article");
      card.className = "island-card";
      card.style.setProperty("--island-color", isl.color);
      card.tabIndex = 0;
      card.innerHTML =
        '<div>' +
          '<div class="island-card-top">' +
            '<span class="island-emoji">' + isl.icon + "</span>" +
            '<div class="island-stars" aria-label="已獲得 ' + stars + ' 顆星">' + starsHtml + "</div>" +
          "</div>" +
          '<span class="island-goal">' + isl.step + " · " + isl.eqGoal + "</span>" +
          "<h3>" + isl.name + "（" + isl.subtitle + "）</h3>" +
          "<p>" + desc + "</p>" +
        "</div>" +
        '<div class="island-card-foot">' +
          "<span>完成進度 " + done + " / " + total + "</span>" +
          "<span>登島探索 →</span>" +
        "</div>";

      card.addEventListener("click", () => {
        playSfx("click");
        switchView(isl.id);
      });
      card.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          playSfx("click");
          switchView(isl.id);
        }
      });
      grid.appendChild(card);
    });
  }

  // ========================================================================
  // 視圖 1：認識島（情緒雷達）
  // ========================================================================
  function renderRecognize() {
    const list = DATA.recognize[getTrack()];
    if (state.recIdx >= list.length || state.recIdx < 0) state.recIdx = 0;
    const item = list[state.recIdx];
    state.recAnswered = false;

    document.getElementById("rec-counter").textContent = "情境 " + (state.recIdx + 1) + " / " + list.length;
    populateSelect("rec-select", "recognize", state.recIdx, (it) =>
      it.scene.length > 20 ? it.scene.slice(0, 20) + "…" : it.scene
    );

    document.getElementById("rec-scene").textContent = item.scene;
    document.getElementById("rec-question").textContent = item.question;

    const sigWrap = document.getElementById("rec-signals");
    sigWrap.innerHTML = "";
    item.bodySignals.forEach((sig) => {
      const span = document.createElement("span");
      span.className = "signal-chip";
      span.textContent = "• " + sig;
      sigWrap.appendChild(span);
    });

    const optWrap = document.getElementById("rec-options");
    optWrap.innerHTML = "";
    document.getElementById("rec-feedback").classList.add("hidden");

    // 自動洗牌選項順序，同時保留原始索引判定正解
    const shuffledOpts = shuffleList(
      item.options.map((text, origIdx) => ({ text, origIdx }))
    );

    shuffledOpts.forEach((optObj) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "option-btn";
      btn.dataset.origIdx = String(optObj.origIdx);
      btn.textContent = optObj.text;
      btn.addEventListener("click", () => handleRecognizeAnswer(optObj.origIdx, item));
      optWrap.appendChild(btn);
    });

    document.getElementById("rec-next-btn").textContent =
      state.recIdx === list.length - 1 ? "完成認識島，前往面對島 →" : "下一個情境 →";
  }

  function handleRecognizeAnswer(selectedOrigIdx, item) {
    if (state.recAnswered) return;
    state.recAnswered = true;
    const buttons = document.querySelectorAll("#rec-options .option-btn");
    const isCorrect = selectedOrigIdx === item.answerIndex;

    buttons.forEach((btn) => {
      btn.disabled = true;
      const orig = Number(btn.dataset.origIdx);
      if (orig === item.answerIndex) btn.classList.add("correct");
      else if (orig === selectedOrigIdx) btn.classList.add("wrong");
    });

    const status = document.getElementById("rec-feedback-status");
    if (isCorrect) {
      playSfx("good");
      status.className = "feedback-status success";
      status.textContent = "🎯 雷達精準命中！你成功辨識出這份細膩的情緒。";
      markCompleted("recognize", item.id, 25);
    } else {
      playSfx("softWarn");
      status.className = "feedback-status warn";
      status.textContent = "💡 差一點點！這個情境最貼近的情緒是「" + item.options[item.answerIndex] + "」。";
      markCompleted("recognize", item.id, 15);
    }

    populateSelect("rec-select", "recognize", state.recIdx, (it) =>
      it.scene.length > 20 ? it.scene.slice(0, 20) + "…" : it.scene
    );
    document.getElementById("rec-encyc-title").textContent = item.encyclopediaTitle;
    document.getElementById("rec-encyc-body").textContent = item.encyclopedia;
    document.getElementById("rec-tip").textContent = item.tip;
    document.getElementById("rec-feedback").classList.remove("hidden");
  }

  // ========================================================================
  // 視圖 2：面對島（浪潮觀察室）
  // ========================================================================
  function renderFace() {
    const list = DATA.face[getTrack()];
    if (state.faceIdx >= list.length || state.faceIdx < 0) state.faceIdx = 0;
    const item = list[state.faceIdx];
    state.faceSorted = {};
    state.faceAcceptDone = false;

    document.getElementById("face-counter").textContent = "案例 " + (state.faceIdx + 1) + " / " + list.length;
    populateSelect("face-select", "face", state.faceIdx, (it) => it.title);

    document.getElementById("face-case-title").textContent = "🌊 浪潮現場｜" + item.title;
    document.getElementById("face-story").textContent = item.story;
    document.getElementById("face-sort-progress").textContent = "已完成 0 / " + item.items.length;

    const sortList = document.getElementById("face-sort-list");
    sortList.innerHTML = "";
    const shuffledStatements = shuffleList(item.items);
    shuffledStatements.forEach((st, idx) => {
      const row = document.createElement("div");
      row.className = "sort-item";
      row.id = "sort-item-" + idx;
      row.innerHTML =
        '<div class="sort-item-row">' +
          '<div class="sort-text">「' + st.text + "」</div>" +
          '<div class="sort-actions">' +
            '<button type="button" class="sort-btn" data-choice="fact">📷 客觀事實</button>' +
            '<button type="button" class="sort-btn" data-choice="story">💭 大腦腦補</button>' +
          "</div>" +
        "</div>" +
        '<div class="sort-explain hidden"></div>';

      row.querySelectorAll(".sort-btn").forEach((btn) => {
        btn.addEventListener("click", () => handleSortPick(idx, btn.dataset.choice, st, item));
      });
      sortList.appendChild(row);
    });

    const accSec = document.getElementById("face-accept-section");
    accSec.classList.add("hidden");
    document.getElementById("face-accept-feedback").classList.add("hidden");
    document.getElementById("face-accept-prompt").textContent = item.acceptPrompt;

    const accOpts = document.getElementById("face-accept-options");
    accOpts.innerHTML = "";
    const shuffledAccept = shuffleList(item.acceptOptions);
    shuffledAccept.forEach((opt, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "option-btn";
      btn.textContent = opt.text;
      btn.addEventListener("click", () => handleFaceAccept(idx, opt, item));
      accOpts.appendChild(btn);
    });

    document.getElementById("face-next-btn").textContent =
      state.faceIdx === list.length - 1 ? "完成面對島，前往理解島 →" : "下一個案例 →";
  }

  function handleSortPick(idx, choice, st, caseItem) {
    if (state.faceSorted[idx]) return;
    const row = document.getElementById("sort-item-" + idx);
    const buttons = row.querySelectorAll(".sort-btn");
    const exp = row.querySelector(".sort-explain");

    if (choice === st.type) {
      playSfx("good");
      state.faceSorted[idx] = true;
      row.classList.add("solved");
      buttons.forEach((b) => {
        b.disabled = true;
        if (b.dataset.choice === choice) b.classList.add("picked-right");
      });
      exp.textContent = "✓ 正確！" + st.explain;
      exp.classList.remove("hidden");

      const doneCount = Object.keys(state.faceSorted).length;
      document.getElementById("face-sort-progress").textContent =
        "已完成 " + doneCount + " / " + caseItem.items.length;

      if (doneCount === caseItem.items.length) {
        const accSec = document.getElementById("face-accept-section");
        accSec.classList.remove("hidden");
        accSec.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
    } else {
      playSfx("softWarn");
      buttons.forEach((b) => {
        if (b.dataset.choice === choice) {
          b.classList.add("picked-wrong");
          setTimeout(() => b.classList.remove("picked-wrong"), 500);
        }
      });
      exp.textContent = "再想想看喔：這句話是『攝影機拍得到的事實』，還是『大腦自己加上的猜測』？";
      exp.classList.remove("hidden");
    }
  }

  function handleFaceAccept(selectedIdx, opt, caseItem) {
    const buttons = document.querySelectorAll("#face-accept-options .option-btn");
    buttons.forEach((b) => b.classList.remove("selected", "correct", "wrong"));
    buttons[selectedIdx].classList.add("selected", opt.best ? "correct" : "wrong");

    const status = document.getElementById("face-accept-status");
    const explain = document.getElementById("face-accept-explain");
    explain.textContent = opt.feedback;
    document.getElementById("face-accept-feedback").classList.remove("hidden");

    if (opt.best) {
      playSfx("celebrate");
      status.className = "feedback-status success";
      status.textContent = "🌊 穩穩接住浪潮了！";
      if (!state.faceAcceptDone) {
        state.faceAcceptDone = true;
        markCompleted("face", caseItem.id, 30);
        populateSelect("face-select", "face", state.faceIdx, (it) => it.title);
      }
    } else {
      playSfx("softWarn");
      status.className = "feedback-status warn";
      status.textContent = "💭 試著換一句更溫柔接納自己的說法看看：";
    }
  }

  // ========================================================================
  // 視圖 3：理解島（薩提爾冰山透視鏡）
  // ========================================================================
  function renderIceberg() {
    const list = DATA.understand[getTrack()];
    if (state.iceIdx >= list.length || state.iceIdx < 0) state.iceIdx = 0;
    const item = list[state.iceIdx];
    state.iceLayerIdx = 0;
    state.iceRevealed = [];

    document.getElementById("ice-counter").textContent = "案例 " + (state.iceIdx + 1) + " / " + list.length;
    populateSelect("ice-select", "understand", state.iceIdx, (it) => it.title);

    document.getElementById("ice-case-title").textContent = item.title;
    document.getElementById("ice-surface-text").textContent = item.surfaceBehavior;
    document.getElementById("ice-complete-panel").classList.add("hidden");
    document.getElementById("ice-dive-panel").classList.remove("hidden");
    document.getElementById("ice-next-btn").textContent =
      state.iceIdx === list.length - 1 ? "完成理解島，前往穩定島 →" : "探索下一座冰山 →";

    renderIcebergLayer(item);
  }

  function renderIcebergLayer(item) {
    for (let i = 0; i < 3; i++) {
      const g = document.getElementById("svg-ice-layer-" + i);
      g.classList.toggle("revealed", i < state.iceRevealed.length);
      g.classList.toggle("active", i === state.iceLayerIdx && state.iceRevealed.length < 3);
    }

    const revWrap = document.getElementById("ice-revealed-list");
    revWrap.innerHTML = "";
    state.iceRevealed.forEach((rev) => {
      const div = document.createElement("div");
      div.className = "ice-rev-item";
      div.innerHTML = "<strong>" + rev.depth + "</strong>" + rev.reveal;
      revWrap.appendChild(div);
    });

    if (state.iceLayerIdx >= item.layers.length) {
      document.getElementById("ice-dive-panel").classList.add("hidden");
      document.getElementById("ice-insight-text").textContent = item.insight;
      document.getElementById("ice-complete-panel").classList.remove("hidden");
      markCompleted("understand", item.id, 30);
      populateSelect("ice-select", "understand", state.iceIdx, (it) => it.title);
      return;
    }

    const layer = item.layers[state.iceLayerIdx];
    document.getElementById("ice-depth-badge").textContent =
      "正在下潛（第 " + (state.iceLayerIdx + 1) + " / 3 層）：" + layer.depth;
    document.getElementById("ice-prompt").textContent = layer.prompt;
    document.getElementById("ice-wrong-hint").classList.add("hidden");

    const optWrap = document.getElementById("ice-options");
    optWrap.innerHTML = "";
    const shuffled = shuffleList(
      layer.options.map((text, origIdx) => ({ text, origIdx }))
    );

    shuffled.forEach((optObj) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "option-btn";
      btn.textContent = optObj.text;
      btn.addEventListener("click", () => {
        if (optObj.origIdx === layer.answerIndex) {
          playSfx(state.iceLayerIdx === 2 ? "celebrate" : "good");
          state.iceRevealed.push({ depth: layer.depth, reveal: layer.reveal });
          state.iceLayerIdx += 1;
          renderIcebergLayer(item);
        } else {
          playSfx("softWarn");
          btn.classList.add("wrong");
          document.getElementById("ice-wrong-hint").classList.remove("hidden");
        }
      });
      optWrap.appendChild(btn);
    });
  }

  // ========================================================================
  // 視圖 4：穩定島（呼吸燈塔 & 5-4-3-2-1 感官著陸）
  // ========================================================================
  function renderStabilize() {
    document.getElementById("tab-breath").classList.toggle("active", state.stabTab === "breath");
    document.getElementById("tab-ground").classList.toggle("active", state.stabTab === "ground");
    document.getElementById("panel-breath").classList.toggle("hidden", state.stabTab !== "breath");
    document.getElementById("panel-ground").classList.toggle("hidden", state.stabTab !== "ground");

    updateBreathUI();
    renderGrounding();
  }

  function updateBreathUI() {
    const phases = DATA.stabilize.breathing.phases;
    const target = DATA.stabilize.breathing.targetCycles;
    const p = phases[state.breathPhaseIdx];
    const halo = document.getElementById("breath-halo");

    document.getElementById("breath-cycles").textContent = state.breathCycles + " / " + target + " 輪";
    document.getElementById("btn-breath-toggle").textContent = state.breathRunning ? "⏸ 暫停引導" : "▶ 開始引導呼吸";

    document.querySelectorAll("#breath-step-dots .b-dot").forEach((dot) => {
      dot.classList.toggle("active", state.breathRunning && Number(dot.dataset.phase) === state.breathPhaseIdx);
    });

    if (!state.breathRunning) {
      document.getElementById("breath-phase-name").textContent = "準備呼吸";
      document.getElementById("breath-timer").textContent = "4";
      document.getElementById("breath-phase-en").textContent = "4-4-4-4 Box Breathing";
      halo.style.transform = "scale(1)";
      halo.style.background = "linear-gradient(135deg, #2E7D87, #6E9B84)";
    } else {
      document.getElementById("breath-phase-name").textContent = p.name;
      document.getElementById("breath-timer").textContent = String(state.breathSecondsLeft);
      document.getElementById("breath-phase-en").textContent = p.en;
      document.getElementById("breath-guide").textContent = getTrack() === "kids" ? p.guideKids : p.guideAdult;
      halo.style.transform = "scale(" + p.scale + ")";
      halo.style.background = p.color;
    }

    const done = state.save.completed[getTrack()].stabilize.includes("breath-box") || state.breathCycles >= target;
    document.getElementById("breath-done-banner").classList.toggle("hidden", !done);
  }

  function startBreathing() {
    if (state.breathRunning) return;
    state.breathRunning = true;
    state.breathPhaseIdx = 0;
    state.breathSecondsLeft = 4;
    playSfx("breath");
    updateBreathUI();

    state.breathTimerId = setInterval(() => {
      state.breathSecondsLeft -= 1;
      if (state.breathSecondsLeft <= 0) {
        state.breathPhaseIdx = (state.breathPhaseIdx + 1) % 4;
        state.breathSecondsLeft = 4;
        playSfx("breath");
        if (state.breathPhaseIdx === 0) {
          state.breathCycles += 1;
          if (state.breathCycles >= DATA.stabilize.breathing.targetCycles) {
            playSfx("celebrate");
            markCompleted("stabilize", "breath-box", 35);
          }
        }
      }
      updateBreathUI();
    }, 1000);
  }

  function stopBreathing() {
    state.breathRunning = false;
    if (state.breathTimerId) {
      clearInterval(state.breathTimerId);
      state.breathTimerId = null;
    }
    updateBreathUI();
  }

  function renderGrounding() {
    const steps = DATA.stabilize.grounding[getTrack()];
    const list = document.getElementById("ground-list");
    list.innerHTML = "";

    let doneCount = 0;
    steps.forEach((step) => {
      const key = getTrack() + "-" + step.num;
      const isDone = Boolean(state.groundChecked[key]);
      if (isDone) doneCount += 1;

      const card = document.createElement("div");
      card.className = "ground-item" + (isDone ? " done" : "");
      card.innerHTML =
        '<div class="ground-num">' + step.num + "</div>" +
        '<div class="ground-body">' +
          "<h4>" + step.icon + " " + step.sense + "</h4>" +
          "<p>" + step.prompt + "</p>" +
          '<input type="text" class="ground-input" placeholder="' + step.placeholder + '" value="' + (state.groundChecked[key + "_txt"] || "") + '" />' +
        "</div>" +
        '<button type="button" class="ground-check-btn">' + (isDone ? "✓ 已覺察" : "完成這一步") + "</button>";

      const input = card.querySelector(".ground-input");
      input.addEventListener("input", (e) => {
        state.groundChecked[key + "_txt"] = e.target.value;
      });

      const btn = card.querySelector(".ground-check-btn");
      btn.addEventListener("click", () => {
        state.groundChecked[key] = !state.groundChecked[key];
        playSfx(state.groundChecked[key] ? "good" : "click");
        renderGrounding();
      });

      list.appendChild(card);
    });

    document.getElementById("ground-progress").textContent = "已完成 " + doneCount + " / 5 步";
    const allDone = doneCount === 5;
    document.getElementById("ground-done-banner").classList.toggle("hidden", !allDone);
    if (allDone) {
      if (markCompleted("stabilize", "grounding-54321", 35)) {
        playSfx("celebrate");
      }
    }
  }

  // ========================================================================
  // 視圖 5：溝通島（非暴力對話屋）
  // ========================================================================
  function clampPct(n) {
    return Math.max(0, Math.min(100, n));
  }

  function setMeters(defense, trust) {
    const d = clampPct(defense);
    const t = clampPct(trust);
    document.getElementById("meter-defense-val").textContent = d + "%";
    document.getElementById("meter-defense-bar").style.width = d + "%";
    document.getElementById("meter-trust-val").textContent = t + "%";
    document.getElementById("meter-trust-bar").style.width = t + "%";
  }

  function renderNvc() {
    const list = DATA.communicate[getTrack()];
    if (state.nvcIdx >= list.length || state.nvcIdx < 0) state.nvcIdx = 0;
    const item = list[state.nvcIdx];
    state.nvcSelectedIdx = null;

    document.getElementById("nvc-counter").textContent = "對話 " + (state.nvcIdx + 1) + " / " + list.length;
    populateSelect("nvc-select", "communicate", state.nvcIdx, (it) => it.title);

    document.getElementById("nvc-avatar").textContent = item.partnerAvatar;
    document.getElementById("nvc-case-title").textContent = item.title;
    document.getElementById("nvc-partner-name").textContent = item.partner;
    document.getElementById("nvc-situation").textContent = item.situation;
    setMeters(item.initDefense, item.initTrust);

    document.getElementById("nvc-result").classList.add("hidden");
    const optWrap = document.getElementById("nvc-options");
    optWrap.innerHTML = "";

    const letters = ["A", "B", "C"];
    const shuffledOptions = shuffleList(item.options);
    shuffledOptions.forEach((opt, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "option-btn";
      btn.textContent = letters[idx] + "｜" + opt.text;
      btn.addEventListener("click", () => handleNvcPick(idx, opt, item));
      optWrap.appendChild(btn);
    });

    document.getElementById("nvc-next-btn").textContent =
      state.nvcIdx === list.length - 1 ? "完成五島探索，回到地圖 →" : "下一個對話情境 →";
  }

  function handleNvcPick(idx, opt, item) {
    state.nvcSelectedIdx = idx;
    const buttons = document.querySelectorAll("#nvc-options .option-btn");
    buttons.forEach((b, i) => {
      b.classList.remove("selected", "correct", "wrong");
      if (i === idx) {
        b.classList.add("selected", opt.isBest ? "correct" : "wrong");
      }
    });

    setMeters(item.initDefense + opt.defenseDelta, item.initTrust + opt.trustDelta);

    document.getElementById("nvc-partner-os").textContent = opt.partnerOs;
    document.getElementById("nvc-partner-reply").textContent = opt.partnerReply;
    document.getElementById("nvc-style-badge").textContent =
      (opt.isBest ? "🌟 推薦溝通模式：" : "🔍 溝通風格解析：") + opt.label;
    document.getElementById("nvc-analysis").textContent = opt.nvcAnalysis;
    document.getElementById("nvc-result").classList.remove("hidden");

    if (opt.isBest) {
      playSfx("celebrate");
      markCompleted("communicate", item.id, 35);
      populateSelect("nvc-select", "communicate", state.nvcIdx, (it) => it.title);
    } else {
      playSfx("softWarn");
    }
  }

  // ========================================================================
  // 視圖 6：情緒詞典（16 種情緒 3D 翻轉卡）
  // ========================================================================
  function renderDictionary() {
    const q = state.dictQuery.trim().toLowerCase();
    const fam = state.dictFamily;
    const track = getTrack();

    const filtered = DATA.dictionary.filter((emo) => {
      if (fam !== "ALL" && emo.family !== fam) return false;
      if (!q) return true;
      const hay = (emo.name + " " + emo.en + " " + emo.family + " " + emo.body + " " + emo.message + " " + emo.kidsEx + " " + emo.adultEx).toLowerCase();
      return hay.includes(q);
    });

    document.getElementById("dict-count-pill").textContent =
      "顯示 " + filtered.length + " / " + DATA.dictionary.length + " 種情緒";

    const grid = document.getElementById("dict-grid");
    const empty = document.getElementById("dict-empty");
    grid.innerHTML = "";
    empty.classList.toggle("hidden", filtered.length > 0);

    filtered.forEach((emo) => {
      const example = track === "kids" ? emo.kidsEx : emo.adultEx;
      const exLabel = track === "kids" ? "🧒 校園例子" : "🧑 生活／職場例子";

      const card = document.createElement("div");
      card.className = "flip-card";
      card.style.setProperty("--emo-color", emo.color);
      card.tabIndex = 0;
      card.setAttribute("aria-label", emo.name + "，點擊翻轉查看詳細說明");
      card.innerHTML =
        '<div class="flip-inner">' +
          '<div class="flip-face flip-front">' +
            '<span class="emo-family-tag">' + emo.family + "</span>" +
            '<div>' +
              '<div class="emo-emoji">' + emo.emoji + "</div>" +
              '<h3 class="emo-name">' + emo.name + "</h3>" +
              '<div class="emo-en">' + emo.en + "</div>" +
            "</div>" +
            '<p class="emo-teaser">' + emo.body + "</p>" +
            '<span class="flip-hint">點擊翻面看解析 ↻</span>' +
          "</div>" +
          '<div class="flip-face flip-back">' +
            '<div class="flip-back-head">' +
              "<strong>" + emo.emoji + " " + emo.name + "</strong>" +
              '<button type="button" class="mini-speak-btn">🔊 朗讀</button>' +
            "</div>" +
            '<div class="emo-detail-block"><strong>💓 身體訊號：</strong>' + emo.body + "</div>" +
            '<div class="emo-detail-block"><strong>📩 內在訊息：</strong>' + emo.message + "</div>" +
            '<div class="emo-detail-block"><strong>' + exLabel + "：</strong>" + example + "</div>" +
            '<div class="emo-detail-block"><strong>🌿 安放小技巧：</strong>' + emo.coping + "</div>" +
          "</div>" +
        "</div>";

      card.addEventListener("click", () => {
        playSfx("click");
        card.classList.toggle("flipped");
      });
      card.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          playSfx("click");
          card.classList.toggle("flipped");
        }
      });

      const speakBtn = card.querySelector(".mini-speak-btn");
      speakBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        speakText(emo.name + "。身體訊號：" + emo.body + "內在訊息：" + emo.message + "安放小技巧：" + emo.coping);
      });

      grid.appendChild(card);
    });
  }

  // ========================================================================
  // 全域事件綁定
  // ========================================================================
  function bindEvents() {
    document.getElementById("btn-home").addEventListener("click", () => {
      playSfx("click");
      switchView("lobby");
    });
    document.getElementById("btn-open-dict").addEventListener("click", () => {
      playSfx("click");
      switchView("dictionary");
    });
    document.getElementById("btn-start-journey").addEventListener("click", () => {
      playSfx("click");
      switchView("recognize");
    });
    document.getElementById("btn-hero-dict").addEventListener("click", () => {
      playSfx("click");
      switchView("dictionary");
    });

    document.getElementById("btn-sound").addEventListener("click", () => {
      state.save.soundOn = !state.save.soundOn;
      persist();
      updateHeaderProgress();
      showToast(state.save.soundOn ? "🔊 已開啟溫柔音效" : "🔇 已切換為靜音");
      if (state.save.soundOn) playSfx("click");
    });

    // 雙軌模式一鍵切換
    ["track-kids", "track-adult"].forEach((id) => {
      document.getElementById(id).addEventListener("click", (e) => {
        const nextTrack = e.currentTarget.dataset.track;
        if (state.save.track === nextTrack) return;
        stopSpeaking();
        state.save.track = nextTrack;
        state.recIdx = 0;
        state.faceIdx = 0;
        state.iceIdx = 0;
        state.nvcIdx = 0;
        persist();
        updateHeaderProgress();
        playSfx("good");
        showToast("已切換為 " + DATA.tracks[nextTrack].shortLabel);
        switchView(state.view);
      });
    });

    document.querySelectorAll("#island-nav .nav-pill").forEach((btn) => {
      btn.addEventListener("click", () => {
        playSfx("click");
        switchView(btn.dataset.view);
      });
    });

    // 重置進度（二次點擊確認）
    document.getElementById("btn-reset-save").addEventListener("click", (e) => {
      const btn = e.currentTarget;
      if (!state.resetArmed) {
        state.resetArmed = true;
        btn.textContent = "⚠️ 再點一次確認清空進度";
        setTimeout(() => {
          state.resetArmed = false;
          btn.textContent = "↺ 重置本機進度";
        }, 4000);
        return;
      }
      state.resetArmed = false;
      btn.textContent = "↺ 重置本機進度";
      state.save = defaultSave();
      state.groundChecked = {};
      state.breathCycles = 0;
      persist();
      updateHeaderProgress();
      renderLobby();
      showToast("已重置本機探索進度");
    });

    // 認識島控制與快速跳題
    document.getElementById("rec-speak-btn").addEventListener("click", () => {
      const item = DATA.recognize[getTrack()][state.recIdx];
      speakText(item.scene + "。身體訊號：" + item.bodySignals.join("，") + "。" + item.question);
    });
    document.getElementById("rec-prev-btn").addEventListener("click", () => {
      playSfx("click");
      const len = DATA.recognize[getTrack()].length;
      state.recIdx = (state.recIdx - 1 + len) % len;
      renderRecognize();
    });
    document.getElementById("rec-skip-btn").addEventListener("click", () => {
      playSfx("click");
      const len = DATA.recognize[getTrack()].length;
      state.recIdx = (state.recIdx + 1) % len;
      renderRecognize();
    });
    document.getElementById("rec-random-btn").addEventListener("click", () => {
      playSfx("click");
      state.recIdx = pickRandomIndex("recognize", state.recIdx);
      renderRecognize();
    });
    document.getElementById("rec-select").addEventListener("change", (e) => {
      playSfx("click");
      state.recIdx = Number(e.target.value);
      renderRecognize();
    });
    document.getElementById("rec-next-btn").addEventListener("click", () => {
      playSfx("click");
      const list = DATA.recognize[getTrack()];
      if (state.recIdx < list.length - 1) {
        state.recIdx += 1;
        renderRecognize();
      } else {
        state.recIdx = 0;
        switchView("face");
      }
    });

    // 面對島控制與快速跳題
    document.getElementById("face-speak-btn").addEventListener("click", () => {
      const item = DATA.face[getTrack()][state.faceIdx];
      speakText(item.title + "。" + item.story);
    });
    document.getElementById("face-prev-btn").addEventListener("click", () => {
      playSfx("click");
      const len = DATA.face[getTrack()].length;
      state.faceIdx = (state.faceIdx - 1 + len) % len;
      renderFace();
    });
    document.getElementById("face-skip-btn").addEventListener("click", () => {
      playSfx("click");
      const len = DATA.face[getTrack()].length;
      state.faceIdx = (state.faceIdx + 1) % len;
      renderFace();
    });
    document.getElementById("face-random-btn").addEventListener("click", () => {
      playSfx("click");
      state.faceIdx = pickRandomIndex("face", state.faceIdx);
      renderFace();
    });
    document.getElementById("face-select").addEventListener("change", (e) => {
      playSfx("click");
      state.faceIdx = Number(e.target.value);
      renderFace();
    });
    document.getElementById("face-next-btn").addEventListener("click", () => {
      playSfx("click");
      const list = DATA.face[getTrack()];
      if (state.faceIdx < list.length - 1) {
        state.faceIdx += 1;
        renderFace();
      } else {
        state.faceIdx = 0;
        switchView("understand");
      }
    });

    // 理解島控制與快速跳題
    document.getElementById("ice-speak-btn").addEventListener("click", () => {
      const item = DATA.understand[getTrack()][state.iceIdx];
      speakText(item.title + "。" + item.surfaceBehavior);
    });
    document.getElementById("ice-prev-btn").addEventListener("click", () => {
      playSfx("click");
      const len = DATA.understand[getTrack()].length;
      state.iceIdx = (state.iceIdx - 1 + len) % len;
      renderIceberg();
    });
    document.getElementById("ice-skip-btn").addEventListener("click", () => {
      playSfx("click");
      const len = DATA.understand[getTrack()].length;
      state.iceIdx = (state.iceIdx + 1) % len;
      renderIceberg();
    });
    document.getElementById("ice-random-btn").addEventListener("click", () => {
      playSfx("click");
      state.iceIdx = pickRandomIndex("understand", state.iceIdx);
      renderIceberg();
    });
    document.getElementById("ice-select").addEventListener("change", (e) => {
      playSfx("click");
      state.iceIdx = Number(e.target.value);
      renderIceberg();
    });
    document.getElementById("ice-next-btn").addEventListener("click", () => {
      playSfx("click");
      const list = DATA.understand[getTrack()];
      if (state.iceIdx < list.length - 1) {
        state.iceIdx += 1;
        renderIceberg();
      } else {
        state.iceIdx = 0;
        switchView("stabilize");
      }
    });

    // 穩定島分頁與控制
    document.querySelectorAll(".subtab-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        playSfx("click");
        state.stabTab = btn.dataset.stab;
        if (state.stabTab !== "breath") stopBreathing();
        renderStabilize();
      });
    });
    document.getElementById("btn-breath-toggle").addEventListener("click", () => {
      if (state.breathRunning) stopBreathing();
      else startBreathing();
    });
    document.getElementById("btn-breath-reset").addEventListener("click", () => {
      stopBreathing();
      state.breathCycles = 0;
      state.breathPhaseIdx = 0;
      state.breathSecondsLeft = 4;
      updateBreathUI();
      showToast("已重新歸零呼吸計數");
    });

    // 溝通島控制與快速跳題
    document.getElementById("nvc-speak-btn").addEventListener("click", () => {
      const item = DATA.communicate[getTrack()][state.nvcIdx];
      speakText(item.title + "。" + item.situation);
    });
    document.getElementById("nvc-prev-btn").addEventListener("click", () => {
      playSfx("click");
      const len = DATA.communicate[getTrack()].length;
      state.nvcIdx = (state.nvcIdx - 1 + len) % len;
      renderNvc();
    });
    document.getElementById("nvc-skip-btn").addEventListener("click", () => {
      playSfx("click");
      const len = DATA.communicate[getTrack()].length;
      state.nvcIdx = (state.nvcIdx + 1) % len;
      renderNvc();
    });
    document.getElementById("nvc-random-btn").addEventListener("click", () => {
      playSfx("click");
      state.nvcIdx = pickRandomIndex("communicate", state.nvcIdx);
      renderNvc();
    });
    document.getElementById("nvc-select").addEventListener("change", (e) => {
      playSfx("click");
      state.nvcIdx = Number(e.target.value);
      renderNvc();
    });
    document.getElementById("nvc-next-btn").addEventListener("click", () => {
      playSfx("click");
      const list = DATA.communicate[getTrack()];
      if (state.nvcIdx < list.length - 1) {
        state.nvcIdx += 1;
        renderNvc();
      } else {
        state.nvcIdx = 0;
        switchView("lobby");
      }
    });

    // 情緒詞典搜尋與篩選
    document.getElementById("dict-search").addEventListener("input", (e) => {
      state.dictQuery = e.target.value;
      renderDictionary();
    });
    document.querySelectorAll("#dict-filters .filter-pill").forEach((btn) => {
      btn.addEventListener("click", () => {
        playSfx("click");
        state.dictFamily = btn.dataset.family;
        document.querySelectorAll("#dict-filters .filter-pill").forEach((b) => {
          b.classList.toggle("active", b === btn);
        });
        renderDictionary();
      });
    });
  }

  bindEvents();
  updateHeaderProgress();
  renderLobby();
})();

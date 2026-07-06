const CONNECT_TIMEOUT_MS = 30000;
const ASR_START_TIMEOUT_MS = 15000;
const ASR_STOP_TIMEOUT_MS = 1200;

const state = {
  messages: [],
  controller: null,
  running: false,
  asr: {
    recognition: null,
    active: false,
    starting: false,
    paused: false,
    baseText: "",
    finalText: "",
    available: false,
    manualStop: false,
    pendingSend: false,
    restartTimer: null,
    startTimeoutTimer: null,
    stopFallbackTimer: null,
  },
};

const els = {
  apiKey: document.querySelector("#apiKey"),
  baseUrl: document.querySelector("#baseUrl"),
  model: document.querySelector("#model"),
  stream: document.querySelector("#stream"),
  showReasoning: document.querySelector("#showReasoning"),
  bypassProxy: document.querySelector("#bypassProxy"),
  voiceDialogMode: document.querySelector("#voiceDialogMode"),
  thinking: document.querySelector("#thinking"),
  reasoningEffort: document.querySelector("#reasoningEffort"),
  temperature: document.querySelector("#temperature"),
  temperatureValue: document.querySelector("#temperatureValue"),
  maxTokens: document.querySelector("#maxTokens"),
  asrLanguage: document.querySelector("#asrLanguage"),
  systemPrompt: document.querySelector("#systemPrompt"),
  prompt: document.querySelector("#prompt"),
  form: document.querySelector("#chatForm"),
  messages: document.querySelector("#messages"),
  sendButton: document.querySelector("#sendButton"),
  stopButton: document.querySelector("#stopButton"),
  clearButton: document.querySelector("#clearButton"),
  runStats: document.querySelector("#runStats"),
  keyStatus: document.querySelector("#keyStatus"),
  statusDot: document.querySelector("#statusDot"),
  startAsrButton: document.querySelector("#startAsrButton"),
  pauseAsrButton: document.querySelector("#pauseAsrButton"),
  asrStatus: document.querySelector("#asrStatus"),
  asrDot: document.querySelector("#asrDot"),
  settingsPanel: document.querySelector("#settingsPanel"),
  settingsToggleButton: document.querySelector("#settingsToggleButton"),
};

function setRunning(running) {
  state.running = running;
  els.sendButton.disabled = running;
  els.stopButton.disabled = !running;
  els.prompt.disabled = running;
}

function setStatus(text, mode = "idle") {
  els.runStats.textContent = text;
  els.statusDot.dataset.mode = mode;
}

function saveConfig() {
  const config = {
    baseUrl: els.baseUrl.value,
    model: els.model.value,
    stream: els.stream.checked,
    showReasoning: els.showReasoning.checked,
    bypassProxy: els.bypassProxy.checked,
    voiceDialogMode: els.voiceDialogMode.checked,
    thinking: els.thinking.value,
    reasoningEffort: els.reasoningEffort.value,
    temperature: els.temperature.value,
    maxTokens: els.maxTokens.value,
    asrLanguage: els.asrLanguage.value,
    systemPrompt: els.systemPrompt.value,
  };
  localStorage.setItem("deepseek-stream-config", JSON.stringify(config));
}

function loadConfig() {
  const raw = localStorage.getItem("deepseek-stream-config");
  if (!raw) return;
  try {
    const config = JSON.parse(raw);
    for (const [key, value] of Object.entries(config)) {
      if (!(key in els)) continue;
      if (els[key].type === "checkbox") {
        els[key].checked = Boolean(value);
      } else {
        els[key].value = value;
      }
    }
    els.temperatureValue.textContent = els.temperature.value;
  } catch {
    localStorage.removeItem("deepseek-stream-config");
  }
}

function clearEmptyState() {
  const empty = els.messages.querySelector(".empty-state");
  if (empty) empty.remove();
}

function appendMessage(role, content = "") {
  clearEmptyState();
  const item = document.createElement("article");
  item.className = `message ${role}`;

  const meta = document.createElement("div");
  meta.className = "message-meta";
  meta.textContent = role === "user" ? "You" : "Assistant";

  const body = document.createElement("div");
  body.className = "message-body";
  body.textContent = content;

  const reasoning = document.createElement("div");
  reasoning.className = "message-reasoning";
  reasoning.hidden = true;

  item.append(meta, reasoning, body);
  els.messages.append(item);
  scrollMessages();
  return { item, body, reasoning };
}

function scrollMessages() {
  els.messages.scrollTop = els.messages.scrollHeight;
}

function getMessagesWithSystem(nextMessages) {
  const system = els.systemPrompt.value.trim();
  if (!system) return nextMessages;
  return [{ role: "system", content: system }, ...nextMessages];
}

function getRequestPayload(nextMessages) {
  return {
    apiKey: els.apiKey.value.trim(),
    baseUrl: els.baseUrl.value.trim(),
    model: els.model.value.trim(),
    stream: els.stream.checked,
    bypassProxy: els.bypassProxy.checked,
    thinking: els.thinking.value,
    reasoningEffort: els.reasoningEffort.value,
    temperature: Number(els.temperature.value),
    maxTokens: els.maxTokens.value ? Number(els.maxTokens.value) : "",
    messages: getMessagesWithSystem(nextMessages),
  };
}

async function readError(response) {
  try {
    const data = await response.json();
    return data.error || JSON.stringify(data);
  } catch {
    return await response.text();
  }
}

function parseSseLine(line) {
  const trimmed = line.trim();
  if (!trimmed.startsWith("data:")) return null;
  return trimmed.slice(5).trim();
}

function extractTextFromJson(data) {
  const message = data.choices?.[0]?.message;
  return message?.content || JSON.stringify(data, null, 2);
}

function getSpeechRecognitionConstructor() {
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
}

function setAsrStatus(text, mode = "idle") {
  els.asrStatus.textContent = text;
  els.asrDot.dataset.mode = mode;
}

function setAsrButtons() {
  const { active, available, starting } = state.asr;
  els.startAsrButton.disabled = !available || active || starting || state.running;
  els.pauseAsrButton.disabled = !available || !active;
  const dialogMode = els.voiceDialogMode.checked;
  els.startAsrButton.textContent = state.asr.paused
    ? (dialogMode ? "继续说话" : "继续录音")
    : (dialogMode ? "开始说话" : "开始录音");
  els.pauseAsrButton.textContent = dialogMode ? "结束本轮并发送" : "暂停录音";
}

function composeAsrText(interimText = "") {
  const parts = [state.asr.baseText, state.asr.finalText, interimText]
    .map((part) => part.trim())
    .filter(Boolean);
  return parts.join(" ");
}

function updatePromptFromAsr(interimText = "") {
  els.prompt.value = composeAsrText(interimText);
  els.prompt.scrollTop = els.prompt.scrollHeight;
}

function getCurrentPromptText() {
  return els.prompt.value.trim();
}

function clearAsrStartTimeout() {
  if (state.asr.startTimeoutTimer !== null) {
    window.clearTimeout(state.asr.startTimeoutTimer);
    state.asr.startTimeoutTimer = null;
  }
}

function clearAsrStopFallback() {
  if (state.asr.stopFallbackTimer !== null) {
    window.clearTimeout(state.asr.stopFallbackTimer);
    state.asr.stopFallbackTimer = null;
  }
}

function finishAsrStop() {
  clearAsrStartTimeout();
  clearAsrStopFallback();
  state.asr.starting = false;
  state.asr.active = false;
  state.asr.manualStop = false;
  setAsrButtons();
  if (!state.asr.pendingSend) return;

  state.asr.pendingSend = false;
  window.setTimeout(() => {
    if (!state.running && getCurrentPromptText()) {
      sendCurrentPrompt();
    } else if (!getCurrentPromptText()) {
      setAsrStatus("没有识别到内容", "error");
    }
  }, 80);
}

function initializeAsr() {
  const Recognition = getSpeechRecognitionConstructor();
  state.asr.available = Boolean(Recognition);
  if (!Recognition) {
    setAsrStatus("当前浏览器不支持语音识别", "error");
    setAsrButtons();
    return;
  }

  const recognition = new Recognition();
  recognition.continuous = true;
  recognition.interimResults = true;
  recognition.maxAlternatives = 1;
  state.asr.recognition = recognition;

  recognition.onstart = () => {
    clearAsrStartTimeout();
    state.asr.starting = false;
    state.asr.active = true;
    state.asr.paused = false;
    setAsrStatus("正在听写", "recording");
    setAsrButtons();
  };

  recognition.onresult = (event) => {
    let interimText = "";
    for (let i = event.resultIndex; i < event.results.length; i += 1) {
      const result = event.results[i];
      const transcript = result[0]?.transcript || "";
      if (result.isFinal) {
        state.asr.finalText = `${state.asr.finalText} ${transcript}`.trim();
      } else {
        interimText += transcript;
      }
    }
    updatePromptFromAsr(interimText);
  };

  recognition.onerror = (event) => {
    clearAsrStartTimeout();
    state.asr.starting = false;
    if (event.error === "aborted" && state.asr.manualStop) return;
    state.asr.active = false;
    const messages = {
      "not-allowed": "麦克风权限被拒绝，请在浏览器设置中允许麦克风",
      "service-not-allowed": "浏览器不允许使用语音识别服务",
      "no-speech": "未听到声音",
      "audio-capture": "没有可用麦克风",
      network: "语音识别网络异常",
    };
    setAsrStatus(messages[event.error] || `语音识别异常：${event.error}`, "error");
    setAsrButtons();
  };

  recognition.onend = () => {
    clearAsrStartTimeout();
    state.asr.starting = false;
    const shouldRestart = state.asr.active && !state.asr.paused && !state.asr.manualStop;
    if (shouldRestart) {
      state.asr.restartTimer = window.setTimeout(() => {
        try {
          recognition.start();
        } catch {
          setAsrStatus("语音识别重启失败", "error");
          state.asr.active = false;
          setAsrButtons();
        }
      }, 180);
      return;
    }
    finishAsrStop();
  };

  setAsrStatus("语音输入就绪", "idle");
  setAsrButtons();
}

function startAsr() {
  if (
    !state.asr.available
    || !state.asr.recognition
    || state.running
    || state.asr.active
    || state.asr.starting
  ) {
    return;
  }
  if (state.asr.restartTimer) {
    window.clearTimeout(state.asr.restartTimer);
    state.asr.restartTimer = null;
  }
  state.asr.baseText = els.voiceDialogMode.checked ? "" : els.prompt.value.trim();
  state.asr.finalText = "";
  state.asr.pendingSend = false;
  state.asr.manualStop = false;
  state.asr.paused = false;
  state.asr.starting = true;
  clearAsrStartTimeout();
  clearAsrStopFallback();
  if (els.voiceDialogMode.checked) {
    els.prompt.value = "";
  }
  state.asr.recognition.lang = els.asrLanguage.value || "zh-CN";
  setAsrStatus("正在等待麦克风权限", "busy");
  setAsrButtons();
  try {
    state.asr.recognition.start();
    state.asr.startTimeoutTimer = window.setTimeout(() => {
      if (!state.asr.starting) return;
      state.asr.starting = false;
      state.asr.active = false;
      try {
        state.asr.recognition.abort();
      } catch {
        // The browser has already stopped the recognition session.
      }
      setAsrStatus("麦克风启动超时，请检查浏览器麦克风权限后重试", "error");
      setAsrButtons();
    }, ASR_START_TIMEOUT_MS);
  } catch (error) {
    state.asr.starting = false;
    clearAsrStartTimeout();
    setAsrStatus(
      error.name === "InvalidStateError"
        ? "语音识别状态异常，请刷新页面后重试"
        : `麦克风启动失败：${error.message || error.name}`,
      "error",
    );
    setAsrButtons();
  }
}

function pauseAsr(event, options = {}) {
  event?.preventDefault();
  event?.stopPropagation();
  if (!state.asr.active || !state.asr.recognition) return;
  const sendAfterStop = options.sendAfterStop ?? els.voiceDialogMode.checked;
  state.asr.pendingSend = sendAfterStop;
  state.asr.paused = true;
  state.asr.manualStop = true;
  if (state.asr.restartTimer) {
    window.clearTimeout(state.asr.restartTimer);
    state.asr.restartTimer = null;
  }
  state.asr.stopFallbackTimer = window.setTimeout(finishAsrStop, ASR_STOP_TIMEOUT_MS);
  try {
    state.asr.recognition.stop();
  } catch {
    try {
      state.asr.recognition.abort();
    } catch {
      finishAsrStop();
    }
  }
  setAsrStatus(sendAfterStop ? "正在发送本轮" : "录音已暂停", "idle");
  setAsrButtons();
}

async function streamChat(response, assistantView, requestStarted) {
  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";
  let answer = "";
  let reasoning = "";
  let firstEventMs = null;
  let firstContentMs = null;

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() || "";

    for (const line of lines) {
      const dataLine = parseSseLine(line);
      if (!dataLine) continue;
      if (dataLine === "[DONE]") {
        return { answer, firstEventMs, firstContentMs };
      }

      if (firstEventMs === null) {
        firstEventMs = performance.now() - requestStarted;
      }

      let chunk;
      try {
        chunk = JSON.parse(dataLine);
      } catch {
        continue;
      }

      const delta = chunk.choices?.[0]?.delta || {};
      if (delta.reasoning_content) {
        reasoning += delta.reasoning_content;
        if (els.showReasoning.checked) {
          assistantView.reasoning.hidden = false;
          assistantView.reasoning.textContent = reasoning;
        }
      }

      if (delta.content) {
        if (firstContentMs === null) {
          firstContentMs = performance.now() - requestStarted;
          setStatus(`首字 ${Math.round(firstContentMs)}ms`, "ok");
        }
        answer += delta.content;
        assistantView.body.textContent = answer;
        scrollMessages();
      }
    }
  }

  return { answer, firstEventMs, firstContentMs };
}

async function sendCurrentPrompt() {
  if (state.running) return;

  const prompt = getCurrentPromptText();
  if (!prompt) {
    els.prompt.focus();
    return;
  }

  saveConfig();
  if (state.asr.active) {
    pauseAsr(null, { sendAfterStop: false });
  }
  setRunning(true);
  setAsrButtons();
  setStatus("请求中", "busy");

  const nextMessages = [...state.messages, { role: "user", content: prompt }];
  appendMessage("user", prompt);
  const assistantView = appendMessage("assistant", "");
  els.prompt.value = "";

  state.controller = new AbortController();
  const requestStarted = performance.now();
  let connectionTimedOut = false;
  let connectTimeoutId = window.setTimeout(() => {
    connectionTimedOut = true;
    state.controller?.abort();
  }, CONNECT_TIMEOUT_MS);

  try {
    const response = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(getRequestPayload(nextMessages)),
      signal: state.controller.signal,
    });
    window.clearTimeout(connectTimeoutId);
    connectTimeoutId = null;

    if (!response.ok) {
      throw new Error(await readError(response));
    }

    let answer = "";
    let timing = {};
    if (els.stream.checked) {
      timing = await streamChat(response, assistantView, requestStarted);
      answer = timing.answer;
    } else {
      const data = await response.json();
      answer = extractTextFromJson(data);
      assistantView.body.textContent = answer;
      timing.firstContentMs = performance.now() - requestStarted;
    }

    if (!answer) {
      throw new Error("模型连接已结束，但没有返回正文。请检查模型名称或关闭 Thinking 后重试。");
    }

    const totalMs = performance.now() - requestStarted;
    if (answer) {
      state.messages = [...nextMessages, { role: "assistant", content: answer }];
    }
    const first = timing.firstContentMs === null || timing.firstContentMs === undefined
      ? "n/a"
      : `${Math.round(timing.firstContentMs)}ms`;
    const firstEvent = timing.firstEventMs === null || timing.firstEventMs === undefined
      ? "n/a"
      : `${Math.round(timing.firstEventMs)}ms`;
    setStatus(`首包 ${firstEvent} · 首字 ${first} · 总耗时 ${Math.round(totalMs)}ms`, "ok");
  } catch (error) {
    if (connectionTimedOut) {
      assistantView.item.classList.add("error");
      assistantView.body.textContent = "连接模型超时，请检查网络、API Key 和模型名称。";
      setStatus("连接超时", "error");
    } else if (error.name === "AbortError") {
      assistantView.body.textContent += "\n[已停止]";
      setStatus("已停止", "idle");
    } else {
      assistantView.item.classList.add("error");
      assistantView.body.textContent = error.message || String(error);
      setStatus("请求失败", "error");
    }
  } finally {
    if (connectTimeoutId !== null) window.clearTimeout(connectTimeoutId);
    state.controller = null;
    setRunning(false);
    setAsrButtons();
    els.prompt.focus();
  }
}

async function sendMessage(event) {
  event.preventDefault();
  await sendCurrentPrompt();
}

function stopRequest() {
  if (state.controller) {
    state.controller.abort();
  }
}

function clearMessages() {
  state.messages = [];
  els.messages.innerHTML = `
    <div class="empty-state">
      <strong>准备好了</strong>
      <span>输入内容后发送，回答会实时出现。</span>
    </div>
  `;
  setStatus("等待输入", "idle");
}

async function loadHealth() {
  try {
    const response = await fetch("/api/health");
    const data = await response.json();
    const keyText = data.envKeyAvailable ? "已检测到环境变量 Key" : "未检测到环境变量 Key";
    const proxyText = data.systemProxyAvailable ? "系统代理开启" : "未检测到系统代理";
    els.keyStatus.textContent = `${keyText} · ${proxyText}`;
    if (data.defaultBaseUrl) els.baseUrl.value = els.baseUrl.value || data.defaultBaseUrl;
    if (data.defaultModel) els.model.value = els.model.value || data.defaultModel;
    els.statusDot.dataset.mode = data.envKeyAvailable ? "ok" : "idle";
  } catch {
    els.keyStatus.textContent = "本地服务不可用";
    els.statusDot.dataset.mode = "error";
  }
}

loadConfig();
loadHealth();
initializeAsr();

if (window.matchMedia("(max-width: 860px)").matches) {
  els.settingsPanel.classList.add("mobile-collapsed");
  els.settingsToggleButton.setAttribute("aria-expanded", "false");
  els.settingsToggleButton.textContent = "设置";
}

if ("serviceWorker" in navigator && window.isSecureContext) {
  navigator.serviceWorker.register("/sw.js").catch(() => {});
}

els.form.addEventListener("submit", sendMessage);
els.stopButton.addEventListener("click", stopRequest);
els.clearButton.addEventListener("click", clearMessages);
els.startAsrButton.addEventListener("click", (event) => {
  event.preventDefault();
  event.stopPropagation();
  startAsr();
});
els.pauseAsrButton.addEventListener("click", pauseAsr);
els.settingsToggleButton.addEventListener("click", () => {
  const collapsed = els.settingsPanel.classList.toggle("mobile-collapsed");
  els.settingsToggleButton.setAttribute("aria-expanded", String(!collapsed));
  els.settingsToggleButton.textContent = collapsed ? "设置" : "收起";
});
els.voiceDialogMode.addEventListener("change", () => {
  saveConfig();
  setAsrButtons();
  setAsrStatus(els.voiceDialogMode.checked ? "语音对话模式" : "普通语音输入模式", "idle");
});
els.temperature.addEventListener("input", () => {
  els.temperatureValue.textContent = els.temperature.value;
});

document.querySelectorAll("input, select, textarea").forEach((control) => {
  if (control.id !== "apiKey" && control.id !== "prompt") {
    control.addEventListener("change", saveConfig);
  }
});

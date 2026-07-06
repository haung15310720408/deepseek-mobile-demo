const USB_BACKEND_URL = "http://127.0.0.1:8788";
const CONNECT_TIMEOUT_MS = 15000;
const VOICE_STOP_TIMEOUT_MS = 1000;

const state = {
  messages: [],
  running: false,
  controller: null,
  voice: {
    active: false,
    paused: false,
    finalText: "",
    baseText: "",
    pendingSend: false,
    webRecognition: null,
    usingNative: false,
    nativePartialListener: null,
    nativeListeningListener: null,
    stopFallbackId: null,
  },
};

const els = {
  backendUrl: document.querySelector("#backendUrl"),
  usbMode: document.querySelector("#usbMode"),
  apiKey: document.querySelector("#apiKey"),
  model: document.querySelector("#model"),
  stream: document.querySelector("#stream"),
  voiceDialogMode: document.querySelector("#voiceDialogMode"),
  thinking: document.querySelector("#thinking"),
  asrLanguage: document.querySelector("#asrLanguage"),
  settingsButton: document.querySelector("#settingsButton"),
  settingsPanel: document.querySelector("#settingsPanel"),
  status: document.querySelector("#status"),
  messages: document.querySelector("#messages"),
  prompt: document.querySelector("#prompt"),
  startVoiceButton: document.querySelector("#startVoiceButton"),
  endVoiceButton: document.querySelector("#endVoiceButton"),
  voiceStatus: document.querySelector("#voiceStatus"),
  voiceDot: document.querySelector("#voiceDot"),
  sendButton: document.querySelector("#sendButton"),
  clearButton: document.querySelector("#clearButton"),
};

function getNativeSpeech() {
  return window.Capacitor?.Plugins?.SpeechRecognition || null;
}

function getWebSpeechConstructor() {
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
}

function setStatus(text) {
  els.status.textContent = text;
}

function setVoiceStatus(text, mode = "idle") {
  els.voiceStatus.textContent = text;
  els.voiceDot.dataset.mode = mode;
}

function setRunning(running) {
  state.running = running;
  els.sendButton.disabled = running;
  els.startVoiceButton.disabled = running || state.voice.active;
  els.endVoiceButton.disabled = running || !state.voice.active;
  els.prompt.disabled = running;
}

function updateVoiceButtons() {
  const dialogMode = els.voiceDialogMode.checked;
  els.startVoiceButton.textContent = state.voice.paused
    ? (dialogMode ? "继续说话" : "继续录音")
    : (dialogMode ? "开始说话" : "开始录音");
  els.endVoiceButton.textContent = dialogMode ? "结束本轮并发送" : "暂停录音";
  els.startVoiceButton.disabled = state.running || state.voice.active;
  els.endVoiceButton.disabled = state.running || !state.voice.active;
}

function saveConfig() {
  const config = {
    backendUrl: els.backendUrl.value,
    usbMode: els.usbMode.checked,
    model: els.model.value,
    stream: els.stream.checked,
    voiceDialogMode: els.voiceDialogMode.checked,
    thinking: els.thinking.value,
    asrLanguage: els.asrLanguage.value,
  };
  localStorage.setItem("deepseek-mobile-config", JSON.stringify(config));
}

function loadConfig() {
  const raw = localStorage.getItem("deepseek-mobile-config");
  if (!raw) return;
  try {
    const config = JSON.parse(raw);
    Object.entries(config).forEach(([key, value]) => {
      if (!(key in els)) return;
      if (els[key].type === "checkbox") {
        els[key].checked = Boolean(value);
      } else {
        els[key].value = value;
      }
    });
  } catch {
    localStorage.removeItem("deepseek-mobile-config");
  }
}

function applyConnectionMode() {
  if (els.usbMode.checked) {
    els.backendUrl.value = USB_BACKEND_URL;
  }
  els.backendUrl.disabled = els.usbMode.checked;
}

function normalizeBackendUrl() {
  if (els.usbMode.checked) return USB_BACKEND_URL;
  return els.backendUrl.value.trim().replace(/\/+$/, "");
}

function apiUrl(path) {
  const base = normalizeBackendUrl();
  if (!base) throw new Error("请先填写电脑后端地址，例如 http://192.168.1.23:8788");
  return `${base}${path}`;
}

function appendMessage(role, content = "") {
  const empty = els.messages.querySelector(".empty-state");
  if (empty) empty.remove();

  const item = document.createElement("article");
  item.className = `message ${role}`;
  const meta = document.createElement("div");
  meta.className = "message-meta";
  meta.textContent = role === "user" ? "你" : "DeepSeek";
  const body = document.createElement("div");
  body.className = "message-body";
  body.textContent = content;
  item.append(meta, body);
  els.messages.append(item);
  scrollMessages();
  return { item, body };
}

function scrollMessages() {
  els.messages.scrollTop = els.messages.scrollHeight;
}

function getPayload(nextMessages) {
  return {
    apiKey: els.apiKey.value.trim(),
    baseUrl: "https://api.deepseek.com",
    model: els.model.value.trim() || "deepseek-v4-flash",
    stream: els.stream.checked,
    thinking: els.thinking.value,
    temperature: 0.7,
    messages: nextMessages,
  };
}

function parseSseLine(line) {
  const trimmed = line.trim();
  if (!trimmed.startsWith("data:")) return null;
  return trimmed.slice(5).trim();
}

async function readError(response) {
  try {
    const data = await response.json();
    return data.error || JSON.stringify(data);
  } catch {
    return await response.text();
  }
}

async function streamResponse(response, view, requestStarted) {
  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";
  let answer = "";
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
        return answer;
      }

      let chunk;
      try {
        chunk = JSON.parse(dataLine);
      } catch {
        continue;
      }

      const content = chunk.choices?.[0]?.delta?.content || "";
      if (!content) continue;
      if (firstContentMs === null) {
        firstContentMs = performance.now() - requestStarted;
        setStatus(`首字 ${Math.round(firstContentMs)}ms`);
      }
      answer += content;
      view.body.textContent = answer;
      scrollMessages();
    }
  }

  return answer;
}

async function sendCurrentPrompt() {
  if (state.running) return;
  const prompt = els.prompt.value.trim();
  if (!prompt) {
    els.prompt.focus();
    return;
  }

  saveConfig();
  state.voice.pendingSend = false;
  setRunning(true);
  setStatus("请求中");

  const nextMessages = [...state.messages, { role: "user", content: prompt }];
  appendMessage("user", prompt);
  const assistantView = appendMessage("assistant", "");
  els.prompt.value = "";
  const requestStarted = performance.now();
  state.controller = new AbortController();
  let connectionTimedOut = false;
  let connectTimeoutId = window.setTimeout(() => {
    connectionTimedOut = true;
    state.controller?.abort();
  }, CONNECT_TIMEOUT_MS);

  try {
    const response = await fetch(apiUrl("/api/chat"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(getPayload(nextMessages)),
      signal: state.controller.signal,
    });
    window.clearTimeout(connectTimeoutId);
    connectTimeoutId = null;

    if (!response.ok) throw new Error(await readError(response));

    let answer = "";
    if (els.stream.checked) {
      answer = await streamResponse(response, assistantView, requestStarted);
    } else {
      const data = await response.json();
      answer = data.choices?.[0]?.message?.content || JSON.stringify(data, null, 2);
      assistantView.body.textContent = answer;
    }

    state.messages = [...nextMessages, { role: "assistant", content: answer }];
    setStatus(`完成 · ${Math.round(performance.now() - requestStarted)}ms`);
  } catch (error) {
    assistantView.item.classList.add("error");
    if (connectionTimedOut) {
      assistantView.body.textContent = `连接电脑超时，请检查 USB 调试和 adb reverse。后端：${normalizeBackendUrl()}`;
    } else if (error.name === "AbortError") {
      assistantView.body.textContent = "请求已停止";
    } else if (error instanceof TypeError) {
      assistantView.body.textContent = `无法连接电脑代理。后端：${normalizeBackendUrl()}`;
    } else {
      assistantView.body.textContent = error.message || String(error);
    }
    setStatus("请求失败");
  } finally {
    if (connectTimeoutId !== null) window.clearTimeout(connectTimeoutId);
    state.controller = null;
    setRunning(false);
    updateVoiceButtons();
  }
}

function composeVoiceText(interim = "") {
  return [state.voice.baseText, state.voice.finalText, interim]
    .map((part) => part.trim())
    .filter(Boolean)
    .join(" ");
}

function updatePromptFromVoice(interim = "") {
  els.prompt.value = composeVoiceText(interim);
  els.prompt.scrollTop = els.prompt.scrollHeight;
}

async function requestNativePermissions(plugin) {
  if (plugin.requestPermissions) {
    await plugin.requestPermissions();
    return;
  }
  if (plugin.requestPermission) {
    await plugin.requestPermission();
  }
}

async function startNativeVoice(plugin) {
  state.voice.usingNative = true;
  await requestNativePermissions(plugin);
  if (plugin.removeAllListeners) {
    await plugin.removeAllListeners();
  }
  if (plugin.addListener) {
    state.voice.nativePartialListener = await plugin.addListener("partialResults", (data) => {
      if (!state.voice.active) return;
      const match = data.matches?.[0] || data.value?.[0] || data.results?.[0] || "";
      updatePromptFromVoice(match);
    });
    state.voice.nativeListeningListener = await plugin.addListener("listeningState", (data) => {
      if (data.status === "started") {
        setVoiceStatus("正在听写", "recording");
      }
      if (data.status === "stopped") {
        finishVoiceIfNeeded();
      }
    });
  }

  setVoiceStatus("正在听写", "recording");
  try {
    await plugin.start({
      language: els.asrLanguage.value || "zh-CN",
      maxResults: 1,
      partialResults: true,
      popup: false,
    });
  } catch (error) {
    state.voice.active = false;
    state.voice.usingNative = false;
    updateVoiceButtons();
    setVoiceStatus(error.message || "语音识别失败", "error");
  }
}

function startWebVoice(Recognition) {
  const recognition = new Recognition();
  recognition.continuous = true;
  recognition.interimResults = true;
  recognition.lang = els.asrLanguage.value || "zh-CN";
  state.voice.webRecognition = recognition;

  recognition.onstart = () => {
    setVoiceStatus("正在听写", "recording");
  };
  recognition.onresult = (event) => {
    let interim = "";
    for (let i = event.resultIndex; i < event.results.length; i += 1) {
      const result = event.results[i];
      const text = result[0]?.transcript || "";
      if (result.isFinal) {
        state.voice.finalText = `${state.voice.finalText} ${text}`.trim();
      } else {
        interim += text;
      }
    }
    updatePromptFromVoice(interim);
  };
  recognition.onerror = (event) => {
    setVoiceStatus(`语音识别失败：${event.error}`, "error");
  };
  recognition.onend = () => {
    finishVoiceIfNeeded();
  };
  recognition.start();
}

async function startVoice() {
  if (state.running || state.voice.active) return;
  const dialogMode = els.voiceDialogMode.checked;
  state.voice.active = true;
  state.voice.paused = false;
  state.voice.pendingSend = false;
  clearVoiceStopFallback();
  state.voice.finalText = "";
  state.voice.baseText = dialogMode ? "" : els.prompt.value.trim();
  if (dialogMode) els.prompt.value = "";
  updateVoiceButtons();
  setVoiceStatus("正在请求麦克风权限", "busy");

  const nativePlugin = getNativeSpeech();
  if (nativePlugin) {
    await startNativeVoice(nativePlugin);
    return;
  }

  const Recognition = getWebSpeechConstructor();
  if (Recognition) {
    startWebVoice(Recognition);
    return;
  }

  state.voice.active = false;
  updateVoiceButtons();
  setVoiceStatus("当前环境没有可用语音识别", "error");
}

function clearVoiceStopFallback() {
  if (state.voice.stopFallbackId !== null) {
    window.clearTimeout(state.voice.stopFallbackId);
    state.voice.stopFallbackId = null;
  }
}

function scheduleVoiceStopFallback() {
  clearVoiceStopFallback();
  state.voice.stopFallbackId = window.setTimeout(finishVoiceIfNeeded, VOICE_STOP_TIMEOUT_MS);
}

function endVoice(sendAfterStop = els.voiceDialogMode.checked) {
  if (!state.voice.active) return;
  state.voice.pendingSend = sendAfterStop;
  state.voice.paused = true;
  setVoiceStatus(sendAfterStop ? "正在发送本轮" : "录音已暂停", sendAfterStop ? "busy" : "idle");
  scheduleVoiceStopFallback();

  const nativePlugin = getNativeSpeech();
  if (state.voice.usingNative && nativePlugin?.stop) {
    try {
      nativePlugin.stop().catch(finishVoiceIfNeeded);
    } catch {
      finishVoiceIfNeeded();
    }
    return;
  }

  if (state.voice.webRecognition) {
    try {
      state.voice.webRecognition.stop();
    } catch {
      finishVoiceIfNeeded();
    }
    return;
  }

  finishVoiceIfNeeded();
}

function finishVoiceIfNeeded() {
  clearVoiceStopFallback();
  if (!state.voice.active) return;
  state.voice.active = false;
  state.voice.usingNative = false;
  updateVoiceButtons();

  if (state.voice.pendingSend) {
    state.voice.pendingSend = false;
    window.setTimeout(() => {
      if (els.prompt.value.trim()) {
        sendCurrentPrompt();
      } else {
        setVoiceStatus("没有识别到内容", "error");
      }
    }, 120);
  }
}

function clearConversation() {
  state.messages = [];
  els.messages.innerHTML = `
    <div class="empty-state">
      <strong>语音对话 Demo</strong>
      <span>设置电脑后端地址后，点击开始说话。</span>
    </div>
  `;
  setStatus("已清空");
}

async function checkBackend() {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 3000);
  try {
    const response = await fetch(apiUrl("/api/health"), { signal: controller.signal });
    if (!response.ok) throw new Error("backend not ok");
    setStatus("后端已连接");
  } catch {
    setStatus("请填写并启动电脑后端");
  } finally {
    window.clearTimeout(timeoutId);
  }
}

loadConfig();
applyConnectionMode();
updateVoiceButtons();
setVoiceStatus(getNativeSpeech() ? "原生语音识别就绪" : "语音输入待命", "idle");
checkBackend();

els.settingsButton.addEventListener("click", () => {
  els.settingsPanel.classList.toggle("collapsed");
});
els.startVoiceButton.addEventListener("click", startVoice);
els.endVoiceButton.addEventListener("click", () => endVoice());
els.sendButton.addEventListener("click", sendCurrentPrompt);
els.clearButton.addEventListener("click", clearConversation);

document.querySelectorAll("input, select").forEach((control) => {
  control.addEventListener("change", () => {
    if (control.id === "usbMode") applyConnectionMode();
    saveConfig();
    updateVoiceButtons();
    if (control.id === "backendUrl" || control.id === "usbMode") checkBackend();
  });
});

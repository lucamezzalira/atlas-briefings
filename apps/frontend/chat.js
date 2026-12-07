const UNAVAILABLE = "The chat service is not available. If you are in the workshop, it is deployed in step 2.";

export function createChat() {
  const panel = document.querySelector("#chat-panel");
  const status = document.querySelector("#chat-status");
  const messages = document.querySelector("#chat-messages");
  const form = document.querySelector("#chat-form");
  const input = document.querySelector("#chat-text");
  const sendButton = document.querySelector("#chat-send");
  const retryButton = document.querySelector("#chat-retry");
  const closeButton = document.querySelector("#chat-close");

  let socket = null;
  let started = false;
  let retries = 0;
  let retryTimer = 0;
  let streaming = false;
  let currentBubble = null;
  let currentId = null;
  let pendingTrip = null;
  let lastFocus = null;

  function socketUrl() {
    const proto = location.protocol === "https:" ? "wss:" : "ws:";
    return `${proto}//${location.host}/ws/chat`;
  }

  function setStatus(text) {
    status.textContent = text;
  }

  function setFormEnabled(enabled) {
    input.disabled = !enabled;
    sendButton.disabled = !enabled;
  }

  function addBubble(kind, text) {
    const item = document.createElement("div");
    item.className = `bubble ${kind}`;
    const paragraph = document.createElement("p");
    paragraph.textContent = text;
    item.appendChild(paragraph);
    messages.appendChild(item);
    messages.scrollTop = messages.scrollHeight;
    return paragraph;
  }

  function connect() {
    if (socket && (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)) return;
    clearTimeout(retryTimer);
    setStatus("Connecting...");
    retryButton.hidden = true;
    setFormEnabled(false);

    const ws = new WebSocket(socketUrl());
    socket = ws;

    ws.addEventListener("message", (event) => onFrame(event));
    ws.addEventListener("close", () => {
      if (socket !== ws) return;
      socket = null;
      streaming = false;
      currentBubble = null;
      setFormEnabled(false);
      failConnection();
    });
  }

  function failConnection() {
    if (retries >= 3) {
      setStatus(UNAVAILABLE);
      retryButton.hidden = false;
      return;
    }
    const delay = 400 * 2 ** retries;
    retries += 1;
    retryTimer = setTimeout(connect, delay);
  }

  function onFrame(event) {
    let frame;
    try {
      frame = JSON.parse(event.data);
    } catch {
      return;
    }
    if (!frame || typeof frame !== "object") return;

    if (frame.type === "ready") {
      retries = 0;
      setStatus("Ready");
      setFormEnabled(!streaming);
      return;
    }

    if (frame.type === "assistant_delta" && typeof frame.text === "string") {
      if (!currentBubble || (typeof frame.id === "string" && frame.id !== currentId)) {
        currentId = typeof frame.id === "string" ? frame.id : currentId;
        currentBubble = addBubble("assistant", "");
      }
      currentBubble.textContent += frame.text;
      messages.scrollTop = messages.scrollHeight;
      return;
    }

    if (frame.type === "assistant_done") {
      streaming = false;
      currentBubble = null;
      setFormEnabled(socket && socket.readyState === WebSocket.OPEN);
      return;
    }

    if (frame.type === "error") {
      const message = typeof frame.message === "string" && frame.message
        ? frame.message
        : "The assistant is not available right now.";
      addBubble("error", message);
      streaming = false;
      currentBubble = null;
      setFormEnabled(socket && socket.readyState === WebSocket.OPEN);
    }
  }

  function open(options = {}) {
    if (typeof options.prefill === "string") input.value = options.prefill;
    if (options.destination || options.tripType) {
      pendingTrip = {
        destination: options.destination || "",
        tripType: options.tripType || "",
      };
    }
    lastFocus = document.activeElement;
    panel.hidden = false;
    input.focus();
    if (!started) {
      started = true;
      connect();
    }
  }

  function close() {
    panel.hidden = true;
    if (lastFocus && typeof lastFocus.focus === "function") lastFocus.focus();
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const text = input.value.trim().slice(0, 1000);
    if (!text || streaming || !socket || socket.readyState !== WebSocket.OPEN) return;

    const frame = {
      type: "user_message",
      id: crypto.randomUUID(),
      text,
    };
    if (pendingTrip && pendingTrip.destination) frame.destination = pendingTrip.destination.slice(0, 80);
    if (pendingTrip && pendingTrip.tripType) frame.tripType = pendingTrip.tripType;
    pendingTrip = null;

    socket.send(JSON.stringify(frame));
    addBubble("user", text);
    input.value = "";
    streaming = true;
    currentId = frame.id;
    currentBubble = addBubble("assistant", "");
    setFormEnabled(false);
  });

  retryButton.addEventListener("click", () => {
    retries = 0;
    connect();
  });

  closeButton.addEventListener("click", close);

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !panel.hidden) close();
  });

  return { open, close };
}

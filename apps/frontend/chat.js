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
  let assistantSource = "";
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

  function addAssistantBubble() {
    const item = document.createElement("div");
    item.className = "bubble assistant";
    const body = document.createElement("div");
    body.className = "bubble-body";
    item.appendChild(body);
    messages.appendChild(item);
    messages.scrollTop = messages.scrollHeight;
    return body;
  }

  function escapeHtml(text) {
    return text
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;");
  }

  function inlineMarkup(text) {
    const linked = text.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1");
    return escapeHtml(linked)
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
      .replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s).,!?]|$)/g, "$1<em>$2</em>");
  }

  function markdownToHtml(source) {
    const parts = [];
    let list = [];
    let listTag = "ul";
    let paragraph = [];

    function flushList() {
      if (list.length === 0) return;
      parts.push(
        `<${listTag}>${list.map((item) => `<li>${inlineMarkup(item)}</li>`).join("")}</${listTag}>`,
      );
      list = [];
    }

    function flushParagraph() {
      if (paragraph.length === 0) return;
      parts.push(`<p>${inlineMarkup(paragraph.join(" "))}</p>`);
      paragraph = [];
    }

    for (const line of source.replaceAll("\r\n", "\n").split("\n")) {
      const trimmed = line.trim();
      if (trimmed === "" || trimmed === "---" || trimmed === "***") {
        flushList();
        flushParagraph();
        continue;
      }
      const heading = /^(#{1,3})\s+(.*)$/.exec(trimmed);
      if (heading) {
        flushList();
        flushParagraph();
        parts.push(`<h3>${inlineMarkup(heading[2])}</h3>`);
        continue;
      }
      const title = /^\*\*(.+)\*\*$/.exec(trimmed);
      if (title) {
        flushList();
        flushParagraph();
        parts.push(`<h3>${inlineMarkup(title[1])}</h3>`);
        continue;
      }
      const bullet = /^[-*]\s+(.*)$/.exec(trimmed);
      const numbered = /^\d+\.\s+(.*)$/.exec(trimmed);
      if (bullet || numbered) {
        flushParagraph();
        const nextTag = numbered ? "ol" : "ul";
        if (list.length > 0 && listTag !== nextTag) flushList();
        listTag = nextTag;
        list.push((bullet || numbered)[1]);
        continue;
      }
      flushList();
      paragraph.push(trimmed);
    }
    flushList();
    flushParagraph();
    return parts.join("");
  }

  function sanitizeHtml(source) {
    const doc = new DOMParser().parseFromString(source, "text/html");
    const root = document.createElement("div");
    const allowed = new Set(["P", "H3", "UL", "OL", "LI", "STRONG", "EM", "BR"]);
    const drop = new Set(["SCRIPT", "STYLE", "IFRAME", "OBJECT", "EMBED", "LINK", "META"]);

    function walk(node, parent) {
      for (const child of node.childNodes) {
        if (child.nodeType === Node.TEXT_NODE) {
          parent.appendChild(document.createTextNode(child.textContent));
          continue;
        }
        if (child.nodeType !== Node.ELEMENT_NODE) continue;
        if (drop.has(child.tagName)) continue;
        if (!allowed.has(child.tagName)) {
          walk(child, parent);
          continue;
        }
        const element = document.createElement(child.tagName.toLowerCase());
        walk(child, element);
        parent.appendChild(element);
      }
    }

    walk(doc.body, root);
    return root.innerHTML;
  }

  function renderRich(source) {
    if (/<\/?[a-z][^>]*>/i.test(source)) return sanitizeHtml(source);
    return markdownToHtml(source);
  }

  function paintAssistant(body, source) {
    body.innerHTML = renderRich(source);
    messages.scrollTop = messages.scrollHeight;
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
        assistantSource = "";
        currentBubble = addAssistantBubble();
      }
      assistantSource += frame.text;
      paintAssistant(currentBubble, assistantSource);
      return;
    }

    if (frame.type === "assistant_done") {
      streaming = false;
      assistantSource = "";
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
      assistantSource = "";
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
    assistantSource = "";
    currentBubble = addAssistantBubble();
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

import { loadCatalogue } from "./api.js";
import { makeArt } from "./art.js";
import { createChat } from "./chat.js";

export const SITE_NAME = "Atlas Briefings";
const BUILD_DATE = "7 December 2026";

const TYPE_LABEL = {
  family: "Family",
  ski: "Ski",
  sea: "Sea",
};

const FILTERS = [
  ["all", "All"],
  ["family", "Family"],
  ["ski", "Ski"],
  ["sea", "Sea"],
];

const chat = createChat();
const catalogue = document.querySelector("#catalogue");
const filters = document.querySelector("#filters");
const tripCount = document.querySelector("#trip-count");

let items = [];
let mode = "loading";
let current = "all";

document.title = SITE_NAME;
for (const node of document.querySelectorAll("[data-site-name]")) {
  node.textContent = SITE_NAME;
}
document.querySelector("#build-date").textContent = BUILD_DATE;
document.querySelector("#hero-art").appendChild(makeArt("alpine", "hero"));

for (const button of document.querySelectorAll(".js-open-chat")) {
  button.addEventListener("click", () => chat.open());
}

document.querySelector("#assistant-link").addEventListener("click", (event) => {
  event.preventDefault();
  chat.open();
});

for (const [value, label] of FILTERS) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = label;
  button.setAttribute("aria-pressed", value === current ? "true" : "false");
  button.addEventListener("click", () => {
    current = value;
    for (const other of filters.querySelectorAll("button")) {
      other.setAttribute("aria-pressed", other === button ? "true" : "false");
    }
    if (mode === "ok") renderCards();
  });
  filters.appendChild(button);
}

function clear(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
}

function showPlaceholders() {
  clear(catalogue);
  const note = document.createElement("p");
  note.className = "sr-only";
  note.textContent = "Loading trips";
  catalogue.appendChild(note);
  for (let index = 0; index < 3; index += 1) {
    const card = document.createElement("article");
    card.className = "card placeholder";
    card.setAttribute("aria-hidden", "true");
    catalogue.appendChild(card);
  }
}

function showNotice(text, withRetry) {
  clear(catalogue);
  const panel = document.createElement("div");
  panel.className = "notice";
  const paragraph = document.createElement("p");
  paragraph.textContent = text;
  panel.appendChild(paragraph);
  if (withRetry) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "button secondary";
    button.textContent = "Try again";
    button.addEventListener("click", () => {
      void refresh();
    });
    panel.appendChild(button);
  }
  catalogue.appendChild(panel);
}

function tripCard(item) {
  const card = document.createElement("article");
  card.className = "card";

  const art = document.createElement("div");
  art.className = "art-tile";
  art.appendChild(makeArt(item.art || "alpine", item.id || "trip"));
  card.appendChild(art);

  const type = document.createElement("p");
  type.className = "trip-type";
  type.textContent = TYPE_LABEL[item.tripType] || String(item.tripType || "");
  card.appendChild(type);

  const name = document.createElement("h3");
  name.textContent = String(item.name || "");
  card.appendChild(name);

  const country = document.createElement("p");
  country.className = "meta";
  country.textContent = String(item.country || "");
  card.appendChild(country);

  const price = document.createElement("p");
  price.className = "meta";
  price.textContent = `From EUR ${item.priceFrom} per person`;
  card.appendChild(price);

  const nights = document.createElement("p");
  nights.className = "meta";
  nights.textContent = `${item.nights} nights`;
  card.appendChild(nights);

  const summary = document.createElement("p");
  summary.className = "summary";
  summary.textContent = String(item.summary || "");
  card.appendChild(summary);

  const button = document.createElement("button");
  button.type = "button";
  button.className = "button secondary";
  button.textContent = "Ask about this trip";
  button.addEventListener("click", () => {
    const tripName = String(item.name || "this trip");
    chat.open({
      prefill: `What should I know before going on ${tripName}?`,
      destination: tripName,
      tripType: item.tripType,
    });
  });
  card.appendChild(button);
  return card;
}

function renderCards() {
  clear(catalogue);
  const shown = current === "all" ? items : items.filter((item) => item.tripType === current);
  if (shown.length === 0) {
    const paragraph = document.createElement("p");
    paragraph.className = "notice";
    paragraph.textContent = "No trips in this group.";
    catalogue.appendChild(paragraph);
    return;
  }
  for (const item of shown) catalogue.appendChild(tripCard(item));
}

async function refresh() {
  mode = "loading";
  tripCount.textContent = "-";
  showPlaceholders();
  const result = await loadCatalogue();
  mode = result.state;
  if (result.state === "ok") {
    items = result.items;
    tripCount.textContent = String(items.length);
    renderCards();
    return;
  }
  items = [];
  if (result.state === "hello") {
    showNotice("The catalogue API is connected and waiting for step 1.", false);
    return;
  }
  showNotice("The catalogue is not available yet.", true);
}

void refresh();

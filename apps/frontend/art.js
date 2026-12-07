const NS = "http://www.w3.org/2000/svg";

function el(name, attrs, children = []) {
  const node = document.createElementNS(NS, name);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  for (const child of children) node.appendChild(child);
  return node;
}

function gradient(id, stops) {
  const node = el("linearGradient", { id, x1: "0", y1: "0", x2: "0", y2: "1" });
  for (const [offset, color] of stops) {
    node.appendChild(el("stop", { offset, "stop-color": color }));
  }
  return node;
}

export function makeArt(key, suffix) {
  const id = `${key}-${suffix}`;
  const svg = el("svg", { viewBox: "0 0 800 480", preserveAspectRatio: "xMidYMid slice", "aria-hidden": "true" });
  const defs = el("defs", {});
  svg.appendChild(defs);

  if (key === "lake") {
    defs.appendChild(gradient(id, [["0%", "#d5e4ea"], ["55%", "#f7f2ef"], ["100%", "#6f9aab"]]));
    svg.appendChild(el("rect", { width: "800", height: "480", fill: `url(#${id})` }));
    svg.appendChild(el("ellipse", { cx: "560", cy: "150", rx: "46", ry: "46", fill: "#f3d7a4" }));
    svg.appendChild(el("rect", { x: "0", y: "250", width: "800", height: "230", fill: "#7ea3b0" }));
    svg.appendChild(el("ellipse", { cx: "560", cy: "310", rx: "28", ry: "10", fill: "#f3d7a4", opacity: "0.7" }));
  } else if (key === "coast") {
    defs.appendChild(gradient(id, [["0%", "#c9dbe3"], ["100%", "#f4efe9"]]));
    svg.appendChild(el("rect", { width: "800", height: "480", fill: `url(#${id})` }));
    svg.appendChild(el("polygon", { points: "0,480 0,180 220,260 360,140 520,300 800,200 800,480", fill: "#8d8174" }));
    svg.appendChild(el("rect", { x: "0", y: "320", width: "800", height: "160", fill: "#3d6f86" }));
  } else if (key === "beach") {
    defs.appendChild(gradient(id, [["0%", "#f6d7b0"], ["45%", "#f7f2ef"], ["100%", "#e4c48f"]]));
    svg.appendChild(el("rect", { width: "800", height: "480", fill: `url(#${id})` }));
    svg.appendChild(el("circle", { cx: "180", cy: "140", r: "54", fill: "#f2b04a" }));
    svg.appendChild(el("path", { d: "M0 300 Q200 250 400 310 T800 280 V480 H0 Z", fill: "#e7c99a" }));
  } else if (key === "aurora") {
    defs.appendChild(gradient(id, [["0%", "#0e1c24"], ["100%", "#16343a"]]));
    svg.appendChild(el("rect", { width: "800", height: "480", fill: `url(#${id})` }));
    svg.appendChild(el("path", { d: "M0 180 Q200 80 400 190 T800 140", fill: "none", stroke: "#7dcea0", "stroke-width": "28", opacity: "0.8" }));
    svg.appendChild(el("path", { d: "M0 240 Q240 120 480 250 T800 190", fill: "none", stroke: "#c39bd3", "stroke-width": "18", opacity: "0.75" }));
    for (const [cx, cy] of [[80, 60], [220, 90], [410, 40], [640, 70], [720, 120]]) {
      svg.appendChild(el("circle", { cx: String(cx), cy: String(cy), r: "2.5", fill: "#f7f2ef" }));
    }
  } else {
    defs.appendChild(gradient(id, [["0%", "#d7e4ea"], ["100%", "#f4efe9"]]));
    svg.appendChild(el("rect", { width: "800", height: "480", fill: `url(#${id})` }));
    svg.appendChild(el("circle", { cx: "640", cy: "110", r: "42", fill: "#f2d2a2" }));
    svg.appendChild(el("polygon", { points: "40,420 220,180 360,420", fill: "#8a8178" }));
    svg.appendChild(el("polygon", { points: "240,420 430,120 620,420", fill: "#5e6b66" }));
    svg.appendChild(el("polygon", { points: "480,420 660,210 800,420", fill: "#3e4a45" }));
  }

  return svg;
}

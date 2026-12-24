export function element(tag: string, className: string, ...content: (Node | string)[]) {
  const node = document.createElement(tag);
  node.className = className;
  node.append(...content);
  return node;
}

export function button(label: string, onClick: (event: MouseEvent) => void, className: string) {
  const node = document.createElement("button");
  node.type = "button";
  node.className = className;
  node.textContent = label;
  node.addEventListener("click", onClick);
  return node;
}

const SVG = "http://www.w3.org/2000/svg";

/** The app's logo without its background, which the bar itself stands in for. */
export function logo(): SVGElement {
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", "24 22 80 97");
  svg.setAttribute("aria-hidden", "true");
  const dot = document.createElementNS(SVG, "circle");
  dot.setAttribute("cx", "64");
  dot.setAttribute("cy", "42");
  dot.setAttribute("r", "16");
  const tail = document.createElementNS(SVG, "path");
  tail.setAttribute("d", "M48 76h32v10c0 14-8 24-22 29l-6-9c8-3 12-8 12-14H48z");
  svg.append(dot, tail);
  return svg;
}

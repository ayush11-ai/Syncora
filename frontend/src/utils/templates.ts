import { DEFAULT_CSS, DEFAULT_HTML, DEFAULT_JS } from "./constants";

export type TemplateId = "welcome" | "blank" | "counter" | "grid";

export interface ProjectTemplate {
  id: TemplateId;
  name: string;
  description: string;
  html: string;
  css: string;
  javascript: string;
}

export const PROJECT_TEMPLATES: ProjectTemplate[] = [
  {
    id: "welcome",
    name: "Welcome Card",
    description: "Default Syncora starter card",
    html: DEFAULT_HTML,
    css: DEFAULT_CSS,
    javascript: DEFAULT_JS,
  },
  {
    id: "blank",
    name: "Blank",
    description: "Empty HTML, CSS, and JS files",
    html: "",
    css: "",
    javascript: "",
  },
  {
    id: "counter",
    name: "Interactive Counter",
    description: "Buttons with live JS state",
    html: `<main class="card">
  <span class="label">Counter</span>
  <h1 id="count">0</h1>
  <div class="actions">
    <button id="dec">−1</button>
    <button id="reset">Reset</button>
    <button id="inc" class="primary">+1</button>
  </div>
</main>`,
    css: `* { box-sizing: border-box; }
body {
  margin: 0;
  min-height: 100vh;
  display: grid;
  place-items: center;
  background: #f4f4f5;
  font-family: system-ui, sans-serif;
  color: #09090b;
}
.card {
  background: #ffffff;
  border: 1px solid #e4e4e7;
  border-radius: 14px;
  padding: 28px 36px;
  text-align: center;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.06);
}
.label { font-size: 12px; text-transform: uppercase; letter-spacing: 0.08em; color: #71717a; }
#count { font-size: 56px; margin: 10px 0 20px; font-variant-numeric: tabular-nums; }
.actions { display: flex; gap: 8px; justify-content: center; }
button {
  padding: 8px 16px;
  border-radius: 8px;
  border: 1px solid #d4d4d8;
  background: #ffffff;
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
}
button.primary { background: #09090b; color: #ffffff; border-color: #09090b; }`,
    javascript: `let count = 0;
const display = document.getElementById("count");

const render = () => {
  display.textContent = count;
  console.log("Count:", count);
};

document.getElementById("inc").addEventListener("click", () => { count++; render(); });
document.getElementById("dec").addEventListener("click", () => { count--; render(); });
document.getElementById("reset").addEventListener("click", () => { count = 0; render(); });`,
  },
  {
    id: "grid",
    name: "Responsive Grid",
    description: "Auto-fit CSS Grid card layout",
    html: `<section class="page">
  <header>
    <h1>Responsive Grid</h1>
    <p>Resize the preview pane to watch the columns adapt automatically.</p>
  </header>
  <div class="grid">
    <article class="tile"><h3>01. Fluid</h3><p>Uses CSS repeat() and auto-fit.</p></article>
    <article class="tile"><h3>02. Clean</h3><p>Zero media queries required.</p></article>
    <article class="tile"><h3>03. Fast</h3><p>Ready for cards, dashboards, or galleries.</p></article>
  </div>
</section>`,
    css: `* { box-sizing: border-box; }
body {
  margin: 0;
  padding: 32px 24px;
  background: #fafafa;
  color: #09090b;
  font-family: system-ui, sans-serif;
}
.page { max-width: 820px; margin: 0 auto; }
header { margin-bottom: 24px; }
h1 { margin: 0 0 6px; font-size: 24px; }
header p { margin: 0; color: #71717a; font-size: 14px; }
.grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
  gap: 16px;
}
.tile {
  background: #ffffff;
  border: 1px solid #e4e4e7;
  border-radius: 10px;
  padding: 20px;
  transition: transform 0.15s ease, border-color 0.15s ease;
}
.tile:hover { transform: translateY(-2px); border-color: #a1a1aa; }
.tile h3 { margin: 0 0 8px; font-size: 15px; }
.tile p { margin: 0; color: #52525b; font-size: 13.5px; line-height: 1.5; }`,
    javascript: `document.querySelectorAll(".tile").forEach((tile) => {
  tile.addEventListener("click", () => {
    console.log("Clicked:", tile.querySelector("h3").textContent);
  });
});`,
  },
];
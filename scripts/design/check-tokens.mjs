// Jayeone design-token checker + CSS generator. Dependency-free (Node 20+).
// Usage:
//   node scripts/design/check-tokens.mjs                       check + regenerate docs/design/tokens/*.css
//   node scripts/design/check-tokens.mjs --check               check only; fail if committed CSS is stale (for CI)
//   node scripts/design/check-tokens.mjs --tokens <file> --out <dir>   e.g. docs/design/tokens/option-b/tokens.dtcg.json
// Optional provenance check (primitive colours equal Tailwind v3 defaults):
//   TW3_ROOT=<folder containing node_modules/tailwindcss@3> node scripts/design/check-tokens.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const here = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const arg = (name, dflt) => { const i = argv.indexOf(name); return i >= 0 && argv[i + 1] ? argv[i + 1] : dflt; };
const tokensPath = path.resolve(arg("--tokens", path.join(here, "../../docs/design/tokens/tokens.dtcg.json")));
const outDir = path.resolve(arg("--out", path.dirname(tokensPath)));
const checkOnly = argv.includes("--check");
const src = JSON.parse(fs.readFileSync(tokensPath, "utf8"));
let failures = 0, passes = 0;
const ok = (c, m) => { if (c) passes++; else { failures++; console.log("FAIL  " + m); } };

// ---------- flatten ----------
function walk(node, path, out) {
  if (node && typeof node === "object" && "$value" in node) { out.push({ path, value: node.$value, type: node.$type }); return; }
  if (!node || typeof node !== "object") return;
  for (const [k, v] of Object.entries(node)) { if (k.startsWith("$")) continue; walk(v, [...path, k], out); }
}
function flatten(root, prefix, inheritType) {
  const out = []; walk(root, prefix, out); return out;
}
const prim = flatten(src.color, ["color"]);
const sem = flatten(src.semantic.color, ["sem"]);
const dark = flatten(src.theme.consoleDark.color, ["sem"]);
const others = {};
for (const g of ["space","target","radius","border-width","icon","icon-stroke","elevation","z","font","motion","breakpoint"]) others[g] = flatten(src[g], [g]);
const name = p => p.join(".");
const primMap = new Map(prim.map(t => [name(t.path), t.value]));

// ---------- alias resolution ----------
function resolve(v, map, seen = []) {
  if (typeof v !== "string" || !/^\{.+\}$/.test(v)) return v;
  const key = v.slice(1, -1);
  const keyN = key.startsWith("semantic.color.") ? "sem." + key.slice(15) : key;
  ok(!seen.includes(keyN), `alias cycle at ${keyN}`);
  const target = map.get(keyN);
  ok(target !== undefined, `unresolved alias ${v}`);
  return resolve(target, map, [...seen, keyN]);
}
const semMap = new Map([...primMap, ...sem.map(t => [name(t.path), t.value])]);
const lightRes = new Map(sem.map(t => [name(t.path), resolve(t.value, semMap)]));
const darkMap = new Map([...semMap, ...dark.map(t => [name(t.path), t.value])]);
const darkRes = new Map([...lightRes]); for (const t of dark) darkRes.set(name(t.path), resolve(t.value, darkMap));
ok(dark.every(t => lightRes.has(name(t.path))), "dark theme overrides a key that does not exist in the default theme");

// ---------- 1. provenance: primitives equal Tailwind v3 default palette ----------
let tw; try { tw = createRequire((process.env.TW3_ROOT || process.cwd()) + "/")("tailwindcss/colors"); } catch { console.log("SKIP  provenance (optional: set TW3_ROOT to a folder where tailwindcss@3 is installed)"); }
if (tw) for (const t of prim) {
  const [, hue, shade] = t.path; if (hue === "white") { ok(t.value === "#ffffff", "white"); continue; }
  ok(tw[hue] && tw[hue][shade] === t.value, `primitive ${name(t.path)} ${t.value} != Tailwind ${tw[hue]?.[shade]}`);
}

// ---------- 2. contrast ----------
const lum = h => { h = h.replace("#",""); const c = [0,2,4].map(i => parseInt(h.slice(i,i+2),16)/255).map(x => x<=0.03928 ? x/12.92 : ((x+0.055)/1.055)**2.4); return 0.2126*c[0]+0.7152*c[1]+0.0722*c[2]; };
const cr = (a,b) => { const [x,y] = [lum(a),lum(b)].sort((p,q)=>q-p); return (x+0.05)/(y+0.05); };
const T = { aaa: 7, text: 4.5, ui: 3 };
const pairs = (R) => {
  const P = [];
  const add = (fg, bg, min, why) => P.push([fg, bg, min, why]);
  for (const bg of ["surface.canvas","surface.raised","surface.sunken"]) {
    add("content.primary", bg, T.aaa, "body text AAA (sunlight)"); add("content.secondary", bg, T.aaa, "secondary text AAA");
    add("content.muted", bg, T.text, "muted text AA"); add("content.link", bg, T.text, "link AA"); add("content.brand", bg, T.text, "brand text AA");
    add("content.money", bg, T.aaa, "money digits AAA"); add("content.money-positive", bg, T.text, "money+ AA"); add("content.money-negative", bg, T.text, "money- AA");
    add("line.control", bg, T.ui, "input boundary 1.4.11"); add("line.focus", bg, T.ui, "focus indicator");
  }
  add("content.inverse", "surface.inverse", T.aaa, "inverse text");
  for (const s of ["primary-bg","primary-bg-hover","primary-bg-active"]) add("action.primary-fg", "action."+s, T.text, "primary button label "+s);
  add("action.secondary-fg", "action.secondary-bg", T.text, "secondary label"); add("action.secondary-fg", "action.secondary-bg-hover", T.text, "secondary label hover");
  add("action.secondary-border", "action.secondary-bg", T.ui, "secondary border");
  add("action.danger-fg", "action.danger-bg", T.text, "danger label"); add("action.danger-fg", "action.danger-bg-hover", T.text, "danger label hover");
  add("action.caution-fg", "action.caution-bg", T.text, "caution label");
  for (const k of ["success","warning","danger","info"]) { add(`feedback.${k}-fg`, `feedback.${k}-bg`, T.aaa, `${k} message text`); add(`feedback.${k}-icon`, `feedback.${k}-bg`, T.ui, `${k} icon`); }
  for (let i=1;i<=6;i++) { add(`dataviz.cat-${i}`, "surface.raised", T.ui, `dataviz series ${i} vs raised`); add(`dataviz.cat-${i}`, "surface.canvas", T.ui, `dataviz series ${i} vs canvas`); }
  return P.map(([f,b,m,w]) => [f,b,m,w]);
};
function runContrast(label, R) {
  let n = 0, worst = [99, ""];
  for (const [f, b, min, why] of pairs(R)) {
    const F = R.get("sem."+f), B = R.get("sem."+b);
    if (!F || !B) { ok(false, `${label}: missing token for ${f} / ${b}`); continue; }
    const r = cr(F, B); n++; if (r - min < worst[0]) worst = [r - min, `${f} on ${b} = ${r.toFixed(2)}:1 (min ${min})`];
    ok(r >= min, `${label}: ${why}: ${f} on ${b} = ${r.toFixed(2)}:1, needs ${min}`);
  }
  console.log(`contrast ${label}: ${n} pairs checked; tightest margin -> ${worst[1]}`);
}
runContrast("field (default)", lightRes);
runContrast("console-dark", darkRes);

// ---------- 3. dimension / type rules ----------
const px = v => v.endsWith("rem") ? parseFloat(v) * 16 : parseFloat(v);
const o = k => Object.fromEntries(others[k].map(t => [name(t.path), t.value]));
const tgt = o("target"), fnt = o("font");
ok(px(tgt["target.min"]) >= 48, "target.min must be >= 48");
ok(px(tgt["target.gap"]) >= 8, "target.gap must be >= 8");
for (const [k, v] of Object.entries(fnt)) if (k.startsWith("font.size.")) ok(px(v) >= 14, `${k} below 14px`);
ok(fnt["font.line-height.telugu-tight"] >= 1.478, "telugu-tight line-height below measured 1.478 font metric floor");
ok(fnt["font.line-height.telugu-body"] >= fnt["font.line-height.telugu-tight"], "telugu body < tight");
ok(fnt["font.tracking.normal"] === "0em", "tracking.normal must be 0 (Telugu conjuncts)");
ok(String(fnt["font.family.sans"]).includes("Noto Sans Telugu"), "sans stack must include Noto Sans Telugu");

// ---------- 4. CSS generation ----------
const cssName = (p) => "--jy-" + (p[0]==="sem" ? p.slice(1) : p).join("-").replace(/\./g,"-");
const val = (t, mapName) => {
  const v = t.value;
  if (typeof v === "string" && /^\{.+\}$/.test(v)) { const k = v.slice(1,-1); const kk = k.startsWith("semantic.color.") ? "sem."+k.slice(15) : k; return `var(${cssName(kk.split("."))})`; }
  if (t.type === "cubicBezier") return `cubic-bezier(${v.join(", ")})`;
  return v;
};
const fmtLine = (t) => `  ${cssName(t.path)}: ${val(t)};`;
const rootLines = [...prim, ...sem, ...Object.values(others).flat()].map(fmtLine);
rootLines.push(`  ${"--jy-scrim"}: ${src.semantic.color.scrim.$value};`);
const out = `/* GENERATED by scripts/design/check-tokens.mjs from tokens.dtcg.json. Do not edit. */\n:root {\n${rootLines.join("\n")}\n}\n\n[data-theme="console-dark"] {\n${dark.map(fmtLine).join("\n")}\n}\n\n@media (prefers-reduced-motion: reduce) {\n  :root { --jy-motion-duration-fast: 0.01ms; --jy-motion-duration-base: 0.01ms; --jy-motion-duration-slow: 0.01ms; --jy-motion-duration-pulse: 0.01ms; }\n}\n`;
const generated = { "tokens.css": out };
const semNames = sem.map(t => t.path.slice(1));
const tw4 = [];
for (const p of semNames) tw4.push(`  --color-${p.join("-")}: var(${cssName(["sem", ...p])});`);
for (const t of others.radius) tw4.push(`  --radius-${t.path[1]}: var(${cssName(t.path)});`);
for (const t of others.elevation) tw4.push(`  --shadow-elev-${t.path[1]}: var(${cssName(t.path)});`);
for (const k of ["sans","display","mono"]) tw4.push(`  --font-${k}: var(--jy-font-family-${k});`);
for (const t of others.font.filter(t => t.path[1]==="size")) tw4.push(`  --text-${t.path[2]}: var(${cssName(t.path)});`);
for (const k of ["standard","decelerate","accelerate"]) tw4.push(`  --ease-${k}: var(--jy-motion-easing-${k});`);
generated["tailwind-theme.css"] = `/* GENERATED. Tailwind v4: @import "tailwindcss"; @import "./tokens.css"; @import "./tailwind-theme.css"; */\n@theme inline {\n${tw4.join("\n")}\n}\n`;
for (const [file, text] of Object.entries(generated)) {
  const target = path.join(outDir, file);
  if (checkOnly) ok(fs.existsSync(target) && fs.readFileSync(target, "utf8") === text, `${path.relative(process.cwd(), target)} is stale: run node scripts/design/check-tokens.mjs`);
  else fs.writeFileSync(target, text);
}

console.log(`tokens: ${prim.length} primitive, ${sem.length} semantic (${dark.length} dark overrides), ${Object.values(others).flat().length} scale/dimension`);
console.log(`\nRESULT: ${passes} checks passed, ${failures} failed`);
process.exit(failures ? 1 : 0);

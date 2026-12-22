// Build the standalone demo without changing the hosted or native app.
import { build } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

process.chdir(fileURLToPath(new URL(".", import.meta.url)));
const project = "https://github.com/catink/mighty-planner";
const terms = "https://polyformproject.org/licenses/noncommercial/1.0.0";
const banner = `<span>离线体验 · 不保存</span>
  <button onClick={sample}>重置</button>
  <a href="${terms}" target="_blank" rel="noopener noreferrer">非商业许可</a>
  <a href="${project}" target="_blank" rel="noopener noreferrer">GitHub ↗</a>`;
const edits = {
  "main.tsx": [
    [
      "personal = useRef<Data | null>(null)",
      "personal = useRef<Data | null>(initial)",
    ],
    ["useState<Span>('day')", "useState<Span>('week')"],
    [
      /function sample\(\) \{[\s\S]*?\n  \}\n  function preset/,
      "function sample() { location.reload() }\n  function preset",
    ],
    [/正在体验示例[\s\S]*?<\/button>/, banner],
  ],
  "Tools.tsx": [
    ["退出示例", "重置示例"],
    [
      "浏览器版保存在当前浏览器，不提供系统提醒。建议定期导出备份。",
      "离线体验不保存修改，刷新即可重置。云同步和系统提醒需另行部署。",
    ],
  ],
  "io.ts": [
    [/export const bridge = .*/, "export const bridge = undefined"],
    [
      /const key = 'shixu-plans-v1'[\s\S]*?export function reminders/,
      'export async function load(){ return demo() }\nexport async function save(){ throw Error("仅限体验") }\nexport function reminders',
    ],
  ],
  "DueAlerts.tsx": [[/const scope = bridge .*/, "const scope = ''"]],
  "device.ts": [
    [
      /export const hosted = [\s\S]*?export let browserUser/,
      "export const hosted = false, personalSite = false, siteURL = ''\nexport async function record(){throw Error('仅限体验')}\nexport let browserUser",
    ],
  ],
};
const seen = new Set();
const result = await build({
  configFile: false,
  esbuild: { jsx: "automatic" },
  envFile: false,
  publicDir: false,
  base: "./",
  plugins: [
    {
      name: "demo-only",
      enforce: "pre",
      transform(source, id) {
        const file = Object.keys(edits).find((n) => id.endsWith("/src/" + n));
        if (!file) return;
        for (const [from, to] of edits[file]) {
          const updated = source.replace(from, to);
          assert.notEqual(updated, source, "Check demo integration in " + file);
          source = updated;
        }
        seen.add(file);
        return source;
      },
    },
    viteSingleFile(),
  ],
  build: { write: false, target: "safari16" },
});
assert.equal(seen.size, Object.keys(edits).length);
const raw = result.output.find((item) => item.fileName === "index.html").source;
const license = ["LICENSE", "THIRD_PARTY_NOTICES.txt"]
  .map((name) => readFileSync(name, "utf8"))
  .join("\n")
  .replaceAll("&", "&amp;")
  .replaceAll("<", "&lt;");
const html = raw
  .replace(
    /<meta http-equiv="Content-Security-Policy"[^>]+>/i,
    `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; connect-src 'none'; base-uri 'none'; form-action 'none'">`,
  )
  .replace("<title>", "<title>离线体验 · ")
  .replace(
    "</head>",
    `<style>.demo a {color:#3054b9;text-decoration:none;font-weight:600;padding:4px}.demo a:hover{text-decoration:underline}.demo{flex-wrap:wrap}</style></head>`,
  )
  .replace(
    "</body>",
    `<pre hidden id="license-notices">${license}</pre></body>`,
  );
assert.ok(
  html.includes("connect-src 'none'") &&
    html.includes(project) &&
    html.includes("离线体验 · 不保存"),
);
assert.ok(
  !/localStorage|indexedDB|sessionStorage|<script[^>]*\ssrc=/i.test(html),
  "Unexpected storage or external script",
);
mkdirSync("output", { recursive: true });
writeFileSync("output/mighty-planner-demo.html", html);

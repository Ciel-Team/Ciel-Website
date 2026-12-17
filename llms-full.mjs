// Builds public/llms-full.txt: llms.txt plus the main content of every indexed page as plain Markdown.
// Run after changing page copy: node website/llms-full.mjs
import { readFileSync, writeFileSync } from "node:fs";

const dir = new URL("./public/", import.meta.url);
const pages = ["index.html", "docs/index.html", "addon-docs/index.html", "releases/index.html", "privacy/index.html", "terms/index.html", "license/index.html"];
const text = (s) => s.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&rsquo;/g, "’").replace(/\s+/g, " ").trim();

const sections = pages.map((file) => {
  const html = readFileSync(new URL(file, dir), "utf8");
  const url = html.match(/<link rel="canonical" href="([^"]+)"/)[1];
  const main = html.match(/<main[^>]*>([\s\S]*?)<\/main>/)[1].replace(/<(script|style|form|svg)[\s\S]*?<\/\1>/g, "");
  const blocks = [...main.matchAll(/<(h[1-5]|p|li|th|td)\b[^>]*>([\s\S]*?)<\/\1>/g)]
    .map(([, tag, inner]) => {
      const t = text(inner);
      if (!t) return null;
      if (tag[0] === "h") return `${"#".repeat(Number(tag[1]) + 1)} ${t}`;
      return tag === "li" ? `- ${t}` : t;
    })
    .filter(Boolean);
  return `# ${text(html.match(/<title>([\s\S]*?)<\/title>/)[1])}\n\nSource: ${url}\n\n${blocks.join("\n\n")}`;
});

const out = `${readFileSync(new URL("llms.txt", dir), "utf8").trim()}\n\n---\n\n${sections.join("\n\n---\n\n")}\n`;
writeFileSync(new URL("llms-full.txt", dir), out);
console.log(`llms-full.txt: ${pages.length} pages, ${out.length} characters`);

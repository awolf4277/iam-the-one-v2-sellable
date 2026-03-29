// scripts/set-mode.mjs
// Usage: node scripts/set-mode.mjs operator|customer

import fs from "node:fs";
import path from "node:path";

const mode = (process.argv[2] || "").toLowerCase();
if (!["operator", "customer"].includes(mode)) {
  console.error("Usage: node scripts/set-mode.mjs operator|customer");
  process.exit(1);
}

const root = process.cwd();
const envPath = path.join(root, ".env");

let lines = [];
if (fs.existsSync(envPath)) {
  lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
} else {
  // create a new .env if none exists
  lines = [];
}

// normalize: remove existing VITE_APP_MODE lines (keep everything else)
lines = lines.filter((l) => !l.trim().toUpperCase().startsWith("VITE_APP_MODE="));

// ensure file ends cleanly
while (lines.length && lines[lines.length - 1].trim() === "") lines.pop();

// append updated mode
lines.push(`VITE_APP_MODE=${mode}`);
lines.push(""); // newline at end

fs.writeFileSync(envPath, lines.join("\n"), "utf8");

console.log(`✅ Set VITE_APP_MODE=${mode} in ${envPath}`);
console.log("🔁 Restart Vite after switching (env vars load on startup).");

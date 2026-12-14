// สร้างโฟลเดอร์ dist/ ที่มีเฉพาะไฟล์ที่ผู้ใช้ควรเข้าถึง
// กันไม่ให้ไฟล์ภายใน (README, package.json, scripts, internal/) ถูกเผยแพร่บนเว็บ
import { cp, mkdir, rm, readdir, stat } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(root, "dist");

// ไฟล์และโฟลเดอร์ที่ต้องมีในเว็บ
const FILES = [
  "index.html",
  "sw.js",
  "manifest.webmanifest",
  "icon-192.png",
  "icon-512.png",
  "icon-maskable-512.png",
  "apple-touch-icon.png",
  "robots.txt",
  "sitemap.xml",
];
const DIRS = ["splash"];

const missing = [...FILES, ...DIRS].filter(
  (name) => !existsSync(join(root, name))
);
if (missing.length) {
  console.error(`ไม่พบไฟล์ที่ต้องเผยแพร่: ${missing.join(", ")}`);
  process.exit(1);
}

await rm(dist, { recursive: true, force: true });
await mkdir(dist, { recursive: true });

for (const name of FILES) {
  await cp(join(root, name), join(dist, name));
}
for (const name of DIRS) {
  await cp(join(root, name), join(dist, name), { recursive: true });
}

const published = (await readdir(dist, { recursive: true })).sort();
const banned = published.filter((name) =>
  /(^|\/)(internal|scripts|node_modules|\.github)(\/|$)|(^|\/)(package(-lock)?\.json|README\.md|CONTEXT\.md|netlify\.toml|deploy\.sh)$/i.test(
    name
  )
);
if (banned.length) {
  console.error(`พบไฟล์ภายในใน dist/: ${banned.join(", ")}`);
  process.exit(1);
}

const total = (
  await Promise.all(
    published.map(async (name) => (await stat(join(dist, name))).size)
  )
).reduce((sum, size) => sum + size, 0);

console.log(
  `dist/ พร้อมเผยแพร่: ${published.length} ไฟล์ (${Math.round(total / 1024)} KB)`
);

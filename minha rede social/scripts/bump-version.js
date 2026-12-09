const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const level = process.argv[2];
if (!["patch", "minor", "major"].includes(level)) {
  throw new Error("Use: node scripts/bump-version.js patch|minor|major");
}

const packagePath = path.join(root, "package.json");
const lockPath = path.join(root, "package-lock.json");
const htmlPath = path.join(root, "index.html");
const manifestPath = path.join(root, "version.json");
const gradlePath = path.join(root, "android", "app", "build.gradle");
const packageData = JSON.parse(fs.readFileSync(packagePath, "utf8"));
const lockData = JSON.parse(fs.readFileSync(lockPath, "utf8"));
const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(packageData.version);
if (!match) throw new Error(`Versão inválida em package.json: ${packageData.version}`);
if (lockData.packages?.[""]?.version !== packageData.version) {
  throw new Error("As versões de package.json e package-lock.json não correspondem.");
}

const parts = match.slice(1).map(Number);
if (level === "major") {
  parts[0] += 1;
  parts[1] = 0;
  parts[2] = 0;
} else if (level === "minor") {
  parts[1] += 1;
  parts[2] = 0;
} else {
  parts[2] += 1;
}
const nextVersion = parts.join(".");
let html = fs.readFileSync(htmlPath, "utf8");
const versionMeta = /<meta name="app-version" content="[^"]+">/g;
if ((html.match(versionMeta) || []).length !== 1) {
  throw new Error("index.html deve ter exatamente uma meta app-version.");
}
html = html.replace(versionMeta, `<meta name="app-version" content="${nextVersion}">`);
let gradle = null;
if (fs.existsSync(gradlePath)) {
  gradle = fs.readFileSync(gradlePath, "utf8");
  const versionCode = /^\s*versionCode\s+(\d+)\s*$/gm;
  const versionName = /^\s*versionName\s+"[^"]+"\s*$/gm;
  const codeMatch = versionCode.exec(gradle);
  if (!codeMatch || versionCode.exec(gradle)
      || (gradle.match(versionName) || []).length !== 1) {
    throw new Error("Não foi possível identificar versionCode/versionName em android/app/build.gradle.");
  }
  gradle = gradle
    .replace(/^(\s*versionCode\s+)\d+(\s*)$/m,
      (_, prefix, suffix) => `${prefix}${Number(codeMatch[1]) + 1}${suffix}`)
    .replace(/^(\s*versionName\s+")[^"]+("\s*)$/m,
      (_, prefix, suffix) => `${prefix}${nextVersion}${suffix}`);
}
packageData.version = nextVersion;
lockData.packages[""].version = nextVersion;

fs.writeFileSync(packagePath, `${JSON.stringify(packageData, null, 2)}\n`);
fs.writeFileSync(lockPath, `${JSON.stringify(lockData, null, 2)}\n`);
fs.writeFileSync(htmlPath, html);
fs.writeFileSync(manifestPath, `${JSON.stringify({ version: nextVersion }, null, 2)}\n`);
if (gradle !== null) fs.writeFileSync(gradlePath, gradle);
console.log(`Versão atualizada para ${nextVersion}.`);

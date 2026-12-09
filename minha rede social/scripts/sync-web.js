const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const webDir = path.join(root, "www");
const files = ["index.html", "app.js", "firebase-config.js", "version.json"];
fs.mkdirSync(webDir, { recursive: true });

for (const file of files) {
  const source = path.join(root, file);
  if (!fs.existsSync(source)) throw new Error(`Arquivo obrigatório ausente: ${file}`);
  fs.copyFileSync(source, path.join(webDir, file));
}

const version = JSON.parse(fs.readFileSync(path.join(root, "version.json"), "utf8")).version;
const packageVersion = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")).version;
if (version !== packageVersion) {
  throw new Error("version.json e package.json precisam ter a mesma versão.");
}
console.log(`Arquivos do site (${version}) copiados para www.`);

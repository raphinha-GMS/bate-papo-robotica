const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const level = process.argv[2];

function runNode(args) {
  execFileSync(process.execPath, args, { cwd: root, stdio: "inherit" });
}

function runCli(command, args) {
  if (process.platform === "win32") {
    execFileSync("cmd.exe", ["/d", "/s", "/c", [command, ...args].join(" ")], {
      cwd: root,
      stdio: "inherit"
    });
    return;
  }
  execFileSync(command, args, { cwd: root, stdio: "inherit" });
}

runNode([path.join(__dirname, "bump-version.js"), level]);
if (fs.existsSync(path.join(root, "android", "app", "build.gradle"))) {
  runCli("npm.cmd", ["run", "sync:android"]);
} else {
  runNode([path.join(__dirname, "sync-web.js")]);
}
runCli(process.platform === "win32" ? "firebase.cmd" : "firebase", [
  "deploy", "--project", "papo-de-robotica", "--only", "hosting"
]);

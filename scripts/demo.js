/*
  Get the connected Android phone ready for a demo in one step: HALO clears its tasks and fixed times (settings stay),
  goes back to the real time and adds the sample week. Needs a development or preview build (demo tools on) and adb.
  Usage: npm run demo
*/
const { execFileSync } = require("child_process");
const fs = require("fs");
const path = require("path");

function findAdb() {
  const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || (process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, "Android", "Sdk"));
  const local = sdk && path.join(sdk, "platform-tools", process.platform === "win32" ? "adb.exe" : "adb");
  return local && fs.existsSync(local) ? local : "adb";
}

const app = require("../app.json").expo.android.package;
try {
  execFileSync(findAdb(), ["shell", "am", "start", "-a", "android.intent.action.VIEW", "-d", "halo://demo?fresh=1", app], { stdio: "inherit" });
  console.log("HALO is loading the sample week.");
} catch {
  console.error("Couldn't reach the phone. Is it connected with USB debugging on (adb devices)?");
  process.exit(1);
}

/*
  What Android keeps in the user's Google backup: HALO's database only (tasks, fixed times, history, settings).
  Android skips an app completely once its files are over 25 MB, and the on-phone AI model alone is about 800 MB,
  so without these rules nothing would ever be saved. The model can be downloaded again from You → AI.
*/
const { AndroidConfig, withAndroidManifest, withDangerousMod } = require("expo/config-plugins");
const fs = require("fs");
const path = require("path");

const DATABASE = `<include domain="file" path="SQLite" />`;
const head = `<?xml version="1.0" encoding="utf-8"?>\n`;

const RULES = {
  // Android 12 and later. Only the cloud backup is limited: moving straight to a new phone still copies everything.
  halo_data_rules: `${head}<data-extraction-rules>\n  <cloud-backup>\n    ${DATABASE}\n  </cloud-backup>\n</data-extraction-rules>\n`,
  // Android 11 and earlier
  halo_backup_rules: `${head}<full-backup-content>\n  ${DATABASE}\n</full-backup-content>\n`,
};

function withRuleFiles(config) {
  return withDangerousMod(config, ["android", (cfg) => {
    const dir = path.join(cfg.modRequest.platformProjectRoot, "app/src/main/res/xml");
    fs.mkdirSync(dir, { recursive: true });
    for (const [name, xml] of Object.entries(RULES)) fs.writeFileSync(path.join(dir, `${name}.xml`), xml);
    return cfg;
  }]);
}

function withRuleLinks(config) {
  return withAndroidManifest(config, (cfg) => {
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(cfg.modResults);
    app.$["android:dataExtractionRules"] = "@xml/halo_data_rules";
    app.$["android:fullBackupContent"] = "@xml/halo_backup_rules";
    return cfg;
  });
}

module.exports = (config) => withRuleLinks(withRuleFiles(config));

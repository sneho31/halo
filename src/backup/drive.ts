/*
  Backups in the user's own Google Drive, in the "app data" folder: Drive hides it from the user and from every other
  app, and HALO's permission (drive.appdata) reaches nothing else in the account. Drive API v3.
*/
import { CalError, codeOf } from "../calendar/source";
import { googleCall, leave, sharedAccount, signInFor, signOutOnly } from "../google/auth";
import type { BackupFile, BackupSource, NewBackup } from "./source";

const API = "https://www.googleapis.com/drive/v3/files";
const UPLOAD = "https://www.googleapis.com/upload/drive/v3/files";
const FIELDS = "id,createdTime,appProperties";
/** a backup is a few hundred kB at most, but phone connections can be slow */
const TIMEOUT_MS = 45_000;

interface DriveFile { id: string; createdTime?: string; appProperties?: Record<string, string> }
const fileOf = (f: DriveFile): BackupFile => ({
  id: f.id, at: Date.parse(f.createdTime ?? "") || 0,
  device: f.appProperties?.device ?? "", phone: f.appProperties?.phone ?? "", tasks: Number(f.appProperties?.tasks) || 0,
});

/** Google limits a file property to 124 bytes, name included. */
export function shortName(name: string): string {
  let out = "";
  for (const ch of name) { if (encodeURIComponent(out + ch).replace(/%../g, "x").length > 100) break; out += ch; }
  return out;
}

/** One request with the file's details and its content. The boundary can't occur in JSON text, which has no raw line breaks. */
export function multipart(info: NewBackup, body: string): { type: string; body: string } {
  const edge = "halo-backup-part";
  const meta = { name: "halo-backup.json", parents: ["appDataFolder"], appProperties: { device: info.device, phone: shortName(info.phone), tasks: String(info.tasks) } };
  const part = (json: string) => `--${edge}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${json}\r\n`;
  return { type: `multipart/related; boundary=${edge}`, body: `${part(JSON.stringify(meta))}${part(body)}--${edge}--` };
}

export const drive: BackupSource = {
  async signIn(other) {
    // forgets the last account, so Google asks which one; never while the calendar uses it
    if (other && !sharedAccount("backup")) await signOutOnly();
    return (await signInFor("backup")).account;
  },
  signOut: (revoke) => leave("backup", revoke),
  async list() {
    const out: BackupFile[] = [];
    let page: string | undefined;
    do {
      const r = await googleCall<{ files?: DriveFile[]; nextPageToken?: string }>("backup", `${API}?spaces=appDataFolder&pageSize=100&orderBy=${encodeURIComponent("createdTime desc")}&fields=${encodeURIComponent(`nextPageToken,files(${FIELDS})`)}${page ? `&pageToken=${encodeURIComponent(page)}` : ""}`);
      out.push(...(r.files ?? []).map(fileOf));
      page = r.nextPageToken;
    } while (page && out.length < 1000);
    return out;
  },
  async save(info, body) {
    const m = multipart(info, body);
    const f = await googleCall<DriveFile>("backup", `${UPLOAD}?uploadType=multipart&fields=${encodeURIComponent(FIELDS)}`, { method: "POST", headers: { "Content-Type": m.type }, body: m.body }, TIMEOUT_MS);
    if (!f?.id) throw new CalError("other", "Google did not confirm the backup");
    return fileOf(f);
  },
  read: (id) => googleCall<unknown>("backup", `${API}/${encodeURIComponent(id)}?alt=media`, {}, TIMEOUT_MS),
  async remove(id) {
    await googleCall("backup", `${API}/${encodeURIComponent(id)}`, { method: "DELETE" }).catch((e) => { if (codeOf(e) !== "gone") throw e; });
  },
};

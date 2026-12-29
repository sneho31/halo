/* A pretend Google Drive for the web preview and the tests: the backups stay in the browser (or in memory). */
import { DEMO_ACCOUNT } from "../calendar/demo";
import { CalError } from "../calendar/source";
import type { BackupFile, BackupSource } from "./source";

interface Kept extends BackupFile { body: string }
export interface KeepIn { read(): string | null; write(v: string): void }

export function demoDrive(keep: KeepIn): BackupSource {
  const all = (): Kept[] => { try { return JSON.parse(keep.read() || "[]") as Kept[]; } catch { return []; } };
  const put = (l: Kept[]) => keep.write(JSON.stringify(l));
  const bare = ({ body: _, ...f }: Kept): BackupFile => f;
  return {
    signIn: async () => DEMO_ACCOUNT,
    signOut: async () => {},
    list: async () => all().sort((a, b) => b.at - a.at).map(bare),
    async save(info, body) {
      const f: Kept = { ...info, id: `demo-${Date.now()}-${all().length}`, at: Date.now(), body };
      put([...all(), f]);
      return bare(f);
    },
    async read(id) {
      const f = all().find((x) => x.id === id);
      if (!f) throw new CalError("gone");
      return JSON.parse(f.body) as unknown;
    },
    async remove(id) { put(all().filter((x) => x.id !== id)); },
  };
}

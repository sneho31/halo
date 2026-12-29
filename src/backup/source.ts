/* Where backups are kept: a hidden HALO folder in the user's Google Drive (drive.ts), or a pretend one (demo.ts). */
export interface BackupFile {
  id: string;
  /** when it was made, by Google's clock (ms) */
  at: number;
  /** the phone that made it, and what that phone is called */
  device: string;
  phone: string;
  tasks: number;
}
export type NewBackup = Pick<BackupFile, "device" | "phone" | "tasks">;

export interface BackupSource {
  /** Google's sign-in screen; returns the account. `other`: let the user pick a different account. */
  signIn(other?: boolean): Promise<string>;
  /** Stop using the account (the calendar may go on using it). `revoke`: no backup is left, so give back the access too. */
  signOut(revoke?: boolean): Promise<void>;
  /** Every backup in the folder, newest first. */
  list(): Promise<BackupFile[]>;
  save(info: NewBackup, body: string): Promise<BackupFile>;
  read(id: string): Promise<unknown>;
  /** Fine when it is already gone. */
  remove(id: string): Promise<void>;
}

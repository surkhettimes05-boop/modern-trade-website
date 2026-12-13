import { isAbsolute } from "node:path";

export function backupDirectory(env: NodeJS.ProcessEnv = process.env): string {
  const configured = env.DATABASE_BACKUP_DIR?.trim();
  if (env.NODE_ENV === "production" && !configured) {
    throw new Error("DATABASE_BACKUP_DIR is required for the production migration job");
  }
  const directory = configured || "/var/backups/storesync";
  if (!isAbsolute(directory)) {
    throw new Error("DATABASE_BACKUP_DIR must be an absolute path");
  }
  return directory;
}

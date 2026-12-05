import { backupDirectory } from "../backupSafety.js";

describe("migration backup destination", () => {
  it("requires an explicit absolute production directory", () => {
    expect(() => backupDirectory({ NODE_ENV: "production" })).toThrow(
      "DATABASE_BACKUP_DIR is required",
    );
    expect(() => backupDirectory({
      NODE_ENV: "production",
      DATABASE_BACKUP_DIR: "backups",
    })).toThrow("must be an absolute path");
    expect(backupDirectory({
      NODE_ENV: "production",
      DATABASE_BACKUP_DIR: "/mounted/backup",
    })).toBe("/mounted/backup");
  });
});

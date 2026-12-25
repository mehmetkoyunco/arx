import { randomUUID } from "node:crypto";
import { open, rename, rm } from "node:fs/promises";

export async function writeFileAtomically(
  destination: string,
  contents: string,
): Promise<void> {
  const temporary = `${destination}.${randomUUID()}.tmp`;
  const file = await open(temporary, "wx");
  try {
    try {
      await file.writeFile(contents, "utf8");
    } finally {
      await file.close();
    }
    await rename(temporary, destination);
  } catch (error) {
    await rm(temporary, { force: true });
    throw error;
  }
}

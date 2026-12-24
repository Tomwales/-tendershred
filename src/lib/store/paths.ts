/** Where the embedded store and its local secret live. Inside the site dir so
 * they survive a restart; overridable for tests. */
import path from "node:path";

export function dataDir(): string {
  return process.env.BIDPILOT_DATA_DIR ?? path.join(process.cwd(), ".data");
}

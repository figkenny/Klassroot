// Used by scripts/findIndexes.sh: records every database query the tests make.
import { appendFileSync } from "node:fs";
globalThis.__queryLog = (e) => appendFileSync(process.env.QLOG, JSON.stringify(e) + "\n");

#!/usr/bin/env node
// Entry point for the bh-asset CLI. The toolkit runs as TypeScript on Node's type stripping (Node 22.18+).
import { main } from "../src/cli.ts";
main(process.argv.slice(2)).then((code) => process.exit(code), (e) => { console.error(`bh-asset: ${e?.message ?? e}`); process.exit(2); });

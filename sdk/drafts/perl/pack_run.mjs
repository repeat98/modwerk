import process from "node:process";
import {readFileSync, writeFileSync} from "node:fs";
import {join, resolve} from "node:path";
import {pathToFileURL} from "node:url";
const [repository, raw, layout, destination] = process.argv.slice(2);
const {packRun} = await import(pathToFileURL(join(resolve(repository), "src/engine/elekloader/run-pack.ts")));
const linked = readFileSync(raw);
const packed = packRun(linked, JSON.parse(readFileSync(layout, "utf8")), 0x40000400);
writeFileSync(destination, packed, {flag: "wx"});

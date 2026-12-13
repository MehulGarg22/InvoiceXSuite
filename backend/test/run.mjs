import {build} from 'esbuild';
import {mkdirSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
process.chdir(fileURLToPath(new URL('..',import.meta.url)));
mkdirSync('.cache',{recursive:true});
await build({entryPoints:['test/domain.test.mjs'],outfile:'.cache/domain.test.mjs',bundle:true,packages:'external',platform:'node',target:'node22',format:'esm'});
const result=spawnSync(process.execPath,['--test','session.test.mjs','.cache/domain.test.mjs'],{stdio:'inherit'});
process.exitCode=result.status??1;

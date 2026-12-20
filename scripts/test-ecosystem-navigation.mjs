import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';

const sidebar=await readFile('src/components/Sidebar.tsx','utf8');
const header=await readFile('src/components/Header.tsx','utf8');

const conditionalReloads=[...sidebar.matchAll(/reloadDocument=\{product === 'schoolpro'\}/g)];
assert.equal(conditionalReloads.length,3,'Native menu, desktop sidebar and dashboard search links should only hard-reload SchoolPro');
assert.doesNotMatch(sidebar,/<Link\s+reloadDocument(?:\s|>)/,'No workspace link should force an unconditional document reload');
assert.match(header,/UserRound/,'The public header should include a profile icon');
assert.match(header,/aria-label="Open profile"/,'The mobile profile shortcut must be accessible');
assert.match(header,/className="xl:hidden[^"]*"/,'The profile shortcut must be available below the desktop breakpoint');
assert.match(header,/product === "schoolpro" \? "\/schoolpro\/profile" : "\/account\/profile"/,'The profile shortcut must route to the correct workspace profile');

console.log('PASS: ecosystem workspaces retain SPA navigation; SchoolPro keeps its targeted reload workaround; mobile profile shortcut is present and correctly routed.');

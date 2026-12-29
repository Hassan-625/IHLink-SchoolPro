import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';

const sidebar=await readFile('src/components/Sidebar.tsx','utf8');
const header=await readFile('src/components/Header.tsx','utf8');

const conditionalReloads=[...sidebar.matchAll(/reloadDocument=\{product === 'schoolpro'\}/g)];
assert.equal(conditionalReloads.length,2,'Desktop sidebar and dashboard search links should only hard-reload SchoolPro');
assert.match(sidebar,/native-workspace[\s\S]*?<Link reloadDocument key=/,'Native app workspace navigation should retain its existing document-navigation behaviour');
const browserLayoutStart=sidebar.indexOf('  return (\n    <div className="min-h-screen bg-surface flex min-w-0">');
assert.notEqual(browserLayoutStart,-1,'Browser workspace layout should be present');
const browserSidebar=sidebar.slice(browserLayoutStart);
assert.doesNotMatch(browserSidebar,/<Link\s+reloadDocument(?:\s|>)/,'No browser workspace link should force an unconditional document reload');
assert.match(header,/import \{ Avatar \} from '@\/components\/ui\/Stepper';/,'The public header should use the shared profile avatar');
assert.match(header,/<Avatar name=\{profileDisplayName\} size="sm" \/>/,'The mobile profile shortcut should render the shared account avatar');
assert.match(header,/aria-label="Open profile"/,'The mobile profile shortcut must be accessible');
assert.match(header,/className="xl:hidden[^"]*"/,'The profile shortcut must be available below the desktop breakpoint');
assert.match(header,/product === "schoolpro" \? "\/schoolpro\/profile" : "\/account\/profile"/,'The profile shortcut must route to the correct workspace profile');

console.log('PASS: ecosystem workspaces retain SPA navigation; SchoolPro keeps its targeted reload workaround; mobile profile shortcut uses the shared avatar and routes correctly.');

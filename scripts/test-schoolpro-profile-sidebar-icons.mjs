import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const header = readFileSync(new URL('../src/components/Header.tsx', import.meta.url), 'utf8');
const sidebar = readFileSync(new URL('../src/components/Sidebar.tsx', import.meta.url), 'utf8');
const packageJson = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

assert.match(header, /import \{ Avatar \} from '@\/components\/ui\/Stepper';/, 'the public mobile header should use the shared avatar component');
assert.match(header, /profileDisplayName\s*=\s*\[profile\?\.first_name,\s*profile\?\.last_name\]/, 'profile initials should use the account holder name when available');
assert.match(header, /<Avatar name=\{profileDisplayName\} size="sm" \/>/, 'mobile profile control should match the workspace avatar');
assert.doesNotMatch(header, /UserRound/, 'the inconsistent generic profile glyph should be removed');
assert.ok((sidebar.match(/h-5 w-5 shrink-0 items-center justify-center \[&>svg\]:h-5 \[&>svg\]:w-5/g) || []).length >= 2, 'desktop sidebar and search results should normalize navigation icon dimensions');
assert.equal(packageJson.scripts['test:schoolpro-profile-sidebar-icons'], 'node scripts/test-schoolpro-profile-sidebar-icons.mjs');

console.log('SchoolPro profile and sidebar icon regression checks passed.');

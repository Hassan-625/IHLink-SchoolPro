import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const page = readFileSync(new URL('../src/pages/schoolpro/SchoolProSubscription.tsx', import.meta.url), 'utf8');
const packageJson = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

assert.match(page, /loading\s*&&Array\.from\(\{length:3\}/, 'three plan skeleton cards should render while subscription data loads');
assert.match(page, /aria-hidden="true"/, 'decorative loading skeletons must be hidden from assistive technology');
assert.match(page, /animate-pulse/, 'loading skeletons should visibly communicate loading');
assert.match(page, /!loading&&!error&&!plans\.length/, 'the empty-plan message must not flash before the plan query finishes');
assert.equal(packageJson.scripts['test:schoolpro-subscription-loading-ui'], 'node scripts/test-schoolpro-subscription-loading-ui.mjs');

console.log('SchoolPro subscription loading UI regression checks passed.');

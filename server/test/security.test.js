import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const zodPackage = require('zod/package.json');

function majorMinorPatch(version) {
  return version.split('.').map((part) => Number.parseInt(part, 10));
}

test('zod is at least 4.6.7 to avoid GHSA-mrhx-c7xc-m3w5', () => {
  const [major, minor, patch] = majorMinorPatch(zodPackage.version);
  assert.ok(
    major > 4 || (major === 4 && (minor > 6 || (minor === 6 && patch >= 7))),
    `zod ${zodPackage.version} is vulnerable; expected >=4.6.7`
  );
});

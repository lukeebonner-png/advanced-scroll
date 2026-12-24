/** src/advanced-scroll is kept byte for byte the same as the copy in the Common Prayer app. Where that
 *  checkout sits beside this one (or TWIN_PATH names it), the two are compared; elsewhere this is skipped. */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const here = resolve('src/advanced-scroll');
const there = process.env.TWIN_PATH ?? resolve('../com-home-toggles/src/advanced-scroll');

describe.skipIf(!existsSync(there))('the twin engine', () => {
  it('has the same files with the same bytes', () => {
    expect(readdirSync(here).sort()).toEqual(readdirSync(there).sort());
    for (const f of readdirSync(here)) expect(readFileSync(join(here, f)).equals(readFileSync(join(there, f))), f).toBe(true);
  });
});

import { describe, expect, it } from 'vitest';
import { analyzeLock } from './check-deps.mjs';

const good = (extra = {}) => ({
  version: '1.0.0',
  resolved: 'https://registry.npmjs.org/x/-/x-1.0.0.tgz',
  integrity: 'sha512-abc',
  license: 'MIT',
  ...extra,
});
const lock = (packages) => ({ packages: { '': {}, ...packages } });

describe('analyzeLock', () => {
  it('accepts a clean lockfile', () => {
    expect(analyzeLock(lock({ 'node_modules/x': good() }))).toEqual([]);
  });

  it('rejects packages that do not come from the npm registry (git, tarball URLs)', () => {
    const problems = analyzeLock(
      lock({ 'node_modules/x': good({ resolved: 'git+ssh://git@github.com/a/b.git' }) }),
    );
    expect(problems).toEqual([expect.stringMatching(/not resolved from the npm registry/)]);
  });

  it('rejects missing integrity hashes', () => {
    const problems = analyzeLock(lock({ 'node_modules/x': good({ integrity: undefined }) }));
    expect(problems).toEqual([expect.stringMatching(/missing integrity/)]);
  });

  it('allows install scripts only for allow-listed packages', () => {
    expect(analyzeLock(lock({ 'node_modules/esbuild': good({ hasInstallScript: true }) }))).toEqual(
      [],
    );
    expect(analyzeLock(lock({ 'node_modules/evil': good({ hasInstallScript: true }) }))).toEqual([
      expect.stringMatching(/install script/),
    ]);
  });

  it('matches nested packages by their bare name', () => {
    expect(
      analyzeLock(
        lock({ 'node_modules/a/node_modules/esbuild': good({ hasInstallScript: true }) }),
      ),
    ).toEqual([]);
  });

  it('flags deprecated packages unless knowingly accepted', () => {
    expect(analyzeLock(lock({ 'node_modules/old': good({ deprecated: 'use new' }) }))).toEqual([
      expect.stringMatching(/deprecated/),
    ]);
    expect(
      analyzeLock(lock({ 'node_modules/eslint': good({ deprecated: 'unsupported' }) })),
    ).toEqual([]);
  });

  it('allows LGPL only for optional sharp binaries', () => {
    const lgpl = { license: 'LGPL-3.0-or-later' };
    expect(
      analyzeLock(lock({ 'node_modules/@img/sharp-libvips-x': good({ ...lgpl, optional: true }) })),
    ).toEqual([]);
    expect(analyzeLock(lock({ 'node_modules/lib': good({ ...lgpl, optional: true }) }))).toEqual([
      expect.stringMatching(/LGPL/),
    ]);
    expect(analyzeLock(lock({ 'node_modules/@img/sharp-libvips-x': good(lgpl) }))).toEqual([
      expect.stringMatching(/LGPL/),
    ]);
  });

  it('rejects unknown, missing and copyleft licences; accepts compound permissive ones', () => {
    expect(analyzeLock(lock({ 'node_modules/a': good({ license: 'GPL-3.0' }) }))).toHaveLength(1);
    expect(analyzeLock(lock({ 'node_modules/a': good({ license: undefined }) }))).toHaveLength(1);
    expect(
      analyzeLock(lock({ 'node_modules/a': good({ license: '(MIT OR Apache-2.0)' }) })),
    ).toEqual([]);
  });
});

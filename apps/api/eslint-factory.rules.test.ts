import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { ESLint } from 'eslint';
import { afterEach, describe, expect, it } from 'vitest';
import config from './eslint.config.js';

// Lives outside src/ so the production lint census does not count these
// fixtures. Mirrors eslint-boundaries.rules.test.ts.

const factoryRules = new Set([
  'no-restricted-syntax',
  '@typescript-eslint/switch-exhaustiveness-check',
  '@typescript-eslint/no-explicit-any',
]);

let tempRoot: string | undefined;

afterEach(async () => {
  if (tempRoot) {
    await rm(tempRoot, { recursive: true, force: true });
    tempRoot = undefined;
  }
});

async function writeTree(files: Record<string, string>) {
  tempRoot = await mkdtemp(path.join(os.tmpdir(), 'yoink-factory-lint-'));
  await writeFile(
    path.join(tempRoot, 'tsconfig.json'),
    JSON.stringify({
      compilerOptions: {
        strict: true,
        noEmit: true,
        module: 'NodeNext',
        moduleResolution: 'NodeNext',
        target: 'ES2022',
      },
      include: ['src/**/*'],
    })
  );
  await Promise.all(
    Object.entries(files).map(async ([relativePath, source]) => {
      const fullPath = path.join(tempRoot!, relativePath);
      await mkdir(path.dirname(fullPath), { recursive: true });
      await writeFile(fullPath, source);
    })
  );
  return tempRoot;
}

function withProjectRoot(root: string) {
  return config.map((block) => {
    const parserOptions = block.languageOptions?.parserOptions;
    if (!parserOptions?.projectService) {
      return block;
    }
    return {
      ...block,
      languageOptions: {
        ...block.languageOptions,
        parserOptions: {
          ...parserOptions,
          tsconfigRootDir: root,
        },
      },
    };
  });
}

async function lintFactory(root: string, patterns: string[]) {
  const eslint = new ESLint({
    cwd: root,
    overrideConfigFile: true,
    overrideConfig: withProjectRoot(root),
    errorOnUnmatchedPattern: true,
  });
  const results = await eslint.lintFiles(patterns);
  const messages: { file: string; ruleId: string; message: string }[] = [];
  for (const result of results) {
    const file = path.relative(root, result.filePath);
    for (const message of result.messages) {
      if (message.ruleId && factoryRules.has(message.ruleId)) {
        messages.push({
          file,
          ruleId: message.ruleId,
          message: message.message,
        });
      }
    }
  }
  return messages;
}

describe('factory lint rules', () => {
  it('bans bare new Date() and Date.now() in domain/application', async () => {
    const root = await writeTree({
      'src/modules/demo/domain/now.ts': `
        export const wall = () => new Date();
        export const epoch = () => Date.now();
        export const parse = (iso: string) => new Date(iso);
      `,
    });
    const messages = await lintFactory(root, ['src/modules/demo/domain/now.ts']);
    const clockHits = messages.filter((message) =>
      message.message.includes('Clock port')
    );
    expect(clockHits.map((message) => message.message)).toEqual([
      expect.stringContaining('new Date()'),
      expect.stringContaining('Date.now()'),
    ]);
  });

  it('bans as unknown as outside tests', async () => {
    const root = await writeTree({
      'src/modules/demo/domain/cast.ts': `
        export const cast = (value: string) => value as unknown as number;
      `,
      'src/modules/demo/domain/cast.test.ts': `
        export const cast = (value: string) => value as unknown as number;
        it('ok', () => {});
      `,
    });
    const prod = await lintFactory(root, ['src/modules/demo/domain/cast.ts']);
    expect(prod.some((message) => message.message.includes('as unknown as'))).toBe(
      true
    );
    const testMessages = await lintFactory(root, [
      'src/modules/demo/domain/cast.test.ts',
    ]);
    expect(
      testMessages.some((message) => message.message.includes('as unknown as'))
    ).toBe(false);
  });

  it('flags a non-exhaustive domain switch', async () => {
    const root = await writeTree({
      'src/modules/demo/domain/kind.ts': `
        export type Kind = 'a' | 'b';
        export const label = (kind: Kind): string => {
          switch (kind) {
            case 'a':
              return 'A';
          }
        };
      `,
    });
    const messages = await lintFactory(root, ['src/modules/demo/domain/kind.ts']);
    expect(
      messages.some(
        (message) => message.ruleId === '@typescript-eslint/switch-exhaustiveness-check'
      )
    ).toBe(true);
  });
});

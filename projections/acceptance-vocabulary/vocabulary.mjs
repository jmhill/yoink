import { readFileSync } from 'node:fs';
import path from 'node:path';

const DSL = {
  'packages/acceptance-testing/src/dsl/actor.ts': ['CoreActor', 'BrowserActorOperations', 'AnonymousActor'],
  'packages/acceptance-testing/src/dsl/admin.ts': ['Admin'],
  'packages/acceptance-testing/src/dsl/health.ts': ['Health'],
};

const USE_CASES = 'packages/acceptance-tests/src/use-cases/';
const PLAYWRIGHT_ACTOR = 'packages/acceptance-testing/src/drivers/playwright/actor.ts';

export function projectVocabulary(root, files) {
  const methods = [];
  for (const [file, types] of Object.entries(DSL)) {
    const source = readFileSync(path.join(root, file), 'utf8');
    for (const typeName of types) {
      const body = typeBody(source, typeName, file);
      for (const name of methodsIn(body)) {
        methods.push({
          typeName,
          name,
          role: name.startsWith('should') ? 'check' : 'action',
          source: file,
        });
      }
    }
  }
  if (methods.length === 0) throw new Error('the acceptance DSL types declare no methods');

  const byKey = new Map();
  for (const method of methods) {
    const key = `${method.typeName}.${method.name}`;
    if (byKey.has(key)) throw new Error(`duplicate DSL method ${key}`);
    byKey.set(key, method);
  }

  const shortcuts = pageRequestMethods(readFileSync(path.join(root, PLAYWRIGHT_ACTOR), 'utf8'));
  const names = new Set(methods.map((method) => method.name));
  const useCases = files.filter((file) => file.startsWith(USE_CASES) && file.endsWith('.test.ts'));
  const usedBy = new Map();
  const driversByCase = new Map();

  for (const file of useCases) {
    const source = readFileSync(path.join(root, file), 'utf8');
    for (const block of driverBlocks(source, file)) {
      const caseDrivers = driversByCase.get(file) ?? new Set();
      for (const driver of block.drivers) caseDrivers.add(driver);
      driversByCase.set(file, caseDrivers);
      for (const name of names) {
        if (!callsMethod(block.body, name)) continue;
        const key = `${file}\0${name}`;
        const drivers = usedBy.get(key) ?? new Set();
        for (const driver of block.drivers) drivers.add(driver);
        usedBy.set(key, drivers);
      }
    }
  }

  const entities = [];
  const relationships = [];
  for (const method of methods) {
    const id = `method:${method.typeName}.${method.name}`;
    const shortcut = shortcuts.has(method.name);
    entities.push({
      id,
      kind: 'method',
      label: `${method.typeName}.${method.name}`,
      data: {
        type: method.typeName,
        name: method.name,
        role: method.role,
        ...(shortcut ? { apiShortcut: true } : {}),
      },
      evidence: [{ kind: 'source', source: method.source }],
    });
  }

  const driverNames = ['http', 'playwright'];
  for (const driver of driverNames) {
    entities.push({
      id: `driver:${driver}`,
      kind: 'driver',
      label: driver,
      data: { name: driver },
    });
  }

  for (const file of useCases) {
    const label = path.posix.basename(file);
    const id = `use-case:${label}`;
    entities.push({
      id,
      kind: 'use-case',
      label,
      data: { path: file },
      evidence: [{ kind: 'source', source: file }],
    });
    for (const driver of driversByCase.get(file) ?? []) {
      relationships.push({
        id: `runs-on:${id}/${driver}`,
        kind: 'runs-on',
        from: id,
        to: `driver:${driver}`,
        data: {},
      });
    }
  }

  for (const [key, drivers] of usedBy) {
    const [file, name] = key.split('\0');
    const owners = methods.filter((method) => method.name === name);
    for (const method of owners) {
      const useCase = `use-case:${path.posix.basename(file)}`;
      const methodId = `method:${method.typeName}.${method.name}`;
      relationships.push({
        id: `exercises:${useCase}/${methodId}`,
        kind: 'exercises',
        from: useCase,
        to: methodId,
        data: { drivers: [...drivers].sort() },
      });
    }
  }

  return { schema: 'graph/v0', entities, relationships };
}

function typeBody(source, typeName, file) {
  const marker = `export type ${typeName} =`;
  const start = source.indexOf(marker);
  if (start < 0) throw new Error(`${file} does not export type ${typeName}`);
  const open = source.indexOf('{', start);
  return delimited(source, open, '{', '}');
}

function methodsIn(body) {
  const methods = [];
  let depth = 0;
  let index = 0;
  while (index < body.length) {
    if (body.startsWith('//', index)) {
      const next = body.indexOf('\n', index);
      index = next < 0 ? body.length : next + 1;
      continue;
    }
    if (body.startsWith('/*', index)) {
      const next = body.indexOf('*/', index);
      index = next < 0 ? body.length : next + 2;
      continue;
    }
    const quote = body[index];
    if (quote === "'" || quote === '"' || quote === '`') {
      index = readQuoted(body, index).next;
      continue;
    }
    if (quote === '{') {
      depth += 1;
      index += 1;
      continue;
    }
    if (quote === '}') {
      depth -= 1;
      index += 1;
      continue;
    }
    if (depth === 0 && /[A-Za-z]/.test(quote) && (index === 0 || !/[A-Za-z0-9_]/.test(body[index - 1]))) {
      const match = /^([A-Za-z][A-Za-z0-9]*)\s*(?:<[^>()]*>)?\s*\(/.exec(body.slice(index));
      if (match) {
        methods.push(match[1]);
        index += match[0].length;
        continue;
      }
    }
    index += 1;
  }
  return methods;
}

function pageRequestMethods(source) {
  const names = new Set();
  const pattern = /async\s+([A-Za-z][A-Za-z0-9]*)\s*\(/g;
  for (const match of source.matchAll(pattern)) {
    const open = source.indexOf('{', match.index + match[0].length);
    if (open < 0) continue;
    const body = delimited(source, open, '{', '}');
    if (body.includes('page.request')) names.add(match[1]);
  }
  return names;
}

function driverBlocks(source, file) {
  const blocks = [];
  const pattern = /usingDrivers\(\s*\[([^\]]+)\][^\n]*=>\s*\{/g;
  for (const match of source.matchAll(pattern)) {
    const drivers = [...match[1].matchAll(/'(http|playwright)'/g)].map((found) => found[1]);
    if (drivers.length === 0) continue;
    const open = match.index + match[0].length - 1;
    let body;
    try {
      body = delimited(source, open, '{', '}');
    } catch {
      throw new Error(`unclosed usingDrivers callback in ${file}`);
    }
    blocks.push({ drivers, body });
  }
  return blocks;
}

function callsMethod(body, name) {
  return new RegExp(`(?:^|[^A-Za-z0-9_])${name}\\s*\\(`).test(body);
}

function delimited(source, open, left, right) {
  let depth = 0;
  for (let index = open; index < source.length; index += 1) {
    if (source.startsWith('//', index)) {
      const next = source.indexOf('\n', index);
      index = next < 0 ? source.length : next;
      continue;
    }
    if (source.startsWith('/*', index)) {
      const next = source.indexOf('*/', index);
      index = next < 0 ? source.length : next + 1;
      continue;
    }
    const char = source[index];
    if (char === "'" || char === '"' || char === '`') {
      index = readQuoted(source, index).next - 1;
      continue;
    }
    if (char === left) depth += 1;
    else if (char === right) {
      depth -= 1;
      if (depth === 0) return source.slice(open + 1, index);
    }
  }
  throw new Error('unclosed block while reading the acceptance DSL');
}

function readQuoted(source, start) {
  const quote = source[start];
  let index = start + 1;
  while (index < source.length && source[index] !== quote) {
    if (source[index] === '\\') index += 2;
    else index += 1;
  }
  return { next: index + 1 };
}

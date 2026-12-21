import { readFileSync } from 'node:fs';
import path from 'node:path';

export const OWNERSHIP_FILE = 'apps/api/src/platform/table-ownership.ts';

const OWNER_LABELS = {
  access: 'Access',
  captures: 'Captures',
  'task-management': 'Task management',
  notes: 'Notes',
  history: 'History',
  platform: 'Platform',
  review: 'Review',
};

export function projectTableOwnership(root) {
  const source = readFileSync(path.join(root, OWNERSHIP_FILE), 'utf8');
  const owners = parseTableOwners(source);
  const entities = [];
  const relationships = [];
  const modules = new Set();

  for (const [table, owner] of owners) {
    modules.add(owner);
    entities.push({
      id: `table:${table}`,
      kind: 'table',
      label: table,
      data: { owner },
      evidence: [{ kind: 'source', source: OWNERSHIP_FILE }],
    });
    relationships.push({
      id: `owns:${owner}/${table}`,
      kind: 'owns',
      from: `module:${owner}`,
      to: `table:${table}`,
      data: {},
    });
  }

  for (const owner of modules) {
    entities.push({
      id: `module:${owner}`,
      kind: 'module',
      label: OWNER_LABELS[owner] ?? owner,
      data: { name: owner },
      evidence: [{ kind: 'source', source: OWNERSHIP_FILE }],
    });
  }

  return {
    schema: 'graph/v0',
    entities,
    relationships,
    metadata: {
      rule: 'Only the owning module infrastructure may name its tables',
      source: OWNERSHIP_FILE,
    },
  };
}

export function parseTableOwners(source) {
  const match = source.match(/export const TABLE_OWNERS = \{([\s\S]*?)\} as const/);
  if (!match) {
    throw new Error(`${OWNERSHIP_FILE} does not declare TABLE_OWNERS`);
  }
  const owners = [];
  for (const entry of match[1].matchAll(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*:\s*'([^']+)'/gm)) {
    owners.push([entry[1], entry[2]]);
  }
  if (owners.length === 0) {
    throw new Error(`${OWNERSHIP_FILE} TABLE_OWNERS is empty`);
  }
  return owners;
}

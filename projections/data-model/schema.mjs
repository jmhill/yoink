import { existsSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';

/** Current location, then the folder used before the platform move. */
export const MIGRATION_DIRECTORIES = [
  'apps/api/src/platform/database/migrations',
  'apps/api/src/database/migrations',
];

export const MIGRATIONS_INDEX = `${MIGRATION_DIRECTORIES[0]}/index.ts`;

export function migrationsDirectory(root) {
  for (const relative of MIGRATION_DIRECTORIES) {
    if (existsSync(path.join(root, relative, 'index.ts'))) return relative;
  }
  return null;
}

/**
 * Migration files in the order `index.ts` applies them.
 * Test files live beside the migrations and are not imported there.
 */
export function migrationFiles(indexSource) {
  const files = [];
  for (const match of indexSource.matchAll(/from '\.\/([^']+)\.js'/g)) {
    files.push(`${match[1]}.ts`);
  }
  if (files.length === 0) {
    throw new Error(`${MIGRATIONS_INDEX} does not import any migration files`);
  }
  return files;
}

function readString(source, start, file) {
  const quote = source[start];
  if (quote !== '`' && quote !== "'" && quote !== '"') return null;
  let body = '';
  let index = start + 1;
  while (index < source.length && source[index] !== quote) {
    if (source[index] === '\\') {
      body += source[index + 1] ?? '';
      index += 2;
      continue;
    }
    body += source[index];
    index += 1;
  }
  if (quote === '`' && body.includes('${')) {
    throw new Error(`${file} interpolates a value into SQL; the extractor only replays literal SQL`);
  }
  return { body, next: index + 1 };
}

function propertyString(source, name, file) {
  const match = new RegExp(`\\b${name}:\\s*`).exec(source);
  if (!match) return null;
  const read = readString(source, match.index + match[0].length, file);
  if (!read) {
    throw new Error(`${file} property ${name} is not a string literal`);
  }
  return read.body.trim();
}

function propertyStrings(source, name, file) {
  const match = new RegExp(`\\b${name}:\\s*\\[`).exec(source);
  if (!match) return [];
  const values = [];
  let index = match.index + match[0].length;
  while (index < source.length && source[index] !== ']') {
    if (source[index] === '`' || source[index] === "'" || source[index] === '"') {
      const read = readString(source, index, file);
      if (read.body.trim().length > 0) values.push(read.body.trim());
      index = read.next;
      continue;
    }
    index += 1;
  }
  return values;
}

/**
 * SQL that `rebuildTable` sends, in its order.
 * The foreign-key guard table is created and dropped inside the same call,
 * so it is not part of the schema.
 */
function rebuildStatements(call, file) {
  const tableName = propertyString(call, 'tableName', file);
  const newSchema = propertyString(call, 'newSchema', file);
  const columnMapping = propertyString(call, 'columnMapping', file);
  if (!tableName || !newSchema || !columnMapping) {
    throw new Error(`${file} rebuildTable call is missing tableName, newSchema, or columnMapping`);
  }
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(tableName)) {
    throw new Error(`${file} has an unexpected table name ${tableName}`);
  }
  const tempTableName = `${tableName}_new`;
  const schemaWithTempName = newSchema.replace(
    new RegExp(`CREATE\\s+TABLE\\s+${tableName}\\b`, 'i'),
    `CREATE TABLE ${tempTableName}`
  );
  return [
    schemaWithTempName,
    `INSERT INTO ${tempTableName} ${columnMapping} FROM ${tableName}`,
    `DROP TABLE ${tableName}`,
    `ALTER TABLE ${tempTableName} RENAME TO ${tableName}`,
    ...propertyStrings(call, 'indexes', file),
  ];
}

/**
 * SQL a migration runs, in source order.
 * `sql:` literals are statements. `rebuildTable(...)` is the table-rebuild
 * sequence from `table-rebuild.ts` (create, copy, drop, rename, indexes).
 */
export function sqlTexts(source, file) {
  const texts = [];
  let cursor = 0;
  while (cursor < source.length) {
    const sqlAt = source.indexOf('sql:', cursor);
    const rebuildAt = source.indexOf('rebuildTable(', cursor);
    if (sqlAt < 0 && rebuildAt < 0) break;
    const useRebuild = rebuildAt >= 0 && (sqlAt < 0 || rebuildAt < sqlAt);
    if (useRebuild) {
      const open = source.indexOf('{', rebuildAt);
      let depth = 0;
      let end = open;
      for (; end < source.length; end += 1) {
        if (source[end] === '{') depth += 1;
        else if (source[end] === '}') {
          depth -= 1;
          if (depth === 0) break;
        }
      }
      texts.push(...rebuildStatements(source.slice(open, end + 1), file));
      cursor = end + 1;
      continue;
    }
    let start = sqlAt + 4;
    while (source[start] === ' ' || source[start] === '\n' || source[start] === '\r') start += 1;
    const read = readString(source, start, file);
    if (!read) {
      cursor = start;
      continue;
    }
    if (read.body.trim().length > 0) texts.push(read.body.trim());
    cursor = read.next;
  }
  if (texts.length === 0) {
    throw new Error(`${file} has no sql: literal and no rebuildTable call`);
  }
  return texts;
}

function catalog(db) {
  return new Map(
    db
      .prepare(`SELECT name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' AND sql IS NOT NULL`)
      .all()
      .map((row) => [row.name, row.sql])
  );
}

/**
 * Replay migration SQL in an in-memory SQLite database.
 * Nothing is written to disk and nothing is opened on the network.
 */
export function replay(statements) {
  const db = new DatabaseSync(':memory:');
  const definedIn = new Map();
  try {
    db.exec('PRAGMA foreign_keys = OFF');
    for (const statement of statements) {
      const before = catalog(db);
      try {
        db.exec(statement.sql);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        throw new Error(`${statement.file}: ${message}`);
      }
      for (const [name, sql] of catalog(db)) {
        if (before.get(name) !== sql) definedIn.set(name, statement.file);
      }
    }
    return { db, definedIn };
  } catch (error) {
    db.close();
    throw error;
  }
}

function tableId(name) {
  return `table:${name}`;
}

function columnId(table, column) {
  return `column:${table}/${column}`;
}

function constraintId(table, type, columns) {
  return `constraint:${table}/${type}/${columns.join(',')}`;
}

function evidence(directory, file) {
  return [{ kind: 'migration', source: `${directory}/${file}` }];
}

export function projectSchema(root) {
  const directory = migrationsDirectory(root);
  if (!directory) {
    throw new Error(
      `no migration index at ${MIGRATION_DIRECTORIES.map((dir) => `${dir}/index.ts`).join(' or ')}`
    );
  }
  const files = migrationFiles(readFileSync(path.join(root, directory, 'index.ts'), 'utf8'));
  const statements = [];
  for (const file of files) {
    const source = readFileSync(path.join(root, directory, file), 'utf8');
    for (const sql of sqlTexts(source, file)) statements.push({ file, sql });
  }

  const { db, definedIn } = replay(statements);
  try {
    const tables = db
      .prepare(
        `SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name`
      )
      .all();
    if (tables.length === 0) {
      throw new Error('replaying the migrations produced no tables');
    }

    const entities = [];
    const relationships = [];
    for (const { name } of tables) {
      const table = tableId(name);
      const tableFile = definedIn.get(name);
      entities.push({
        id: table,
        kind: 'table',
        label: name,
        data: {},
        ...(tableFile ? { evidence: evidence(directory, tableFile) } : {}),
      });

      const columns = db.prepare(`PRAGMA table_info(${quoteIdent(name)})`).all();
      for (const column of columns) {
        entities.push({
          id: columnId(name, column.name),
          kind: 'column',
          label: column.name,
          data: {
            table,
            type: column.type === '' ? 'TEXT' : column.type,
            databaseType: column.type === '' ? 'TEXT' : column.type,
            nullable: column.notnull === 0,
            primaryKey: column.pk > 0,
            default: column.dflt_value === null ? null : String(column.dflt_value),
          },
          ...(tableFile ? { evidence: evidence(directory, tableFile) } : {}),
        });
        relationships.push({
          id: `contains:${table}/${columnId(name, column.name)}`,
          kind: 'contains',
          from: table,
          to: columnId(name, column.name),
          data: {},
        });
      }

      const primaryKeyColumns = columns
        .filter((column) => column.pk > 0)
        .sort((left, right) => left.pk - right.pk)
        .map((column) => column.name);
      if (primaryKeyColumns.length > 0) {
        const id = constraintId(name, 'primary-key', primaryKeyColumns);
        entities.push({
          id,
          kind: 'constraint',
          label: `primary-key (${primaryKeyColumns.join(', ')})`,
          data: { type: 'primary-key', table: name, columns: primaryKeyColumns },
          ...(tableFile ? { evidence: evidence(directory, tableFile) } : {}),
        });
        relationships.push({
          id: `contains:${table}/${id}`,
          kind: 'contains',
          from: table,
          to: id,
          data: {},
        });
        for (const column of primaryKeyColumns) {
          relationships.push({
            id: `constrains:${id}/${columnId(name, column)}`,
            kind: 'constrains',
            from: id,
            to: columnId(name, column),
            data: {},
          });
        }
      }

      const indexes = db.prepare(`PRAGMA index_list(${quoteIdent(name)})`).all();
      for (const index of indexes) {
        if (index.origin === 'pk') continue;
        const indexInfo = db
          .prepare(`PRAGMA index_info(${quoteIdent(index.name)})`)
          .all()
          .sort((left, right) => left.seqno - right.seqno);
        const indexSql = db.prepare(`SELECT sql FROM sqlite_master WHERE name = ?`).get(index.name)?.sql ?? '';
        const parsed = parseIndexSql(indexSql);
        const indexColumns = indexInfo.some((column) => column.name === null)
          ? parsed.columns
          : indexInfo.map((column) => column.name);
        const realColumns = indexInfo.map((column) => column.name).filter((column) => column !== null);
        const type = index.unique === 1 ? 'unique' : 'index';
        const id = `constraint:${name}/${type}/${index.name}`;
        const indexFile = definedIn.get(index.name) ?? tableFile;
        const label = String(index.name).startsWith('sqlite_autoindex_')
          ? `${type} (${indexColumns.join(', ')})`
          : index.name;
        entities.push({
          id,
          kind: 'constraint',
          label,
          data: {
            type,
            table: name,
            columns: indexColumns,
            ...(index.partial === 1 ? { partial: true } : {}),
            ...(parsed.where ? { where: parsed.where } : {}),
          },
          ...(indexFile ? { evidence: evidence(directory, indexFile) } : {}),
        });
        relationships.push({
          id: `contains:${table}/${id}`,
          kind: 'contains',
          from: table,
          to: id,
          data: {},
        });
        for (const column of realColumns) {
          relationships.push({
            id: `constrains:${id}/${columnId(name, column)}`,
            kind: 'constrains',
            from: id,
            to: columnId(name, column),
            data: {},
          });
        }
      }

      const foreignKeys = db.prepare(`PRAGMA foreign_key_list(${quoteIdent(name)})`).all();
      const grouped = new Map();
      for (const key of foreignKeys) {
        const group = grouped.get(key.id) ?? [];
        group.push(key);
        grouped.set(key.id, group);
      }
      for (const group of grouped.values()) {
        group.sort((left, right) => left.seq - right.seq);
        const columns = group.map((key) => key.from);
        const principal = group.map((key) => key.to);
        const target = group[0].table;
        const id = constraintId(name, 'foreign-key', columns);
        entities.push({
          id,
          kind: 'constraint',
          label: `foreign-key (${columns.join(', ')})`,
          data: {
            type: 'foreign-key',
            table: name,
            columns,
            target,
            onDelete: group[0].on_delete,
            onUpdate: group[0].on_update,
          },
          ...(tableFile ? { evidence: evidence(directory, tableFile) } : {}),
        });
        relationships.push({
          id: `contains:${table}/${id}`,
          kind: 'contains',
          from: table,
          to: id,
          data: {},
        });
        for (const [index, column] of columns.entries()) {
          const from = columnId(name, column);
          const to = columnId(target, principal[index]);
          relationships.push({
            id: `constrains:${id}/${from}`,
            kind: 'constrains',
            from: id,
            to: from,
            data: {},
          });
          relationships.push({
            id: `foreign-key:${from}/${to}`,
            kind: 'foreign-key',
            from,
            to,
            data: { columns: [column], principalColumns: [principal[index]] },
          });
        }
      }
    }

    return { entities, relationships };
  } finally {
    db.close();
  }
}

function parseIndexSql(sql) {
  const on = sql.search(/\bON\s+[A-Za-z_][A-Za-z0-9_]*\s*\(/i);
  if (on < 0) return { columns: [], where: null };
  const open = sql.indexOf('(', on);
  let depth = 0;
  let end = open;
  for (; end < sql.length; end += 1) {
    if (sql[end] === '(') depth += 1;
    else if (sql[end] === ')') {
      depth -= 1;
      if (depth === 0) break;
    }
  }
  const columns = splitTopLevel(sql.slice(open + 1, end)).map((part) => part.trim().replace(/\s+/g, ' '));
  const whereMatch = sql.slice(end + 1).match(/\bWHERE\s+([\s\S]+)/i);
  return { columns, where: whereMatch ? whereMatch[1].trim().replace(/\s+/g, ' ') : null };
}

function splitTopLevel(text) {
  const parts = [];
  let depth = 0;
  let start = 0;
  for (let index = 0; index < text.length; index += 1) {
    if (text[index] === '(') depth += 1;
    else if (text[index] === ')') depth -= 1;
    else if (text[index] === ',' && depth === 0) {
      parts.push(text.slice(start, index));
      start = index + 1;
    }
  }
  parts.push(text.slice(start));
  return parts;
}

function quoteIdent(name) {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) {
    throw new Error(`unexpected SQL identifier ${name}`);
  }
  return `"${name}"`;
}

import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

const API = 'apps/api/src';

const PUBLIC_ROUTES = `${API}/edges/public-api/v1/routes.ts`;
const PUBLIC_REGISTER = `${API}/edges/public-api/v1/register.ts`;
const ALIAS_HEADERS = `${API}/edges/public-api/v1/alias-headers.ts`;
const WEB_REGISTER = `${API}/edges/web/register.ts`;
const WEB_DISPATCH = `${API}/edges/web/dispatch.ts`;
const EXTENSION_REGISTER = `${API}/edges/extension/v1/register.ts`;
const EXTENSION_DISPATCH = `${API}/edges/extension/v1/dispatch.ts`;
const HEALTH = `${API}/edges/ops/orpc-health-routes.ts`;
const ADMIN = `${API}/edges/admin/register.ts`;
const APP = `${API}/app.ts`;

const PUBLIC_HANDLERS = {
  captureRoutes: 'captures.ts',
  processToProjectRoutes: 'captures.ts',
  taskRoutes: 'tasks.ts',
  listRoutes: 'lists.ts',
  projectRoutes: 'projects.ts',
  noteRoutes: 'notes.ts',
  workRoutes: 'work.ts',
  reviewRoutes: 'review.ts',
  tokenListRoutes: 'tokens.ts',
};

const WEB_HANDLERS = {
  tasksLists: 'tasks-lists.ts',
  projectPage: 'project-page.ts',
  history: 'history.ts',
  review: 'review.ts',
  notes: 'notes.ts',
  process: 'process.ts',
  work: 'work.ts',
  settings: 'settings.ts',
};

/** Sections `app.ts` always passes into `registerWebApi`. Settings and auth stay behind signup. */
const WEB_ALWAYS = new Set([
  'tasksLists',
  'projectPage',
  'history',
  'review',
  'notes',
  'process',
  'work',
]);

export function projectRoutes(root) {
  const read = (relative) => readFileSync(path.join(root, relative), 'utf8');
  const sunset = aliasSunset(root);
  const webPrefix = exportedString(read(WEB_DISPATCH), 'WEB_API_PREFIX');
  const extensionPrefix = exportedString(read(EXTENSION_DISPATCH), 'EXTENSION_API_PREFIX');
  const adminRoot = mountSurfaceRoot(read(ADMIN));
  assertWebGates(read(APP));

  const routes = [
    ...publicRoutes(read(PUBLIC_ROUTES), read(PUBLIC_REGISTER), sunset),
    ...webRoutes(read(WEB_REGISTER), webPrefix),
    ...extensionRoutes(read(EXTENSION_REGISTER), extensionPrefix),
    ...legacyRoutes(root, read),
    ...adminRoutes(read(ADMIN), adminRoot),
    ...healthRoutes(read(HEALTH)),
    ...fixtureRoutes(root, read),
  ];

  const seen = new Set();
  for (const route of routes) {
    if (seen.has(route.id)) {
      throw new Error(`two registrars mount ${route.label}`);
    }
    seen.add(route.id);
  }
  if (routes.length < 100) {
    throw new Error(`expected the registrars to mount at least 100 routes, found ${routes.length}`);
  }
  return routes;
}

export function extraction(root) {
  return {
    schema: 'api/v0',
    entities: projectRoutes(root),
    relationships: [],
    volatile: [{ collection: 'entities', kinds: ['route'], path: '/data/retirementStillOpen' }],
    metadata: {
      routeSource: 'Fastify registrars under apps/api/src/edges, composed from apps/api/src/app.ts',
      retirement: ALIAS_HEADERS,
    },
  };
}

function aliasSunset(root) {
  const file = path.join(root, ALIAS_HEADERS);
  if (!existsSync(file)) return null;
  const source = readFileSync(file, 'utf8');
  const match = source.match(/PUBLIC_API_ALIAS_SUNSET = new Date\('([^']+)'\)/);
  // Before M7.1 the file describes a window and records no date. No date means
  // the early-removal rule has nothing to fire on.
  if (!match) return null;
  const instant = Date.parse(match[1]);
  if (Number.isNaN(instant)) {
    throw new Error(`${ALIAS_HEADERS} has an unreadable sunset ${match[1]}`);
  }
  return {
    retiresOn: match[1].slice(0, 10),
    retirementStillOpen: instant > Date.now(),
    source: ALIAS_HEADERS,
  };
}

function publicRoutes(routesSource, registerSource, sunset) {
  const groups = routeGroups(routesSource);
  const names = new Set(groups.map((group) => group.name));
  for (const name of Object.keys(PUBLIC_HANDLERS)) {
    if (!names.has(name)) throw new Error(`${PUBLIC_ROUTES} no longer exports ${name}`);
    if (!registerSource.includes(`routes: ${name}`)) {
      throw new Error(`${PUBLIC_REGISTER} no longer mounts ${name}`);
    }
  }
  for (const group of groups) {
    if (!PUBLIC_HANDLERS[group.name]) {
      throw new Error(`${PUBLIC_ROUTES} exports ${group.name}, which the extractor does not map to a handler`);
    }
  }
  const tokenListGated = /if \(deps\.tokenHandlers !== undefined\)/.test(registerSource);
  if (!tokenListGated) {
    throw new Error(`${PUBLIC_REGISTER} no longer gates token list routes on tokenHandlers`);
  }

  const routes = [];
  for (const group of groups) {
    const handler = `${API}/edges/public-api/v1/${PUBLIC_HANDLERS[group.name]}`;
    const mountedWhen = group.name === 'tokenListRoutes' ? 'signup config' : 'always';
    for (const route of group.routes) {
      for (const method of route.methods) {
        routes.push(
          routeEntity({
            method,
            path: `/api/v1${route.path}`,
            auth: 'token',
            handler,
            module: handlerFile(handler),
            edge: 'public-v1',
            mountedWhen,
            evidence: PUBLIC_ROUTES,
          })
        );
        routes.push(
          routeEntity({
            method,
            path: `/api${route.path}`,
            auth: 'combined',
            handler,
            module: handlerFile(handler),
            edge: 'public-alias',
            mountedWhen,
            ...(sunset
              ? {
                  retiresOn: sunset.retiresOn,
                  retirementStillOpen: sunset.retirementStillOpen,
                  retirementSource: sunset.source,
                }
              : {}),
            evidence: PUBLIC_ROUTES,
          })
        );
      }
    }
  }
  return routes;
}

function routeGroups(source) {
  const groups = [];
  const declaration = /export const (\w+) = \[([\s\S]*?)\] as const/g;
  for (const match of source.matchAll(declaration)) {
    const routes = [];
    const object = /method:\s*(\[[^\]]+\]|'[A-Z]+')\s*,\s*path:\s*'([^']+)'/g;
    for (const route of match[2].matchAll(object)) {
      routes.push({ methods: methodsOf(route[1]), path: route[2] });
    }
    if (routes.length === 0) continue;
    groups.push({ name: match[1], routes });
  }
  return groups;
}

function webRoutes(source, prefix) {
  const routes = [];
  const inbox = source.match(
    /mount\(app, inbox, (\[[^\]]+\]), `\$\{WEB_API_PREFIX\}([^`]+)`, deps\.combinedAuth\)/
  );
  if (!inbox) throw new Error(`${WEB_REGISTER} no longer mounts the inbox with combined auth`);
  for (const method of methodsOf(inbox[1])) {
    routes.push(
      routeEntity({
        method,
        path: `${prefix}${inbox[2]}`,
        auth: 'combined',
        handler: `${API}/edges/web/inbox.ts`,
        module: 'inbox',
        edge: 'web',
        mountedWhen: 'always',
        evidence: WEB_REGISTER,
      })
    );
  }

  const authBody = functionBody(source, 'const mountWebAuth');
  for (const call of callsNamed(authBody, 'at')) {
    const parsed = parseWebCall(call.args);
    if (!parsed) continue;
    const auth = call.args.includes('combinedAuth') ? 'combined' : 'none';
    for (const method of parsed.methods) {
      routes.push(
        routeEntity({
          method,
          path: `${prefix}${parsed.path}`,
          auth,
          handler: `${API}/edges/web/auth.ts`,
          module: 'auth',
          edge: 'web',
          mountedWhen: 'signup config',
          evidence: WEB_REGISTER,
        })
      );
    }
  }
  for (const limited of authBody.matchAll(/\{\s*method:\s*'([A-Z]+)'\s*,\s*path:\s*'([^']+)'\s*\}/g)) {
    routes.push(
      routeEntity({
        method: limited[1],
        path: `${prefix}${limited[2]}`,
        auth: 'none',
        handler: `${API}/edges/web/auth.ts`,
        module: 'auth',
        edge: 'web',
        mountedWhen: 'signup config',
        evidence: WEB_REGISTER,
      })
    );
  }

  for (const block of source.matchAll(/if \(deps\.(\w+) !== undefined\) \{/g)) {
    const name = block[1];
    const body = braceBlock(source, block.index + block[0].length - 1);
    const handlerName = name === 'auth' ? null : WEB_HANDLERS[name];
    if (name === 'auth') continue;
    if (!handlerName) throw new Error(`${WEB_REGISTER} gates deps.${name}, which the extractor does not map`);
    const mountedWhen = WEB_ALWAYS.has(name) ? 'always' : 'signup config';
    for (const call of callsNamed(body, 'at')) {
      const parsed = parseWebCall(call.args);
      if (!parsed) continue;
      for (const method of parsed.methods.length > 0 ? parsed.methods : ['GET']) {
        routes.push(
          routeEntity({
            method,
            path: `${prefix}${parsed.path}`,
            auth: 'combined',
            handler: `${API}/edges/web/${handlerName}`,
            module: name === 'tasksLists' ? tasksModule(call.args) : handlerFile(`${handlerName}`),
            edge: 'web',
            mountedWhen,
            evidence: WEB_REGISTER,
          })
        );
      }
    }
  }
  return routes;
}

function tasksModule(args) {
  if (args.startsWith('lists')) return 'lists';
  if (args.startsWith('tasks')) return 'tasks';
  return 'tasks-lists';
}

function extensionRoutes(source, prefix) {
  const match = source.match(/method:\s*(\[[^\]]+\])\s*,\s*url:\s*`\$\{EXTENSION_API_PREFIX\}([^`]+)`/);
  if (!match) throw new Error(`${EXTENSION_REGISTER} no longer mounts extension captures`);
  return methodsOf(match[1]).map((method) =>
    routeEntity({
      method,
      path: `${prefix}${match[2]}`,
      auth: 'token',
      handler: `${API}/edges/extension/v1/captures.ts`,
      module: 'captures',
      edge: 'extension',
      mountedWhen: 'always',
      evidence: EXTENSION_REGISTER,
    })
  );
}

function legacyRoutes(root, read) {
  const specs = [
    {
      file: `${API}/edges/legacy/invitation/invitation-routes.ts`,
      mountedWhen: 'always',
      authFor: (routePath) => (routePath.includes('/invitations/validate') ? 'none' : 'combined'),
      module: 'invitation',
    },
    {
      file: `${API}/edges/legacy/auth/auth-routes.ts`,
      mountedWhen: 'signup config',
      authFor: (routePath) => (routePath.includes('/auth/login/') ? 'none' : 'combined'),
      module: 'auth',
    },
    {
      file: `${API}/edges/legacy/signup/signup-routes.ts`,
      mountedWhen: 'signup config',
      authFor: () => 'none',
      module: 'signup',
      defaultMethod: 'POST',
    },
    {
      file: `${API}/edges/legacy/passkey/passkey-routes.ts`,
      mountedWhen: 'signup config',
      authFor: () => 'combined',
      module: 'passkey',
    },
    {
      file: `${API}/edges/legacy/organization/organization-routes.ts`,
      mountedWhen: 'signup config',
      authFor: () => 'combined',
      module: 'organization',
    },
    {
      file: `${API}/edges/legacy/tokens/token-routes.ts`,
      mountedWhen: 'signup config',
      authFor: () => 'combined',
      module: 'tokens',
      routeObjects: true,
    },
  ];
  const routes = [];
  for (const spec of specs) {
    const source = read(spec.file);
    const found = spec.routeObjects ? routeObjectUrls(source) : mountCalls(source, spec.defaultMethod);
    if (found.length === 0) throw new Error(`${spec.file} has no mounted routes`);
    for (const route of found) {
      for (const method of route.methods) {
        routes.push(
          routeEntity({
            method,
            path: route.path,
            auth: spec.authFor(route.path),
            handler: spec.file,
            module: spec.module,
            edge: 'legacy',
            mountedWhen: spec.mountedWhen,
            evidence: spec.file,
          })
        );
      }
    }
  }
  void root;
  return routes;
}

function adminRoutes(source, root) {
  const routes = [];
  for (const match of source.matchAll(/method:\s*'([A-Z]+)'\s*,\s*url:\s*`\$\{root\}([^`]+)`/g)) {
    routes.push(
      routeEntity({
        method: match[1],
        path: `${root}${match[2]}`,
        auth: 'none',
        handler: ADMIN,
        module: 'admin',
        edge: 'admin',
        mountedWhen: 'admin config',
        evidence: ADMIN,
      })
    );
  }
  const protectedBody = source.slice(source.indexOf("protectedApp.addHook('preHandler'"));
  const mounted = mountCalls(protectedBody);
  if (mounted.length === 0) throw new Error(`${ADMIN} has no protected mounts`);
  for (const route of mounted) {
    for (const method of route.methods) {
      routes.push(
        routeEntity({
          method,
          path: route.path.replace(/\$\{root\}/g, root),
          auth: 'admin session',
          handler: ADMIN,
          module: 'admin',
          edge: 'admin',
          mountedWhen: 'admin config',
          evidence: ADMIN,
        })
      );
    }
  }
  return routes;
}

function healthRoutes(source) {
  const match = source.match(/app\.get\('([^']+)'/);
  if (!match) throw new Error(`${HEALTH} no longer registers app.get`);
  return [
    routeEntity({
      method: 'GET',
      path: match[1],
      auth: 'none',
      handler: HEALTH,
      module: 'health',
      edge: 'ops',
      mountedWhen: 'always',
      evidence: HEALTH,
    }),
  ];
}

function fixtureRoutes(root, read) {
  void root;
  const specs = [
    {
      file: `${API}/edges/test-fixtures/http-review-fixture-routes.ts`,
      auth: 'combined',
      mountedWhen: 'test fixtures',
    },
    {
      file: `${API}/edges/test-fixtures/http-ownerless-workspace-fixture-routes.ts`,
      auth: 'admin session',
      mountedWhen: 'test fixtures and admin config',
    },
  ];
  const routes = [];
  for (const spec of specs) {
    const source = read(spec.file);
    const found = [...source.matchAll(/authedApp\.post\('([^']+)'/g)];
    if (found.length === 0) throw new Error(`${spec.file} has no authedApp.post routes`);
    for (const match of found) {
      routes.push(
        routeEntity({
          method: 'POST',
          path: match[1],
          auth: spec.auth,
          handler: spec.file,
          module: 'fixtures',
          edge: 'fixture',
          mountedWhen: spec.mountedWhen,
          evidence: spec.file,
        })
      );
    }
  }
  return routes;
}

function routeEntity(route) {
  const handler = route.handler;
  const signature = [
    route.auth,
    handler,
    route.retiresOn ? `retires ${route.retiresOn}` : null,
  ]
    .filter(Boolean)
    .join(' ');
  return {
    id: `route:${route.method} ${route.path}`,
    kind: 'route',
    label: `${route.method} ${route.path}`,
    data: {
      signature,
      method: route.method,
      path: route.path,
      auth: route.auth,
      handler,
      module: route.module,
      edge: route.edge,
      mountedWhen: route.mountedWhen,
      ...(route.retiresOn
        ? {
            retiresOn: route.retiresOn,
            retirementStillOpen: route.retirementStillOpen,
            retirementSource: route.retirementSource,
            retirementIssue: '#295',
          }
        : {}),
    },
    evidence: [{ kind: 'source', source: route.evidence }],
  };
}

function assertWebGates(appSource) {
  const call = appSource.slice(appSource.indexOf('registerWebApi'));
  if (!call.includes('registerWebApi')) {
    throw new Error('app.ts no longer calls registerWebApi');
  }
  for (const name of WEB_ALWAYS) {
    if (new RegExp(`${name}:\\s*\\{`).test(call)) continue;
    // A revision that does not pass the section predates it. A key that is
    // present but not an object is a composition change the parser must see.
    if (new RegExp(`${name}:`).test(call)) {
      throw new Error(`app.ts no longer always passes web dependency ${name}`);
    }
  }
  if (!/settings:\s*\n?\s*deps\.signup === undefined/.test(call) || !/auth:\s*\n?\s*deps\.signup === undefined/.test(call)) {
    throw new Error('app.ts no longer gates web settings and auth on signup config');
  }
}

function mountSurfaceRoot(source) {
  const match = source.match(/mountSurface\('([^']+)'/);
  if (!match) throw new Error(`${ADMIN} no longer calls mountSurface with a root path`);
  return match[1];
}

function exportedString(source, name) {
  const match = source.match(new RegExp(`export const ${name} = '([^']+)'`));
  if (!match) throw new Error(`missing exported string ${name}`);
  return match[1];
}

function methodsOf(text) {
  const methods = [...text.matchAll(/'([A-Z]+)'/g)].map((match) => match[1]);
  if (methods.length === 0) throw new Error(`no HTTP methods in ${text}`);
  return methods;
}

function parseWebCall(args) {
  const tokens = tokenize(args);
  const array = tokens.find((token) => token.kind === 'array');
  const strings = tokens.filter((token) => token.kind === 'string').map((token) => token.value);
  const pathToken = strings.find((value) => value.startsWith('/') || value.includes('${root}'));
  if (!pathToken) return null;
  if (array) return { methods: array.values, path: pathToken };
  const method = strings.find((value) => /^(GET|POST|PUT|PATCH|DELETE)$/.test(value));
  if (method) return { methods: [method], path: pathToken };
  return { methods: [], path: pathToken };
}

function mountCalls(source, defaultMethod) {
  const routes = [];
  for (const call of callsNamed(source, 'mount')) {
    const parsed = parseWebCall(call.args);
    if (!parsed) continue;
    const methods = parsed.methods.length > 0 ? parsed.methods : defaultMethod ? [defaultMethod] : [];
    if (methods.length === 0) {
      throw new Error(`mount call has a path but no method: ${call.args}`);
    }
    routes.push({ methods, path: parsed.path.replace(/\$\{root\}/g, '${root}') });
  }
  return routes;
}

function routeObjectUrls(source) {
  const routes = [];
  for (const match of source.matchAll(/method:\s*'([A-Z]+)'\s*,\s*url:\s*'([^']+)'/g)) {
    routes.push({ methods: [match[1]], path: match[2] });
  }
  return routes;
}

function callsNamed(source, name) {
  const calls = [];
  const pattern = new RegExp(`(?:^|[^\\w.])${name}\\(`, 'g');
  for (const match of source.matchAll(pattern)) {
    const open = match.index + match[0].length - 1;
    const args = parenBlock(source, open);
    calls.push({ args });
  }
  return calls;
}

function tokenize(text) {
  const tokens = [];
  let index = 0;
  while (index < text.length) {
    const char = text[index];
    if (char === "'" || char === '"' || char === '`') {
      const read = readQuoted(text, index);
      const value = char === '`' ? read.body.replace(/\$\{WEB_API_PREFIX\}/g, '') : read.body;
      tokens.push({ kind: 'string', value });
      index = read.next;
      continue;
    }
    if (char === '[') {
      const body = bracketBlock(text, index);
      tokens.push({ kind: 'array', values: methodsOf(body) });
      index += body.length + 2;
      continue;
    }
    index += 1;
  }
  return tokens;
}

function readQuoted(source, start) {
  const quote = source[start];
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
  return { body, next: index + 1 };
}

function parenBlock(source, open) {
  return delimited(source, open, '(', ')');
}

function bracketBlock(source, open) {
  return delimited(source, open, '[', ']');
}

function braceBlock(source, open) {
  return delimited(source, open, '{', '}');
}

function delimited(source, open, left, right) {
  let depth = 0;
  for (let index = open; index < source.length; index += 1) {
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
  throw new Error('unclosed delimiter in a route registrar');
}

function functionBody(source, signature) {
  const start = source.indexOf(signature);
  if (start < 0) throw new Error(`missing ${signature}`);
  const open = source.indexOf('{', start);
  return braceBlock(source, open);
}

function handlerFile(file) {
  return path.basename(file, '.ts');
}

export function inventoryReport(root) {
  const adrPath = 'docs/architecture/adr/001-route-inventory.md';
  const markdown = readFileSync(path.join(root, adrPath), 'utf8');
  const extracted = projectRoutes(root);
  const byKey = new Map(extracted.map((route) => [`${route.data.method} ${normalizePath(route.data.path)}`, route]));
  const adrRows = adrInventory(markdown);
  const adrKeys = new Set(adrRows.map((row) => row.key));

  const missingFromCode = [];
  const authMismatch = [];
  const handlerMismatch = [];
  for (const row of adrRows) {
    const route = byKey.get(row.key);
    if (!route) {
      missingFromCode.push(row.key);
      continue;
    }
    if (route.data.auth !== row.auth) {
      authMismatch.push({ route: row.key, adr: row.auth, extracted: route.data.auth });
    }
    const expected = `apps/api/src/${row.file}`;
    if (route.data.handler !== expected) {
      handlerMismatch.push({ route: row.key, adr: row.file, extracted: route.data.handler });
    }
  }

  const missingFromAdr = extracted
    .filter((route) => !adrKeys.has(`${route.data.method} ${normalizePath(route.data.path)}`))
    .map((route) => route.label);
  const uninventoried = {
    '/api/v1': missingFromAdr.filter((label) => label.includes(' /api/v1')),
    '/web-api': missingFromAdr.filter((label) => label.includes(' /web-api')),
    '/extension-api': missingFromAdr.filter((label) => label.includes(' /extension-api')),
  };
  const unexpected = missingFromAdr.filter(
    (label) => !label.includes(' /api/v1') && !label.includes(' /web-api') && !label.includes(' /extension-api')
  );

  return {
    adrRows: adrRows.length,
    extracted: extracted.length,
    missingFromCode,
    authMismatch,
    handlerMismatch,
    uninventoriedCounts: {
      '/api/v1': uninventoried['/api/v1'].length,
      '/web-api': uninventoried['/web-api'].length,
      '/extension-api': uninventoried['/extension-api'].length,
    },
    unexpectedMissingFromAdr: unexpected,
    aliasRetiring: extracted
      .filter((route) => route.data.retiresOn)
      .map((route) => ({
        route: route.label,
        retiresOn: route.data.retiresOn,
        retirementStillOpen: route.data.retirementStillOpen,
      })).length,
  };
}

function adrInventory(markdown) {
  const rows = [];
  for (const line of markdown.split('\n')) {
    const match = line.match(/^\| ((?:GET|POST|PUT|PATCH|DELETE) [^|]+) \| ([^|]+) \| ([^|]+) \| ([^|]+) \|/);
    if (!match) continue;
    const [method, ...rest] = match[1].trim().split(/\s+/);
    rows.push({
      key: `${method} ${normalizePath(rest.join(' '))}`,
      file: match[2].trim(),
      auth: match[4].trim(),
    });
  }
  return rows;
}

function normalizePath(routePath) {
  return routePath.replace(/\{([^}]+)\}/g, ':$1');
}

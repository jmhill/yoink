import { extraction } from '../http-routes/routes.mjs';

/** One HTTP surface per client, as `app.ts` mounts them. */
export const EDGES = {
  web: {
    label: 'Web',
    prefix: '/web-api',
    audience: 'browser session',
    source: 'apps/api/src/edges/web/register.ts',
  },
  admin: {
    label: 'Admin',
    prefix: '/admin-api',
    audience: 'admin session',
    source: 'apps/api/src/edges/admin/register.ts',
  },
  extension: {
    label: 'Extension',
    prefix: '/extension-api/v1',
    audience: 'extension token',
    source: 'apps/api/src/edges/extension/v1/register.ts',
  },
  'public-v1': {
    label: 'Public API v1',
    prefix: '/api/v1',
    audience: 'bots and integrations',
    source: 'apps/api/src/edges/public-api/v1/register.ts',
  },
  'public-alias': {
    label: 'Public API alias',
    prefix: '/api',
    audience: 'deprecated unversioned alias',
    source: 'apps/api/src/edges/public-api/v1/register.ts',
  },
  legacy: {
    label: 'Legacy web routes',
    prefix: '/api',
    audience: 'signup, session, and invitations still on /api',
    source: 'apps/api/src/edges/legacy',
  },
  ops: {
    label: 'Ops',
    prefix: '/api/health',
    audience: 'health checks',
    source: 'apps/api/src/edges/ops/orpc-health-routes.ts',
  },
  fixture: {
    label: 'Test fixtures',
    prefix: '/test-api',
    audience: 'acceptance fixtures',
    source: 'apps/api/src/edges/test-fixtures',
  },
};

export function projectClientEdges(root) {
  const routes = extraction(root).entities;
  const used = new Set();
  const entities = [];
  const relationships = [];

  for (const route of routes) {
    const edge = route.data.edge;
    if (!EDGES[edge]) {
      throw new Error(`route ${route.label} names unknown edge ${edge}`);
    }
    used.add(edge);
    const routeId = `route:${edge}:${route.data.method} ${route.data.path}`;
    entities.push({
      id: routeId,
      kind: 'route',
      label: route.label,
      data: {
        method: route.data.method,
        path: route.data.path,
        auth: route.data.auth,
        module: route.data.module,
        handler: route.data.handler,
        edge,
      },
      evidence: route.evidence,
    });
    relationships.push({
      id: `mounts:${edge}/${routeId}`,
      kind: 'mounts',
      from: `edge:${edge}`,
      to: routeId,
      data: {},
    });
  }

  for (const [id, edge] of Object.entries(EDGES)) {
    if (!used.has(id)) continue;
    entities.push({
      id: `edge:${id}`,
      kind: 'edge',
      label: edge.label,
      data: {
        prefix: edge.prefix,
        audience: edge.audience,
      },
      evidence: [{ kind: 'source', source: edge.source }],
    });
  }

  return {
    schema: 'graph/v0',
    entities,
    relationships,
    metadata: {
      composition: 'apps/api/src/app.ts mounts one edge per client',
      routeSource: 'projections/http-routes/routes.mjs',
    },
  };
}

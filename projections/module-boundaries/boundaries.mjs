import { readFileSync } from 'node:fs';
import path from 'node:path';

const LAYER_FOLDERS = new Set(['domain', 'application', 'infrastructure']);
const API_PREFIX = 'apps/api/src/';

/**
 * Packages and the layers inside apps/api, plus the imports between them.
 * Test files are left out, so a test's setup imports are not architecture.
 */
export function projectBoundaries(root, files) {
  const sourceFiles = files.filter(
    (file) =>
      (file.startsWith('apps/') || file.startsWith('packages/')) &&
      file.endsWith('.ts') &&
      !file.endsWith('.d.ts') &&
      !file.endsWith('.test.ts') &&
      !file.includes('/node_modules/')
  );
  const fileSet = new Set(sourceFiles);
  const packages = workspacePackages(root, sourceFiles);
  const packageByName = new Map(packages.map((pkg) => [pkg.data.name, pkg]));
  const layers = new Map();
  const imports = new Map();

  for (const file of sourceFiles) {
    if (!file.startsWith(API_PREFIX)) continue;
    const layer = layerOf(file.slice(API_PREFIX.length));
    if (!layer) continue;
    layers.set(layer.id, layer);
  }

  for (const file of sourceFiles) {
    if (!file.startsWith(API_PREFIX)) continue;
    const from = layerOf(file.slice(API_PREFIX.length));
    if (!from) continue;
    const source = readFileSync(path.join(root, file), 'utf8');
    for (const specifier of importSpecifiers(source)) {
      const target = resolveImport(file, specifier, fileSet);
      if (!target || !target.startsWith(API_PREFIX)) {
        const packageName = workspaceSpecifier(specifier);
        if (packageName && packageByName.has(packageName)) {
          const id = `depends-on:${packageId('@yoink/api')}/${packageId(packageName)}`;
          remember(imports, id, {
            id,
            kind: 'depends-on',
            from: packageId('@yoink/api'),
            to: packageId(packageName),
            data: {},
          });
        }
        continue;
      }
      const to = layerOf(target.slice(API_PREFIX.length));
      if (!to || to.id === from.id) continue;
      remember(imports, `imports:${from.id}/${to.id}`, {
        id: `imports:${from.id}/${to.id}`,
        kind: 'imports',
        from: from.id,
        to: to.id,
        data: {},
      });
    }
  }

  for (const pkg of packages) {
    for (const dependency of pkg.dependencies) {
      if (!packageByName.has(dependency) || dependency === pkg.data.name) continue;
      remember(imports, `depends-on:${pkg.id}/${packageId(dependency)}`, {
        id: `depends-on:${pkg.id}/${packageId(dependency)}`,
        kind: 'depends-on',
        from: pkg.id,
        to: packageId(dependency),
        data: {},
      });
    }
  }

  return {
    schema: 'graph/v0',
    entities: [...packages.map(stripDependencies), ...layers.values()],
    relationships: [...imports.values()],
    metadata: {
      layers: 'apps/api/src domain, application, infrastructure, edges, and platform persistence',
      packages: 'workspace package.json dependencies',
    },
  };
}

const ADAPTER_LAYERS = new Set(['infrastructure', 'http', 'persistence']);

/**
 * Domain files that import an adapter, an HTTP edge, or persistence.
 * One entity per file and import. The layer graph stays in projectBoundaries.
 */
export function crossingImports(root, files) {
  const sourceFiles = files.filter(
    (file) =>
      file.startsWith(API_PREFIX) &&
      (file.endsWith('.ts') || file.endsWith('.tsx')) &&
      !file.endsWith('.d.ts') &&
      !file.endsWith('.test.ts') &&
      !file.endsWith('.test.tsx') &&
      !file.includes('/node_modules/')
  );
  const fileSet = new Set(sourceFiles);
  const crossings = new Map();

  for (const file of sourceFiles) {
    const from = layerOf(file.slice(API_PREFIX.length));
    if (!from || from.data.layer !== 'domain') continue;
    const source = readFileSync(path.join(root, file), 'utf8');
    for (const specifier of importSpecifiers(source)) {
      const target = resolveImport(file, specifier, fileSet);
      if (!target || !target.startsWith(API_PREFIX)) continue;
      const to = layerOf(target.slice(API_PREFIX.length));
      if (!to || !ADAPTER_LAYERS.has(to.data.layer)) continue;
      const id = `crossing:${file} ${specifier}`;
      if (crossings.has(id)) continue;
      crossings.set(id, {
        id,
        kind: 'crossing',
        label: file,
        data: {
          file,
          specifier,
          fromLayer: from.data.layer,
          toLayer: to.data.layer,
        },
        evidence: [{ kind: 'source', source: file }],
      });
    }
  }

  return [...crossings.values()];
}

function stripDependencies(pkg) {
  const { dependencies: _dependencies, ...entity } = pkg;
  return entity;
}

function workspacePackages(root, files) {
  const manifests = files.filter((file) => /^((apps|packages)\/[^/]+)\/package\.json$/.test(file));
  return manifests.map((file) => {
    const manifest = JSON.parse(readFileSync(path.join(root, file), 'utf8'));
    const name = manifest.name;
    if (typeof name !== 'string' || !name.startsWith('@yoink/')) {
      throw new Error(`${file} has no @yoink package name`);
    }
    const dependencies = Object.entries({ ...manifest.dependencies, ...manifest.devDependencies })
      .filter(([, version]) => typeof version === 'string' && (version.startsWith('workspace:') || version.startsWith('@yoink/')))
      .map(([dependency, version]) => (dependency.startsWith('@yoink/') ? dependency : version))
      .filter((dependency) => dependency.startsWith('@yoink/'));
    return {
      id: packageId(name),
      kind: 'package',
      label: name,
      data: { name, path: path.posix.dirname(file) },
      dependencies,
      evidence: [{ kind: 'manifest', source: file }],
    };
  });
}

function packageId(name) {
  return `package:${name}`;
}

export function layerOf(relative) {
  const parts = relative.split('/');
  const folder = parts.findIndex((part) => LAYER_FOLDERS.has(part));
  if (folder > 0) {
    const layer = parts[folder];
    const moduleName = parts[folder - 1];
    return entity(`${moduleName}/${layer}`, layer);
  }
  if (relative.startsWith('edges/')) {
    const edge = parts[1];
    if (!edge) return null;
    return entity(`edges/${edge}`, 'http');
  }
  if (relative.startsWith('platform/database/') || relative.startsWith('platform/unit-of-work/')) {
    return entity(parts.slice(0, 2).join('/'), 'persistence');
  }
  if (relative.startsWith('platform/')) return entity('platform', 'platform');
  if (relative.startsWith('kernel/')) return entity('kernel', 'kernel');
  return null;
}

function entity(name, layer) {
  return {
    id: `module:${name}`,
    kind: 'module',
    label: name,
    data: { name, layer },
  };
}

function importSpecifiers(source) {
  const specs = [];
  for (const match of source.matchAll(/from\s+['"]([^'"]+)['"]/g)) specs.push(match[1]);
  for (const match of source.matchAll(/import\s+['"]([^'"]+)['"]/g)) specs.push(match[1]);
  for (const match of source.matchAll(/import\(\s*['"]([^'"]+)['"]\s*\)/g)) specs.push(match[1]);
  return specs;
}

function resolveImport(fromFile, specifier, fileSet) {
  if (specifier.startsWith('.')) {
    const target = path.posix.normalize(path.posix.join(path.posix.dirname(fromFile), specifier));
    const candidates = [
      target,
      target.replace(/\.js$/, '.ts'),
      target.replace(/\.js$/, '.tsx'),
      `${target}.ts`,
      `${target}.tsx`,
      `${target}/index.ts`,
      target.replace(/\.js$/, '/index.ts'),
    ];
    return candidates.find((candidate) => fileSet.has(candidate)) ?? null;
  }
  return null;
}

function workspaceSpecifier(specifier) {
  if (!specifier.startsWith('@yoink/')) return null;
  const [scope, name] = specifier.split('/');
  return `${scope}/${name}`;
}

function remember(map, key, value) {
  if (!map.has(key)) map.set(key, value);
}

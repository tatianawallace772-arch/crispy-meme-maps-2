import { build } from 'esbuild'
import path from 'node:path'

const stub = path.resolve('tests/mapbox-stub.ts')
const mode = process.argv[2] ?? 'ui'

const shared = {
  bundle: true,
  platform: 'node',
  format: 'esm',
  logLevel: 'error',
  define: {
    'import.meta.env.VITE_ASK_BASE_URL': '""',
    'import.meta.env.VITE_ASK_WIDGET_URL': '""',
    'import.meta.env.VITE_MAPBOX_TOKEN': '"pk.test.token"',
  },
}

if (mode === 'logic') {
  await build({
    ...shared,
    entryPoints: ['tests/logic.test.ts'],
    outfile: 'tests/.out/logic.mjs',
  })
} else {
  await build({
    ...shared,
    entryPoints: ['tests/ui.smoke.tsx'],
    outfile: 'tests/.out/ui.mjs',
    external: ['jsdom'],
    loader: { '.css': 'empty' },
    plugins: [
      {
        name: 'stub-mapbox',
        setup(b) {
          b.onResolve({ filter: /^mapbox-gl$/ }, () => ({ path: stub }))
          b.onResolve({ filter: /^mapbox-gl\/dist\/mapbox-gl\.css$/ }, () => ({ path: 'css', namespace: 'empty' }))
          b.onLoad({ filter: /.*/, namespace: 'empty' }, () => ({ contents: '', loader: 'js' }))
        },
      },
    ],
  })
}

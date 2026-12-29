import { createHash } from 'node:crypto'
import { resolve } from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

/** Puts everything in one HTML file that is not allowed to contact any other site. */
const oneFile: Plugin = {
  name: 'one-file',
  enforce: 'post',
  generateBundle(_options, bundle) {
    let script = ''
    let style = ''
    for (const [name, file] of Object.entries(bundle)) {
      if (file.type === 'chunk') script += file.code
      else if (name.endsWith('.css')) style += file.source
      else continue
      delete bundle[name]
    }
    const page = Object.values(bundle).find((f) => f.fileName.endsWith('.html'))
    if (page?.type !== 'asset' || !script || !style) this.error('The viewer is incomplete.')
    script = script.replaceAll('</script', '<\\/script').replaceAll('<!--', '<\\!--')
    const hash = createHash('sha256').update(script).digest('base64')
    const policy = `default-src 'none'; script-src 'sha256-${hash}'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'`
    const html = String(page.source)
      .replace(/\s*<script type="module"[^>]*><\/script>/, '')
      .replace(/\s*<link rel="(?:stylesheet|modulepreload)"[^>]*>/g, '')
      .replace('<meta charset="UTF-8" />', (tag) => `${tag}\n    <meta http-equiv="Content-Security-Policy" content="${policy}" />`)
      .replace('</head>', () => `<style>${style}</style>\n  </head>`)
      .replace('</body>', () => `<script type="module">${script}</script>\n  </body>`)
    page.source = html
  }
}

export default defineConfig({
  root: 'src/viewer',
  mode: 'viewer',
  plugins: [react(), tailwindcss(), oneFile],
  build: {
    outDir: resolve('out/viewer'),
    emptyOutDir: true,
    modulePreload: false,
    assetsInlineLimit: Infinity,
    rollupOptions: { input: resolve('src/viewer/index.html') }
  }
})

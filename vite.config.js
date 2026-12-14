import { defineConfig } from 'vite'
import { readFileSync } from 'node:fs'

// Keep the release playable from file://, including textures and fonts.
export default defineConfig({
  base: './',
  optimizeDeps:{entries:['index.html']},
  server:{watch:{ignored:['**/old_game/**']},fs:{deny:['**/old_game/**','**/.git/**','**/.env*','**/*.{crt,pem}']}},
  build: {
    assetsInlineLimit: 3000000,
    modulePreload: false,
    chunkSizeWarningLimit: 750,
  },
  plugins: [{
    name: 'standalone-game',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html, {bundle}) {
        for (const [path, file] of Object.entries(bundle)) {
          const script = file.type === 'chunk'
          if (!script && !path.endsWith('.css')) continue
          const tag = script ? /<script[^>]*src="[^"]+\.js"><\/script>/ : /<link[^>]*href="[^"]+\.css">/
          if (!html.match(tag)) throw Error('Missing tag for ' + path)
          html = html.replace(tag, () => script
            ? '<script type="module">' + file.code.replaceAll('</script', '<\\/script') + '</script>'
            : '<style>' + file.source + '</style>')
          delete bundle[path]
        }
        const credits=['three','@fontsource-variable/golos-text','@fontsource/ibm-plex-mono']
          .map(name=>name+'\n'+readFileSync('node_modules/'+name+'/LICENSE','utf8')).join('\n')
        return html.replace('</body>',()=>'<script type="text/plain" id="licenses">'+credits+'</script></body>')
      }
    }
  }]
})

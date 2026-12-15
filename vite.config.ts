import { defineConfig } from 'vite'

const api = { '/api': `http://127.0.0.1:${process.env.VINYL_API_PORT || 4174}` }

export default defineConfig({
  server: { proxy: api },
  preview: { proxy: api },
  build: {
    rolldownOptions: {
      input: ["index.html","sakura.html"],
      output: {
        codeSplitting: {
          groups: [
            { name: 'three-core', test: /three\.core\.js$/ },
            { name: 'three-webgl', test: /three\.module\.js$/ },
          ],
        },
      },
    },
  },
})

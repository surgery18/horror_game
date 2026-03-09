import { defineConfig } from 'vite'
import basicSsl from '@vitejs/plugin-basic-ssl'

import { cloudflare } from "@cloudflare/vite-plugin";

export default defineConfig({
    plugins: [basicSsl(), cloudflare()],
    server: {
        host: '0.0.0.0'
    }
})
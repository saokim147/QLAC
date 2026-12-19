import path from 'path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { keycloakify } from 'keycloakify/vite-plugin';

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    keycloakify({
      themeName: 'qlac',
      accountThemeImplementation: 'none',
      keycloakVersionTargets: {
        '22-to-25': false,
        'all-other-versions': 'qlac-keycloak-theme.jar',
      },
    }),
  ],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src')
    }
  },
  server: {
    proxy: {
      // Proxy API calls to the app service. Target the plain-HTTP endpoint and keep the
      // browser's Host header: the OIDC redirect_uri is built from the request origin, and
      // with changeOrigin the callback would point at the (self-signed) DCP HTTPS proxy,
      // which browsers reject — breaking the Keycloak sign-in round-trip.
      '/api': {
        target: process.env.SERVER_HTTP || process.env.SERVER_HTTPS,
        changeOrigin: false
      }
    }
  }
});

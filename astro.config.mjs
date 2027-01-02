import { defineConfig } from 'astro/config';
import vercel from '@astrojs/vercel';

const siteUrl = process.env.PUBLIC_SITE_URL || 'https://meera-solar.vercel.app';

export default defineConfig({
  site: siteUrl,
  output: 'server',
  adapter: vercel({
    webAnalytics: { enabled: false },
    includeFiles: [
      'src/assets/pdf/meera-logo-mark.png',
      'src/assets/pdf/NotoSans-Regular.ttf',
      'src/assets/pdf/NotoSans-Bold.ttf',
    ],
  }),
  security: {
    checkOrigin: true,
  },
  devToolbar: {
    enabled: false,
  },
  prefetch: {
    prefetchAll: false,
    defaultStrategy: 'hover',
  },
  build: {
    inlineStylesheets: 'auto',
  },
});

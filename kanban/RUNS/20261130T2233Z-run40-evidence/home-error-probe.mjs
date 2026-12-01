import { createRequire } from 'node:module';
const require = createRequire('/home/ubuntu/projects/mutual-tasks-pwa-webapp/scripts/acceptance/.pw/');
const { chromium } = require('playwright');
const b = await chromium.launch();
const page = await b.newPage({ viewport: { width: 390, height: 844 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e).slice(0, 500)));
await page.goto('https://staging.social-momentum-8zq.pages.dev/', { waitUntil: 'networkidle' });
await page.evaluate(([t, u]) => {
  localStorage.setItem('momentum_session_token', t);
  localStorage.setItem('momentum_session_expiry', new Date(Date.now() + 864e5).toISOString());
  localStorage.setItem('momentum_user_cache', u);
}, [process.env.QA_TOKEN, process.env.QA_USER_JSON]);
await page.goto('https://staging.social-momentum-8zq.pages.dev/', { waitUntil: 'networkidle' });
await page.waitForTimeout(4000);
const hasErr = await page.getByText('Page Error').first().isVisible().catch(() => false);
console.log('PAGE_ERROR_VISIBLE:', hasErr);
console.log('PAGEERRORS:', JSON.stringify(errs, null, 1).slice(0, 2000));
await b.close();

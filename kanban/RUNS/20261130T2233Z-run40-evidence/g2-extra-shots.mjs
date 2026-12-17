// Two extra landing shots: AI-project modal + sign-in screen (no task data needed).
import { createRequire } from 'node:module';
const require = createRequire('/home/ubuntu/projects/mutual-tasks-pwa-webapp/scripts/acceptance/.pw/');
const { chromium } = require('playwright');
const SHOTS = process.env.SHOTS;
const STAGING = 'https://staging.social-momentum-8zq.pages.dev';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
try {
  // AI modal (signed in)
  await page.goto(STAGING + '/projects', { waitUntil: 'networkidle', timeout: 45000 });
  await page.evaluate(([t, u]) => {
    localStorage.setItem('momentum_session_token', t);
    localStorage.setItem('momentum_session_expiry', new Date(Date.now() + 864e5).toISOString());
    localStorage.setItem('momentum_user_cache', u);
  }, [process.env.QA_TOKEN, process.env.QA_USER_JSON]);
  await page.goto(STAGING + '/projects', { waitUntil: 'networkidle', timeout: 45000 });
  await page.getByText('My Projects').first().waitFor({ timeout: 30000 });
  await page.locator('button[title="Generate AI Project"], button:has(svg.lucide-sparkles)').first().click();
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${SHOTS}/shot-app-ai-modal.png` });
  console.log('ai modal OK');
  // Sign-in (fresh context, signed out)
  const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const p2 = await ctx2.newPage();
  await p2.goto(STAGING + '/auth', { waitUntil: 'networkidle', timeout: 45000 });
  await p2.waitForTimeout(2500);
  await p2.screenshot({ path: `${SHOTS}/shot-app-signin.png` });
  console.log('signin OK');
  await ctx2.close();
} catch (e) {
  console.error('FATAL', String(e).slice(0, 250));
} finally {
  await browser.close().catch(() => {});
}

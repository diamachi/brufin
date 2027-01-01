import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';

await mkdir('review', { recursive: true });
const browser = await chromium.launch();
const viewport = { width: 390, height: 844 };
const context = await browser.newContext({ viewport, reducedMotion: 'reduce', recordVideo: { dir: 'review', size: viewport } });
const page = await context.newPage();
page.setDefaultTimeout(8000);
page.on('pageerror', error => console.error(error.message));
const button = name => page.getByRole('button', { name, exact:true });
const shot = async name => {
  await page.waitForTimeout(250);
  await page.screenshot({ path:'review/' + name + '.png' });
};
async function openSettings(prefix) {
  await page.locator('[data-tour=settings]:visible').first().click();
  await page.locator('#settings-tab-cards').click();
  await shot(prefix + '-cards');
  await button('Close settings').click();
}
async function card(name) {
  await button('Add credit card').first().click();
  await page.locator('#formShortName').fill(name);
  await page.locator('#formLimit').fill('10000');
  await page.locator('#formStatementDay').fill('31');
  await button('Save Card').click();
  await page.locator('#formShortName').waitFor({state:'hidden'});
}
try {
  await page.addInitScript(() => {
    localStorage.setItem('brufin_balance_prompts_enabled_v2','false');
    localStorage.setItem('brufin_has_seen_guided_tour_v1','true');
  });
  await page.goto('http://127.0.0.1:8100');
  await page.locator('#onboarding-title').waitFor();
  await shot('before-welcome');
  await page.evaluate(() => localStorage.setItem('brufin_has_onboarded_v2','true'));
  await page.reload();
  await openSettings('before');
  await page.locator('[data-tour=quick-add]:visible').first().click();
  await page.locator('#quick-add-amount').fill('450');
  await shot('before-expense');
  await page.goto('http://127.0.0.1:8101');
  await page.locator('#onboarding-title').waitFor();
  await shot('after-welcome');
  await page.getByRole('button',{name:/Start fresh/i}).first().click();
  await button('Skip').click();
  await card('Everyday');
  await page.reload();
  await page.getByText('Everyday',{exact:true}).first().waitFor();
  await card('Travel');
  await shot('after-payments');
  await button('Continue').click();
  await page.locator('[aria-labelledby=setup-heading]').getByText('Add first expense').click();
  await page.locator('#quick-add-amount').fill('450');
  await page.locator('[aria-label="Frequent payments"] button').filter({hasText:'Everyday'}).click();
  await shot('after-expense');
  await page.locator('button[type=submit]:visible').first().click();
  await button('Cards').click();
  await page.getByText(/Everyday Expenses/).waitFor();
  await shot('after-cycle');
  await button('Undo').click();
  await page.getByText('Entry removed').waitFor();
  await openSettings('after');
  await page.setViewportSize({width:320,height:720});
  await page.locator('[data-tour=quick-add]:visible').first().click();
  await page.locator('#quick-add-amount').fill('451');
  await page.locator('#quick-add-payment-label').click();
  await card('Inline');
  assert.equal(await page.locator('#quick-add-amount').inputValue(),'451');
  await page.locator('#another').click();
  await page.waitForFunction(() => document.querySelector('#quick-add-amount')?.value === '');
  await shot('narrow-repeat');
  await page.goto('http://127.0.0.1:8102');
  await page.getByText(/Resets on refresh/).first().waitFor();
  await page.reload();
  await page.getByText(/Resets on refresh/).first().waitFor();
  await shot('hosted');
} catch (error) {
  await shot('failure');
  throw error;
} finally {
  await context.close();
  await browser.close();
}

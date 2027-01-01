import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';

await mkdir('review', { recursive: true });
const browser = await chromium.launch();
const viewport = { width: 390, height: 844 };
const context = await browser.newContext({ serviceWorkers:'block', viewport, reducedMotion: 'reduce', recordVideo: { dir: 'review', size: viewport } });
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
  await page.locator('[role=dialog]:visible').getByRole('button',{name:'Add credit card',exact:true}).first().click();
  await page.locator('#formShortName').fill(name);
  await page.locator('#formLimit').fill('10000');
  await page.locator('#formStatementDay').fill('31');
  await button('Save Card').click();
  await page.locator('#formShortName').waitFor({state:'hidden'});
}
async function ledger() {
  return page.evaluate(async () => {
    const db = await new Promise((resolve,reject) => {
      const request = indexedDB.open('brufin-local');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      const tx = db.transaction(['sections','transactions']);
      return await Promise.all(['sections','transactions'].map(name => new Promise((resolve,reject) => {
        const request = tx.objectStore(name).getAll();
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      })));
    } finally { db.close(); }
  });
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
  await page.locator('#quick-add-description').fill('Upgrade fixture');
  await page.locator('button[type=submit]:visible').first().click();
  await page.locator('#quick-add-amount').waitFor({state:'hidden'});
  const baseline = await ledger();
  assert.equal(baseline[1].length,1);
  // Serve the new build on the same origin to exercise the real baseline IndexedDB.
  await page.route('http://127.0.0.1:8100/**', route => route.continue({
    url: route.request().url().replace(':8100/',':8101/')
  }));
  await page.reload();
  await page.locator('[data-tour=settings]').first().waitFor({state:'attached'});
  assert.deepEqual(await ledger(),baseline);
  console.log('Baseline upgrade preserved all sections and transactions');
  await page.goto('http://127.0.0.1:8101');
  await page.locator('#onboarding-title').waitFor();
  await shot('after-welcome');
  const welcome = page.locator('.bf-welcome-options button');
  assert.equal(await welcome.count(),2);
  for (const option of await welcome.all()) {
    const style = await option.evaluate(el => {
      const css = getComputedStyle(el);
      return [parseFloat(css.borderRadius),parseFloat(css.paddingLeft),css.backgroundColor];
    });
    assert.ok(style[0] >= 12 && style[1] >= 12 && style[2] !== 'rgba(0, 0, 0, 0)');
  }
  await page.keyboard.press('Tab');
  await shot('welcome-focus');
  await page.evaluate(() => document.documentElement.classList.add('dark'));
  await shot('welcome-dark');
  await page.evaluate(() => document.documentElement.classList.remove('dark'));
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
  const [,saved] = await ledger();
  assert.equal(saved.length,1);
  assert.equal(saved[0].paymentMode,'Credit Card - Everyday');
  assert.equal(saved[0].amount,450);
  assert.equal(await page.getByText(/Today · latest statement/).count(),0);
  const addButton = await page.locator('[aria-label="Card details"] button').filter({hasText:'Add expense'}).boundingBox();
  const paidButton = await button('Paid the bill').boundingBox();
  assert.ok(Math.abs(addButton.y - paidButton.y) < 2);
  await shot('after-cycle');
  await button('Undo').click();
  await page.getByText('Entry removed').waitFor();
  assert.equal((await ledger())[1].length,0);
  await openSettings('after');
  await page.setViewportSize({width:320,height:720});
  await page.locator('[data-tour=quick-add]:visible').first().click();
  await page.locator('#quick-add-amount').fill('451');
  await page.locator('#quick-add-payment-label').click();
  await card('Inline');
  assert.equal(await page.locator('#quick-add-amount').inputValue(),'451');
  assert.equal(await page.locator('#another').count(),0);
  await shot('narrow-expense');
  await page.locator('.bf-entry button[type=submit]').click();
  await page.locator('#quick-add-amount').waitFor({state:'hidden'});
  await page.setViewportSize(viewport);
  const times = [];
  for (let i = 0; i < 5; i++) {
    const start = performance.now();
    await page.locator('[data-tour=quick-add]:visible').first().click();
    await page.locator('#quick-add-amount').fill(String(460+i));
    await page.locator('[aria-label="Recent categories"] button').first().click();
    await page.locator('[aria-label="Frequent payments"] button').filter({hasText:'Inline'}).click();
    await page.locator('button[type=submit]:visible').first().click();
    await page.locator('#quick-add-amount').waitFor({state:'hidden'});
    times.push(Math.round(performance.now()-start));
  }
  assert.equal((await ledger())[1].length,6);
  console.log('Automated five saves, four control clicks plus amount fill, median ms',times.sort((a,b)=>a-b)[2]);
  for (const width of [320, 360, 412, 1024, viewport.width]) {
    await page.setViewportSize({width,height:width < 760 ? 560 : viewport.height});
    const centers = await page.locator('.app-header-grid').evaluate(async header => {
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const midpoint = el => {
        const rect = el.getBoundingClientRect();
        return { x:rect.left + rect.width/2, y:rect.top + rect.height/2 };
      };
      return [midpoint(header), midpoint(header.querySelector('.bf-month-trigger')), midpoint(header.querySelector('.bf-month-label'))];
    });
    if (width < 760) {
      const gap = await page.locator('.bf-month-trigger').evaluate(el => {
        const pill = el.getBoundingClientRect();
        return Math.min(...Array.from(document.querySelectorAll('.bf-actions button'), b => {
          const box = b.getBoundingClientRect();
          return Math.max(box.left - pill.right, pill.left - box.right);
        }));
      });
      assert.ok(gap >= 7, 'Month clearance ' + gap);
      assert.ok(await page.locator('.bf-month-trigger > svg:last-child').isVisible());
      await page.evaluate(() => {
        document.documentElement.style.setProperty('--safe-area-inset-bottom','24px');
        window.scrollTo({top:document.body.scrollHeight,behavior:'instant'});
      });
      const bottomGap = await page.evaluate(() => {
        const content = document.querySelector('main .animate-viewIn');
        const add = Array.from(document.querySelectorAll('[data-tour=quick-add]')).find(el => el.getBoundingClientRect().width);
        return add.getBoundingClientRect().top - content.getBoundingClientRect().bottom;
      });
      console.log('Bottom clearance',width,bottomGap);
      assert.ok(bottomGap >= 15);
      await page.evaluate(() => {
        document.documentElement.style.removeProperty('--safe-area-inset-bottom');
        window.scrollTo({top:0,behavior:'instant'});
      });
    }
    console.log('Month centers',width,JSON.stringify(centers));
    const [header,month,label] = centers;
    assert.ok(Math.abs(month.x - header.x) < 1);
    assert.ok(Math.abs(label.x - month.x) < 1);
    assert.ok(Math.abs(label.y - month.y) < 1);
  }
  await page.setViewportSize(viewport);
  assert.equal(await button('Plan').count(),0);
  await page.locator('[data-tour=settings]:visible').first().click();
  await page.locator('#settings-tab-payment').waitFor();
  await shot('settings-list');
  await page.locator('#settings-tab-general').click();
  const check = page.getByRole('checkbox',{name:'Spending breakdown'});
  await check.uncheck();
  await shot('settings-checkboxes');
  await check.check();
  await button('Back to settings').click();
  await page.locator('#settings-tab-payment').click();
  const method = await button('Add method').boundingBox();
  const bill = await button('Add recurring payment').boundingBox();
  assert.ok(method.y < bill.y);
  await shot('payment-methods');
  await button('Add recurring payment').click();
  await button('Split over months').waitFor();
  const dueDay = page.getByLabel('Due day of month');
  await dueDay.waitFor();
  assert.deepEqual(await dueDay.locator('option').allTextContents(),Array.from({length:31},(_,i)=>String(i+1)));
  await dueDay.selectOption('31');
  await page.getByLabel('Bill name',{exact:true}).fill('Broadband');
  await page.getByLabel('Monthly amount',{exact:true}).fill('499');
  await button('Save bill').click();
  await shot('recurring-row');
  await button('Edit Broadband').click();
  assert.equal(await dueDay.inputValue(),'31');
  await dueDay.selectOption('17');
  await page.getByLabel('Monthly amount',{exact:true}).fill('599');
  await button('Save changes').click();
  await page.locator('.bf-settings').getByText(/599/).first().waitFor();
  await button('Close settings').click();
  await button('Expenses').click();
  await button('Edit Broadband').click();
  assert.equal(await page.getByLabel('Monthly amount',{exact:true}).inputValue(),'599');
  assert.equal(await dueDay.inputValue(),'17');
  await shot('bill-editor');
  await button('Close bill editor').click();
  const expenseSummary = page.locator('main section').filter({has:button('Add expense')}).first();
  await expenseSummary.waitFor();
  const expenseHeight = (await expenseSummary.boundingBox()).height;
  await shot('expenses-summary');
  await button('Add expense').click();
  await page.locator('.bf-entry button[aria-pressed=true]').getByText('Expense',{exact:true}).waitFor();
  await button('Close transaction form').click();
  await page.locator('[data-tour=quick-add]:visible').first().click();
  await page.locator('#quick-add-payment-label').click();
  await page.locator('.bf-entry-actions').getByText('Cancel').click();
  await page.locator('#quick-add-amount').waitFor({state:'hidden'});
  const more = async name => {
    await button('More options').click();
    await page.getByRole('dialog',{name:'More pages'}).getByRole('button',{name,exact:true}).click();
  };
  for (const destination of ['Loans','Investments','Loans','Investments']) {
    await more(destination);
    const tab = destination === 'Loans' ? 'Loans / EMI' : 'Investments';
    await page.getByRole('button',{name:tab,exact:true,pressed:true}).waitFor();
  }
  await shot('investments');
  await more('Balances');
  await page.locator('main').getByText(/Bank & cash/i).first().waitFor();
  await shot('balances');
  await more('Income');
  const incomeSummary = page.locator('main section').filter({has:button('Add Income')}).first();
  await incomeSummary.waitFor();
  const incomeHeight = (await incomeSummary.boundingBox()).height;
  console.log('Summary heights',expenseHeight,incomeHeight);
  assert.ok(expenseHeight >= incomeHeight - 2);
  await button('Add Income').click();
  await page.locator('.bf-entry button[aria-pressed=true]').getByText('Income',{exact:true}).waitFor();
  await button('Close transaction form').click();
  await button('Dashboard').click();
  await page.locator('.dashboard-container').waitFor();
  assert.equal(await page.locator('.dashboard-container').getByText(/Upcoming and unpaid bills|Broadband/).count(),0);
  await shot('dashboard-light');
  await page.evaluate(() => document.documentElement.classList.add('dark'));
  await shot('dashboard-dark');
  await page.locator('[data-tour=quick-add]:visible').first().click();
  const form = page.locator('.bf-entry');
  await form.getByRole('button',{name:'Income',exact:true}).click();
  await form.locator('[aria-label="Recent categories"]').getByText('Salary',{exact:true}).click();
  assert.equal(await form.locator('#quick-add-payment-label,[aria-label="Frequent payments"]').count(),0);
  await form.locator('#quick-add-amount').fill('50000');
  await shot('salary');
  await form.locator('button[type=submit]').click();
  await page.locator('#quick-add-amount').waitFor({state:'hidden'});
  assert.equal((await ledger())[1].find(t => t.category === 'Salary').paymentMode,'Bank');
  await page.evaluate(() => {
    localStorage.setItem('brufin_theme','dark');
    localStorage.setItem('brufin_color_palette','monochrome');
    localStorage.setItem('brufin_app_scale_v2','1.3');
  });
  await page.setViewportSize({width:1280,height:880});
  await page.reload();
  await openSettings('desktop-dark-xl');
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

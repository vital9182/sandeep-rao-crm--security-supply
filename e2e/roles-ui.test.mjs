// What each role sees: menu, page access, dashboard tabs and cards, the phone bottom bar, and deleting a repeating copy.
// Mocked API, made-up people. npm run build, then: node e2e/roles-ui.test.mjs [screenshot folder]
import { chromium } from 'playwright-core';
import path from 'node:path';
import { P, installApi, serveBuild } from './role-mocks.mjs';

const SHOTS = process.argv[2];
const { base, close } = await serveBuild();
const browser = await chromium.launch({ channel: 'chrome' });
let pass = 0; const fails = [];
const ok = (c, name, extra = '') => { if (c) pass++; else { fails.push(name); console.log('  FAIL', name, extra); } };
const errors = [];

async function open(role, route, { width = 1366, height = 850, writes } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: width < 800, isMobile: width < 800 });
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  page.on('pageerror', (e) => errors.push(`${role} ${route}: ${e.message.split('\n')[0]}`));
  await installApi(page, P[role], { writes });
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  await page.goto(base + route);
  await page.waitForTimeout(900);
  return { page, ctx };
}

// ---- 1. the menu and the pages agree, for every role ----
const PAGES = [
  { href: '/sales', label: 'Sales', who: ['founder', 'chief', 'acc', 'lead'] },
  { href: '/desk', label: 'Lead Desk', who: ['founder', 'chief', 'lead', 'pooja', 'sonia'] },
  { href: '/internal', label: 'Internal', who: ['founder', 'chief', 'acc'] },
  { href: '/salary', label: 'Salary & Incentives', who: ['founder', 'chief', 'acc'] },
  { href: '/audit-log', label: 'Audit Log', who: ['founder', 'chief'] },
  { href: '/team', label: 'Team Performance', who: ['founder', 'chief'] },
];
const ROLES = ['founder', 'chief', 'lead', 'acc', 'hr', 'seller', 'dev', 'pooja', 'sonia'];
for (const role of ROLES) {
  for (const pg of PAGES) {
    const { page, ctx } = await open(role, pg.href);
    const inMenu = (await page.locator('aside a', { hasText: new RegExp(`^${pg.label.replace('&', '\\&')}$`) }).count()) > 0;
    const blocked = (await page.getByTestId('restricted-notice').count()) > 0 || (await page.getByText('Access Restricted', { exact: true }).count()) > 0;
    const expected = pg.who.includes(role);
    ok(inMenu === expected, `${role}: ${pg.label} menu item ${expected ? 'shown' : 'hidden'}`, `inMenu=${inMenu}`);
    ok(blocked === !expected, `${role}: ${pg.label} page ${expected ? 'opens' : 'is blocked'}`, `blocked=${blocked}`);
    await ctx.close();
  }
}

// ---- 2. the dashboard: tabs, the tab it opens on, sales cards ----
const DASH = {
  founder: { tabs: ['Team', 'My day', 'Business'], open: 'team', glance: true, mine: false },
  chief: { tabs: ['Team', 'My day', 'Business'], open: 'team', glance: true, mine: false },
  lead: { tabs: ['My team · Sales', 'My day'], open: 'team', glance: true, mine: true },
  acc: { tabs: ['My day', 'Business'], open: 'business', glance: true, mine: false },
  hr: { tabs: [], open: 'me', glance: false, mine: false },
  seller: { tabs: [], open: 'me', glance: false, mine: true },
  dev: { tabs: [], open: 'me', glance: false, mine: false },
  pooja: { tabs: [], open: 'me', glance: false, mine: true },
  sonia: { tabs: [], open: 'me', glance: false, mine: false },
};
for (const role of ROLES) {
  const { page, ctx } = await open(role, '/');
  const exp = DASH[role];
  const tabs = await page.getByRole('tab').allInnerTexts();
  const shown = tabs.filter((t) => /^(Team|My day|Business|My team)/.test(t.trim())).map((t) => t.trim());
  ok(JSON.stringify(shown) === JSON.stringify(exp.tabs), `${role}: dashboard tabs`, JSON.stringify(shown));
  const openTab = exp.tabs.length ? await page.locator('[data-testid^=dash-tab-][aria-selected=true]').getAttribute('data-testid') : 'dash-tab-me';
  ok(openTab === `dash-tab-${exp.open}`, `${role}: opens on ${exp.open}`, openTab);
  ok(((await page.getByTestId('sales-glance').count()) > 0) === exp.glance, `${role}: sales summary ${exp.glance ? 'shown' : 'not shown'}`);
  if (exp.open !== 'me' && exp.tabs.includes('My day')) await page.getByTestId('dash-tab-me').click();
  await page.waitForTimeout(500);
  ok(((await page.getByTestId('sales-today').count()) > 0) === exp.mine, `${role}: "My sales" card ${exp.mine ? 'shown' : 'not shown'} on My day`);
  ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `${role}: dashboard has no sideways scroll`);
  await ctx.close();
}
{
  const { page, ctx } = await open('seller', '/');
  ok((await page.getByTestId('sales-today-value').innerText()).includes('10,348'), 'seller: today\'s revenue shown');
  ok((await page.getByTestId('sales-fill').count()) >= 1, 'seller: told which daily report still needs numbers');
  await page.getByTestId('sales-fill').first().click();
  await page.waitForURL(/story=/);
  ok(true, 'seller: the button opens that report');
  await ctx.close();
}

// ---- 3. the phone: bottom bar per role, no sideways scroll, folding filters ----
for (const [vw, vh] of [[390, 844], [360, 740]]) {
  for (const role of ROLES) {
    const { page, ctx } = await open(role, '/', { width: vw, height: vh });
    const nav = page.getByTestId('mobile-nav');
    ok((await nav.count()) === 1, `${role} @${vw}: bottom bar present`);
    const labels = (await nav.innerText()).split('\n').map((s) => s.trim()).filter(Boolean);
    // people on the Lead Desk get it in the bar; other managers Sales; everyone else Leads
    const slot = ['founder', 'chief', 'lead', 'pooja', 'sonia'].includes(role) ? 'Desk' : role === 'acc' ? 'Sales' : 'Leads';
    ok(labels.includes(slot) && ['Desk', 'Sales', 'Leads'].filter((x) => x !== slot).every((x) => !labels.includes(x)) && labels.includes('Home') && labels.includes('My Work') && labels.includes('More'), `${role} @${vw}: bottom bar items`, labels.join('|'));
    const box = await nav.boundingBox();
    ok(box && Math.abs(box.y + box.height - vh) <= 1 && box.height >= 56, `${role} @${vw}: bar sits at the bottom, finger-sized`);
    const add = await page.getByTestId('mnav-add').boundingBox();
    ok(add && add.width >= 48 && add.height >= 48, `${role} @${vw}: add button is large enough`);
    ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `${role} @${vw}: no sideways scroll on Home`);
    ok((await page.getByTestId('button-install-app').count()) === 0 || !(await page.getByTestId('button-install-app').isVisible()), `${role} @${vw}: no install button crowding the top bar`);
    await ctx.close();
  }
}
for (const route of ['/global-kanban', '/clients', '/leads', '/clients/c1', '/leads/l1', '/sales', '/announcements', '/services', '/settings']) {
  for (const role of ['founder', 'seller', 'acc']) {
    if (route === '/sales' && role === 'seller') continue;
    const { page, ctx } = await open(role, route, { width: 390, height: 844 });
    ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `${role}: ${route} fits the phone`);
    // nothing important hides under the bottom bar: the page can scroll far enough to clear it
    const clear = await page.evaluate(() => { const m = document.querySelector('main'); return m ? m.scrollHeight - m.clientHeight >= 0 && parseFloat(getComputedStyle(m.firstElementChild).paddingBottom) >= 80 : false; });
    ok(clear, `${role}: ${route} leaves room for the bottom bar`);
    await ctx.close();
  }
}
{
  const { page, ctx } = await open('dev', '/global-kanban', { width: 390, height: 844 });
  ok(!(await page.getByTestId('board-filters').isVisible()), 'phone: filters are folded away');
  await page.getByTestId('toggle-filters').click();
  ok(await page.getByTestId('board-filters').isVisible(), 'phone: the Filters button opens them');
  await ctx.close();
}
{
  const { page, ctx } = await open('dev', '/global-kanban', { width: 390, height: 844 });
  await page.getByTestId('mnav-add').click();
  await page.getByRole('dialog').waitFor();
  ok((await page.getByRole('dialog').innerText()).includes('Create New Story'), 'phone: + opens a new story');
  await ctx.close();
  const c = await open('founder', '/clients/c1', { width: 390, height: 844 });
  await c.page.getByTestId('mnav-add').click();
  await c.page.getByRole('dialog').waitFor();
  ok((await c.page.getByTestId('select-story-client').innerText()).includes('Hot Co'), 'phone: + on a client page starts the story on that client');
  await c.ctx.close();
}
{
  const { page, ctx } = await open('founder', '/global-kanban', { width: 390, height: 844 });
  await page.getByTestId('mnav-More').click();
  ok((await page.getByRole('dialog', { name: 'Navigation menu' }).count()) === 1, 'phone: More opens the full menu');
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'phone-more.png') });
  await ctx.close();
}

// ---- 4. deleting a repeating copy: today only, or permanently ----
{
  const writes = [];
  const { page, ctx } = await open('founder', '/global-kanban?story=ss1', { writes });
  await page.getByTestId('button-confirm-delete-story').count();
  await page.getByRole('dialog').waitFor();
  await page.getByRole('button', { name: 'Delete story' }).click();
  const choice = page.getByTestId('repeat-delete-choice');
  await choice.waitFor();
  const text = await choice.innerText();
  ok(/Delete for today only/.test(text) && /Delete permanently/.test(text), 'founder: both choices explained');
  ok((await page.getByTestId('button-confirm-delete-story').innerText()) === 'Delete for today only' && (await page.getByTestId('button-delete-for-good').count()) === 1, 'founder: both buttons');
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'delete-choice.png') });
  await page.getByTestId('button-confirm-delete-story').click();
  await page.waitForTimeout(400);
  ok(writes.some((w) => w.method === 'DELETE' && w.p === '/api/stories/ss1') && !writes.some((w) => w.p.startsWith('/api/recurring-tasks')), 'today only: removes just that copy');
  await ctx.close();
}
{
  const writes = [];
  const { page, ctx } = await open('founder', '/global-kanban?story=ss1', { writes });
  await page.getByRole('dialog').waitFor();
  await page.getByRole('button', { name: 'Delete story' }).click();
  await page.getByTestId('button-delete-for-good').click();
  await page.waitForTimeout(400);
  ok(writes.some((w) => w.method === 'DELETE' && w.p === '/api/recurring-tasks/r1') && !writes.some((w) => w.p.startsWith('/api/stories/')), 'permanently: stops the repeating task itself');
  await ctx.close();
}
{
  const writes = [];
  const { page, ctx } = await open('dev', '/global-kanban?story=sd5', { writes });
  await page.getByRole('dialog').waitFor();
  await page.getByRole('button', { name: 'Delete story' }).click();
  ok((await page.getByTestId('button-delete-for-good').count()) === 1, 'employee: may stop their own routine for good');
  await ctx.close();
}
{
  const { page, ctx } = await open('dev', '/global-kanban?story=sd6');
  await page.getByRole('dialog').waitFor();
  await page.getByRole('button', { name: 'Delete story' }).click();
  ok((await page.getByTestId('repeat-delete-choice').count()) === 0, 'an ordinary story is not offered the choice');
  await ctx.close();
}
{
  const { page, ctx } = await open('seller', '/global-kanban?story=ss1');
  await page.getByRole('dialog').waitFor();
  ok((await page.getByRole('button', { name: 'Delete story' }).count()) === 0, 'seller: cannot delete a copy a manager set up');
  await ctx.close();
}

ok(errors.length === 0, 'no page errors', errors.join(' | '));
await browser.close(); close();
console.log(`roles: ${pass} checks passed${fails.length ? `, ${fails.length} FAILED` : ''}`);
process.exit(fails.length ? 1 : 0);

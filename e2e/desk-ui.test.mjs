// The Lead Desk in the browser: who can open it, calling one lead at a time, logging a touch, the list, the overview,
// adding and importing leads, and the phone layout. Mocked API, made-up people.
//   npm run build, then: node e2e/desk-ui.test.mjs [screenshot folder]
import { chromium } from 'playwright-core';
import path from 'node:path';
import { P, ist, installApi, serveBuild } from './role-mocks.mjs';

const SHOTS = process.argv[2];
const { base, close } = await serveBuild();
const browser = await chromium.launch({ channel: 'chrome' });
let pass = 0; const fails = [];
const ok = (c, name, extra = '') => { if (c) pass++; else { fails.push(name); console.log('  FAIL', name, extra); } };
const errors = [];

async function open(role, route, { width = 1366, height = 850, writes = [], skewHours = 0 } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: width < 800, isMobile: width < 800 });
  const page = await ctx.newPage();
  // a device whose clock is wrong by some hours
  if (skewHours) await page.addInitScript((h) => { const R = Date, off = h * 3600e3; class D extends R { constructor(...a) { if (a.length === 0) super(R.now() + off); else super(...a); } static now() { return R.now() + off; } } globalThis.Date = D; }, skewHours);
  page.setDefaultTimeout(8000);
  page.on('pageerror', (e) => errors.push(`${role} ${route}: ${e.message.split('\n')[0]}`));
  await installApi(page, P[role], { writes });
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  await page.goto(base + route);
  await page.waitForTimeout(700);
  return { page, ctx, writes };
}
const shot = async (page, name) => { if (SHOTS) { await page.waitForTimeout(500); await page.screenshot({ path: path.join(SHOTS, name + '.png') }); } };

// ---- 1. who may open it ----
for (const [role, expected] of [['founder', true], ['chief', true], ['lead', true], ['pooja', true], ['sonia', true], ['acc', false], ['hr', false], ['seller', false], ['dev', false]]) {
  const { page, ctx } = await open(role, '/desk');
  const blocked = (await page.getByTestId('restricted-notice').count()) > 0;
  const menu = (await page.locator('aside a', { hasText: /^Lead Desk$/ }).count()) > 0;
  ok(blocked === !expected && menu === expected, `${role}: Lead Desk ${expected ? 'opens, in the menu' : 'blocked, not in the menu'}`, `blocked=${blocked} menu=${menu}`);
  await ctx.close();
}

// ---- 2. calling one lead at a time ----
{
  const { page, ctx, writes } = await open('pooja', '/desk');
  await page.getByTestId('lead-panel').waitFor();
  ok((await page.getByTestId('lead-name').innerText()) === 'Passed Priya', 'a demo whose time has passed (result missing) comes first');
  const queue = await page.getByTestId('queue-list').innerText();
  const at = (n) => queue.indexOf(n);
  ok(at('Passed Priya') < at('Today Sunita') && at('Today Sunita') < at('Overdue Ravi') && at('Overdue Ravi') < at('Silent Nikhil') && at('Silent Nikhil') < at('Never Called') && !queue.includes('Later Mohan'), 'Today: demo result, demos today, overdue, later today, never contacted (a later date waits)', queue.split(String.fromCharCode(10)).join(' | '));
  ok(/Demo happened/i.test(queue) && /Demos today/i.test(queue) && /Overdue calls/i.test(queue) && /Later today/i.test(queue) && /Never called/i.test(queue), 'the list has plain section headings');
  ok((await page.getByTestId('notlifting-dl8').count()) === 1, 'a lead that is not being picked up shows "Not lifting"');
  // the lead whose demo time has passed: the card says so, and Demo Done is pre-selected
  ok(/Demo: [\s\S]*given by\s+Kunal Mishra/.test(await page.getByTestId('demo-info').innerText()) && (await page.getByTestId('demo-passed').count()) === 1 && (await page.getByTestId('status-Demo Done').getAttribute('aria-pressed')) === 'true', 'demo time, who gave it, and Demo Done suggested');
  ok((await page.getByTestId('journey').innerText()).includes('Demo booked') && (await page.getByTestId('next-step').innerText()).includes('Confirm the demo'), 'the journey and the next step are on the card');
  await page.getByTestId('queue-dl1').click();
  await page.getByTestId('lead-name').filter({ hasText: 'Overdue Ravi' }).waitFor();
  ok(!queue.includes('Monika Lead') && !queue.includes('Won Anita'), 'My leads: not other people\'s, not closed ones');
  ok((await page.getByTestId('view-due').innerText()).includes('5'), 'Today count');
  ok((await page.getByTestId('lead-frequency').innerText()) === '4' && (await page.getByTestId('lead-connected').innerText()) === '2', 'frequency and connected shown big');
  ok(/Overdue/.test(await page.getByTestId('lead-followup').innerText()), 'overdue follow-up is flagged');
  ok(/last by Pooja/.test(await page.getByTestId('lead-last-by').innerText()), 'who touched it last, and when');
  ok((await page.getByTestId('lead-form').innerText()).includes('Leads/month'), 'form answers shown');
  ok((await page.getByTestId('call-link').getAttribute('href')) === 'tel:9811111111' && (await page.getByTestId('wa-link').getAttribute('href')) === 'https://wa.me/919811111111', 'tap to call and WhatsApp');
  const entries = await page.getByTestId('timeline-entry').allInnerTexts();
  ok(entries.length === 2 && /Wants a demo/.test(entries[0]) && /Earlier note/.test(entries[1]), 'history: newest first, earlier notes marked');
  ok(/Recorded at/.test(await page.getByTestId('punch-time').innerText()), 'the time stamp is shown, automatic');
  await shot(page, 'desktop-calling');

  // an empty save is explained
  await page.getByTestId('save-next').click();
  await page.getByTestId('log-error').waitFor();
  ok(/what happened|note/i.test(await page.getByTestId('log-error').innerText()), 'saving nothing says what is missing');

  // log a call
  await page.getByTestId('outcome-No answer').click();
  const follow = await page.getByTestId('desk-follow').inputValue();
  ok(follow.length === 16, 'the follow-up is suggested after an outcome', follow);
  await page.getByTestId('desk-note').fill('Rang twice, no answer');
  await page.getByTestId('status-Interested').click();
  await page.getByTestId('step-Get them to book a demo').click();
  await page.getByTestId('temp-Warm').click(); // it was Hot: changing it to Warm
  await page.getByTestId('save-next').click();
  await page.getByTestId('lead-name').filter({ hasText: /^(?!Overdue Ravi)/ }).waitFor();
  const post = writes.filter((w) => w.method === 'POST' && /activity$/.test(w.p)).at(-1);
  ok(post && post.body.kind === 'call' && post.body.outcome === 'No answer' && post.body.status === 'Interested' && post.body.nextStep === 'Get them to book a demo' && post.body.temperature === 'Warm' && post.body.note === 'Rang twice, no answer', 'sends what was entered', JSON.stringify(post?.body));
  ok(post && !('at' in post.body) && new Date(post.body.nextFollowUpAt).getTime() > Date.now(), 'the time is never sent from the browser; the follow-up is in the future');
  ok((await page.getByTestId('lead-name').innerText()) !== 'Overdue Ravi', 'Save & next moves on to the next lead');
  ok((await page.getByTestId('queue-position').innerText()).includes('of'), 'position in the queue shown');
  // ... and the first lead's frequency went up
  await page.getByTestId('view-open').click();
  await page.getByTestId('queue-dl1').click();
  ok((await page.getByTestId('lead-frequency').innerText()) === '5', 'frequency went from 4 to 5 with that save');
  ok((await page.getByTestId('timeline-entry').first().innerText()).includes('Rang twice, no answer'), 'and the entry is first in the history');
  await ctx.close();
}
{
  // closed statuses need no follow-up; a follow-up is otherwise required
  const { page, ctx, writes } = await open('pooja', '/desk?lead=dl4');
  await page.getByTestId('lead-panel').waitFor();
  ok((await page.getByTestId('followup').count()) === 1, 'open lead: follow-up asked for');
  await page.getByTestId('status-Not Interested').click();
  ok((await page.getByTestId('followup').count()) === 0, 'Not interested: no follow-up asked');
  await page.getByTestId('outcome-Connected').click();
  await page.getByTestId('save-stay').click();
  await page.waitForTimeout(400);
  ok(writes.at(-1)?.body.status === 'Not Interested' && writes.at(-1)?.body.nextFollowUpAt === null, 'closed lead saved with no follow-up');
  await page.getByTestId('lead-status').filter({ hasText: 'Not Interested' }).waitFor();
  ok(true, 'status updated on screen');
  await ctx.close();
}
{
  // "Everyone's" shows other people's leads; search; edit details
  const { page, ctx, writes } = await open('pooja', '/desk');
  await page.getByTestId('lead-panel').waitFor();
  await page.getByTestId('scope-all').click();
  ok((await page.getByTestId('queue-list').innerText()).includes('Monika Lead'), "Everyone's: the whole team's leads");
  await page.getByTestId('queue-search').fill('sunita');
  ok((await page.getByTestId('queue-list').locator('button').count()) === 1, 'search narrows the queue');
  await page.getByTestId('queue-search').fill('');
  await page.getByTestId('edit-lead').click();
  await page.getByLabel('Name', { exact: true }).fill('Renamed Ravi');
  await page.getByTestId('save-details').click();
  await page.waitForTimeout(400);
  ok(writes.some((w) => w.method === 'PATCH' && w.body.name === 'Renamed Ravi'), 'details can be corrected');
  await ctx.close();
}

{
  // booking a demo: exact time and who gives it are required; the confirmation call is set an hour before
  const { page, ctx, writes } = await open('pooja', '/desk?lead=dl4');
  await page.getByTestId('lead-panel').waitFor();
  ok((await page.getByTestId('demo-box').count()) === 0, 'no demo box until Demo Booked is chosen');
  await page.getByTestId('status-Demo Booked').click();
  await page.getByTestId('demo-box').waitFor();
  const hosts = await page.getByTestId('demo-hosts').locator('button').allInnerTexts();
  ok(hosts.length === 3 && hosts.includes('Vital') && hosts.includes('Kunal Mishra') && hosts.some((h) => /Sonia/.test(h)), 'only Vital, Kunal Mishra and Sonia can give the demo', hosts.join());
  ok((await page.getByTestId('step-Confirm the demo before it starts').getAttribute('aria-pressed')) === 'true', 'next step defaults to confirming the demo');
  await page.getByTestId('outcome-Connected').click();
  await page.getByTestId('save-stay').click();
  await page.getByTestId('log-error').waitFor();
  ok(/demo/i.test(await page.getByTestId('log-error').innerText()), 'saving a demo without a time or host is refused with a reason');
  await page.getByTestId('demo-at').fill(`${ist(1)}T16:30`);
  await page.getByTestId('host-Kunal Mishra').click();
  ok(/4:30/.test(await page.getByTestId('demo-picked').innerText()), 'the picked demo time is spelled out');
  ok(/Google Calendar/.test(await page.getByTestId('demo-box').innerText()), 'the demo box says it goes on the Google Calendar');
  ok((await page.getByTestId('desk-follow').inputValue()) === `${ist(1)}T15:30`, 'the confirmation call is set one hour before the demo', await page.getByTestId('desk-follow').inputValue());
  await page.getByTestId('save-stay').click();
  await page.getByTestId('demo-info').waitFor();
  const post = writes.filter((w) => w.method === 'POST' && /activity$/.test(w.p)).at(-1);
  ok(post && post.body.status === 'Demo Booked' && post.body.demoById === 'k1' && new Date(post.body.demoAt).getTime() > Date.now() && post.body.nextStep === 'Confirm the demo before it starts', 'sends demo time, host and next step', JSON.stringify(post?.body));
  ok(/4:30/.test(await page.getByTestId('demo-info').innerText()) && /Kunal Mishra/.test(await page.getByTestId('demo-info').innerText()), 'the card now shows the exact demo time and host');
  ok((await page.getByTestId('demo-calendar').getAttribute('href')).includes('calendar.google.com'), 'the card links to the Google Calendar event');
  await ctx.close();
}
{
  // a not-lifting lead and a demo-done lead are plain to read
  const { page, ctx } = await open('pooja', '/desk?lead=dl8');
  await page.getByTestId('not-lifting').waitFor();
  ok(/3 times/.test(await page.getByTestId('not-lifting').innerText()), 'not lifting: how many tries in a row');
  ok((await page.getByTestId('next-step').innerText()) === 'Call again', 'next step shown');
  await ctx.close();
}

{
  // the Team tab: who sells, who gives demos, and handing out leads nobody owns
  const { page, ctx, writes } = await open('lead', '/desk?tab=team');
  await page.getByTestId('desk-team').waitFor();
  ok((await page.getByTestId('seller-Pooja').count()) === 1 && (await page.getByTestId('demo-team').innerText()).includes('Sonia') && (await page.getByTestId('demo-team').innerText()).includes('Vital') && (await page.getByTestId('demo-team').innerText()).includes('Kunal Mishra'), 'Team: the sales team and the demo team (Vital, Kunal Mishra, Sonia) are shown');
  ok((await page.getByTestId('host-Vital').innerText()).includes('Upcoming demos') && (await page.getByTestId('host-demo-dl2').count()) === 1, 'a demo giver sees the demos coming up, with the lead');
  ok((await page.getByTestId('unassigned-dl9').count()) === 1, 'a lead with no owner waits under "Not assigned yet"');
  await page.getByTestId('unassigned-dl9').locator('select').selectOption({ label: 'Pooja' });
  await page.getByTestId('assign-dl9').click();
  await page.getByTestId('unassigned-empty').waitFor();
  const post = writes.filter((w) => w.p === '/api/desk/assign').at(-1);
  ok(post && post.body.ids.join() === 'dl9' && post.body.ownerId === 'p1', 'assigning sends the lead and the new owner');
  await page.getByTestId('seller-open-Pooja').click();
  await page.getByTestId('all-table').waitFor();
  ok((await page.getByTestId('all-table').innerText()).includes('Unowned Uma'), '"See leads" opens All leads filtered to that person, including the newly assigned lead');
  // pick several in All leads and hand them to someone else
  await page.getByTestId('f-owner').selectOption('');
  await page.getByTestId('all-table').getByTestId('pick-dl3').check(); await page.getByTestId('all-table').getByTestId('pick-dl4').check();
  ok((await page.getByTestId('assign-bar').innerText()).includes('2 selected'), 'ticking leads shows how many are selected');
  await page.getByTestId('assign-to').selectOption({ label: 'Lena' });
  await page.getByTestId('assign-go').click();
  await page.waitForTimeout(500);
  const bulk = writes.filter((w) => w.p === '/api/desk/assign').at(-1);
  ok(bulk && bulk.body.ids.length === 2 && bulk.body.ownerId === 'l1', 'bulk assign sends both leads');
  await ctx.close();
  const p = await open('pooja', '/desk?tab=all');
  await p.page.getByTestId('all-table').waitFor();
  ok((await p.page.getByTestId('pick-all').count()) === 0, 'a salesperson cannot tick leads to assign them (managers can)');
  await p.ctx.close();
}

// ---- 2b. the clock: the server's time, not the device's ----
{
  const real = (d) => new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit', hour12: true }).format(d).toLowerCase();
  const { page, ctx } = await open('pooja', '/desk?lead=dl4', { skewHours: 5 });
  await page.getByTestId('followup-now').waitFor();
  await page.waitForTimeout(800);
  const shown = await page.getByTestId('followup-now').innerText();
  const hhmm = (shown.match(/(\d{1,2}:\d{2}\s?[ap]m)/i) || [])[1]?.toLowerCase().replace(/\s/g, '');
  const near = [0, -60000, 60000, -120000].map((o) => real(new Date(Date.now() + o)).replace(/\s/g, ''));
  ok(hhmm && near.includes(hhmm), 'the desk shows the real India time even when the device clock is 5 hours off', `${hhmm} vs ${near}`);
  ok(/suggestion/i.test(shown), 'the follow-up time is labelled a suggestion');
  ok(/Next contact:/.test(await page.getByTestId('followup-picked').innerText()), 'and what is picked is spelled out');
  await ctx.close();
  const o = await open('pooja', '/desk?lead=dl1');
  await o.page.getByTestId('timeline').waitFor();
  ok((await o.page.getByTestId('timeline-entry').nth(1).innerText()).includes('time not recorded') && !/\d:\d\d\s?[ap]m/i.test((await o.page.getByTestId('timeline-entry').nth(1).innerText()).split('Earlier note')[0]), 'imported notes show the date only, never an invented time');
  await o.ctx.close();
}

// ---- 3. all leads ----
{
  const { page, ctx } = await open('lead', '/desk?tab=all');
  await page.getByTestId('all-table').waitFor();
  ok((await page.getByTestId('all-count').innerText()).includes('9 of 9'), 'all leads listed');
  await page.getByTestId('f-status').selectOption('Won');
  ok((await page.getByTestId('all-count').innerText()).includes('1 of 9'), 'filter by status');
  await page.getByTestId('f-status').selectOption('');
  await page.getByTestId('f-when').selectOption('overdue');
  ok((await page.getByTestId('all-count').innerText()).includes('3 of 9'), 'filter: overdue follow-ups and missing demo results (both owners)');
  await page.getByTestId('f-when').selectOption('');
  await page.getByTestId('f-owner').selectOption('Lena');
  ok((await page.getByTestId('all-count').innerText()).includes('1 of 9'), 'filter by owner');
  await page.getByTestId('f-owner').selectOption('');
  await shot(page, 'desktop-all');
  await page.locator('[data-testid=all-table] [data-testid=all-row-dl5]').click();
  await page.getByTestId('lead-name').filter({ hasText: 'Monika Lead' }).waitFor();
  ok(page.url().includes('lead=dl5'), 'clicking a lead opens it, and the address remembers it');
  await ctx.close();
}

// ---- 4. the bird's-eye view ----
{
  const { page, ctx } = await open('founder', '/desk?tab=overview');
  await page.getByTestId('desk-overview').waitFor();
  await page.getByTestId('ov-custom').click();
  const inputs = page.locator('input[type=date]');
  await inputs.nth(0).fill(ist(-3)); await inputs.nth(1).fill(ist(0));
  await page.waitForTimeout(700);
  ok((await page.getByTestId('ov-overdue').innerText()).startsWith('OVERDUE FOLLOW-UPS') && (await page.getByTestId('ov-overdue').innerText()).includes('2'), 'overdue follow-ups counted across the team');
  ok((await page.getByTestId('ov-never').innerText()).includes('2'), 'never contacted');
  ok((await page.getByTestId('ov-open').innerText()).includes('8'), 'open leads (closed ones left out)');
  ok((await page.getByTestId('funnel-Won').innerText()).includes('1'), 'funnel shows where leads stand');
  ok((await page.getByTestId('person-Pooja').innerText()).includes('touches'), 'who is working: Pooja');
  const pt = await page.getByTestId('person-Pooja').innerText();
  ok(/Not reached/.test(pt) && /WhatsApp/.test(pt) && /Stage changes/.test(pt) && /Leads worked/.test(pt) && /Not touched yet/.test(pt) && /follow-ups set/.test(pt), 'each person shows every kind of work, not just one number');
  if (await page.getByTestId('person-toggle-Pooja').count()) {
    await page.getByTestId('person-toggle-Pooja').click();
    const lg = await page.getByTestId('person-log-Pooja').innerText();
    ok(lg.length > 10 && (await page.getByTestId('person-log-Pooja').getByRole('button').count()) >= 1, 'opening a person lists each thing they did, with lead and time');
  }
  ok((await page.getByTestId('ov-list-overdue').innerText()).includes('Overdue Ravi') && (await page.getByTestId('ov-list-overdue').innerText()).includes('Monika Lead'), 'what is slipping, with names');
  ok((await page.getByTestId('ov-sources').innerText()).includes('Instant Form'), 'by source');
  await shot(page, 'desktop-overview');
  await page.getByTestId('ov-list-overdue').getByRole('button').first().click();
  await page.getByTestId('lead-panel').waitFor();
  ok(page.url().includes('lead='), 'a name in the overview opens that lead');
  await ctx.close();
}

// ---- 5. adding and importing ----
{
  const { page, ctx, writes } = await open('pooja', '/desk?tab=add');
  await page.getByTestId('add-one').waitFor();
  await page.getByTestId('add-name').fill('New Person');
  await page.getByTestId('add-phone').fill('+91 98765 43210');
  await page.getByTestId('add-submit').click();
  await page.getByTestId('lead-name').filter({ hasText: 'New Person' }).waitFor();
  ok(writes.some((w) => w.method === 'POST' && w.p === '/api/desk/leads' && w.body.name === 'New Person'), 'one lead added, and opened');
  await page.getByTestId('desk-tab-add').click();
  await page.getByTestId('add-name').fill('Same Number');
  await page.getByTestId('add-phone').fill('98111 11111');
  await page.getByTestId('add-submit').click();
  await page.getByTestId('add-error').waitFor();
  ok(/already in the Lead Desk/.test(await page.getByTestId('add-error').innerText()), 'a number already there is refused, with a link to the lead');

  // paste from a sheet
  const sheet = ['Date\tName\tSource\tName\tPhone\tstatus\tTemperature\tRemarks\tFrequency (calls made)',
    '27-Oct-26\tMonika\tmeta\tAarav\t919900000001\tFollow Up\tcold\tringing / busy 3/12/26, wants demo 4/12/26\t3',
    '28-Oct-26\tPooja\tMeta\tRepeat Ravi\t9811111111\tFollow Up\tHot\tagain\t1',
    '28-Oct-26\tPooja\tMeta\tNo phone\t\tNew\t\t\t'].join('\n');
  await page.getByTestId('paste-box').fill(sheet);
  await page.getByTestId('read-paste').click();
  await page.getByTestId('import-preview').waitFor();
  ok((await page.getByTestId('pv-new').innerText()) === '1' && (await page.getByTestId('pv-dup').innerText()) === '1' && (await page.getByTestId('pv-skip').innerText()) === '1', 'preview: 1 new, 1 already there, 1 without a phone');
  ok((await page.getByTestId('import-preview').innerText()).includes('Aarav'), 'preview shows the leads that will come in');
  await shot(page, 'desktop-import');
  await page.getByTestId('import-commit').click();
  await page.getByTestId('import-done').waitFor();
  const imp = writes.filter((w) => w.p === '/api/desk/import');
  ok(imp.length === 2 && imp[0].body.dryRun === true && imp[1].body.dryRun === false && imp[1].body.mode === 'paste', 'checked first, then imported');
  const sent = imp[1].body.leads[0];
  ok(sent.source === 'Meta' && sent.temperature === 'Cold' && sent.ownerName === 'Monika' && sent.frequency === 3 && sent.history.length === 2 && sent.history[0].date === '2026-12-03', 'cleaned before sending: Meta, Cold, owner, frequency, dated history', JSON.stringify(sent));

  // a CSV file
  await page.getByTestId('file-input').setInputFiles({ name: 'leads.csv', mimeType: 'text/csv', buffer: Buffer.from('Name,Phone,Status\nFile Person,9777700001,New\nFile Two,9777700002,New\n') });
  await page.getByTestId('import-preview').waitFor();
  ok((await page.getByTestId('pv-new').innerText()) === '2', 'a CSV file is read the same way');
  await ctx.close();
}

// ---- 6. the phone ----
for (const [vw, vh] of [[390, 844], [360, 740]]) {
  const { page, ctx } = await open('pooja', '/desk', { width: vw, height: vh });
  await page.getByTestId('lead-panel').waitFor();
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
  ok(await fits(), `@${vw}: calling fits the screen`);
  ok(!(await page.getByTestId('queue').isVisible()), `@${vw}: the queue folds away, the lead has the screen`);
  await page.getByTestId('toggle-queue').click();
  ok(await page.getByTestId('queue').isVisible(), `@${vw}: Queue button opens it`);
  await page.getByTestId('queue-dl2').click();
  ok((await page.getByTestId('lead-name').innerText()) === 'Today Sunita' && !(await page.getByTestId('queue').isVisible()), `@${vw}: picking a lead closes the queue`);
  const save = await page.getByTestId('save-next').boundingBox();
  ok(save && save.height >= 44, `@${vw}: Save is finger-sized`);
  ok((await page.getByTestId('mobile-nav').innerText()).includes('Desk'), `@${vw}: Desk is in the bottom bar`);
  for (const tabId of ['all', 'overview', 'add']) { await page.getByTestId(`desk-tab-${tabId}`).click(); await page.waitForTimeout(300); ok(await fits(), `@${vw}: ${tabId} fits the screen`); }
  if (vw === 390) { await page.getByTestId('desk-tab-calling').click(); await shot(page, 'phone-calling'); }
  await ctx.close();
}

// ---- 7. "My day" and the access switch ----
{
  const { page, ctx } = await open('pooja', '/');
  await page.getByTestId('desk-today').waitFor();
  const t = await page.getByTestId('desk-today').innerText();
  ok(/Overdue\s*\n?\s*$/m.test(t) || t.includes('Overdue'), 'My day: my calling list card');
  ok((await page.getByTestId('desk-open').innerText()).includes('waiting'), 'My day: a button to start calling');
  await page.getByTestId('desk-open').click();
  await page.getByTestId('lead-desk').waitFor();
  ok(page.url().endsWith('/desk'), 'the button opens the desk');
  await ctx.close();
  const d = await open('dev', '/');
  ok((await d.page.getByTestId('desk-today').count()) === 0, 'people without access never see the card');
  await d.ctx.close();
}
{
  const { page, ctx, writes } = await open('founder', '/internal');
  await page.getByTestId('edit-user-s1').click();
  await page.getByTestId('desk-access').waitFor();
  ok(!(await page.getByTestId('desk-access').locator('input').isChecked()), 'Akruti: no Lead Desk access yet');
  await page.getByTestId('desk-access').locator('input').check();
  await page.getByTestId('save-member').click();
  await page.waitForTimeout(400);
  ok(writes.some((w) => w.method === 'PATCH' && w.p === '/api/users/s1' && w.body.leadDeskAccess === true), 'a founder can switch Lead Desk access on for someone');
  await ctx.close();
}

ok(errors.length === 0, 'no page errors', errors.join(' | '));
await browser.close(); close();
console.log(`desk: ${pass} checks passed${fails.length ? `, ${fails.length} FAILED` : ''}`);
process.exit(fails.length ? 1 : 0);

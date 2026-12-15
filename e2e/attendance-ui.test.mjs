// Present / absent calendar with made-up data only (built client + faked /api).  npm run build; node e2e/attendance-ui.test.mjs [outdir]
import { chromium } from 'playwright-core';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
const out = process.argv[2] || '.';
const ROOT = path.resolve('dist/public');
const MIME = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.png': 'image/png', '.json': 'application/json', '.svg': 'image/svg+xml' };
const server = http.createServer((req, res) => {
  let p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
  if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) p = path.join(ROOT, 'index.html');
  res.setHeader('content-type', MIME[path.extname(p)] || 'application/octet-stream');
  fs.createReadStream(p).pipe(res);
});
await new Promise((r) => server.listen(0, r));
const BASE = `http://localhost:${server.address().port}`;
const today = new Date(Date.now() + 19800000).toISOString().slice(0, 10);
const yest = new Date(Date.now() + 19800000 - 86400000).toISOString().slice(0, 10);
const me = { id: 'f1', firstName: 'Fay', lastName: 'Founder', email: 'f@example.com', userType: 'founder', role: 'admin', team: null };
const mark = {};
const row = (id, name, date, stories, updated, team = 'Sales') => { const m = mark[`${id}|${date}`] ?? null; const status = m ?? (updated > 0 ? 'present' : date < today ? 'absent' : 'pending'); return { userId: id, userName: name, team, date, stories, updated, mark: m, markedByName: m ? 'Fay Founder' : null, status }; };
const base = () => [row('a', 'Asha Test', yest, 1, 1), row('b', 'Ben Test', yest, 1, 0), row('c', 'Cara Test', yest, 2, 0), row('a', 'Asha Test', today, 1, 0)];
const ov = { period: 'week', from: today, to: today, summary: { peopleWorking: 0, peopleActive: 0, planned: 0, plannedDone: 0, completed: 0, overdue: 0, waitingReview: 0, comments: 0, pendingRequests: 0, otHours: 0, awayToday: { leave: [], wfh: [] } }, teams: [], people: [], review: [], recentComments: [], late: [], missedRoutines: [], stuck: [], attention: [] };
const calls = [];
const api = (p, sp) => {
  if (p === '/api/auth/user') return me;
  if (p === '/api/users') return [me];
  if (p === '/api/overview') return ov;
  if (p === '/api/attendance') { const f = sp.get('from'), t = sp.get('to'); return { today, rows: base().filter((r) => r.date >= f && r.date <= t), canMarkIds: ['a', 'b', 'c'] }; }
  if (p.startsWith('/api/notifications')) return { items: [], unread: 0 };
  return [];
};
let pass = 0; const fails = [];
const ok = (c, n, x = '') => { if (c) pass++; else { fails.push(n); console.log('FAIL', n, x); } };
const b = await chromium.launch({ channel: 'chrome' });
for (const [name, w, h] of [['laptop', 1366, 768], ['phone', 390, 844]]) {
  for (const k of Object.keys(mark)) delete mark[k];
  const ctx = await b.newContext({ viewport: { width: w, height: h } });
  await ctx.route('**/api/**', (route) => {
    const req = route.request(); const u = new URL(req.url()); const p = u.pathname;
    if (p === '/api/events') return route.fulfill({ status: 200, headers: { 'content-type': 'text/event-stream' }, body: 'retry: 600000\n\n' });
    if (req.method() === 'PUT' && p === '/api/attendance/mark') { const d = JSON.parse(req.postData()); calls.push(d); if (d.mark) mark[`${d.userId}|${d.date}`] = d.mark; else delete mark[`${d.userId}|${d.date}`]; return route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' }); }
    if (req.method() !== 'GET') return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(api(p, u.searchParams)) });
  });
  const pg = await ctx.newPage();
  pg.on('pageerror', (e) => console.log('PAGEERROR', e.message.slice(0, 300))); pg.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE', m.text().slice(0, 400)); });
  await pg.goto(BASE + '/'); await pg.waitForTimeout(2500);
  if (await pg.getByTestId('dash-tab-team').count()) { await pg.getByTestId('dash-tab-team').click(); await pg.waitForTimeout(800); }
  await pg.screenshot({ path: `${out}/dbg-${name}.png` });
  const card = pg.getByTestId('attendance-card');
  ok(await card.isVisible(), `${name}: the calendar shows on the dashboard`);
  await card.scrollIntoViewIfNeeded();
  ok(await pg.getByTestId(`att-present-${yest}`).count() > 0 || yest.slice(0, 7) !== today.slice(0, 7), `${name}: yesterday shows present`);
  if (yest.slice(0, 7) === today.slice(0, 7)) {
    ok((await pg.getByTestId(`att-absent-${yest}`).textContent()).includes('2'), `${name}: yesterday shows 2 absent`);
    await pg.getByTestId(`att-day-${yest}`).click();
    const abs = pg.getByTestId('att-section-absent');
    ok(await abs.isVisible() && (await abs.textContent()).includes('Ben Test') && (await abs.textContent()).includes('Cara Test'), `${name}: clicking the day lists who did not update`);
    ok(!(await abs.textContent()).includes('Asha'), `${name}: someone who updated is not in the absent list`);
    ok(await pg.getByTestId('att-section-present').isVisible(), `${name}: present people listed too`);
    // mark Ben present by hand, then remove it
    await pg.getByTestId('att-present-btn-b').click(); await pg.waitForTimeout(700);
    ok(calls.at(-1)?.userId === 'b' && calls.at(-1)?.mark === 'present' && calls.at(-1)?.date === yest, `${name}: marks present by hand`);
    ok((await pg.getByTestId('att-section-present').textContent()).includes('Ben Test') && await pg.getByTestId('att-manual-b').isVisible(), `${name}: Ben moves to present with a by-hand note`);
    await pg.getByTestId('att-clear-b').click(); await pg.waitForTimeout(700);
    ok(calls.at(-1)?.mark === null, `${name}: the mark can be taken off`);
    ok((await pg.getByTestId('att-section-absent').textContent()).includes('Ben Test'), `${name}: Ben is absent again`);
    await pg.getByTestId('att-absent-btn-a').click(); await pg.waitForTimeout(700);
    ok(calls.at(-1)?.userId === 'a' && calls.at(-1)?.mark === 'absent', `${name}: can mark someone who did update as absent`);
  }
  await pg.getByTestId(`att-day-${today}`).click();
  ok(await pg.getByTestId('att-section-pending').isVisible(), `${name}: today shows "not updated yet", not absent`);
  const sc = await pg.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  ok(sc <= 1, `${name}: no sideways scrolling`, String(sc));
  const bb = await pg.getByTestId(`att-day-${today}`).boundingBox(); ok(bb && bb.height >= 40, `${name}: day cells are easy to tap`);
  await pg.screenshot({ path: `${out}/att-${name}.png`, fullPage: false });
  await ctx.close();
}
await b.close(); server.close();
console.log(`attendance ui: ${pass} passed${fails.length ? `, ${fails.length} FAILED` : ''}`);
process.exit(fails.length ? 1 : 0);

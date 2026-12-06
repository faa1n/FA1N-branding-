// End-to-end checks of the server: accounts, profiles, publishing, appreciations, follows, pages and security.
// Run with: npm test
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, before, beforeEach, describe, test } from 'node:test';
import { client, makePng, tempDataDir, workForm } from './helpers.js';

const dataDir = tempDataDir();
process.env.DATA_DIR = dataDir;
process.env.NODE_ENV = 'test';
process.env.ADMIN_EMAILS = 'admin@example.com, chief@example.com';

const { createApp } = await import('../server/app.js');
const { openDatabase } = await import('../server/db.js');
const { resetRateLimits } = await import('../server/security.js');

let server;
let base;
let db;

before(async () => {
  db = openDatabase(path.join(dataDir, 'test.db'));
  const app = createApp({ db });
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => {
  server.close();
  db.close();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

beforeEach(() => resetRateLimits());

async function signup(c, username, extra = {}) {
  const res = await c.post('/api/auth/signup', {
    json: { email: `${username}@example.com`, username, displayName: username.toUpperCase(), password: 'correct horse battery', ...extra },
  });
  assert.equal(res.status, 201, JSON.stringify(res.data));
  return res.data.user;
}

describe('accounts', () => {
  test('a visitor has no session', async () => {
    const c = client(base);
    const res = await c.get('/api/auth/me');
    assert.equal(res.status, 200);
    assert.equal(res.data.user, null);
  });

  test('writes need the same-origin header', async () => {
    const c = client(base);
    const res = await c.post('/api/auth/signup', { json: { email: 'x@example.com' }, origin: false });
    assert.equal(res.status, 403);
    const evil = await c.post('/api/auth/signup', {
      json: { email: 'x@example.com' },
      origin: false,
      headers: { origin: 'https://evil.example', 'x-requested-with': 'fa1n' },
    });
    assert.equal(evil.status, 403);
  });

  test('sign-up validates every field', async () => {
    const c = client(base);
    const res = await c.post('/api/auth/signup', { json: { email: 'nope', username: 'a', password: '123' } });
    assert.equal(res.status, 400);
    assert.ok(res.data.error.fields.email);
    assert.ok(res.data.error.fields.username);
    assert.ok(res.data.error.fields.password);
    const reserved = await c.post('/api/auth/signup', { json: { email: 'r@example.com', username: 'explore', password: 'long enough pw' } });
    assert.equal(reserved.status, 400);
  });

  test('sign up, see yourself, sign out, sign in by username and by e-mail', async () => {
    const c = client(base);
    const user = await signup(c, 'layla');
    assert.equal(user.username, 'layla');
    assert.equal(user.email, 'layla@example.com');
    assert.ok(!('password_hash' in user));
    assert.match(c.cookie, /fa1n_session=/);

    const me = await c.get('/api/auth/me');
    assert.equal(me.data.user.username, 'layla');

    const dup = await c.post('/api/auth/signup', { json: { email: 'LAYLA@example.com', username: 'other', password: 'correct horse battery' } });
    assert.equal(dup.status, 409);

    await c.post('/api/auth/signout');
    assert.equal((await c.get('/api/auth/me')).data.user, null);

    const bad = await c.post('/api/auth/signin', { json: { login: 'layla', password: 'wrong password' } });
    assert.equal(bad.status, 401);
    const byName = await c.post('/api/auth/signin', { json: { login: '@Layla', password: 'correct horse battery' } });
    assert.equal(byName.status, 200);
    await c.post('/api/auth/signout');
    const byMail = await c.post('/api/auth/signin', { json: { login: 'Layla@Example.com', password: 'correct horse battery' } });
    assert.equal(byMail.status, 200);
    assert.equal(byMail.data.user.username, 'layla');
  });

  test('sign-in attempts are rate limited', async () => {
    const c = client(base);
    await signup(c, 'limited');
    let last;
    for (let i = 0; i < 12; i += 1) last = await c.post('/api/auth/signin', { json: { login: 'limited', password: 'nope nope nope' } });
    assert.equal(last.status, 429);
  });

  test('username availability', async () => {
    const c = client(base);
    await signup(c, 'taken.name');
    assert.equal((await c.get('/api/users/check?username=taken.name')).data.available, true, 'your own name counts as available');
    const anon = client(base);
    assert.equal((await anon.get('/api/users/check?username=taken.name')).data.available, false);
    assert.equal((await anon.get('/api/users/check?username=fresh_name')).data.available, true);
    assert.equal((await anon.get('/api/users/check?username=no..dots')).data.available, false);
  });

  test('password reset by e-mail link', async () => {
    const c = client(base);
    await signup(c, 'forgetful');
    const logged = [];
    const original = console.log;
    console.log = (...args) => logged.push(args.join(' '));
    try {
      const res = await c.post('/api/auth/forgot', { json: { email: 'forgetful@example.com' } });
      assert.equal(res.status, 200);
      const unknown = await c.post('/api/auth/forgot', { json: { email: 'nobody@example.com' } });
      assert.equal(unknown.status, 200, 'unknown addresses get the same answer');
      await new Promise((r) => setTimeout(r, 50));
    } finally {
      console.log = original;
    }
    const line = logged.find((l) => l.includes('/reset-password?token='));
    assert.ok(line, 'reset link printed when SMTP is off');
    const token = line.match(/token=([\w-]+)/)[1];

    const weak = await c.post('/api/auth/reset', { json: { token, password: 'short' } });
    assert.equal(weak.status, 400);
    const ok = await c.post('/api/auth/reset', { json: { token, password: 'a brand new password' } });
    assert.equal(ok.status, 200);
    const again = await c.post('/api/auth/reset', { json: { token, password: 'another new password' } });
    assert.equal(again.status, 400, 'links work once');

    const fresh = client(base);
    assert.equal((await fresh.post('/api/auth/signin', { json: { login: 'forgetful', password: 'a brand new password' } })).status, 200);
  });
});

describe('profiles', () => {
  test('edit profile and avatar', async () => {
    const c = client(base);
    await signup(c, 'samir');
    const res = await c.patch('/api/me/profile', {
      json: { displayName: '  Samir   Haddad ', bio: 'Posters\n\n\n\nfrom Beirut', website: 'samir.design', location: 'Beirut' },
    });
    assert.equal(res.status, 200, JSON.stringify(res.data));
    assert.equal(res.data.user.displayName, 'Samir Haddad');
    assert.equal(res.data.user.bio, 'Posters\n\nfrom Beirut');
    assert.equal(res.data.user.website, 'https://samir.design/');

    const badSite = await c.patch('/api/me/profile', { json: { website: 'javascript:alert(1)' } });
    assert.equal(badSite.status, 400);

    const rename = await c.patch('/api/me/profile', { json: { username: 'samir.h' } });
    assert.equal(rename.data.user.username, 'samir.h');

    const form = new FormData();
    form.append('avatar', new Blob([makePng(256, 256)], { type: 'image/png' }), 'a.png');
    const av = await c.post('/api/me/avatar', { form });
    assert.equal(av.status, 200, JSON.stringify(av.data));
    assert.match(av.data.user.avatarUrl, /^\/media\/avatars\//);

    const img = await c.get(av.data.user.avatarUrl, { raw: true });
    assert.equal(img.status, 200);
    assert.equal(img.headers.get('content-type'), 'image/png');
    assert.equal(img.headers.get('x-content-type-options'), 'nosniff');

    const fake = new FormData();
    fake.append('avatar', new Blob(['<svg onload=alert(1)>'], { type: 'image/png' }), 'x.png');
    assert.equal((await c.post('/api/me/avatar', { form: fake })).status, 415);

    const profile = await client(base).get('/api/users/samir.h');
    assert.equal(profile.status, 200);
    assert.equal(profile.data.user.displayName, 'Samir Haddad');
    assert.ok(!('email' in profile.data.user), 'e-mail never appears on a public profile');
  });
});

describe('works', () => {
  test('publish, view, edit, pin, delete', async () => {
    const c = client(base);
    await signup(c, 'maya');

    const res = await c.post('/api/works', { form: workForm({ title: 'Blue Visor, remeasured', caption: 'First try' }) });
    assert.equal(res.status, 201, JSON.stringify(res.data));
    const work = res.data.work;
    assert.equal(work.width, 400);
    assert.equal(work.height, 500);
    assert.equal(work.author.username, 'maya');

    for (const key of ['original', 'display', 'thumb']) {
      const r = await c.get(work.images[key], { raw: true });
      assert.equal(r.status, 200, key);
      assert.match(r.headers.get('cache-control'), /immutable/);
    }

    const page = await client(base).get(`/api/works/${work.id}`);
    assert.equal(page.status, 200);
    assert.equal(page.data.work.views, 1);
    assert.equal(page.data.viewer.isOwner, false);

    const stranger = client(base);
    await signup(stranger, 'stranger');
    assert.equal((await stranger.patch(`/api/works/${work.id}`, { json: { title: 'mine now' } })).status, 403);
    assert.equal((await stranger.del(`/api/works/${work.id}`)).status, 403);

    const edited = await c.patch(`/api/works/${work.id}`, { json: { title: 'Blue Visor', visibility: 'unlisted' } });
    assert.equal(edited.data.work.title, 'Blue Visor');
    assert.equal(edited.data.work.visibility, 'unlisted');

    const pin = await c.put('/api/me/pinned', { json: { workId: work.id } });
    assert.equal(pin.data.user.pinnedWorkId, work.id);
    assert.equal((await stranger.put('/api/me/pinned', { json: { workId: work.id } })).status, 404, 'cannot feature someone else\'s work');

    const del = await c.del(`/api/works/${work.id}`);
    assert.equal(del.status, 200);
    assert.equal((await c.get(work.images.original, { raw: true })).status, 404);
    assert.equal((await c.get('/api/auth/me')).data.user.pinnedWorkId, null);
  });

  test('uploads are checked by their bytes and shape', async () => {
    const c = client(base);
    await signup(c, 'checker');

    const mismatch = new FormData();
    mismatch.append('original', new Blob([makePng(400, 500)]), 'o.png');
    mismatch.append('display', new Blob([makePng(300, 100)]), 'd.png');
    mismatch.append('thumb', new Blob([makePng(100, 125)]), 't.png');
    assert.equal((await c.post('/api/works', { form: mismatch })).status, 400);

    const notImage = new FormData();
    notImage.append('original', new Blob(['hello world, this is not a png file at all']), 'o.png');
    notImage.append('display', new Blob([makePng(200, 250)]), 'd.png');
    notImage.append('thumb', new Blob([makePng(100, 125)]), 't.png');
    assert.equal((await c.post('/api/works', { form: notImage })).status, 415);

    const missing = new FormData();
    missing.append('original', new Blob([makePng(400, 500)]), 'o.png');
    assert.equal((await c.post('/api/works', { form: missing })).status, 400);

    assert.equal((await client(base).post('/api/works', { form: workForm() })).status, 401, 'guests cannot publish');
  });

  test('appreciations, follows, explore and the following feed', async () => {
    const artist = client(base);
    const fan = client(base);
    await signup(artist, 'artist');
    await signup(fan, 'fan');

    const a = (await artist.post('/api/works', { form: workForm({ title: 'One' }) })).data.work;
    const b = (await artist.post('/api/works', { form: workForm({ title: 'Two', w: 600, h: 400 }) })).data.work;
    const hidden = (await artist.post('/api/works', { form: workForm({ title: 'Hidden', visibility: 'unlisted' }) })).data.work;

    assert.equal((await artist.post(`/api/works/${a.id}/like`)).status, 400, 'no self-appreciation');
    const liked = await fan.post(`/api/works/${a.id}/like`);
    assert.deepEqual(liked.data, { liked: true, likes: 1 });
    assert.equal((await fan.post(`/api/works/${a.id}/like`)).data.likes, 1, 'liking twice counts once');

    const top = await fan.get('/api/explore?sort=top');
    assert.equal(top.data.works[0].id, a.id);
    assert.equal(top.data.works[0].liked, true);

    const latest = await client(base).get('/api/explore');
    const ids = latest.data.works.map((w) => w.id);
    assert.ok(ids.includes(b.id));
    assert.ok(!ids.includes(hidden.id), 'unlisted works stay out of Explore');

    assert.equal((await client(base).get(`/api/works/${hidden.id}`)).status, 200, 'unlisted works open by link');

    const ownList = await artist.get('/api/users/artist/works');
    assert.ok(ownList.data.works.some((w) => w.id === hidden.id), 'the author sees unlisted work on their profile');
    const publicList = await client(base).get('/api/users/artist/works');
    assert.ok(!publicList.data.works.some((w) => w.id === hidden.id));

    assert.equal((await client(base).get('/api/explore?sort=following')).status, 401);
    const follow = await fan.post('/api/users/artist/follow');
    assert.equal(follow.data.following, true);
    assert.equal(follow.data.stats.followers, 1);
    const feed = await fan.get('/api/explore?sort=following');
    assert.deepEqual(new Set(feed.data.works.map((w) => w.id)), new Set([a.id, b.id]));
    assert.equal((await artist.post('/api/users/artist/follow')).status, 400, 'no self-follow');

    const profile = await fan.get('/api/users/artist');
    assert.equal(profile.data.stats.works, 2);
    assert.equal(profile.data.stats.appreciations, 1);
    assert.equal(profile.data.viewer.following, true);

    const unliked = await fan.del(`/api/works/${a.id}/like`);
    assert.deepEqual(unliked.data, { liked: false, likes: 0 });
    assert.equal((await fan.del('/api/users/artist/follow')).data.stats.followers, 0);
  });

  test('pagination walks every work exactly once', async () => {
    const c = client(base);
    await signup(c, 'prolific');
    for (let i = 0; i < 7; i += 1) await c.post('/api/works', { form: workForm({ title: `P${i}`, w: 120, h: 160 }) });
    const seen = [];
    let cursor = '';
    do {
      const res = await c.get(`/api/users/prolific/works?limit=3${cursor ? `&cursor=${cursor}` : ''}`);
      seen.push(...res.data.works.map((w) => w.title));
      cursor = res.data.nextCursor;
    } while (cursor);
    assert.deepEqual(seen, ['P6', 'P5', 'P4', 'P3', 'P2', 'P1', 'P0']);
  });

  test('reports reach admins, and admins can remove work', async () => {
    const author = client(base);
    const admin = client(base);
    await signup(author, 'edgy');
    await signup(admin, 'boss', { email: 'admin@example.com' });
    const w = (await author.post('/api/works', { form: workForm() })).data.work;

    assert.equal((await admin.post(`/api/works/${w.id}/report`, { json: { reason: 'Not theirs' } })).status, 201);
    assert.equal((await author.get('/api/admin/reports')).status, 403);
    const reports = await admin.get('/api/admin/reports');
    const item = reports.data.items.find((i) => i.work.id === w.id);
    assert.ok(item, 'the reported work is in the queue');
    assert.equal(item.reports[0].reason, 'Not theirs');
    assert.equal(item.reports[0].reporter, 'boss');
    assert.equal(item.work.author.username, 'edgy');
    assert.ok((await admin.get('/api/auth/me')).data.user.openReports >= 1, 'admins see how many works wait');
    assert.equal((await author.get('/api/auth/me')).data.user.openReports, undefined, 'others do not');
    assert.equal((await admin.del(`/api/works/${w.id}`)).status, 200);
    assert.ok(!(await admin.get('/api/admin/reports')).data.items.some((i) => i.work.id === w.id), 'removing the work closes its reports');
  });

  test('admins keep a reported work or suspend its author; the moderation page is theirs alone', async () => {
    const author = client(base);
    const admin = client(base);
    const reader = client(base);
    await signup(author, 'loud');
    await signup(admin, 'chief', { email: 'chief@example.com' });
    await signup(reader, 'reader');
    const w = (await author.post('/api/works', { form: workForm() })).data.work;
    assert.equal((await reader.post(`/api/works/${w.id}/report`, { json: { reason: 'Looks copied' } })).status, 201);

    assert.equal((await admin.get('/admin', { raw: true, origin: false })).status, 200);
    assert.equal((await reader.get('/admin', { raw: true, origin: false })).status, 404);
    assert.equal((await client(base).get('/admin', { raw: true, origin: false })).headers.get('location'), '/signin?next=/admin');

    // Suspending hides the author and their work; restoring brings both back.
    assert.equal((await admin.post('/api/admin/users/loud/status', { json: { status: 'suspended' } })).data.status, 'suspended');
    assert.equal((await reader.get(`/api/works/${w.id}`)).status, 404);
    assert.equal((await author.get('/api/auth/me')).data.user, null, 'the author is signed out');
    const queued = (await admin.get('/api/admin/reports')).data.items.find((i) => i.work.id === w.id);
    assert.equal(queued.authorStatus, 'suspended');
    assert.equal((await admin.post('/api/admin/users/loud/status', { json: { status: 'active' } })).data.status, 'active');
    assert.equal((await reader.get(`/api/works/${w.id}`)).status, 200);

    // Keeping the work closes its reports and leaves it up.
    assert.equal((await admin.post(`/api/admin/works/${w.id}/resolve`)).status, 200);
    assert.ok(!(await admin.get('/api/admin/reports')).data.items.some((i) => i.work.id === w.id));
    assert.equal((await reader.get(`/api/works/${w.id}`)).status, 200);
  });
});

describe('account removal', () => {
  test('changing password signs out other devices; deleting the account removes everything', async () => {
    const phone = client(base);
    const laptop = client(base);
    await signup(phone, 'leaver');
    await laptop.post('/api/auth/signin', { json: { login: 'leaver', password: 'correct horse battery' } });
    const w = (await phone.post('/api/works', { form: workForm() })).data.work;

    const change = await phone.post('/api/me/password', { json: { currentPassword: 'correct horse battery', newPassword: 'even better password' } });
    assert.equal(change.status, 200);
    assert.equal((await laptop.get('/api/auth/me')).data.user, null, 'the other device is signed out');
    assert.equal((await phone.get('/api/auth/me')).data.user.username, 'leaver', 'this device stays in');

    assert.equal((await phone.del('/api/me', { json: { password: 'wrong' } })).status, 401);
    assert.equal((await phone.del('/api/me', { json: { password: 'even better password' } })).status, 200);
    assert.equal((await phone.get('/api/auth/me')).data.user, null);
    assert.equal((await client(base).get('/api/users/leaver')).status, 404);
    assert.equal((await client(base).get(`/api/works/${w.id}`)).status, 404);
    assert.equal((await client(base).get(w.images.original, { raw: true })).status, 404);
  });
});

describe('pages', () => {
  test('pages render with link previews and boot data', async () => {
    const c = client(base);
    await signup(c, 'pagey');
    const w = (await c.post('/api/works', { form: workForm({ title: 'Garage <Rider>' }) })).data.work;

    const home = await c.get('/', { raw: true, origin: false });
    assert.equal(home.status, 200);
    const homeHtml = await home.text();
    assert.match(homeHtml, /og:title/);
    assert.match(homeHtml, /window\.__FA1N__=/);
    assert.match(homeHtml, /"username":"pagey"/);

    const profile = await client(base).get('/@pagey', { raw: true, origin: false });
    assert.equal(profile.status, 200);
    const profileHtml = await profile.text();
    assert.match(profileHtml, /<title>PAGEY \(@pagey\)/);
    assert.match(profileHtml, /og:image" content="http[^"]+\/media\/works\//);

    const work = await client(base).get(`/p/${w.id}`, { raw: true, origin: false });
    const workHtml = await work.text();
    assert.equal(work.status, 200);
    assert.match(workHtml, /Garage &lt;Rider&gt; by PAGEY/);
    assert.doesNotMatch(workHtml, /Garage <Rider>/, 'titles are escaped everywhere, including the boot data');

    const dl = await client(base).get(`/p/${w.id}/download`, { raw: true, origin: false });
    assert.equal(dl.status, 200);
    assert.match(dl.headers.get('content-disposition'), /attachment; filename="?garage-rider-fa1n\.png"?/);

    assert.equal((await client(base).get('/@nobody-here', { raw: true, origin: false })).status, 404);
    assert.equal((await client(base).get('/p/doesnotexist', { raw: true, origin: false })).status, 404);
    assert.equal((await client(base).get('/explore.html', { raw: true, origin: false })).status, 404);
    const settings = await client(base).get('/settings', { raw: true, origin: false });
    assert.equal(settings.status, 302);
    assert.equal(settings.headers.get('location'), '/signin?next=/settings');
    assert.equal((await c.get('/signin', { raw: true, origin: false })).status, 302, 'signed-in visitors skip the sign-in page');

    const sitemap = await (await client(base).get('/sitemap.xml', { raw: true, origin: false })).text();
    assert.match(sitemap, /\/@pagey/);
    assert.match(sitemap, new RegExp(`/p/${w.id}`));

    const headers = (await client(base).get('/', { raw: true, origin: false })).headers;
    assert.match(headers.get('content-security-policy'), /frame-ancestors 'none'/);
  });
});

// Every SQL query of the app lives here, so routes stay readable and the data rules stay in one place.
import { transaction } from './db.js';
import { mediaUrl } from './images.js';
import { decodeCursor, encodeCursor, newId, now } from './util.js';

export function createRepo(db) {
  const q = (sql) => db.prepare(sql);

  const S = {
    userById: q('SELECT * FROM users WHERE id = ?'),
    userByEmail: q('SELECT * FROM users WHERE email = ?'),
    userByUsername: q('SELECT * FROM users WHERE username = ?'),
    insertUser: q(`INSERT INTO users (id, email, username, display_name, password_hash, role, created_at, updated_at)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?)`),
    updateProfile: q(`UPDATE users SET display_name = ?, username = ?, bio = ?, website = ?, location = ?, updated_at = ?
                      WHERE id = ?`),
    setAvatar: q('UPDATE users SET avatar_key = ?, updated_at = ? WHERE id = ?'),
    setEmail: q('UPDATE users SET email = ?, updated_at = ? WHERE id = ?'),
    setPassword: q('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?'),
    setPinned: q('UPDATE users SET pinned_work_id = ?, updated_at = ? WHERE id = ?'),
    setRole: q('UPDATE users SET role = ?, updated_at = ? WHERE id = ?'),
    setStatus: q('UPDATE users SET status = ?, updated_at = ? WHERE id = ?'),
    deleteUser: q('DELETE FROM users WHERE id = ?'),

    insertSession: q(`INSERT INTO sessions (id, user_id, created_at, expires_at, last_seen_at, user_agent)
                      VALUES (?, ?, ?, ?, ?, ?)`),
    sessionWithUser: q(`SELECT s.id AS session_id, s.expires_at, s.last_seen_at, u.*
                        FROM sessions s JOIN users u ON u.id = s.user_id
                        WHERE s.id = ? AND s.expires_at > ?`),
    touchSession: q('UPDATE sessions SET last_seen_at = ?, expires_at = ? WHERE id = ?'),
    deleteSession: q('DELETE FROM sessions WHERE id = ?'),
    deleteUserSessions: q('DELETE FROM sessions WHERE user_id = ?'),
    deleteOtherSessions: q('DELETE FROM sessions WHERE user_id = ? AND id != ?'),
    purgeSessions: q('DELETE FROM sessions WHERE expires_at <= ?'),

    insertReset: q('INSERT INTO password_resets (id, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)'),
    resetById: q('SELECT * FROM password_resets WHERE id = ? AND used_at IS NULL AND expires_at > ?'),
    useReset: q('UPDATE password_resets SET used_at = ? WHERE id = ?'),
    dropResets: q('DELETE FROM password_resets WHERE user_id = ?'),
    recentResets: q('SELECT COUNT(*) AS n FROM password_resets WHERE user_id = ? AND created_at > ?'),

    workById: q('SELECT * FROM works WHERE id = ?'),
    insertWork: q(`INSERT INTO works (id, user_id, title, caption, visibility, width, height, tone, original_key, display_key,
                     thumb_key, original_bytes, created_at, updated_at)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`),
    updateWork: q('UPDATE works SET title = ?, caption = ?, visibility = ?, updated_at = ? WHERE id = ?'),
    deleteWork: q('DELETE FROM works WHERE id = ?'),
    worksToday: q('SELECT COUNT(*) AS n FROM works WHERE user_id = ? AND created_at > ?'),
    userWorkKeys: q('SELECT original_key, display_key, thumb_key FROM works WHERE user_id = ?'),
    addView: q('UPDATE works SET views_count = views_count + 1 WHERE id = ?'),
    clearPinnedFor: q('UPDATE users SET pinned_work_id = NULL WHERE pinned_work_id = ?'),

    hasLike: q('SELECT 1 FROM likes WHERE user_id = ? AND work_id = ?'),
    insertLike: q('INSERT OR IGNORE INTO likes (user_id, work_id, created_at) VALUES (?, ?, ?)'),
    deleteLike: q('DELETE FROM likes WHERE user_id = ? AND work_id = ?'),
    recountLikes: q('UPDATE works SET likes_count = (SELECT COUNT(*) FROM likes WHERE work_id = ?) WHERE id = ?'),

    hasFollow: q('SELECT 1 FROM follows WHERE follower_id = ? AND followee_id = ?'),
    insertFollow: q('INSERT OR IGNORE INTO follows (follower_id, followee_id, created_at) VALUES (?, ?, ?)'),
    deleteFollow: q('DELETE FROM follows WHERE follower_id = ? AND followee_id = ?'),

    stats: q(`SELECT
        (SELECT COUNT(*) FROM works WHERE user_id = ?1 AND (visibility = 'public' OR ?2)) AS works,
        (SELECT COALESCE(SUM(likes_count), 0) FROM works WHERE user_id = ?1 AND visibility = 'public') AS appreciations,
        (SELECT COUNT(*) FROM follows WHERE followee_id = ?1) AS followers,
        (SELECT COUNT(*) FROM follows WHERE follower_id = ?1) AS following`),

    insertReport: q('INSERT INTO reports (id, work_id, reporter_id, reason, created_at) VALUES (?, ?, ?, ?, ?)'),
    openReportCount: q('SELECT COUNT(DISTINCT work_id) AS n FROM reports WHERE resolved_at IS NULL'),
    resolveReports: q('UPDATE reports SET resolved_at = ? WHERE work_id = ? AND resolved_at IS NULL'),

    sitemapUsers: q(`SELECT username, updated_at FROM users u WHERE status = 'active'
                     AND EXISTS (SELECT 1 FROM works w WHERE w.user_id = u.id AND w.visibility = 'public')
                     ORDER BY updated_at DESC LIMIT 5000`),
    sitemapWorks: q(`SELECT w.id, w.updated_at FROM works w JOIN users u ON u.id = w.user_id
                     WHERE w.visibility = 'public' AND u.status = 'active' ORDER BY w.created_at DESC LIMIT 20000`),
  };

  // ───────────── Shapes sent to the browser ─────────────

  const isoDate = (ms) => new Date(ms).toISOString();

  function publicUser(u) {
    if (!u) return null;
    return {
      id: u.id,
      username: u.username,
      displayName: u.display_name,
      bio: u.bio,
      website: u.website,
      location: u.location,
      avatarUrl: mediaUrl(u.avatar_key),
      role: u.role === 'admin' ? 'admin' : undefined,
      createdAt: isoDate(u.created_at),
    };
  }

  function privateUser(u) {
    if (!u) return null;
    return { ...publicUser(u), email: u.email, role: u.role, pinnedWorkId: u.pinned_work_id || null };
  }

  function authorOf(row) {
    return {
      id: row.user_id,
      username: row.a_username,
      displayName: row.a_display_name,
      avatarUrl: mediaUrl(row.a_avatar_key),
    };
  }

  function workDto(w, author) {
    return {
      id: w.id,
      url: `/p/${w.id}`,
      title: w.title,
      caption: w.caption,
      visibility: w.visibility,
      width: w.width,
      height: w.height,
      tone: w.tone,
      likes: w.likes_count,
      views: w.views_count,
      bytes: w.original_bytes,
      createdAt: isoDate(w.created_at),
      updatedAt: isoDate(w.updated_at),
      images: {
        original: mediaUrl(w.original_key),
        display: mediaUrl(w.display_key),
        thumb: mediaUrl(w.thumb_key),
      },
      author: author || (w.a_username ? authorOf(w) : undefined),
    };
  }

  // ───────────── Lists with keyset pagination ─────────────

  const WORK_COLUMNS = `w.*, u.username AS a_username, u.display_name AS a_display_name, u.avatar_key AS a_avatar_key`;

  function listWorks({ sort = 'latest', userId = null, viewerId = null, includeUnlisted = false, followingOf = null, cursor, limit = 24, excludeId = null }) {
    const where = [`u.status = 'active'`];
    const params = [];
    if (userId) {
      where.push('w.user_id = ?');
      params.push(userId);
    }
    if (!includeUnlisted) where.push(`w.visibility = 'public'`);
    if (followingOf) {
      where.push('w.user_id IN (SELECT followee_id FROM follows WHERE follower_id = ?)');
      params.push(followingOf);
    }
    if (excludeId) {
      where.push('w.id != ?');
      params.push(excludeId);
    }

    let order;
    if (sort === 'top') {
      const c = decodeCursor(cursor, 3);
      if (c) {
        where.push('(w.likes_count < ? OR (w.likes_count = ? AND (w.created_at < ? OR (w.created_at = ? AND w.id < ?))))');
        params.push(c[0], c[0], c[1], c[1], c[2]);
      }
      order = 'w.likes_count DESC, w.created_at DESC, w.id DESC';
    } else {
      const c = decodeCursor(cursor, 2);
      if (c) {
        where.push('(w.created_at < ? OR (w.created_at = ? AND w.id < ?))');
        params.push(c[0], c[0], c[1]);
      }
      order = 'w.created_at DESC, w.id DESC';
    }

    const size = Math.min(Math.max(Number(limit) || 24, 1), 60);
    const rows = db
      .prepare(`SELECT ${WORK_COLUMNS} FROM works w JOIN users u ON u.id = w.user_id
                WHERE ${where.join(' AND ')} ORDER BY ${order} LIMIT ?`)
      .all(...params, size + 1);

    const page = rows.slice(0, size);
    const last = page[page.length - 1];
    let nextCursor = null;
    if (rows.length > size && last) {
      nextCursor = sort === 'top' ? encodeCursor([last.likes_count, last.created_at, last.id]) : encodeCursor([last.created_at, last.id]);
    }

    let liked = new Set();
    if (viewerId && page.length) {
      const ids = page.map((w) => w.id);
      const found = db
        .prepare(`SELECT work_id FROM likes WHERE user_id = ? AND work_id IN (${ids.map(() => '?').join(',')})`)
        .all(viewerId, ...ids);
      liked = new Set(found.map((r) => r.work_id));
    }

    return {
      works: page.map((w) => ({ ...workDto(w), liked: liked.has(w.id) })),
      nextCursor,
    };
  }

  // ───────────── Public API of the repo ─────────────

  return {
    publicUser,
    privateUser,
    workDto,
    listWorks,

    userById: (id) => S.userById.get(id),
    userByEmail: (email) => S.userByEmail.get(email),
    userByUsername: (username) => S.userByUsername.get(username),

    createUser({ email, username, displayName, passwordHash, role = 'user' }) {
      const id = newId(12);
      const t = now();
      S.insertUser.run(id, email, username, displayName, passwordHash, role, t, t);
      return S.userById.get(id);
    },

    updateProfile(id, { displayName, username, bio, website, location }) {
      S.updateProfile.run(displayName, username, bio, website, location, now(), id);
      return S.userById.get(id);
    },
    setAvatar(id, key) {
      S.setAvatar.run(key, now(), id);
      return S.userById.get(id);
    },
    setEmail(id, email) {
      S.setEmail.run(email, now(), id);
      return S.userById.get(id);
    },
    setPassword: (id, hash) => S.setPassword.run(hash, now(), id),
    setPinned(id, workId) {
      S.setPinned.run(workId, now(), id);
      return S.userById.get(id);
    },
    setRole: (id, role) => S.setRole.run(role, now(), id),
    setStatus: (id, status) => S.setStatus.run(status, now(), id),

    deleteUser(id) {
      const keys = S.userWorkKeys.all(id);
      const user = S.userById.get(id);
      S.deleteUser.run(id);
      return { workKeys: keys, avatarKey: user?.avatar_key || null };
    },

    stats(userId, includeUnlisted) {
      const r = S.stats.get(userId, includeUnlisted ? 1 : 0);
      return { works: r.works, appreciations: r.appreciations, followers: r.followers, following: r.following };
    },

    // Sessions
    insertSession: (id, userId, expiresAt, userAgent) => S.insertSession.run(id, userId, now(), expiresAt, now(), userAgent.slice(0, 300)),
    sessionWithUser: (id) => S.sessionWithUser.get(id, now()),
    touchSession: (id, expiresAt) => S.touchSession.run(now(), expiresAt, id),
    deleteSession: (id) => S.deleteSession.run(id),
    deleteUserSessions: (userId) => S.deleteUserSessions.run(userId),
    deleteOtherSessions: (userId, keepId) => S.deleteOtherSessions.run(userId, keepId),
    purgeSessions: () => S.purgeSessions.run(now()),

    // Password resets
    insertReset: (id, userId, expiresAt) => S.insertReset.run(id, userId, now(), expiresAt),
    validReset: (id) => S.resetById.get(id, now()),
    recentResets: (userId, sinceMs) => S.recentResets.get(userId, now() - sinceMs).n,
    consumeReset(id, userId) {
      return transaction(db, () => {
        S.useReset.run(now(), id);
        S.dropResets.run(userId);
      });
    },

    // Works
    workById: (id) => S.workById.get(id),
    workWithAuthor: (id) =>
      db
        .prepare(`SELECT ${WORK_COLUMNS}, u.status AS a_status, u.pinned_work_id AS a_pinned
                  FROM works w JOIN users u ON u.id = w.user_id WHERE w.id = ?`)
        .get(id),
    worksToday: (userId) => S.worksToday.get(userId, now() - 24 * 3600 * 1000).n,
    createWork(w) {
      const t = now();
      S.insertWork.run(w.id, w.userId, w.title, w.caption, w.visibility, w.width, w.height, w.tone, w.originalKey, w.displayKey, w.thumbKey, w.originalBytes, t, t);
      return S.workById.get(w.id);
    },
    updateWork(id, { title, caption, visibility }) {
      S.updateWork.run(title, caption, visibility, now(), id);
      return S.workById.get(id);
    },
    deleteWork(id) {
      transaction(db, () => {
        S.clearPinnedFor.run(id);
        S.deleteWork.run(id);
      });
    },
    addView: (id) => S.addView.run(id),

    // Appreciations
    hasLike: (userId, workId) => Boolean(S.hasLike.get(userId, workId)),
    setLike(userId, workId, on) {
      return transaction(db, () => {
        if (on) S.insertLike.run(userId, workId, now());
        else S.deleteLike.run(userId, workId);
        S.recountLikes.run(workId, workId);
        return S.workById.get(workId).likes_count;
      });
    },

    // Follows
    isFollowing: (followerId, followeeId) => Boolean(S.hasFollow.get(followerId, followeeId)),
    setFollow(followerId, followeeId, on) {
      if (on) S.insertFollow.run(followerId, followeeId, now());
      else S.deleteFollow.run(followerId, followeeId);
    },

    // Reports (moderation)
    insertReport: (workId, reporterId, reason) => S.insertReport.run(newId(12), workId, reporterId, reason, now()),
    openReportCount: () => S.openReportCount.get().n,
    // Open reports grouped by work (the most recently reported first), with what a moderator needs to decide.
    reportQueue() {
      const rows = db
        .prepare(`SELECT ${WORK_COLUMNS}, u.status AS a_status,
                         r.id AS r_id, r.reason AS r_reason, r.created_at AS r_created_at, ru.username AS r_reporter
                  FROM reports r
                  JOIN works w ON w.id = r.work_id
                  JOIN users u ON u.id = w.user_id
                  LEFT JOIN users ru ON ru.id = r.reporter_id
                  WHERE r.resolved_at IS NULL
                  ORDER BY r.created_at DESC LIMIT 500`)
        .all();
      const queue = new Map();
      for (const row of rows) {
        if (!queue.has(row.id)) queue.set(row.id, { work: workDto(row), authorStatus: row.a_status, reports: [] });
        queue.get(row.id).reports.push({
          id: row.r_id,
          reason: row.r_reason,
          reporter: row.r_reporter || null,
          createdAt: isoDate(row.r_created_at),
        });
      }
      return [...queue.values()];
    },
    resolveReports: (workId) => S.resolveReports.run(now(), workId),

    sitemap: () => ({ users: S.sitemapUsers.all(), works: S.sitemapWorks.all() }),
  };
}

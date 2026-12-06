// The data a profile or a work page needs. Shared by the JSON API and by the HTML pages,
// which embed it so the page paints without a second round trip.
import { isAdmin, isConfirmed } from './auth.js';
import { hit } from './security.js';
import { fail } from './util.js';

export function authorOf(repo, user) {
  return { id: user.id, username: user.username, displayName: user.display_name, avatarUrl: repo.publicUser(user).avatarUrl };
}

export function findActiveUser(repo, name) {
  const user = repo.userByUsername(String(name || '').replace(/^@/, '').toLowerCase());
  if (!user || user.status !== 'active') fail(404, 'not_found', 'No one goes by that name here.');
  return user;
}

export function findVisibleWork(repo, id) {
  const row = repo.workWithAuthor(String(id || ''));
  if (!row || row.a_status !== 'active') fail(404, 'not_found', 'This work is not here anymore.');
  return row;
}

export function profilePayload(repo, user, viewer) {
  const isSelf = Boolean(viewer && viewer.id === user.id);
  let pinned = null;
  if (user.pinned_work_id) {
    const w = repo.workById(user.pinned_work_id);
    if (w && (w.visibility === 'public' || isSelf)) {
      pinned = repo.workDto(w, authorOf(repo, user));
      pinned.liked = Boolean(viewer && repo.hasLike(viewer.id, pinned.id));
    }
  }
  return {
    user: repo.publicUser(user),
    stats: repo.stats(user.id, isSelf),
    pinned,
    // Collections with nothing a visitor can see stay hidden from them.
    collections: repo.collectionsOf(user.id, isSelf).filter((c) => isSelf || c.count > 0),
    viewer: {
      signedIn: Boolean(viewer),
      isSelf,
      following: Boolean(viewer && !isSelf && repo.isFollowing(viewer.id, user.id)),
    },
  };
}

export function workPayload(repo, row, viewer, ip) {
  const isOwner = Boolean(viewer && viewer.id === row.user_id);
  // One view per visitor per work every six hours; the author's own visits do not count.
  if (!isOwner && hit(`view:${row.id}:${viewer?.id || ip}`, 1, 6 * 3600 * 1000).ok) {
    repo.addView(row.id);
    row.views_count += 1;
  }
  return {
    work: {
      ...repo.workDto(row),
      liked: Boolean(viewer && repo.hasLike(viewer.id, row.id)),
      collection: row.collection_id && row.c_title ? { id: row.collection_id, title: row.c_title } : null,
    },
    viewer: {
      signedIn: Boolean(viewer),
      isOwner,
      isAdmin: isAdmin(viewer),
      following: Boolean(viewer && !isOwner && repo.isFollowing(viewer.id, row.user_id)),
      pinned: row.a_pinned === row.id,
    },
    more: repo.listWorks({ sort: 'profile', userId: row.user_id, excludeId: row.id, limit: 8, viewerId: viewer?.id }).works,
  };
}

export function mePayload(repo, user) {
  if (!user) return null;
  const admin = isAdmin(user);
  // Admins also get the number of reported works waiting for them (shown in the account menu).
  return {
    ...repo.privateUser(user),
    emailConfirmed: isConfirmed(user),
    unreadNotifications: repo.unreadCount(user.id),
    isAdmin: admin,
    ...(admin ? { openReports: repo.openReportCount() } : {}),
  };
}

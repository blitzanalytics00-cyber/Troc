import { createRequire } from 'node:module';
import { buildExchangeReconciliation } from '../domain/exchange-reconciliation.js';
import { evaluateTransition } from '../domain/exchange-policy.js';
import { findSwapMatches } from '../domain/swap-matching.js';
import { discoverSemanticSwapMatches } from '../services/semantic-matching-provider.js';
import { createPersistentSwapEmbeddingStore } from '../services/persistent-swap-embedding-store.js';
import { rankWithMemberFeedback } from '../domain/swap-feedback-ranking.js';
import { diversifySwapSuggestions } from '../domain/swap-diversity.js';

const require = createRequire(import.meta.url);
const APP_VERSION = require('../../package.json').version;

export function createHandler({ repository, authService, photoStorage = null, semanticEmbedder = null }) {
  if (!repository || !authService) throw new Error('HTTP_DEPENDENCIES_REQUIRED');
  return async function handler(req, res) {
    const url = new URL(req.url, 'http://localhost');
    const send = (status, body) => { res.writeHead(status, securityHeaders({ 'content-type': 'application/json; charset=utf-8' })); res.end(JSON.stringify(body)); };
    if (req.method === 'GET' && url.pathname === '/health') return send(200, { status: 'ok', service: 'troc-core', version: APP_VERSION });
    if (req.method === 'GET' && url.pathname === '/health/live') return send(200, { status: 'alive', service: 'troc-core', version: APP_VERSION });
    if (req.method === 'GET' && url.pathname === '/health/ready') {
      try {
        if (typeof repository.healthCheck === 'function') await repository.healthCheck();
        return send(200, { status: 'ready', service: 'troc-core', version: APP_VERSION, persistence: repository.persistenceMode ?? 'memory' });
      } catch { return send(503, { status: 'not_ready', service: 'troc-core', version: APP_VERSION }); }
    }
    // Cookie-authenticated state changes must originate from this site. Bearer clients are not browser-cookie CSRF targets.
    if (isUnsafeMethod(req.method) && !readBearer(req) && readCookie(req.headers?.cookie, 'troc_session') && !hasSameOrigin(req)) {
      return send(403, { error: 'CSRF_ORIGIN_REJECTED' });
    }
    if (req.method === 'POST' && url.pathname === '/api/v1/auth/register') {
      let body; try { body = await readJson(req); } catch (error) { return send(error.code === 'BODY_TOO_LARGE' ? 413 : 400, { error: error.code === 'BODY_TOO_LARGE' ? 'BODY_TOO_LARGE' : 'INVALID_JSON' }); }
      const result = await authService.register(body ?? {});
      if (!result.ok) return send(result.code === 'ACCOUNT_EXISTS' ? 409 : 400, { error: result.code });
      return send(201, { user: result.user });
    }
    // Native clients use a dedicated token endpoint; browser clients keep the HttpOnly-cookie flow.
    if (req.method === 'POST' && url.pathname === '/api/v1/auth/token') {
      let body; try { body = await readJson(req); } catch (error) { return send(error.code === 'BODY_TOO_LARGE' ? 413 : 400, { error: error.code === 'BODY_TOO_LARGE' ? 'BODY_TOO_LARGE' : 'INVALID_JSON' }); }
      const result = await authService.login({ ...(body ?? {}), throttleKey: req.socket?.remoteAddress ?? 'unknown' });
      if (!result.ok && result.code === 'RATE_LIMITED') {
        res.writeHead(429, securityHeaders({ 'content-type': 'application/json; charset=utf-8', 'retry-after': String(result.retryAfterSeconds) }));
        return res.end(JSON.stringify({ error: 'TOO_MANY_LOGIN_ATTEMPTS', retryAfterSeconds: result.retryAfterSeconds }));
      }
      if (!result.ok) return send(401, { error: 'INVALID_CREDENTIALS' });
      return send(200, { token: result.token, expiresAt: result.expiresAt, user: result.user });
    }
    if (req.method === 'POST' && url.pathname === '/api/v1/auth/login') {
      let body; try { body = await readJson(req); } catch (error) { return send(error.code === 'BODY_TOO_LARGE' ? 413 : 400, { error: error.code === 'BODY_TOO_LARGE' ? 'BODY_TOO_LARGE' : 'INVALID_JSON' }); }
      const result = await authService.login({ ...(body ?? {}), throttleKey: req.socket?.remoteAddress ?? 'unknown' });
      if (!result.ok && result.code === 'RATE_LIMITED') {
        res.writeHead(429, securityHeaders({ 'content-type': 'application/json; charset=utf-8', 'retry-after': String(result.retryAfterSeconds) }));
        return res.end(JSON.stringify({ error: 'TOO_MANY_LOGIN_ATTEMPTS', retryAfterSeconds: result.retryAfterSeconds }));
      }
      if (!result.ok) return send(401, { error: 'INVALID_CREDENTIALS' });
      res.writeHead(200, securityHeaders({ 'content-type': 'application/json; charset=utf-8', 'set-cookie': `troc_session=${result.token}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=604800` }));
      return res.end(JSON.stringify({ user: result.user, expiresAt: result.expiresAt }));
    }
    if (req.method === 'POST' && url.pathname === '/api/v1/auth/change-password') {
      const token = readBearer(req) ?? readCookie(req.headers?.cookie, 'troc_session');
      const actor = await authService.authenticate(token);
      if (!actor) return send(401, { error:'AUTHENTICATION_REQUIRED' });
      let body; try { body = await readJson(req); } catch (error) { return send(error.code === 'BODY_TOO_LARGE' ? 413 : 400, { error:error.code === 'BODY_TOO_LARGE' ? 'BODY_TOO_LARGE' : 'INVALID_JSON' }); }
      const result = await authService.changePassword({ userId:actor.id, currentPassword:body?.currentPassword, newPassword:body?.newPassword, throttleKey:req.socket?.remoteAddress ?? 'unknown' });
      if (!result.ok && result.code === 'RATE_LIMITED') {
        res.writeHead(429, securityHeaders({ 'content-type':'application/json; charset=utf-8', 'retry-after':String(result.retryAfterSeconds) }));
        return res.end(JSON.stringify({ error:'TOO_MANY_PASSWORD_CHANGE_ATTEMPTS', retryAfterSeconds:result.retryAfterSeconds }));
      }
      if (!result.ok) return send(result.code === 'INVALID_CREDENTIALS' ? 401 : 400, { error:result.code });
      res.writeHead(204, securityHeaders({ 'set-cookie':'troc_session=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0' }));
      return res.end();
    }
    if (req.method === 'GET' && url.pathname === '/api/v1/auth/sessions') {
      const token = readBearer(req) ?? readCookie(req.headers?.cookie, 'troc_session');
      const actor = await authService.authenticate(token);
      if (!actor) return send(401, { error: 'AUTHENTICATION_REQUIRED' });
      const sessions = await authService.listSessions(actor.id);
      if (!sessions) return send(503, { error: 'SESSION_LIST_UNAVAILABLE' });
      return send(200, { sessions });
    }
    const sessionRevokeMatch = url.pathname.match(/^\/api\/v1\/auth\/sessions\/([0-9a-fA-F-]{36})$/);
    if (req.method === 'DELETE' && sessionRevokeMatch) {
      const token = readBearer(req) ?? readCookie(req.headers?.cookie, 'troc_session');
      const actor = await authService.authenticate(token);
      if (!actor) return send(401, { error: 'AUTHENTICATION_REQUIRED' });
      const revoked = await authService.revokeDeviceSession(actor.id, sessionRevokeMatch[1]);
      return revoked ? send(204, {}) : send(404, { error: 'SESSION_NOT_FOUND' });
    }
    if (req.method === 'POST' && url.pathname === '/api/v1/auth/logout-all') {
      const token = readBearer(req) ?? readCookie(req.headers?.cookie, 'troc_session');
      const actor = await authService.authenticate(token);
      if (!actor) return send(401, { error: 'AUTHENTICATION_REQUIRED' });
      const revoked = await authService.logoutAll(actor.id);
      if (!revoked) return send(503, { error: 'SESSION_REVOCATION_UNAVAILABLE' });
      res.writeHead(204, securityHeaders({ 'set-cookie': 'troc_session=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0' }));
      return res.end();
    }
    if (req.method === 'POST' && url.pathname === '/api/v1/auth/logout') {
      const token = readBearer(req) ?? readCookie(req.headers?.cookie, 'troc_session');
      await authService.logout(token);
      res.writeHead(204, securityHeaders({ 'set-cookie': 'troc_session=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0' }));
      return res.end();
    }
    if (url.pathname === '/api/v1/notifications' && req.method === 'GET') {
      const actor = await authService.authenticate(readBearer(req) ?? readCookie(req.headers?.cookie, 'troc_session'));
      if (!actor) return send(401, { error: 'AUTHENTICATION_REQUIRED' });
      const limit = url.searchParams.get('limit') ?? 20;
      const offset = url.searchParams.get('offset') ?? 0;
      const unreadOnly = url.searchParams.get('unreadOnly') === 'true';
      const requestedCategory = url.searchParams.get('category') ?? 'ALL';
      const category = ['ALL','TRANSFERS','DISPUTES','MESSAGES','OTHER'].includes(requestedCategory) ? requestedCategory : 'ALL';
      const [notifications, unreadCount] = await Promise.all([
        repository.listNotifications?.(actor.id, { limit, offset, unreadOnly, category }),
        repository.countUnreadNotifications?.(actor.id)
      ]);
      if (!notifications || unreadCount === undefined) return send(503, { error: 'NOTIFICATION_INBOX_UNAVAILABLE' });
      return send(200, { notifications, unreadCount });
    }
    if (url.pathname === '/api/v1/notifications/read-all' && req.method === 'POST') {
      const actor = await authService.authenticate(readBearer(req) ?? readCookie(req.headers?.cookie, 'troc_session'));
      if (!actor) return send(401, { error: 'AUTHENTICATION_REQUIRED' });
      const count = await repository.markAllNotificationsRead?.(actor.id);
      return count === undefined ? send(503, { error: 'NOTIFICATION_INBOX_UNAVAILABLE' }) : send(200, { markedRead: count });
    }
    const notificationReadMatch = url.pathname.match(/^\/api\/v1\/notifications\/([0-9]{1,19})\/read$/);
    if (notificationReadMatch && req.method === 'PATCH') {
      const actor = await authService.authenticate(readBearer(req) ?? readCookie(req.headers?.cookie, 'troc_session'));
      if (!actor) return send(401, { error: 'AUTHENTICATION_REQUIRED' });
      const updated = await repository.markNotificationRead?.(actor.id, notificationReadMatch[1]);
      return updated === undefined ? send(503, { error: 'NOTIFICATION_INBOX_UNAVAILABLE' }) : updated ? send(200, { read: true }) : send(404, { error: 'NOTIFICATION_NOT_FOUND' });
    }
    if ((req.method === 'GET' || req.method === 'PUT') && url.pathname === '/api/v1/notifications/preferences') {
      const actor = await authService.authenticate(readBearer(req) ?? readCookie(req.headers?.cookie, 'troc_session'));
      if (!actor) return send(401, { error: 'AUTHENTICATION_REQUIRED' });
      if (req.method === 'GET') {
        const preferences = await repository.getNotificationPreferences?.(actor.id);
        return preferences ? send(200, { preferences }) : send(503, { error: 'NOTIFICATION_PREFERENCES_UNAVAILABLE' });
      }
      let body; try { body = await readJson(req); } catch (error) { return send(error.code === 'BODY_TOO_LARGE' ? 413 : 400, { error: error.code === 'BODY_TOO_LARGE' ? 'BODY_TOO_LARGE' : 'INVALID_JSON' }); }
      const keys = ['messages','exchangeUpdates','communityUpdates','marketing'];
      if (!body || Object.keys(body).length !== keys.length || keys.some(key => typeof body[key] !== 'boolean') || Object.keys(body).some(key => !keys.includes(key))) return send(400, { error: 'INVALID_NOTIFICATION_PREFERENCES' });
      const preferences = await repository.updateNotificationPreferences?.(actor.id, body);
      return preferences ? send(200, { preferences }) : send(503, { error: 'NOTIFICATION_PREFERENCES_UNAVAILABLE' });
    }
    if (req.method === 'GET' && url.pathname === '/api/v1/profile') {
      const actor = await authService.authenticate(readBearer(req) ?? readCookie(req.headers?.cookie, 'troc_session'));
      if (!actor) return send(401, { error: 'AUTHENTICATION_REQUIRED' });
      const profile = await repository.getProfile(actor.id, actor.id);
      return send(200, { profile });
    }
    if (req.method === 'PUT' && url.pathname === '/api/v1/profile') {
      const actor = await authService.authenticate(readBearer(req) ?? readCookie(req.headers?.cookie, 'troc_session'));
      if (!actor) return send(401, { error: 'AUTHENTICATION_REQUIRED' });
      let body; try { body = await readJson(req); } catch (error) { return send(error.code === 'BODY_TOO_LARGE' ? 413 : 400, { error: error.code === 'BODY_TOO_LARGE' ? 'BODY_TOO_LARGE' : 'INVALID_JSON' }); }
      try { const profile = await repository.createProfile(actor.id, body ?? {}); return send(200, { profile }); }
      catch (error) { return send(400, { error: error.message || 'INVALID_PROFILE' }); }
    }
    const profileListingsMatch = url.pathname.match(/^\/api\/v1\/profiles\/([^/]+)\/listings$/);
    if (req.method === 'GET' && profileListingsMatch) {
      const viewer = await authService.authenticate(readBearer(req) ?? readCookie(req.headers?.cookie, 'troc_session'));
      const userId = decodeURIComponent(profileListingsMatch[1]);
      const profile = await repository.getProfile(userId, viewer?.id ?? null);
      if (!profile) return send(404, { error: 'PROFILE_NOT_FOUND' });
      const listings = await repository.getPublishedListingsByOwner(userId, {
        limit: url.searchParams.get('limit') || 20,
        offset: url.searchParams.get('offset') || 0
      });
      return send(200, { listings });
    }
    const publicProfileMatch = url.pathname.match(/^\/api\/v1\/profiles\/([^/]+)$/);
    if (req.method === 'GET' && publicProfileMatch) {
      const viewer = await authService.authenticate(readBearer(req) ?? readCookie(req.headers?.cookie, 'troc_session'));
      const profile = await repository.getProfile(decodeURIComponent(publicProfileMatch[1]), viewer?.id ?? null);
      return profile ? send(200, { profile }) : send(404, { error: 'PROFILE_NOT_FOUND' });
    }
    if (req.method === 'GET' && url.pathname === '/api/v1/my/listings') {
      const actor = await authService.authenticate(readBearer(req) ?? readCookie(req.headers?.cookie, 'troc_session'));
      if (!actor) return send(401, { error: 'AUTHENTICATION_REQUIRED' });
      const listings = await repository.getOwnerListings(actor.id, {
        limit: url.searchParams.get('limit') || 50,
        offset: url.searchParams.get('offset') || 0
      });
      return send(200, { listings });
    }
    if (req.method === 'GET' && url.pathname === '/api/v1/my/favorites') {
      const actor = await authService.authenticate(readBearer(req) ?? readCookie(req.headers?.cookie, 'troc_session'));
      if (!actor) return send(401, { error: 'AUTHENTICATION_REQUIRED' });
      const listings = await repository.listFavorites(actor.id, { limit: url.searchParams.get('limit') || 50, offset: url.searchParams.get('offset') || 0 });
      return send(200, { listings });
    }
    if (url.pathname === '/api/v1/my/saved-searches' && req.method === 'GET') {
      const actor = await authService.authenticate(readBearer(req) ?? readCookie(req.headers?.cookie, 'troc_session'));
      if (!actor) return send(401, { error: 'AUTHENTICATION_REQUIRED' });
      const searches = await repository.listSavedSearches?.(actor.id);
      return searches ? send(200, { searches }) : send(503, { error: 'SAVED_SEARCHES_UNAVAILABLE' });
    }
    if (url.pathname === '/api/v1/my/saved-searches' && req.method === 'POST') {
      const actor = await authService.authenticate(readBearer(req) ?? readCookie(req.headers?.cookie, 'troc_session'));
      if (!actor) return send(401, { error: 'AUTHENTICATION_REQUIRED' });
      let body; try { body = await readJson(req); } catch (error) { return send(error.code === 'BODY_TOO_LARGE' ? 413 : 400, { error: error.code === 'BODY_TOO_LARGE' ? 'BODY_TOO_LARGE' : 'INVALID_JSON' }); }
      try {
        const savedSearch = await repository.createSavedSearch?.(actor.id, body ?? {});
        return savedSearch ? send(201, { savedSearch }) : send(503, { error: 'SAVED_SEARCHES_UNAVAILABLE' });
      } catch (error) { return send(400, { error: error.message === 'INVALID_SAVED_SEARCH' ? error.message : 'SAVED_SEARCH_REJECTED' }); }
    }
    const savedSearchMatch = url.pathname.match(/^\/api\/v1\/my\/saved-searches\/([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-4[0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12})$/);
    if (savedSearchMatch && req.method === 'PUT') {
      const actor = await authService.authenticate(readBearer(req) ?? readCookie(req.headers?.cookie, 'troc_session'));
      if (!actor) return send(401, { error: 'AUTHENTICATION_REQUIRED' });
      let body; try { body = await readJson(req); } catch (error) { return send(error.code === 'BODY_TOO_LARGE' ? 413 : 400, { error: error.code === 'BODY_TOO_LARGE' ? 'BODY_TOO_LARGE' : 'INVALID_JSON' }); }
      try {
        const savedSearch = await repository.updateSavedSearch?.(actor.id, savedSearchMatch[1], body ?? {});
        return savedSearch ? send(200, { savedSearch }) : send(404, { error: 'SAVED_SEARCH_NOT_FOUND' });
      } catch (error) { return send(400, { error: error.message === 'INVALID_SAVED_SEARCH' ? error.message : 'SAVED_SEARCH_REJECTED' }); }
    }
    const savedSearchActiveMatch = url.pathname.match(/^\/api\/v1\/my\/saved-searches\/([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-4[0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12})\/active$/);
    if (savedSearchActiveMatch && req.method === 'PATCH') {
      const actor = await authService.authenticate(readBearer(req) ?? readCookie(req.headers?.cookie, 'troc_session'));
      if (!actor) return send(401, { error: 'AUTHENTICATION_REQUIRED' });
      let body; try { body = await readJson(req); } catch (error) { return send(error.code === 'BODY_TOO_LARGE' ? 413 : 400, { error: error.code === 'BODY_TOO_LARGE' ? 'BODY_TOO_LARGE' : 'INVALID_JSON' }); }
      if (typeof body?.isActive !== 'boolean') return send(400, { error: 'INVALID_SAVED_SEARCH_STATUS' });
      const savedSearch = await repository.setSavedSearchActive?.(actor.id, savedSearchActiveMatch[1], body.isActive);
      return savedSearch ? send(200, { savedSearch }) : send(404, { error: 'SAVED_SEARCH_NOT_FOUND' });
    }
    if (savedSearchMatch && req.method === 'DELETE') {
      const actor = await authService.authenticate(readBearer(req) ?? readCookie(req.headers?.cookie, 'troc_session'));
      if (!actor) return send(401, { error: 'AUTHENTICATION_REQUIRED' });
      const removed = await repository.deleteSavedSearch?.(actor.id, savedSearchMatch[1]);
      return removed === undefined ? send(503, { error: 'SAVED_SEARCHES_UNAVAILABLE' }) : send(200, { removed });
    }
    if (req.method === 'POST' && url.pathname === '/api/v1/my/favorites') {
      const actor = await authService.authenticate(readBearer(req) ?? readCookie(req.headers?.cookie, 'troc_session'));
      if (!actor) return send(401, { error: 'AUTHENTICATION_REQUIRED' });
      let body; try { body = await readJson(req); } catch (error) { return send(error.code === 'BODY_TOO_LARGE' ? 413 : 400, { error: error.code === 'BODY_TOO_LARGE' ? 'BODY_TOO_LARGE' : 'INVALID_JSON' }); }
      if (typeof body?.listingId !== 'string' || !body.listingId.trim()) return send(400, { error: 'INVALID_LISTING_ID' });
      try { return send(201, { favorite: await repository.addFavorite({ userId: actor.id, listingId: body.listingId.trim() }) }); }
      catch (error) { return error.message === 'FAVORITE_TARGET_NOT_FOUND' ? send(404, { error: error.message }) : send(400, { error: 'FAVORITE_REJECTED' }); }
    }
    const favoriteDelete = url.pathname.match(/^\/api\/v1\/my\/favorites\/([^/]+)$/);
    if (req.method === 'DELETE' && favoriteDelete) {
      const actor = await authService.authenticate(readBearer(req) ?? readCookie(req.headers?.cookie, 'troc_session'));
      if (!actor) return send(401, { error: 'AUTHENTICATION_REQUIRED' });
      const removed = await repository.removeFavorite({ userId: actor.id, listingId: decodeURIComponent(favoriteDelete[1]) });
      return send(200, { removed });
    }
    if (req.method === 'POST' && url.pathname === '/api/v1/swaps/feedback') {
      const actor = await authService.authenticate(readBearer(req) ?? readCookie(req.headers?.cookie, 'troc_session'));
      if (!actor) return send(401, { error: 'AUTHENTICATION_REQUIRED' });
      let body; try { body = await readJson(req); } catch (error) { return send(error.code === 'BODY_TOO_LARGE' ? 413 : 400, { error: error.code === 'BODY_TOO_LARGE' ? 'BODY_TOO_LARGE' : 'INVALID_JSON' }); }
      if (typeof body?.listingId !== 'string' || !body.listingId.trim() || !['INTERESTED','NOT_INTERESTED','HIDE_LISTING'].includes(body.feedback)) return send(400, { error: 'INVALID_SWAP_FEEDBACK' });
      try { return send(200, { feedback: await repository.setSwapFeedback({ userId: actor.id, listingId: body.listingId, feedback: body.feedback }) }); }
      catch (error) { return error.message === 'SWAP_FEEDBACK_TARGET_NOT_FOUND' ? send(404, { error: error.message }) : send(400, { error: error.message === 'INVALID_SWAP_FEEDBACK' ? error.message : 'SWAP_FEEDBACK_REJECTED' }); }
    }
    const swapFeedbackDelete = url.pathname.match(/^\/api\/v1\/swaps\/feedback\/([^/]+)$/);
    if (req.method === 'DELETE' && swapFeedbackDelete) {
      const actor = await authService.authenticate(readBearer(req) ?? readCookie(req.headers?.cookie, 'troc_session'));
      if (!actor) return send(401, { error: 'AUTHENTICATION_REQUIRED' });
      const removed = await repository.deleteSwapFeedback({ userId: actor.id, listingId: decodeURIComponent(swapFeedbackDelete[1]) });
      return send(200, { removed });
    }
    if (req.method === 'GET' && url.pathname === '/api/v1/swaps/matches') {
      const actor = await authService.authenticate(readBearer(req) ?? readCookie(req.headers?.cookie, 'troc_session'));
      if (!actor) return send(401, { error: 'AUTHENTICATION_REQUIRED' });
      // Explore several bounded pages so matching is not arbitrarily limited to the newest 50 listings.
      const listingPageSize = 50;
      const listingPoolLimit = 500;
      const listings = [];
      let listingPoolTruncated = false;
      for (let offset = 0; offset < listingPoolLimit; offset += listingPageSize) {
        const page = await repository.searchListings({ listingMode: 'EXCHANGE', limit: listingPageSize, offset });
        listings.push(...page);
        if (page.length < listingPageSize) break;
      }
      // A full 500-item pool is ambiguous: probe one extra row so the API
      // distinguishes exactly 500 available listings from a truncated pool.
      if (listings.length === listingPoolLimit) {
        const probe = await repository.searchListings({ listingMode: 'EXCHANGE', limit: 1, offset: listingPoolLimit });
        listingPoolTruncated = probe.length > 0;
      }
      const parsedMinScore = Number.parseInt(url.searchParams.get('minScore') ?? '25', 10);
      const parsedMaxChainSize = Number.parseInt(url.searchParams.get('maxChainSize') ?? '4', 10);
      const parsedMaxResults = Number.parseInt(url.searchParams.get('limit') ?? '20', 10);
      const matches = findSwapMatches({
        listings,
        userId: actor.id,
        minScore: Number.isFinite(parsedMinScore) ? Math.max(1, Math.min(100, parsedMinScore)) : 25,
        maxChainSize: Number.isFinite(parsedMaxChainSize) ? Math.max(3, Math.min(4, parsedMaxChainSize)) : 4,
        maxResults: Number.isFinite(parsedMaxResults) ? Math.max(1, Math.min(50, parsedMaxResults)) : 20
      });
      // Expose only fields needed to understand a SWAP suggestion. Never return
      // contact details, private profile data, moderation metadata or descriptions.
      const checkedAt = new Date().toISOString();
      const safeListingById = new Map(listings.map(item => {
        const lastUpdatedAt = item.updatedAt ?? item.createdAt ?? null;
        const ageMs = lastUpdatedAt ? Math.max(0, Date.parse(checkedAt) - Date.parse(lastUpdatedAt)) : null;
        const ageDays = ageMs !== null && Number.isFinite(ageMs) ? Math.floor(ageMs / 86400000) : null;
        return [item.id, {
          id: item.id,
          title: item.title ?? 'Annonce sans titre',
          category: item.category ?? null,
          city: item.city ?? null,
          listingType: item.listingType ?? null,
          ownerUserId: item.ownerUserId,
          lastUpdatedAt,
          ageDays,
          freshness: ageDays === null ? 'UNKNOWN' : ageDays > 30 ? 'CHECK_WITH_OWNER' : 'RECENT'
        }];
      }));
      const addListingDetails = result => {
        const detailFor = id => {
          const detail = safeListingById.get(id);
          return detail ? { ...detail, memberFeedback: feedbackByListing.get(id) ?? null } : null;
        };
        return {
          ...result,
          directMatches: result.directMatches.map(match => ({
            ...match,
            listingDetails: match.listings.map(detailFor).filter(Boolean)
          })),
          circularChains: result.circularChains.map(chain => ({
            ...chain,
            listingDetails: chain.listings.map(detailFor).filter(Boolean)
          }))
        };
      };
      const feedbackRows = typeof repository.listSwapFeedback === 'function' ? await repository.listSwapFeedback(actor.id) : [];
      const feedbackByListing = new Map(feedbackRows.map(item => [item.listingId, item.feedback]));
      const feedbackRowByListing = new Map(feedbackRows.map(item => [item.listingId, item]));
      const addMemberPreferenceDetails = result => ({
        ...addListingDetails(result),
        hiddenFeedbackListings: feedbackRows
          .filter(item => item.feedback === 'HIDE_LISTING')
          .map(item => { const detail = safeListingById.get(item.listingId); return detail ? { ...detail, memberFeedback: item.feedback } : null; })
          .filter(Boolean)
      });
      const applyMemberFeedback = result => {
        const adjust = item => {
          const otherIds = item.listings.filter(id => safeListingById.get(id)?.ownerUserId !== actor.id);
          if (otherIds.some(id => feedbackByListing.get(id) === 'HIDE_LISTING')) return null;
          const feedback = otherIds.map(id => feedbackRowByListing.get(id)).filter(Boolean);
          const ranking = rankWithMemberFeedback(item.score, feedback, Date.parse(checkedAt));
          if (ranking.hidden) return null;
          return { ...item, score: ranking.score, memberFeedback: ranking.memberFeedback, feedbackAdjustment: ranking.feedbackAdjustment, feedbackHalfLifeDays: ranking.feedbackHalfLifeDays };
        };
        const ownerOfListing = id => safeListingById.get(id)?.ownerUserId ?? null;
        return {
          ...result,
          directMatches: diversifySwapSuggestions(result.directMatches.map(adjust).filter(Boolean).sort((a, b) => (b.weakestLinkScore ?? b.score) - (a.weakestLinkScore ?? a.score) || b.score - a.score), ownerOfListing),
          circularChains: diversifySwapSuggestions(result.circularChains.map(adjust).filter(Boolean).sort((a, b) => (b.weakestLinkScore ?? b.score) - (a.weakestLinkScore ?? a.score) || b.score - a.score), ownerOfListing),
          feedbackApplied: true,
          diversityPolicy: { mode: 'SOFT_PRESENTATION_ORDER', repeatPenaltyPerPriorSuggestion: 4, compatibilityScoresChanged: false, candidatesRemoved: false }
        };
      };
      if (semanticEmbedder) {
        try {
          const embeddingStore = typeof repository.getSwapListingEmbeddings === 'function' && typeof repository.saveSwapListingEmbedding === 'function'
            ? createPersistentSwapEmbeddingStore({ repository, embed: semanticEmbedder, model: semanticEmbedder.model ?? 'text-embedding-3-small' })
            : null;
          const discovered = await discoverSemanticSwapMatches({
            listings, userId: actor.id, embed: semanticEmbedder, embeddingStore,
            maxChainSize: Number.isFinite(parsedMaxChainSize) ? parsedMaxChainSize : 4,
            maxResults: Number.isFinite(parsedMaxResults) ? parsedMaxResults : 20,
            maxListings: 240
          });
          const mergeUnique = (primary, extra) => {
            const seen = new Set();
            return [...primary, ...extra].filter(item => {
              const key = `${item.type}:${item.listings.join('|')}`;
              if (seen.has(key)) return false;
              seen.add(key); return true;
            }).sort((a, b) => (b.weakestLinkScore ?? b.score) - (a.weakestLinkScore ?? a.score) || b.score - a.score).slice(0, Math.max(1, Math.min(50, parsedMaxResults || 20)));
          };
          const combined = {
            directMatches: mergeUnique(matches.directMatches.map(item => ({ ...item, rankingMethod: 'DETERMINISTIC_HEURISTIC' })), discovered.directMatches),
            circularChains: mergeUnique(matches.circularChains.map(item => ({ ...item, rankingMethod: 'DETERMINISTIC_HEURISTIC' })), discovered.circularChains),
            semanticCandidatePoolSize: discovered.semanticCandidatePoolSize,
            deterministicPathExpansions: matches.pathExpansions,
            deterministicSearchTruncated: matches.searchTruncated
          };
          return send(200, { ...addMemberPreferenceDetails(applyMemberFeedback(combined)), checkedAt, freshnessPolicyDays: 30, source: 'HYBRID_SEMANTIC_DISCOVERY', semanticStatus: 'ACTIVE', semanticCandidatePoolSize: discovered.semanticCandidatePoolSize, candidatePoolLimit: discovered.candidatePoolLimit, candidatePoolTruncated: discovered.candidatePoolTruncated, selectedOwnListings: discovered.selectedOwnListings, selectedOtherListings: discovered.selectedOtherListings, excludedWithoutExplicitNeed: discovered.excludedWithoutExplicitNeed, excludedWithoutUsableOffer: discovered.excludedWithoutUsableOffer, pathExpansions: discovered.pathExpansions, searchTruncated: discovered.searchTruncated, listingPoolSize: listings.length, listingPoolLimit, listingPoolTruncated });
        } catch {
          return send(200, { ...addMemberPreferenceDetails(applyMemberFeedback(matches)), checkedAt, freshnessPolicyDays: 30, source: 'DETERMINISTIC_HEURISTIC', semanticStatus: 'TEMPORARILY_UNAVAILABLE', listingPoolSize: listings.length, listingPoolLimit, listingPoolTruncated });
        }
      }
      return send(200, { ...addMemberPreferenceDetails(applyMemberFeedback(matches)), checkedAt, freshnessPolicyDays: 30, source: 'DETERMINISTIC_HEURISTIC', semanticStatus: 'NOT_CONFIGURED', listingPoolSize: listings.length, listingPoolLimit, listingPoolTruncated });
    }
    if (req.method === 'GET' && url.pathname === '/api/v1/listings') {
      const listings = await repository.searchListings({ city: url.searchParams.get('city') || undefined, category: url.searchParams.get('category') || undefined, listingType: url.searchParams.get('listingType') || undefined, listingMode: url.searchParams.get('listingMode') || undefined, limit: url.searchParams.get('limit') || 20, offset: url.searchParams.get('offset') || 0 });
      return send(200, { listings });
    }
    if (req.method === 'POST' && url.pathname === '/api/v1/listings') {
      const actor = await authService.authenticate(readBearer(req) ?? readCookie(req.headers?.cookie, 'troc_session'));
      if (!actor) return send(401, { error: 'AUTHENTICATION_REQUIRED' });
      let body; try { body = await readJson(req); } catch (error) { return send(error.code === 'BODY_TOO_LARGE' ? 413 : 400, { error: error.code === 'BODY_TOO_LARGE' ? 'BODY_TOO_LARGE' : 'INVALID_JSON' }); }
      try { const listing = await repository.createListing(actor.id, body ?? {}); return send(201, { listing }); }
      catch (error) { return send(400, { error: error.message || 'INVALID_LISTING' }); }
    }
    const adminAccountStatusMatch = url.pathname.match(/^\/api\/v1\/admin\/users\/([^/]+)\/status$/);
    if (req.method === 'PATCH' && adminAccountStatusMatch) {
      const actor = await authService.authenticate(readBearer(req) ?? readCookie(req.headers?.cookie, 'troc_session'));
      if (!actor) return send(401, { error: 'AUTHENTICATION_REQUIRED' });
      if (actor.role !== 'ADMIN') return send(403, { error: 'ADMIN_REQUIRED' });
      let body; try { body = await readJson(req); } catch (error) { return send(error.code === 'BODY_TOO_LARGE' ? 413 : 400, { error: error.code === 'BODY_TOO_LARGE' ? 'BODY_TOO_LARGE' : 'INVALID_JSON' }); }
      const action = body?.action;
      const reason = typeof body?.reason === 'string' ? body.reason.trim() : '';
      if (!['SUSPEND','REACTIVATE'].includes(action) || reason.length < 10 || reason.length > 1000) return send(400, { error: 'INVALID_ACCOUNT_STATUS_ACTION' });
      if (typeof repository.setMemberAccountStatus !== 'function') return send(503, { error: 'ACCOUNT_ADMINISTRATION_UNAVAILABLE' });
      try {
        const account = await repository.setMemberAccountStatus({ targetUserId:decodeURIComponent(adminAccountStatusMatch[1]), actorUserId:actor.id, status:action === 'SUSPEND' ? 'SUSPENDED' : 'ACTIVE', reason });
        return send(200, { account });
      } catch (error) {
        const code = error.message || 'ACCOUNT_STATUS_CHANGE_FAILED';
        const status = code === 'ACCOUNT_NOT_FOUND' ? 404 : code === 'ACCOUNT_STATUS_CONFLICT' || code === 'ADMIN_ACCOUNT_STATUS_REQUIRES_DBA' || code === 'CANNOT_CHANGE_OWN_ACCOUNT_STATUS' ? 409 : 400;
        return send(status, { error:code });
      }
    }
    if (req.method === 'GET' && url.pathname === '/api/v1/admin/listing-photos/pending') {
      const actor = await authService.authenticate(readBearer(req) ?? readCookie(req.headers?.cookie, 'troc_session'));
      if (!actor) return send(401, { error: 'AUTHENTICATION_REQUIRED' });
      if (actor.role !== 'ADMIN') return send(403, { error: 'ADMIN_REQUIRED' });
      const photos = await repository.listPendingListingPhotos({ limit:url.searchParams.get('limit') || 30, offset:url.searchParams.get('offset') || 0 });
      return send(200, { photos });
    }
    const photoModerationMatch = url.pathname.match(/^\/api\/v1\/admin\/listing-photos\/([^/]+)\/moderation$/);
    if (req.method === 'PATCH' && photoModerationMatch) {
      const actor = await authService.authenticate(readBearer(req) ?? readCookie(req.headers?.cookie, 'troc_session'));
      if (!actor) return send(401, { error: 'AUTHENTICATION_REQUIRED' });
      if (actor.role !== 'ADMIN') return send(403, { error: 'ADMIN_REQUIRED' });
      let body; try { body = await readJson(req); } catch (error) { return send(error.code === 'BODY_TOO_LARGE' ? 413 : 400, { error: error.code === 'BODY_TOO_LARGE' ? 'BODY_TOO_LARGE' : 'INVALID_JSON' }); }
      const decision = body?.decision;
      const reason = typeof body?.reason === 'string' ? body.reason.trim() : '';
      if (!['APPROVED','REJECTED'].includes(decision) || (decision === 'REJECTED' && (reason.length < 5 || reason.length > 500)) || (decision === 'APPROVED' && reason.length > 500)) return send(400, { error: 'INVALID_MODERATION_DECISION' });
      const result = await repository.moderateListingPhoto({ photoId:decodeURIComponent(photoModerationMatch[1]), moderatorUserId:actor.id, decision, reason:reason || null });
      return result ? send(200, { photo:result }) : send(409, { error: 'PHOTO_NOT_PENDING' });
    }
    if (req.method === 'GET' && url.pathname === '/api/v1/admin/audit-journal') {
      const actor = await authService.authenticate(readBearer(req) ?? readCookie(req.headers?.cookie, 'troc_session'));
      if (!actor) return send(401, { error:'AUTHENTICATION_REQUIRED' });
      if (actor.role !== 'ADMIN') return send(403, { error:'ADMIN_REQUIRED' });
      if (typeof repository.listAdminAuditJournal !== 'function') return send(503, { error:'ADMIN_AUDIT_UNAVAILABLE' });
      const category = url.searchParams.get('category') || null;
      const adminUserId = url.searchParams.get('adminUserId') || null;
      const action = url.searchParams.get('action') || null;
      const from = url.searchParams.get('from') || null;
      const to = url.searchParams.get('to') || null;
      const categories = ['ACCOUNT','ROLE','PHOTO_MODERATION','COMMUNITY_REPORT','FREE_LOAN','DONATION','LOAN_FOR_SERVICE'];
      if (category && !categories.includes(category)) return send(400, { error:'INVALID_AUDIT_CATEGORY' });
      for (const value of [from,to]) if (value && (!Number.isFinite(Date.parse(value)) || value.length > 40)) return send(400, { error:'INVALID_DATE_FILTER' });
      if (from && to && Date.parse(from) > Date.parse(to)) return send(400, { error:'INVALID_DATE_RANGE' });
      const events = await repository.listAdminAuditJournal({ limit:url.searchParams.get('limit') || 30, offset:url.searchParams.get('offset') || 0, category, adminUserId, action, from, to });
      return send(200, { events, coverage:categories });
    }
    if (req.method === 'GET' && url.pathname === '/api/v1/admin/free-loan-decisions') {
      const actor = await authService.authenticate(readBearer(req) ?? readCookie(req.headers?.cookie, 'troc_session'));
      if (!actor) return send(401, { error: 'AUTHENTICATION_REQUIRED' });
      if (actor.role !== 'ADMIN') return send(403, { error: 'ADMIN_REQUIRED' });
      if (typeof repository.listAdminFreeLoanDecisions !== 'function') return send(503, { error: 'ADMIN_AUDIT_UNAVAILABLE' });
      const adminUserId = url.searchParams.get('adminUserId') || null;
      const decision = url.searchParams.get('decision') || null;
      const from = url.searchParams.get('from') || null;
      const to = url.searchParams.get('to') || null;
      if (decision && !['RESUME_WORKFLOW','CLOSE_NOT_HANDED_OVER'].includes(decision)) return send(400, { error:'INVALID_DECISION_FILTER' });
      for (const value of [from, to]) if (value && (!Number.isFinite(Date.parse(value)) || value.length > 40)) return send(400, { error:'INVALID_DATE_FILTER' });
      if (from && to && Date.parse(from) > Date.parse(to)) return send(400, { error:'INVALID_DATE_RANGE' });
      const decisions = await repository.listAdminFreeLoanDecisions({ limit:url.searchParams.get('limit') || 30, offset:url.searchParams.get('offset') || 0, adminUserId, decision, from, to });
      return send(200, { decisions });
    }
    if (req.method === 'GET' && url.pathname === '/api/v1/admin/free-loan-disputes') {
      const actor = await authService.authenticate(readBearer(req) ?? readCookie(req.headers?.cookie, 'troc_session'));
      if (!actor) return send(401, { error: 'AUTHENTICATION_REQUIRED' });
      if (actor.role !== 'ADMIN') return send(403, { error: 'ADMIN_REQUIRED' });
      if (typeof repository.listAdminDisputedFreeLoans !== 'function') return send(503, { error: 'FREE_LOAN_DISPUTE_QUEUE_UNAVAILABLE' });
      const disputes = await repository.listAdminDisputedFreeLoans({ limit:url.searchParams.get('limit') || 30, offset:url.searchParams.get('offset') || 0 });
      return send(200, { disputes });
    }
    const freeLoanDisputeDecisionMatch = url.pathname.match(/^\/api\/v1\/admin\/free-loan-disputes\/([^/]+)\/decision$/);
    if (req.method === 'PATCH' && freeLoanDisputeDecisionMatch) {
      const actor = await authService.authenticate(readBearer(req) ?? readCookie(req.headers?.cookie, 'troc_session'));
      if (!actor) return send(401, { error: 'AUTHENTICATION_REQUIRED' });
      if (actor.role !== 'ADMIN') return send(403, { error: 'ADMIN_REQUIRED' });
      let body; try { body = await readJson(req); } catch (error) { return send(error.code === 'BODY_TOO_LARGE' ? 413 : 400, { error: error.code === 'BODY_TOO_LARGE' ? 'BODY_TOO_LARGE' : 'INVALID_JSON' }); }
      if (!body || Object.keys(body).some(key => !['decision','reason'].includes(key)) || typeof body.reason !== 'string' || body.reason.trim().length < 5 || body.reason.trim().length > 500) return send(400, { error: 'INVALID_ADMIN_DECISION' });
      try {
        if (typeof repository.resolveAdminFreeLoanDispute !== 'function') return send(503, { error: 'FREE_LOAN_DISPUTE_RESOLUTION_UNAVAILABLE' });
        const loan = await repository.resolveAdminFreeLoanDispute(decodeURIComponent(freeLoanDisputeDecisionMatch[1]), actor.id, body.decision, body.reason);
        return send(200, { loan });
      } catch (error) {
        const code = error.message || 'FREE_LOAN_DISPUTE_RESOLUTION_FAILED';
        const status = code === 'LOAN_NOT_FOUND' ? 404 : ['DISPUTE_NOT_OPEN','ITEM_ALREADY_HANDED_OVER','FREE_LOAN_LISTING_NOT_RELEASABLE'].includes(code) ? 409 : 400;
        return send(status, { error: code });
      }
    }
    if (req.method === 'GET' && url.pathname === '/api/v1/admin/loan-for-service-disputes') {
      const actor = await authService.authenticate(readBearer(req) ?? readCookie(req.headers?.cookie, 'troc_session'));
      if (!actor) return send(401, { error: 'AUTHENTICATION_REQUIRED' });
      if (actor.role !== 'ADMIN') return send(403, { error: 'ADMIN_REQUIRED' });
      if (typeof repository.listAdminDisputedLoans !== 'function') return send(503, { error: 'LOAN_DISPUTE_QUEUE_UNAVAILABLE' });
      const disputes = await repository.listAdminDisputedLoans({ limit: url.searchParams.get('limit') || 30, offset: url.searchParams.get('offset') || 0 });
      return send(200, { disputes });
    }
    const serviceLoanDecisionParts = url.pathname.split('/');
    const serviceLoanDecisionId = serviceLoanDecisionParts.length === 7 && serviceLoanDecisionParts[1] === 'api' && serviceLoanDecisionParts[2] === 'v1' && serviceLoanDecisionParts[3] === 'admin' && serviceLoanDecisionParts[4] === 'loan-for-service-disputes' && serviceLoanDecisionParts[6] === 'decision' ? serviceLoanDecisionParts[5] : null;
    if (req.method === 'PATCH' && serviceLoanDecisionId) {
      const actor = await authService.authenticate(readBearer(req) ?? readCookie(req.headers?.cookie, 'troc_session'));
      if (!actor) return send(401, { error: 'AUTHENTICATION_REQUIRED' });
      if (actor.role !== 'ADMIN') return send(403, { error: 'ADMIN_REQUIRED' });
      let body;
      try { body = await readJson(req); } catch (error) { return send(error.code === 'BODY_TOO_LARGE' ? 413 : 400, { error: error.code === 'BODY_TOO_LARGE' ? 'BODY_TOO_LARGE' : 'INVALID_JSON' }); }
      if (!body || Object.keys(body).some(key => !['decision', 'reason'].includes(key)) || typeof body.reason !== 'string' || body.reason.trim().length < 5 || body.reason.trim().length > 500) return send(400, { error: 'INVALID_ADMIN_DECISION' });
      try {
        if (typeof repository.resolveAdminLoanDispute !== 'function') return send(503, { error: 'LOAN_DISPUTE_RESOLUTION_UNAVAILABLE' });
        const loan = await repository.resolveAdminLoanDispute(decodeURIComponent(serviceLoanDecisionId), actor.id, body.decision, body.reason);
        return send(200, { loan });
      } catch (error) {
        const code = error.message || 'LOAN_DISPUTE_RESOLUTION_FAILED';
        const status = code === 'LOAN_NOT_FOUND' ? 404 : ['DISPUTE_NOT_OPEN', 'ITEM_ALREADY_HANDED_OVER', 'LOAN_LISTING_NOT_RELEASABLE'].includes(code) ? 409 : 400;
        return send(status, { error: code });
      }
    }
    if (req.method === 'GET' && url.pathname === '/api/v1/admin/loan-for-service-decisions') {
      const actor = await authService.authenticate(readBearer(req) ?? readCookie(req.headers?.cookie, 'troc_session'));
      if (!actor) return send(401, { error: 'AUTHENTICATION_REQUIRED' });
      if (actor.role !== 'ADMIN') return send(403, { error: 'ADMIN_REQUIRED' });
      if (typeof repository.listAdminLoanDecisions !== 'function') return send(503, { error: 'LOAN_DECISION_JOURNAL_UNAVAILABLE' });
      const decisions = await repository.listAdminLoanDecisions({ limit: url.searchParams.get('limit') || 30, offset: url.searchParams.get('offset') || 0 });
      return send(200, { decisions });
    }
    if (req.method === 'GET' && url.pathname === '/api/v1/admin/exchange-disputes') {
      const actor = await authService.authenticate(readBearer(req) ?? readCookie(req.headers?.cookie, 'troc_session'));
      if (!actor) return send(401, { error: 'AUTHENTICATION_REQUIRED' });
      if (actor.role !== 'ADMIN') return send(403, { error: 'ADMIN_REQUIRED' });
      if (typeof repository.listAdminDisputedExchanges !== 'function') return send(503, { error: 'DISPUTE_QUEUE_UNAVAILABLE' });
      const limit = url.searchParams.get('limit') || 30;
      const offset = url.searchParams.get('offset') || 0;
      const disputes = await repository.listAdminDisputedExchanges({ limit, offset });
      return send(200, { disputes });
    }
    const disputeReconciliationMatch = url.pathname.match(/^\/api\/v1\/admin\/exchange-disputes\/([^/]+)\/reconciliation$/);
    if (req.method === 'GET' && disputeReconciliationMatch) {
      const actor = await authService.authenticate(readBearer(req) ?? readCookie(req.headers?.cookie, 'troc_session'));
      if (!actor) return send(401, { error: 'AUTHENTICATION_REQUIRED' });
      if (actor.role !== 'ADMIN') return send(403, { error: 'ADMIN_REQUIRED' });
      if (typeof repository.getWorkflowExchange !== 'function') return send(503, { error: 'RECONCILIATION_UNAVAILABLE' });
      try {
        const exchange = await repository.getWorkflowExchange(decodeURIComponent(disputeReconciliationMatch[1]));
        if (!exchange) return send(404, { error: 'EXCHANGE_NOT_FOUND' });
        return send(200, { reconciliation: buildExchangeReconciliation(exchange) });
      } catch (error) {
        const code = error.message || 'RECONCILIATION_FAILED';
        return send(code === 'DISPUTE_NOT_OPEN' ? 409 : 400, { error: code });
      }
    }
    const disputeResolutionMatch = url.pathname.match(/^\/api\/v1\/admin\/exchange-disputes\/([^/]+)\/resolution$/);
    if (req.method === 'POST' && disputeResolutionMatch) {
      const actor = await authService.authenticate(readBearer(req) ?? readCookie(req.headers?.cookie, 'troc_session'));
      if (!actor) return send(401, { error: 'AUTHENTICATION_REQUIRED' });
      if (actor.role !== 'ADMIN') return send(403, { error: 'ADMIN_REQUIRED' });
      let body; try { body = await readJson(req); } catch (error) { return send(error.code === 'BODY_TOO_LARGE' ? 413 : 400, { error: error.code === 'BODY_TOO_LARGE' ? 'BODY_TOO_LARGE' : 'INVALID_JSON' }); }
      const decision = body?.decision;
      const reason = typeof body?.reason === 'string' ? body.reason.trim() : '';
      if (!['RESUME','CANCEL'].includes(decision) || reason.length < 10 || reason.length > 1000) return send(400, { error: 'INVALID_DISPUTE_DECISION' });
      if (typeof repository.resolveExchangeDispute !== 'function') return send(503, { error: 'DISPUTE_RESOLUTION_UNAVAILABLE' });
      try { const exchange = await repository.resolveExchangeDispute(decodeURIComponent(disputeResolutionMatch[1]), actor.id, decision, reason); return send(200, { exchange }); }
      catch (error) { const code = error.message || 'DISPUTE_RESOLUTION_FAILED'; return send(code === 'DISPUTE_NOT_OPEN' ? 409 : code === 'EXCHANGE_NOT_FOUND' ? 404 : 400, { error: code }); }
    }
    if (req.method === 'GET' && url.pathname === '/api/v1/admin/donation-disputes') {
      const actor = await authService.authenticate(readBearer(req) ?? readCookie(req.headers?.cookie, 'troc_session'));
      if (!actor) return send(401, { error: 'AUTHENTICATION_REQUIRED' });
      if (actor.role !== 'ADMIN') return send(403, { error: 'ADMIN_REQUIRED' });
      if (typeof repository.listAdminDisputedDonations !== 'function') return send(503, { error: 'DONATION_DISPUTE_QUEUE_UNAVAILABLE' });
      const disputes = await repository.listAdminDisputedDonations({ limit:url.searchParams.get('limit')||30, offset:url.searchParams.get('offset')||0 });
      return send(200, { disputes });
    }
    const donationResolutionMatch = url.pathname.match(/^\/api\/v1\/admin\/donation-disputes\/([^/]+)\/resolution$/);
    if (req.method === 'POST' && donationResolutionMatch) {
      const actor = await authService.authenticate(readBearer(req) ?? readCookie(req.headers?.cookie, 'troc_session'));
      if (!actor) return send(401, { error: 'AUTHENTICATION_REQUIRED' });
      if (actor.role !== 'ADMIN') return send(403, { error: 'ADMIN_REQUIRED' });
      let body; try { body = await readJson(req); } catch (error) { return send(error.code === 'BODY_TOO_LARGE' ? 413 : 400, { error: error.code === 'BODY_TOO_LARGE' ? 'BODY_TOO_LARGE' : 'INVALID_JSON' }); }
      const decision=body?.decision, reason=typeof body?.reason==='string'?body.reason.trim():'';
      if (!['RESUME','CANCEL'].includes(decision) || reason.length<10 || reason.length>1000) return send(400,{error:'INVALID_DISPUTE_DECISION'});
      if (typeof repository.resolveDonationDispute !== 'function') return send(503,{error:'DONATION_DISPUTE_RESOLUTION_UNAVAILABLE'});
      try { const donation=await repository.resolveDonationDispute(decodeURIComponent(donationResolutionMatch[1]),actor.id,decision,reason); return send(200,{donation}); }
      catch(error) { const code=error.message||'DONATION_DISPUTE_RESOLUTION_FAILED'; return send(code==='DISPUTE_NOT_OPEN'?409:code==='DONATION_NOT_FOUND'?404:400,{error:code}); }
    }
    if (req.method === 'POST' && url.pathname === '/api/v1/reports') {
      const actor = await authService.authenticate(readBearer(req) ?? readCookie(req.headers?.cookie, 'troc_session'));
      if (!actor) return send(401, { error: 'AUTHENTICATION_REQUIRED' });
      let body; try { body = await readJson(req); } catch (error) { return send(error.code === 'BODY_TOO_LARGE' ? 413 : 400, { error: error.code === 'BODY_TOO_LARGE' ? 'BODY_TOO_LARGE' : 'INVALID_JSON' }); }
      const targetType=body?.targetType; const targetId=typeof body?.targetId==='string'?body.targetId.trim():'';
      try { const report=await repository.createUserReport({reporterUserId:actor.id,targetType,targetId,category:body?.category,description:body?.description}); return send(201,{report}); }
      catch(error) { const code=error.message||'INVALID_REPORT'; const status=code==='DUPLICATE_REPORT'?409:code==='REPORT_TARGET_NOT_FOUND'?404:400; return send(status,{error:code}); }
    }
    if (req.method === 'GET' && url.pathname === '/api/v1/admin/reports') {
      const actor = await authService.authenticate(readBearer(req) ?? readCookie(req.headers?.cookie, 'troc_session'));
      if (!actor) return send(401, { error: 'AUTHENTICATION_REQUIRED' });
      if (actor.role !== 'ADMIN') return send(403, { error: 'ADMIN_REQUIRED' });
      const status=url.searchParams.get('status') || 'PENDING';
      if(!['PENDING','REVIEWED','DISMISSED','ACTION_TAKEN'].includes(status)) return send(400,{error:'INVALID_REPORT_STATUS'});
      const reports=await repository.listAdminReports({status,limit:url.searchParams.get('limit')||30,offset:url.searchParams.get('offset')||0});
      return send(200,{reports});
    }
    const reportReviewMatch=url.pathname.match(/^\/api\/v1\/admin\/reports\/([^/]+)$/);
    if(req.method==='PATCH' && reportReviewMatch) {
      const actor=await authService.authenticate(readBearer(req) ?? readCookie(req.headers?.cookie,'troc_session'));
      if(!actor) return send(401,{error:'AUTHENTICATION_REQUIRED'});
      if(actor.role!=='ADMIN') return send(403,{error:'ADMIN_REQUIRED'});
      let body; try { body=await readJson(req); } catch(error) { return send(error.code==='BODY_TOO_LARGE'?413:400,{error:error.code==='BODY_TOO_LARGE'?'BODY_TOO_LARGE':'INVALID_JSON'}); }
      const reason=typeof body?.reason==='string'?body.reason.trim():'';
      if(!['REVIEWED','DISMISSED','ACTION_TAKEN'].includes(body?.decision)||reason.length<5||reason.length>1000) return send(400,{error:'INVALID_REPORT_REVIEW'});
      try { const report=await repository.reviewUserReport({reportId:decodeURIComponent(reportReviewMatch[1]),moderatorUserId:actor.id,decision:body.decision,reason}); return report?send(200,{report}):send(409,{error:'REPORT_NOT_PENDING'}); }
      catch(error) { return send(400,{error:error.message||'INVALID_REPORT_REVIEW'}); }
    }
    if(req.method==='GET' && url.pathname==='/api/v1/blocks') {
      const actor=await authService.authenticate(readBearer(req) ?? readCookie(req.headers?.cookie,'troc_session'));
      if(!actor) return send(401,{error:'AUTHENTICATION_REQUIRED'});
      return send(200,{blocks:await repository.listUserBlocks(actor.id)});
    }
    const blockMatch=url.pathname.match(/^\/api\/v1\/blocks\/([^/]+)$/);
    if(blockMatch && ['POST','DELETE'].includes(req.method)) {
      const actor=await authService.authenticate(readBearer(req) ?? readCookie(req.headers?.cookie,'troc_session'));
      if(!actor) return send(401,{error:'AUTHENTICATION_REQUIRED'});
      const targetId=decodeURIComponent(blockMatch[1]);
      try {
        if(req.method==='POST') return send(200,{block:await repository.blockUser(actor.id,targetId)});
        const removed=await repository.unblockUser(actor.id,targetId); return removed?send(200,{unblocked:true}):send(404,{error:'BLOCK_NOT_FOUND'});
      } catch(error) { const code=error.message||'BLOCK_FAILED'; return send(code==='BLOCK_TARGET_NOT_FOUND'?404:400,{error:code}); }
    }
    const listingPhotoCollection = url.pathname.match(/^\/api\/v1\/listings\/([^/]+)\/photos$/);
    if (req.method === 'GET' && listingPhotoCollection) {
      const actor = await authService.authenticate(readBearer(req) ?? readCookie(req.headers?.cookie, 'troc_session'));
      if (!actor) return send(401, { error: 'AUTHENTICATION_REQUIRED' });
      const photos = await repository.listOwnerListingPhotos?.(actor.id, decodeURIComponent(listingPhotoCollection[1]));
      return photos === null || photos === undefined ? send(404, { error: 'LISTING_NOT_FOUND' }) : send(200, { photos });
    }
    const photoOrderMatch = url.pathname.match(/^\/api\/v1\/listings\/([^/]+)\/photos\/order$/);
    if (req.method === 'PUT' && photoOrderMatch) {
      const actor = await authService.authenticate(readBearer(req) ?? readCookie(req.headers?.cookie, 'troc_session'));
      if (!actor) return send(401, { error: 'AUTHENTICATION_REQUIRED' });
      let body; try { body = await readJson(req); } catch { return send(400, { error: 'INVALID_JSON' }); }
      try {
        const photos = await repository.reorderListingPhotos?.(actor.id, decodeURIComponent(photoOrderMatch[1]), body?.photoIds);
        return photos === null || photos === undefined ? send(404, { error: 'LISTING_NOT_FOUND' }) : send(200, { photos });
      } catch (error) { return send(error.message === 'INVALID_PHOTO_ORDER' ? 400 : 409, { error: error.message || 'PHOTO_ORDER_FAILED' }); }
    }

    if (req.method === 'POST' && listingPhotoCollection) {
      const actor = await authService.authenticate(readBearer(req) ?? readCookie(req.headers?.cookie, 'troc_session'));
      if (!actor) return send(401, { error: 'AUTHENTICATION_REQUIRED' });
      if (!photoStorage) return send(503, { error: 'PHOTO_STORAGE_UNAVAILABLE' });
      const listingId = decodeURIComponent(listingPhotoCollection[1]);
      const listing = await repository.getListing(listingId);
      if (!listing || listing.ownerUserId !== actor.id || !['DRAFT','PUBLISHED','ARCHIVED'].includes(listing.status)) return send(404, { error: 'LISTING_NOT_FOUND' });
      let bytes; try { bytes = await readBinary(req, 8 * 1024 * 1024); } catch (error) { return send(error.code === 'BODY_TOO_LARGE' ? 413 : 400, { error: error.code || 'INVALID_PHOTO' }); }
      const contentType = String(req.headers?.['content-type'] || '').split(';')[0].trim().toLowerCase();
      const position = await repository.getNextListingPhotoPosition(listingId);
      if (position == null) return send(409, { error: 'PHOTO_LIMIT_REACHED' });
      let saved; try { saved = await photoStorage.put({ bytes, declaredContentType: contentType }); } catch (error) { return send(400, { error: error.message || 'INVALID_PHOTO' }); }
      try { const photo = await repository.addListingPhoto(actor.id, listingId, { ...saved, position }); return send(201, { photo }); }
      catch (error) { await photoStorage.remove(saved.storageKey).catch(() => {}); return send(error.message === 'LISTING_NOT_FOUND_OR_FORBIDDEN' ? 404 : 409, { error: error.message || 'PHOTO_SAVE_FAILED' }); }
    }
    const ownerPhotoContent = url.pathname.match(/^\/api\/v1\/listings\/([^/]+)\/photos\/([^/]+)\/content$/);
    if (req.method === 'GET' && ownerPhotoContent) {
      const actor = await authService.authenticate(readBearer(req) ?? readCookie(req.headers?.cookie, 'troc_session'));
      if (!actor) return send(401, { error: 'AUTHENTICATION_REQUIRED' });
      if (!photoStorage) return send(503, { error: 'PHOTO_STORAGE_UNAVAILABLE' });
      const photo = await repository.getOwnerListingPhoto?.(actor.id, decodeURIComponent(ownerPhotoContent[1]), decodeURIComponent(ownerPhotoContent[2]));
      if (!photo) return send(404, { error: 'PHOTO_NOT_FOUND' });
      let bytes; try { bytes = await photoStorage.get(photo.storageKey); } catch { return send(404, { error: 'PHOTO_NOT_FOUND' }); }
      res.writeHead(200, securityHeaders({ 'content-type': photo.contentType, 'content-length': String(bytes.length), 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' })); return res.end(bytes);
    }
    const listingPhotoDelete = url.pathname.match(/^\/api\/v1\/listings\/([^/]+)\/photos\/([^/]+)$/);
    if (req.method === 'DELETE' && listingPhotoDelete) {
      const actor = await authService.authenticate(readBearer(req) ?? readCookie(req.headers?.cookie, 'troc_session'));
      if (!actor) return send(401, { error: 'AUTHENTICATION_REQUIRED' });
      if (!photoStorage) return send(503, { error: 'PHOTO_STORAGE_UNAVAILABLE' });
      const removed = await repository.deleteListingPhoto(actor.id, decodeURIComponent(listingPhotoDelete[1]), decodeURIComponent(listingPhotoDelete[2]));
      if (!removed) return send(404, { error: 'PHOTO_NOT_FOUND' });
      await photoStorage.remove(removed.storageKey);
      res.writeHead(204, securityHeaders()); return res.end();
    }
    const publicListingPhotosMatch = url.pathname.match(/^\/api\/v1\/listings\/([^/]+)\/photos\/public$/);
    if (req.method === 'GET' && publicListingPhotosMatch) {
      const photos = await repository.listPublicListingPhotos?.(decodeURIComponent(publicListingPhotosMatch[1]));
      return photos === null || photos === undefined ? send(404, { error: 'LISTING_NOT_FOUND' }) : send(200, { photos });
    }
    const publicPhotoMatch = url.pathname.match(/^\/api\/v1\/listing-photos\/([^/]+)$/);
    if (req.method === 'GET' && publicPhotoMatch) {
      if (!photoStorage) return send(503, { error: 'PHOTO_STORAGE_UNAVAILABLE' });
      const photo = await repository.getPublicListingPhoto(decodeURIComponent(publicPhotoMatch[1]));
      if (!photo) return send(404, { error: 'PHOTO_NOT_FOUND' });
      let bytes; try { bytes = await photoStorage.get(photo.storageKey); } catch { return send(404, { error: 'PHOTO_NOT_FOUND' }); }
      res.writeHead(200, securityHeaders({ 'content-type': photo.contentType, 'content-length': String(bytes.length), 'cache-control': 'private, no-store' })); return res.end(bytes);
    }
    const publicListingMatch = url.pathname.match(/^\/api\/v1\/listings\/([^/]+)$/);
    if (req.method === 'GET' && publicListingMatch) {
      const listing = await repository.getPublishedListingById(decodeURIComponent(publicListingMatch[1]));
      if (!listing) return send(404, { error: 'LISTING_NOT_FOUND' });
      const viewer = await authService.authenticate(readBearer(req) ?? readCookie(req.headers?.cookie, 'troc_session'));
      const ownerProfile = await repository.getProfile(listing.ownerUserId, viewer?.id ?? null);
      return send(200, { listing, ownerProfile });
    }
    const listingMatch = url.pathname.match(/^\/api\/v1\/listings\/([^/]+)$/);
    if (req.method === 'PUT' && listingMatch) {
      const actor = await authService.authenticate(readBearer(req) ?? readCookie(req.headers?.cookie, 'troc_session'));
      if (!actor) return send(401, { error: 'AUTHENTICATION_REQUIRED' });
      let body; try { body = await readJson(req); } catch (error) { return send(error.code === 'BODY_TOO_LARGE' ? 413 : 400, { error: error.code === 'BODY_TOO_LARGE' ? 'BODY_TOO_LARGE' : 'INVALID_JSON' }); }
      try { const listing = await repository.updateListing(decodeURIComponent(listingMatch[1]), actor.id, body ?? {}); return send(200, { listing }); }
      catch (error) { const code = error.message || 'LISTING_UPDATE_FAILED'; return send(code.startsWith('LISTING_NOT_FOUND') ? 404 : 409, { error: code }); }
    }
    const listingStatusMatch = url.pathname.match(/^\/api\/v1\/listings\/([^/]+)\/status$/);
    if (req.method === 'PATCH' && listingStatusMatch) {
      const actor = await authService.authenticate(readBearer(req) ?? readCookie(req.headers?.cookie, 'troc_session'));
      if (!actor) return send(401, { error: 'AUTHENTICATION_REQUIRED' });
      let body; try { body = await readJson(req); } catch (error) { return send(error.code === 'BODY_TOO_LARGE' ? 413 : 400, { error: error.code === 'BODY_TOO_LARGE' ? 'BODY_TOO_LARGE' : 'INVALID_JSON' }); }
      try { const listing = await repository.updateListingStatus(decodeURIComponent(listingStatusMatch[1]), actor.id, body?.status); return send(200, { listing }); }
      catch (error) { const code = error.message || 'LISTING_UPDATE_FAILED'; return send(code === 'LISTING_NOT_FOUND_OR_FORBIDDEN' ? 404 : 409, { error: code }); }
    }
    if (req.method === 'GET' && url.pathname === '/api/v1/my/free-loans') {
      const actor = await authService.authenticate(readBearer(req) ?? readCookie(req.headers?.cookie, 'troc_session'));
      if (!actor) return send(401, { error: 'AUTHENTICATION_REQUIRED' });
      return send(200, { loans: await repository.listMyFreeLoans?.(actor.id) ?? [] });
    }
    const freeLoanRequestMatch = url.pathname.match(/^\/api\/v1\/listings\/([^/]+)\/free-loan-requests$/);
    if (req.method === 'POST' && freeLoanRequestMatch) {
      const actor = await authService.authenticate(readBearer(req) ?? readCookie(req.headers?.cookie, 'troc_session'));
      if (!actor) return send(401, { error: 'AUTHENTICATION_REQUIRED' });
      let body; try { body = await readJson(req); } catch (error) { return send(error.code === 'BODY_TOO_LARGE' ? 413 : 400, { error: error.code === 'BODY_TOO_LARGE' ? 'BODY_TOO_LARGE' : 'INVALID_JSON' }); }
      if (!repository.createFreeLoanRequest) return send(503, { error: 'FREE_LOAN_WORKFLOW_UNAVAILABLE' });
      try { const loan = await repository.createFreeLoanRequest(actor.id, decodeURIComponent(freeLoanRequestMatch[1]), body ?? {}); return send(201, { loan }); }
      catch (error) { const code = error.message || 'FREE_LOAN_REQUEST_FAILED'; return send(code === 'FREE_LOAN_LISTING_UNAVAILABLE' ? 404 : 409, { error: code }); }
    }
    const freeLoanActionMatch = url.pathname.match(/^\/api\/v1\/free-loans\/([^/]+)\/actions$/);
    if (req.method === 'POST' && freeLoanActionMatch) {
      const actor = await authService.authenticate(readBearer(req) ?? readCookie(req.headers?.cookie, 'troc_session'));
      if (!actor) return send(401, { error: 'AUTHENTICATION_REQUIRED' });
      let body; try { body = await readJson(req); } catch (error) { return send(error.code === 'BODY_TOO_LARGE' ? 413 : 400, { error: error.code === 'BODY_TOO_LARGE' ? 'BODY_TOO_LARGE' : 'INVALID_JSON' }); }
      if (!repository.actOnFreeLoan) return send(503, { error: 'FREE_LOAN_WORKFLOW_UNAVAILABLE' });
      try { const loan = await repository.actOnFreeLoan(decodeURIComponent(freeLoanActionMatch[1]), actor.id, body?.action, body?.reason); return send(200, { loan }); }
      catch (error) { const code = error.message || 'FREE_LOAN_ACTION_FAILED'; return send(code === 'LOAN_NOT_FOUND' ? 404 : code === 'FORBIDDEN' ? 403 : 409, { error: code }); }
    }
    if (req.method === 'GET' && url.pathname === '/api/v1/my/loans') {
      const actor = await authService.authenticate(readBearer(req) ?? readCookie(req.headers?.cookie, 'troc_session'));
      if (!actor) return send(401, { error: 'AUTHENTICATION_REQUIRED' });
      return send(200, { loans: await repository.listMyLoans?.(actor.id) ?? [] });
    }
    const loanRequestMatch = url.pathname.match(/^\/api\/v1\/listings\/([^/]+)\/loan-requests$/);
    if (req.method === 'POST' && loanRequestMatch) {
      const actor = await authService.authenticate(readBearer(req) ?? readCookie(req.headers?.cookie, 'troc_session'));
      if (!actor) return send(401, { error: 'AUTHENTICATION_REQUIRED' });
      let body; try { body = await readJson(req); } catch (error) { return send(error.code === 'BODY_TOO_LARGE' ? 413 : 400, { error: error.code === 'BODY_TOO_LARGE' ? 'BODY_TOO_LARGE' : 'INVALID_JSON' }); }
      if (!repository.createLoanRequest) return send(503, { error: 'LOAN_WORKFLOW_UNAVAILABLE' });
      try { const loan = await repository.createLoanRequest(actor.id, decodeURIComponent(loanRequestMatch[1]), body ?? {}); return send(201, { loan }); }
      catch (error) { const code = error.message || 'LOAN_REQUEST_FAILED'; return send(code === 'LOAN_LISTING_UNAVAILABLE' ? 404 : 409, { error: code }); }
    }
    const loanActionMatch = url.pathname.match(/^\/api\/v1\/loans\/([^/]+)\/actions$/);
    if (req.method === 'POST' && loanActionMatch) {
      const actor = await authService.authenticate(readBearer(req) ?? readCookie(req.headers?.cookie, 'troc_session'));
      if (!actor) return send(401, { error: 'AUTHENTICATION_REQUIRED' });
      let body; try { body = await readJson(req); } catch (error) { return send(error.code === 'BODY_TOO_LARGE' ? 413 : 400, { error: error.code === 'BODY_TOO_LARGE' ? 'BODY_TOO_LARGE' : 'INVALID_JSON' }); }
      if (!repository.actOnLoan) return send(503, { error: 'LOAN_WORKFLOW_UNAVAILABLE' });
      try { const loan = await repository.actOnLoan(decodeURIComponent(loanActionMatch[1]), actor.id, body?.action, body?.reason); return send(200, { loan }); }
      catch (error) { const code = error.message || 'LOAN_ACTION_FAILED'; return send(code === 'LOAN_NOT_FOUND' ? 404 : code === 'FORBIDDEN' ? 403 : 409, { error: code }); }
    }
    if (req.method === 'GET' && url.pathname === '/api/v1/my/donations') {
      const actor = await authService.authenticate(readBearer(req) ?? readCookie(req.headers?.cookie, 'troc_session'));
      if (!actor) return send(401, { error: 'AUTHENTICATION_REQUIRED' });
      return send(200, { donations: await repository.listMyDonations?.(actor.id) ?? [] });
    }
    const donationRequestMatch = url.pathname.match(/^\/api\/v1\/listings\/([^/]+)\/donation-requests$/);
    if (req.method === 'POST' && donationRequestMatch) {
      const actor = await authService.authenticate(readBearer(req) ?? readCookie(req.headers?.cookie, 'troc_session'));
      if (!actor) return send(401, { error: 'AUTHENTICATION_REQUIRED' });
      if (!repository.createDonationRequest) return send(503, { error: 'DONATION_WORKFLOW_UNAVAILABLE' });
      try { const donation = await repository.createDonationRequest(actor.id, decodeURIComponent(donationRequestMatch[1])); return send(201, { donation }); }
      catch (error) { const code = error.message || 'DONATION_REQUEST_FAILED'; return send(code === 'DONATION_LISTING_UNAVAILABLE' ? 404 : 409, { error: code }); }
    }
    const donationActionMatch = url.pathname.match(/^\/api\/v1\/donations\/([^/]+)\/actions$/);
    if (req.method === 'POST' && donationActionMatch) {
      const actor = await authService.authenticate(readBearer(req) ?? readCookie(req.headers?.cookie, 'troc_session'));
      if (!actor) return send(401, { error: 'AUTHENTICATION_REQUIRED' });
      let body; try { body = await readJson(req); } catch (error) { return send(error.code === 'BODY_TOO_LARGE' ? 413 : 400, { error: error.code === 'BODY_TOO_LARGE' ? 'BODY_TOO_LARGE' : 'INVALID_JSON' }); }
      if (!repository.actOnDonation) return send(503, { error: 'DONATION_WORKFLOW_UNAVAILABLE' });
      try { const donation = await repository.actOnDonation(decodeURIComponent(donationActionMatch[1]), actor.id, body?.action, body?.reason); return send(200, { donation }); }
      catch (error) { const code = error.message || 'DONATION_ACTION_FAILED'; return send(code === 'DONATION_NOT_FOUND' ? 404 : code === 'FORBIDDEN' ? 403 : 409, { error: code }); }
    }
    if (req.method === 'GET' && url.pathname === '/api/v1/my/exchanges') {
      const actor = await authService.authenticate(readBearer(req) ?? readCookie(req.headers?.cookie, 'troc_session'));
      if (!actor) return send(401, { error: 'AUTHENTICATION_REQUIRED' });
      const exchanges = await repository.listMyWorkflowExchanges?.(actor.id) ?? [];
      return send(200, { exchanges });
    }
    if (req.method === 'POST' && url.pathname === '/api/v1/exchanges') {
      const actor = await authService.authenticate(readBearer(req) ?? readCookie(req.headers?.cookie, 'troc_session'));
      if (!actor) return send(401, { error: 'AUTHENTICATION_REQUIRED' });
      let body; try { body = await readJson(req); } catch (error) { return send(error.code === 'BODY_TOO_LARGE' ? 413 : 400, { error: error.code === 'BODY_TOO_LARGE' ? 'BODY_TOO_LARGE' : 'INVALID_JSON' }); }
      try { const exchange = await repository.createExchange(actor.id, body ?? {}); return send(201, { exchange }); }
      catch (error) { return send(409, { error: error.message || 'EXCHANGE_CREATION_FAILED' }); }
    }
    const messageEventsMatch = url.pathname.match(/^\/api\/v1\/exchanges\/([^/]+)\/messages\/events$/);
    if (req.method === 'GET' && messageEventsMatch) {
      const actor = await authService.authenticate(readBearer(req) ?? readCookie(req.headers?.cookie, 'troc_session'));
      if (!actor) return send(401, { error: 'AUTHENTICATION_REQUIRED' });
      if (typeof repository.subscribeExchangeMessages !== 'function') return send(501, { error: 'REALTIME_NOT_AVAILABLE' });
      const exchangeId = decodeURIComponent(messageEventsMatch[1]);
      let streamReady = false;
      const pendingEvents = [];
      let unsubscribe;
      try {
        unsubscribe = await repository.subscribeExchangeMessages(exchangeId, actor.id, event => {
          if (!streamReady) pendingEvents.push(event);
          else if (!res.destroyed && !res.writableEnded) res.write(`event: message\ndata: ${JSON.stringify(event)}\n\n`);
        });
      } catch (error) {
        const code = error.message || 'MESSAGE_STREAM_FAILED';
        return send(code === 'EXCHANGE_NOT_FOUND' ? 404 : code === 'NOT_A_PARTICIPANT' ? 403 : 503, { error: code });
      }
      res.writeHead(200, securityHeaders({ 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-cache, no-transform', connection: 'keep-alive', 'x-accel-buffering': 'no' }));
      res.write(': connected\n\n');
      streamReady = true;
      for (const event of pendingEvents.splice(0)) res.write(`event: message\ndata: ${JSON.stringify(event)}\n\n`);
      const heartbeat = setInterval(async () => {
        if (res.destroyed || res.writableEnded) return;
        try {
          const current = await repository.findUserById?.(actor.id);
          if (current && current.accountStatus !== 'ACTIVE') {
            res.write('event: access-revoked\ndata: {\"reason\":\"ACCOUNT_NOT_ACTIVE\"}\n\n');
            res.end();
            cleanup();
            return;
          }
          res.write(': keep-alive\n\n');
        } catch { /* transient repository failure: do not leak message content */ }
      }, 25_000);
      heartbeat.unref?.();
      const cleanup = () => { clearInterval(heartbeat); void unsubscribe?.(); };
      res.on?.('close', cleanup);
      req.on?.('aborted', cleanup);
      return;
    }
    const messageReadsMatch = url.pathname.match(/^\/api\/v1\/exchanges\/([^/]+)\/messages\/(\d+)\/reads$/);
    if (messageReadsMatch && req.method === 'GET') {
      const actor = await authService.authenticate(readBearer(req) ?? readCookie(req.headers?.cookie, 'troc_session'));
      if (!actor) return send(401, { error: 'AUTHENTICATION_REQUIRED' });
      try {
        const reads = await repository.listExchangeMessageReads(decodeURIComponent(messageReadsMatch[1]), actor.id, messageReadsMatch[2]);
        return send(200, { reads });
      } catch (error) {
        const code = error.message || 'MESSAGE_READS_FAILED';
        return send(code === 'EXCHANGE_NOT_FOUND' ? 404 : code === 'NOT_A_PARTICIPANT' || code === 'READ_RECEIPTS_FORBIDDEN' ? 403 : 404, { error: code });
      }
    }
    const markReadsMatch = url.pathname.match(/^\/api\/v1\/exchanges\/([^/]+)\/messages\/read$/);
    if (markReadsMatch && req.method === 'POST') {
      const actor = await authService.authenticate(readBearer(req) ?? readCookie(req.headers?.cookie, 'troc_session'));
      if (!actor) return send(401, { error: 'AUTHENTICATION_REQUIRED' });
      let body; try { body = await readJson(req); } catch { return send(400, { error: 'INVALID_JSON' }); }
      try {
        const reads = await repository.markExchangeMessagesRead(decodeURIComponent(markReadsMatch[1]), actor.id, body?.messageIds);
        return send(200, { reads });
      } catch (error) {
        const code = error.message || 'MARK_READ_FAILED';
        return send(code === 'EXCHANGE_NOT_FOUND' ? 404 : code === 'NOT_A_PARTICIPANT' ? 403 : 400, { error: code });
      }
    }
    const messagesMatch = url.pathname.match(/^\/api\/v1\/exchanges\/([^/]+)\/messages$/);
    if (messagesMatch && (req.method === 'GET' || req.method === 'POST')) {
      const actor = await authService.authenticate(readBearer(req) ?? readCookie(req.headers?.cookie, 'troc_session'));
      if (!actor) return send(401, { error: 'AUTHENTICATION_REQUIRED' });
      const exchangeId = decodeURIComponent(messagesMatch[1]);
      if (req.method === 'GET') {
        try {
          const messages = await repository.listExchangeMessages(exchangeId, actor.id, {
            beforeId: url.searchParams.get('beforeId') || null,
            limit: url.searchParams.get('limit') || 50
          });
          return send(200, { messages });
        } catch (error) {
          const code = error.message || 'MESSAGE_HISTORY_FAILED';
          return send(code === 'EXCHANGE_NOT_FOUND' ? 404 : code === 'NOT_A_PARTICIPANT' ? 403 : 400, { error: code });
        }
      }
      let body; try { body = await readJson(req); } catch (error) { return send(error.code === 'BODY_TOO_LARGE' ? 413 : 400, { error: error.code === 'BODY_TOO_LARGE' ? 'BODY_TOO_LARGE' : 'INVALID_JSON' }); }
      try {
        const message = await repository.sendExchangeMessage(exchangeId, actor.id, body?.body);
        return send(201, { message });
      } catch (error) {
        const code = error.message || 'MESSAGE_SEND_FAILED';
        return send(code === 'EXCHANGE_NOT_FOUND' ? 404 : code === 'NOT_A_PARTICIPANT' ? 403 : 409, { error: code });
      }
    }
    const revisionMatch = url.pathname.match(/^\/api\/v1\/exchanges\/([^/]+)\/revision$/);
    if (req.method === 'PUT' && revisionMatch) {
      const actor = await authService.authenticate(readBearer(req) ?? readCookie(req.headers?.cookie, 'troc_session'));
      if (!actor) return send(401, { error: 'AUTHENTICATION_REQUIRED' });
      let body; try { body = await readJson(req); } catch (error) { return send(error.code === 'BODY_TOO_LARGE' ? 413 : 400, { error: error.code === 'BODY_TOO_LARGE' ? 'BODY_TOO_LARGE' : 'INVALID_JSON' }); }
      try { const exchange = await repository.reviseExchange(decodeURIComponent(revisionMatch[1]), actor.id, body ?? {}); return send(200, { exchange }); }
      catch (error) { const code = error.message || 'REVISION_FAILED'; return send(code === 'EXCHANGE_NOT_FOUND' ? 404 : 409, { error: code }); }
    }
    const historyMatch = url.pathname.match(/^\/api\/v1\/exchanges\/([^/]+)\/terms-history$/);
    if (req.method === 'GET' && historyMatch) {
      const actor = await authService.authenticate(readBearer(req) ?? readCookie(req.headers?.cookie, 'troc_session'));
      if (!actor) return send(401, { error: 'AUTHENTICATION_REQUIRED' });
      try { const versions = await repository.getExchangeTermsHistory(decodeURIComponent(historyMatch[1]), actor.id); return send(200, { versions }); }
      catch (error) { return send(error.message === 'NOT_A_PARTICIPANT' ? 403 : 404, { error: error.message || 'HISTORY_FAILED' }); }
    }
    const consentMatch = url.pathname.match(/^\/api\/v1\/exchanges\/([^/]+)\/consent$/);
    if (req.method === 'POST' && consentMatch) {
      const actor = await authService.authenticate(readBearer(req) ?? readCookie(req.headers?.cookie, 'troc_session'));
      if (!actor) return send(401, { error: 'AUTHENTICATION_REQUIRED' });
      let body; try { body = await readJson(req); } catch (error) { return send(error.code === 'BODY_TOO_LARGE' ? 413 : 400, { error: error.code === 'BODY_TOO_LARGE' ? 'BODY_TOO_LARGE' : 'INVALID_JSON' }); }
      try { const exchange = await repository.consentExchange(decodeURIComponent(consentMatch[1]), actor.id, body?.consent); return send(200, { exchange }); }
      catch (error) { return send(409, { error: error.message || 'CONSENT_FAILED' }); }
    }
    const transferMatch = url.pathname.match(/^\/api\/v1\/exchanges\/([^/]+)\/transfers\/([^/]+)\/(hand-over|receipt)$/);
    if (req.method === 'POST' && transferMatch) {
      const actor = await authService.authenticate(readBearer(req) ?? readCookie(req.headers?.cookie, 'troc_session'));
      if (!actor) return send(401, { error: 'AUTHENTICATION_REQUIRED' });
      let body; try { body = await readJson(req); } catch (error) { return send(error.code === 'BODY_TOO_LARGE' ? 413 : 400, { error: error.code === 'BODY_TOO_LARGE' ? 'BODY_TOO_LARGE' : 'INVALID_JSON' }); }
      const exchangeId = decodeURIComponent(transferMatch[1]); const listingId = decodeURIComponent(transferMatch[2]);
      try {
        const result = transferMatch[3] === 'hand-over'
          ? await repository.handOverExchangeListing(exchangeId, listingId, actor.id)
          : await repository.confirmExchangeListingReceipt(exchangeId, listingId, actor.id, body?.received, body?.reason);
        return send(200, { transfer: result });
      } catch (error) {
        const code = error.message || 'TRANSFER_ACTION_FAILED';
        return send(code === 'EXCHANGE_NOT_FOUND' || code === 'TRANSFER_NOT_FOUND' ? 404 : code === 'NOT_TRANSFER_OWNER' || code === 'NOT_TRANSFER_RECIPIENT' ? 403 : 409, { error: code });
      }
    }
    const disputeMatch = url.pathname.match(/^\/api\/v1\/exchanges\/([^/]+)\/dispute$/);
    if (req.method === 'POST' && disputeMatch) {
      const actor = await authService.authenticate(readBearer(req) ?? readCookie(req.headers?.cookie, 'troc_session'));
      if (!actor) return send(401, { error: 'AUTHENTICATION_REQUIRED' });
      let body; try { body = await readJson(req); } catch (error) { return send(error.code === 'BODY_TOO_LARGE' ? 413 : 400, { error: error.code === 'BODY_TOO_LARGE' ? 'BODY_TOO_LARGE' : 'INVALID_JSON' }); }
      try { const exchange = await repository.openExchangeDispute(decodeURIComponent(disputeMatch[1]), actor.id, body?.reason); return send(200, { exchange }); }
      catch (error) { const code = error.message || 'DISPUTE_FAILED'; return send(code === 'EXCHANGE_NOT_FOUND' ? 404 : code === 'NOT_A_PARTICIPANT' ? 403 : 409, { error: code }); }
    }
    const rejectMatch = url.pathname.match(/^\/api\/v1\/exchanges\/([^/]+)\/reject$/);
    if (req.method === 'POST' && rejectMatch) {
      const actor = await authService.authenticate(readBearer(req) ?? readCookie(req.headers?.cookie, 'troc_session'));
      if (!actor) return send(401, { error: 'AUTHENTICATION_REQUIRED' });
      try { const exchange = await repository.rejectExchange(decodeURIComponent(rejectMatch[1]), actor.id); return send(200, { exchange }); }
      catch (error) {
        const code = error.message || 'EXCHANGE_REJECTION_FAILED';
        return send(code === 'EXCHANGE_NOT_FOUND' ? 404 : code === 'NOT_A_PARTICIPANT' ? 403 : 409, { error: code });
      }
    }
    const actionMatch = url.pathname.match(/^\/api\/v1\/exchanges\/([^/]+)\/(start|confirm-completion|cancel)$/);
    if (req.method === 'POST' && actionMatch) {
      const actor = await authService.authenticate(readBearer(req) ?? readCookie(req.headers?.cookie, 'troc_session'));
      if (!actor) return send(401, { error: 'AUTHENTICATION_REQUIRED' });
      const id = decodeURIComponent(actionMatch[1]); const action = actionMatch[2];
      try {
        const exchange = action === 'start' ? await repository.startExchange(id, actor.id) : action === 'confirm-completion' ? await repository.confirmExchangeCompletion(id, actor.id) : await repository.cancelExchange(id, actor.id);
        return send(200, { exchange });
      } catch (error) {
        const code = error.message || 'EXCHANGE_ACTION_FAILED';
        return send(code === 'EXCHANGE_NOT_FOUND' ? 404 : code === 'NOT_A_PARTICIPANT' ? 403 : 409, { error: code });
      }
    }
    const readinessWithdrawalMatch = url.pathname.match(/^\/api\/v1\/exchanges\/([^/]+)\/readiness$/);
    if (req.method === 'POST' && readinessWithdrawalMatch) {
      const actor = await authService.authenticate(readBearer(req) ?? readCookie(req.headers?.cookie, 'troc_session'));
      if (!actor) return send(401, { error: 'AUTHENTICATION_REQUIRED' });
      let body; try { body = await readJson(req); } catch (error) { return send(error.code === 'BODY_TOO_LARGE' ? 413 : 400, { error: error.code === 'BODY_TOO_LARGE' ? 'BODY_TOO_LARGE' : 'INVALID_JSON' }); }
      if (body?.ready !== false) return send(400, { error: 'EXPLICIT_READINESS_WITHDRAWAL_REQUIRED' });
      try { const exchange = await repository.withdrawExchangeReadiness(decodeURIComponent(readinessWithdrawalMatch[1]), actor.id); return send(200, { exchange }); }
      catch (error) { const code = error.message || 'READINESS_WITHDRAWAL_FAILED'; return send(code === 'EXCHANGE_NOT_FOUND' ? 404 : code === 'NOT_A_PARTICIPANT' ? 403 : 409, { error: code }); }
    }
    const transitionMatch = url.pathname.match(/^\/api\/v1\/exchanges\/([^/]+)\/transition$/);
    if (req.method === 'POST' && transitionMatch) {
      const actor = await authService.authenticate(readBearer(req) ?? readCookie(req.headers?.cookie, 'troc_session'));
      if (!actor) return send(401, { error: 'AUTHENTICATION_REQUIRED' });
      let body; try { body = await readJson(req); } catch (error) { return send(error.code === 'BODY_TOO_LARGE' ? 413 : 400, { error: error.code === 'BODY_TOO_LARGE' ? 'BODY_TOO_LARGE' : 'INVALID_JSON' }); }
      if (!body || typeof body.nextState !== 'string') return send(400, { error: 'INVALID_BODY' });
      const exchangeId = decodeURIComponent(transitionMatch[1]);
      // Workflow-managed exchanges may only change through consent/start/complete/cancel routes.
      if (repository.getWorkflowExchange && await repository.getWorkflowExchange(exchangeId)) return send(409, { error: 'WORKFLOW_ACTION_REQUIRED' });
      const exchange = await repository.getExchange(exchangeId);
      if (!exchange) return send(404, { error: 'EXCHANGE_NOT_FOUND' });
      const decision = evaluateTransition(exchange, body.nextState, actor.id);
      if (!decision.allowed) return send(409, { error: decision.code });
      const updated = { ...exchange, state: body.nextState, updatedAt: new Date().toISOString(), events: [...(exchange.events ?? []), { type: 'STATE_CHANGED', state: body.nextState, actorId: actor.id }] };
      await repository.saveExchange(updated);
      return send(200, { exchange: updated });
    }
    return send(404, { error: 'NOT_FOUND' });
  };
}
function readBearer(req) { const h = req.headers?.authorization ?? ''; return h.startsWith('Bearer ') ? h.slice(7) : null; }
function isUnsafeMethod(method) { return ['POST', 'PUT', 'PATCH', 'DELETE'].includes(String(method || '').toUpperCase()); }
function hasSameOrigin(req) {
  const origin = req.headers?.origin;
  const host = req.headers?.host;
  if (typeof origin !== 'string' || !host || origin === 'null') return false;
  let parsed;
  try { parsed = new URL(origin); } catch { return false; }
  if (!['http:', 'https:'].includes(parsed.protocol) || parsed.host.toLowerCase() !== String(host).toLowerCase()) return false;
  const fetchSite = req.headers?.['sec-fetch-site'];
  return fetchSite === undefined || fetchSite === 'same-origin';
}
function readCookie(header = '', name) { for (const part of header.split(';')) { const [k, ...v] = part.trim().split('='); if (k === name) return v.join('=') || null; } return null; }
function securityHeaders(extra = {}) {
  return {
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    'x-frame-options': 'DENY',
    'referrer-policy': 'strict-origin-when-cross-origin',
    'cross-origin-opener-policy': 'same-origin',
    'x-permitted-cross-domain-policies': 'none',
    'permissions-policy': 'camera=(), microphone=()',
    ...extra
  };
}
function readBinary(req, maxBytes) {
  return new Promise((resolve, reject) => {
    const declared = Number(req.headers?.['content-length']);
    if (Number.isFinite(declared) && declared > maxBytes) { const e = new Error('BODY_TOO_LARGE'); e.code = 'BODY_TOO_LARGE'; reject(e); return; }
    const chunks=[]; let size=0; let done=false;
    req.on('data', chunk => { if (done) return; const b=Buffer.isBuffer(chunk)?chunk:Buffer.from(chunk); size += b.length; if(size>maxBytes){done=true; const e=new Error('BODY_TOO_LARGE');e.code='BODY_TOO_LARGE';reject(e);return;} chunks.push(b); });
    req.on('end',()=>{ if(!done) resolve(Buffer.concat(chunks)); });
    req.on('error',e=>{if(!done) reject(e);});
  });
}
function readJson(req) {
  return new Promise((resolve, reject) => {
    const maxBytes = 1_000_000;
    const declaredLength = Number(req.headers?.['content-length']);
    if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
      const error = new Error('BODY_TOO_LARGE'); error.code = 'BODY_TOO_LARGE'; reject(error); return;
    }
    let data = ''; let bytes = 0; let rejected = false;
    req.setEncoding?.('utf8');
    req.on('data', chunk => {
      if (rejected) return;
      bytes += Buffer.byteLength(chunk, 'utf8');
      if (bytes > maxBytes) {
        rejected = true;
        const error = new Error('BODY_TOO_LARGE'); error.code = 'BODY_TOO_LARGE';
        reject(error); return;
      }
      data += chunk;
    });
    req.on('end', () => {
      if (rejected) return;
      try { resolve(data ? JSON.parse(data) : {}); } catch (error) { reject(error); }
    });
    req.on('error', error => { if (!rejected) reject(error); });
  });
}

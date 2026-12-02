import { fail } from '../utils/response.js';
import { checkStaffAccess, loadStaffAccess } from '../settings/permissions.js';

/* Every module router already calls  router.use(authMiddleware, adminOnly).
   The name is kept so no route file has to change, but it is now the access guard:
     - admin        -> always allowed
     - staff login  -> allowed only for the modules / read-edit level given in Settings */
export async function adminOnly(req, res, next) {
  try {
    const user = req.user;
    if (!user) return fail(res, 'Authentication required.', 401);
    if (user.role === 'admin') return next();
    if (user.role !== 'staff') return fail(res, 'Access denied.', 403);

    const staff = await loadStaffAccess(user.id);
    if (!staff || !staff.is_active) {
      return fail(res, 'Your login is disabled. Please contact the admin.', 401);
    }

    const verdict = checkStaffAccess(staff.permissions, req.baseUrl, req.method, req.path);
    if (!verdict.allowed) return fail(res, verdict.message, 403);
    return next();
  } catch (err) {
    return next(err);
  }
}

/* for admin-only screens such as Settings */
export function strictAdminOnly(req, res, next) {
  if (!req.user || req.user.role !== 'admin') return fail(res, 'Admin access required.', 403);
  return next();
}

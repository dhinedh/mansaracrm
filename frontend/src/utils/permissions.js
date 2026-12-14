// src/utils/permissions.js
export function hasStaffAccess(user, allowedStaffRoles) {
  if (!user || user.role !== 'ADMIN') return false;
  const staffRole = String(user.staffRole || 'ADMIN').toUpperCase();
  if (staffRole === 'ADMIN') return true;
  if (!Array.isArray(allowedStaffRoles) || allowedStaffRoles.length === 0) return true;
  return allowedStaffRoles.some(r => String(r || '').toUpperCase() === staffRole);
}

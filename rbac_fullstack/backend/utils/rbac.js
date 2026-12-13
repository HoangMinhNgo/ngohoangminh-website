const Role = require("../models/Role");
const User = require("../models/User");

const missingPermissions = (codes, myPermissions) =>
  [...new Set(codes)].filter((code) => !myPermissions.has(code));

async function isLastSuperAdmin(user) {
  const superAdminRole = await Role.findOne({ code: "super-admin" });
  if (!superAdminRole) return false;

  const hasSuperAdmin = (user.roles || []).some((role) =>
    String(role._id || role) === String(superAdminRole._id)
  );
  if (!hasSuperAdmin) return false;

  const activeCount = await User.countDocuments({
    status: "active",
    roles: superAdminRole._id,
  });
  return activeCount <= 1;
}

function isSelf(actorId, targetId) {
  return String(actorId) === String(targetId);
}

module.exports = { missingPermissions, isLastSuperAdmin, isSelf };

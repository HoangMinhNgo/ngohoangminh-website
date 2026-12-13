const express = require("express");
const bcrypt = require("bcryptjs");
const User = require("../models/User");
const Role = require("../models/Role");
const Permission = require("../models/Permission");
const { authenticate, requirePermission } = require("../middleware/auth");
const { missingPermissions, isLastSuperAdmin, isSelf } = require("../utils/rbac");
const {
  fail, detail, notAllowedFields, isObjectId, parsePaging, parseSort,
  escapeRegex, pageMeta, userView, roleSummary, permissionView,
} = require("../utils/http");

const router = express.Router();
router.use(authenticate);

const PASSWORD_RE = /^(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/;

async function loadUser(req, res, next) {
  const { userId } = req.params;
  const user = isObjectId(userId)
    ? await User.findOne({ _id: userId, status: { $ne: "deleted" } }).populate("roles")
    : null;
  if (!user) return fail(res, 404, "USER_NOT_FOUND", "Không tìm thấy người dùng.");
  req.target = user;
  return next();
}

async function loadRole(req, res, next) {
  const { roleId } = req.params;
  const role = isObjectId(roleId) ? await Role.findById(roleId) : null;
  if (!role) return fail(res, 404, "ROLE_NOT_FOUND", "Không tìm thấy vai trò.");
  req.role = role;
  return next();
}

router.get("/", requirePermission("users:read"), async (req, res) => {
  const q = req.query;
  const details = [];
  const { page, limit } = parsePaging(q, details);
  const sort = parseSort(q.sort || "-createdAt", ["fullName", "email", "createdAt", "lastLoginAt"], details);

  if (q.status && !["active", "locked"].includes(q.status)) {
    details.push(detail("status", "INVALID_VALUE", "status phải là active hoặc locked."));
  }
  if (q.roleId && !isObjectId(q.roleId)) {
    details.push(detail("roleId", "INVALID_VALUE", "roleId phải là ObjectId hợp lệ."));
  }
  if (q.q !== undefined && String(q.q).trim().length < 2) {
    details.push(detail("q", "TOO_SHORT", "q phải có ít nhất 2 ký tự."));
  }
  if (details.length) {
    return fail(res, 400, "INVALID_QUERY_PARAMETER", "Tham số truy vấn không hợp lệ.", details);
  }

  const filter = { status: q.status || { $ne: "deleted" } };
  if (q.roleId) filter.roles = q.roleId;
  if (q.q) {
    const regex = { $regex: escapeRegex(String(q.q).trim()), $options: "i" };
    filter.$or = [{ fullName: regex }, { email: regex }];
  }

  const [items, totalItems] = await Promise.all([
    User.find(filter)
      .sort({ ...sort, _id: 1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate("roles"),
    User.countDocuments(filter),
  ]);

  return res.json({ data: items.map(userView), meta: pageMeta(page, limit, totalItems) });
});

router.post("/", requirePermission("users:create"), async (req, res) => {
  const body = req.body || {};
  const details = notAllowedFields(body, ["email", "fullName", "phone", "password", "roleIds"]);

  if (typeof body.password !== "string" || !body.password) {
    details.push(detail("password", "REQUIRED", "Mật khẩu không được để trống."));
  } else if (!PASSWORD_RE.test(body.password)) {
    details.push(detail("password", "WEAK_PASSWORD", "Mật khẩu tối thiểu 8 ký tự, có chữ hoa, chữ số và ký tự đặc biệt."));
  }
  if (body.roleIds !== undefined) {
    if (!Array.isArray(body.roleIds) || !body.roleIds.every(isObjectId)) {
      details.push(detail("roleIds", "INVALID_VALUE", "roleIds phải là mảng ObjectId hợp lệ."));
    }
  }
  if (details.length) {
    return fail(res, 400, "VALIDATION_ERROR", "Dữ liệu đầu vào không hợp lệ.", details);
  }

  let roles = [];
  const roleIds = [...new Set(body.roleIds || [])];
  if (roleIds.length) {
    if (!req.permissions.has("roles:assign")) {
      return fail(res, 403, "FORBIDDEN", "Gán role khi tạo người dùng cần quyền roles:assign.");
    }
    roles = await Role.find({ _id: { $in: roleIds } });
    if (roles.length !== roleIds.length) {
      return fail(res, 400, "ROLE_NOT_FOUND", "Có role không tồn tại trong roleIds.");
    }
    const requestedPermissions = roles.flatMap((role) => role.permissions);
    const missing = missingPermissions(requestedPermissions, req.permissions);
    if (missing.length) {
      return fail(res, 403, "PRIVILEGE_ESCALATION", `Bạn không có quyền cấp: ${missing.join(", ")}.`);
    }
  } else {
    const memberRole = await Role.findOne({ code: "member" });
    if (!memberRole) return fail(res, 500, "SEED_DATA_MISSING", "Chưa có vai trò mặc định member.");
    roles = [memberRole];
  }

  const email = String(body.email || "").trim().toLowerCase();
  if (email && (await User.exists({ email }))) {
    return fail(res, 409, "EMAIL_ALREADY_EXISTS", "Email đã được sử dụng.");
  }

  const user = await User.create({
    email,
    fullName: body.fullName,
    phone: body.phone == null || body.phone === "" ? null : String(body.phone).trim(),
    passwordHash: await bcrypt.hash(body.password, 10),
    roles: roles.map((role) => role._id),
  });
  await user.populate("roles");
  return res.status(201).location(`${req.baseUrl}/${user._id}`).json(userView(user));
});

router.get("/:userId", requirePermission("users:read"), loadUser, (req, res) => {
  return res.json(userView(req.target));
});

router.patch("/:userId", requirePermission("users:update"), loadUser, async (req, res) => {
  const body = req.body || {};
  const allowed = ["fullName", "phone", "email", "status"];
  const details = notAllowedFields(body, allowed);

  if (body.status !== undefined && !["active", "locked"].includes(body.status)) {
    details.push(detail("status", "INVALID_VALUE", "status chỉ nhận active hoặc locked."));
  }
  if (body.fullName !== undefined && (typeof body.fullName !== "string" || body.fullName.trim().length < 2 || body.fullName.trim().length > 100)) {
    details.push(detail("fullName", "INVALID_VALUE", "Họ tên phải có 2–100 ký tự."));
  }
  if (body.email !== undefined && (typeof body.email !== "string" || !/^\S+@\S+\.\S+$/.test(body.email.trim()))) {
    details.push(detail("email", "INVALID_VALUE", "Email không đúng định dạng."));
  }
  if (details.length) return fail(res, 400, "VALIDATION_ERROR", "Dữ liệu đầu vào không hợp lệ.", details);

  if (body.status === "locked") {
    if (isSelf(req.user._id, req.target._id)) {
      return fail(res, 403, "SELF_ACTION_FORBIDDEN", "Không được tự khóa tài khoản của mình.");
    }
    if (await isLastSuperAdmin(req.target)) {
      return fail(res, 409, "LAST_SUPER_ADMIN", "Không thể khóa Super Admin cuối cùng đang hoạt động.");
    }
  }

  if (body.email !== undefined) {
    const email = body.email.trim().toLowerCase();
    if (await User.exists({ email, _id: { $ne: req.target._id } })) {
      return fail(res, 409, "EMAIL_ALREADY_EXISTS", "Email đã được sử dụng.");
    }
    req.target.email = email;
  }
  if (body.fullName !== undefined) req.target.fullName = body.fullName.trim();
  if (body.phone !== undefined) req.target.phone = body.phone == null || String(body.phone).trim() === "" ? null : String(body.phone).trim();
  if (body.status !== undefined) req.target.status = body.status;

  await req.target.save();
  await req.target.populate("roles");
  return res.json(userView(req.target));
});

router.delete("/:userId", requirePermission("users:delete"), loadUser, async (req, res) => {
  if (isSelf(req.user._id, req.target._id)) {
    return fail(res, 403, "SELF_ACTION_FORBIDDEN", "Không được tự xóa tài khoản của mình.");
  }
  if (await isLastSuperAdmin(req.target)) {
    return fail(res, 409, "LAST_SUPER_ADMIN", "Không thể xóa Super Admin cuối cùng đang hoạt động.");
  }
  req.target.status = "deleted";
  await req.target.save();
  return res.status(204).end();
});

router.get("/:userId/roles", requirePermission("users:read"), loadUser, (req, res) => {
  const roles = (req.target.roles || []).map(roleSummary);
  return res.json({ data: roles, meta: { totalItems: roles.length } });
});

router.get("/:userId/permissions", requirePermission("users:read"), loadUser, (req, res) => {
  const sources = new Map();
  for (const role of req.target.roles || []) {
    for (const code of role.permissions || []) {
      if (!sources.has(code)) sources.set(code, []);
      sources.get(code).push(roleSummary(role));
    }
  }
  const data = [...sources.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([code, roles]) => ({ code, roles }));
  return res.json({ data, meta: { totalItems: data.length } });
});

router.put("/:userId/roles/:roleId", requirePermission("roles:assign"), loadUser, loadRole, async (req, res) => {
  const missing = missingPermissions(req.role.permissions, req.permissions);
  if (missing.length) {
    return fail(res, 403, "PRIVILEGE_ESCALATION", `Không thể gán role '${req.role.code}' vì bạn không có quyền: ${missing.join(", ")}.`);
  }
  await User.updateOne({ _id: req.target._id }, { $addToSet: { roles: req.role._id } });
  return res.status(204).end();
});

router.delete("/:userId/roles/:roleId", requirePermission("roles:assign"), loadUser, loadRole, async (req, res) => {
  if (isSelf(req.user._id, req.target._id)) {
    return fail(res, 403, "SELF_ACTION_FORBIDDEN", "Không được tự gỡ vai trò của mình.");
  }
  const missing = missingPermissions(req.role.permissions, req.permissions);
  if (missing.length) {
    return fail(res, 403, "PRIVILEGE_ESCALATION", `Không thể gỡ role '${req.role.code}' vì thao tác này nằm ngoài phạm vi quyền của bạn: ${missing.join(", ")}.`);
  }
  const hasRole = (req.target.roles || []).some((role) => String(role._id) === String(req.role._id));
  if (hasRole && req.role.code === "super-admin" && await isLastSuperAdmin(req.target)) {
    return fail(res, 409, "LAST_SUPER_ADMIN", "Không thể gỡ Super Admin cuối cùng đang hoạt động.");
  }
  await User.updateOne({ _id: req.target._id }, { $pull: { roles: req.role._id } });
  return res.status(204).end();
});

module.exports = router;

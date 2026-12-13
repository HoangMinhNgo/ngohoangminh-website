const express = require("express");
const User = require("../models/User");
const Role = require("../models/Role");
const Permission = require("../models/Permission");
const { authenticate, requirePermission } = require("../middleware/auth");
const { missingPermissions } = require("../utils/rbac");
const {
  fail, detail, notAllowedFields, isObjectId, parsePaging, parseSort,
  escapeRegex, pageMeta, roleView, userView, permissionView,
} = require("../utils/http");

const router = express.Router();
router.use(authenticate);

async function loadRole(req, res, next) {
  const role = isObjectId(req.params.roleId) ? await Role.findById(req.params.roleId) : null;
  if (!role) return fail(res, 404, "ROLE_NOT_FOUND", "Không tìm thấy vai trò.");
  req.targetRole = role;
  return next();
}

async function validatePermissions(codes) {
  if (!Array.isArray(codes) || !codes.every((code) => typeof code === "string")) {
    return {
      status: 400,
      code: "VALIDATION_ERROR",
      message: "permissions phải là mảng mã quyền.",
      details: [detail("permissions", "INVALID_TYPE", "permissions phải là mảng mã quyền.")],
    };
  }
  const unique = [...new Set(codes)];
  const knownRows = await Permission.find({ code: { $in: unique } });
  const known = new Set(knownRows.map((permission) => permission.code));
  const unknown = unique.filter((code) => !known.has(code));
  if (unknown.length) {
    return {
      status: 400,
      code: "PERMISSION_NOT_FOUND",
      message: "Danh sách quyền chứa mã không tồn tại.",
      details: unknown.map((code) => detail("permissions", "NOT_FOUND", `Quyền '${code}' không tồn tại.`)),
    };
  }
  return null;
}

router.get("/", requirePermission("roles:read"), async (req, res) => {
  const query = req.query;
  const details = [];
  const { page, limit } = parsePaging(query, details);
  const sort = parseSort(query.sort || "name", ["name", "code", "createdAt"], details, "name");
  if (query.q !== undefined && String(query.q).trim().length < 2) {
    details.push(detail("q", "TOO_SHORT", "q phải có ít nhất 2 ký tự."));
  }
  if (details.length) return fail(res, 400, "INVALID_QUERY_PARAMETER", "Tham số truy vấn không hợp lệ.", details);

  const filter = {};
  if (query.q) {
    const regex = { $regex: escapeRegex(String(query.q).trim()), $options: "i" };
    filter.$or = [{ name: regex }, { code: regex }];
  }
  const [roles, totalItems] = await Promise.all([
    Role.find(filter).sort({ ...sort, _id: 1 }).skip((page - 1) * limit).limit(limit),
    Role.countDocuments(filter),
  ]);
  const counts = await Promise.all(
    roles.map((role) => User.countDocuments({ roles: role._id, status: { $ne: "deleted" } }))
  );
  return res.json({
    data: roles.map((role, index) => roleView(role, counts[index])),
    meta: pageMeta(page, limit, totalItems),
  });
});

router.post("/", requirePermission("roles:create"), async (req, res) => {
  const body = req.body || {};
  const details = notAllowedFields(body, ["code", "name", "description", "permissions"]);
  if (typeof body.code !== "string" || !/^[a-z][a-z0-9-]{2,49}$/.test(body.code.trim())) {
    details.push(detail("code", "INVALID_VALUE", "Mã role phải gồm 3–50 ký tự, bắt đầu bằng chữ thường."));
  }
  if (typeof body.name !== "string" || body.name.trim().length < 2 || body.name.trim().length > 100) {
    details.push(detail("name", "INVALID_VALUE", "Tên role phải có 2–100 ký tự."));
  }
  if (body.permissions !== undefined && !Array.isArray(body.permissions)) {
    details.push(detail("permissions", "INVALID_TYPE", "permissions phải là mảng."));
  }
  if (details.length) return fail(res, 400, "VALIDATION_ERROR", "Dữ liệu đầu vào không hợp lệ.", details);

  const permissions = body.permissions || [];
  const permissionError = await validatePermissions(permissions);
  if (permissionError) return fail(res, permissionError.status, permissionError.code, permissionError.message, permissionError.details);
  const missing = missingPermissions(permissions, req.permissions);
  if (missing.length) return fail(res, 403, "PRIVILEGE_ESCALATION", `Bạn không có quyền cấp: ${missing.join(", ")}.`);

  const code = body.code.trim().toLowerCase();
  if (await Role.exists({ code })) return fail(res, 409, "ROLE_CODE_EXISTS", "Mã vai trò đã tồn tại.");
  const role = await Role.create({
    code,
    name: body.name.trim(),
    description: body.description == null ? null : String(body.description).trim(),
    permissions: [...new Set(permissions)],
  });
  return res.status(201).location(`${req.baseUrl}/${role._id}`).json(roleView(role, 0));
});

router.get("/:roleId", requirePermission("roles:read"), loadRole, async (req, res) => {
  const userCount = await User.countDocuments({ roles: req.targetRole._id, status: { $ne: "deleted" } });
  return res.json(roleView(req.targetRole, userCount));
});

router.patch("/:roleId", requirePermission("roles:update"), loadRole, async (req, res) => {
  const body = req.body || {};
  const details = notAllowedFields(body, ["name", "description"]);
  if (body.name !== undefined && (typeof body.name !== "string" || body.name.trim().length < 2 || body.name.trim().length > 100)) {
    details.push(detail("name", "INVALID_VALUE", "Tên role phải có 2–100 ký tự."));
  }
  if (details.length) return fail(res, 400, "VALIDATION_ERROR", "Dữ liệu đầu vào không hợp lệ.", details);
  if (body.name !== undefined) req.targetRole.name = body.name.trim();
  if (body.description !== undefined) req.targetRole.description = body.description == null ? null : String(body.description).trim();
  await req.targetRole.save();
  return res.json(roleView(req.targetRole));
});

router.delete("/:roleId", requirePermission("roles:delete"), loadRole, async (req, res) => {
  if (req.targetRole.isSystem) {
    return fail(res, 409, "SYSTEM_ROLE_PROTECTED", "Không thể xóa vai trò hệ thống.");
  }
  const userCount = await User.countDocuments({ roles: req.targetRole._id, status: { $ne: "deleted" } });
  if (userCount > 0) {
    return fail(res, 409, "ROLE_IN_USE", "Không thể xóa vai trò đang được gán cho người dùng.");
  }
  await Role.deleteOne({ _id: req.targetRole._id });
  return res.status(204).end();
});

router.get("/:roleId/permissions", requirePermission("roles:read"), loadRole, async (req, res) => {
  const permissions = await Permission.find({ code: { $in: req.targetRole.permissions } }).sort({ resource: 1, code: 1 });
  const data = permissions.map(permissionView);
  return res.json({ data, meta: { totalItems: data.length } });
});

router.put("/:roleId/permissions", requirePermission("roles:update"), loadRole, async (req, res) => {
  const body = req.body || {};
  const details = notAllowedFields(body, ["permissions"]);
  if (!Array.isArray(body.permissions)) details.push(detail("permissions", "INVALID_TYPE", "permissions phải là mảng mã quyền."));
  if (details.length) return fail(res, 400, "VALIDATION_ERROR", "Dữ liệu đầu vào không hợp lệ.", details);
  if (req.targetRole.isSystem) {
    return fail(res, 409, "SYSTEM_ROLE_PROTECTED", "Không thể thay đổi bộ quyền của vai trò hệ thống.");
  }

  const permissionError = await validatePermissions(body.permissions);
  if (permissionError) return fail(res, permissionError.status, permissionError.code, permissionError.message, permissionError.details);

  const nextPermissions = [...new Set(body.permissions)];
  const changedPermissions = new Set([
    ...req.targetRole.permissions.filter((code) => !nextPermissions.includes(code)),
    ...nextPermissions.filter((code) => !req.targetRole.permissions.includes(code)),
  ]);
  const missing = missingPermissions([...changedPermissions], req.permissions);
  if (missing.length) {
    return fail(res, 403, "PRIVILEGE_ESCALATION", `Bạn không có quyền thêm/bớt: ${missing.join(", ")}.`);
  }

  req.targetRole.permissions = nextPermissions;
  await req.targetRole.save();
  return res.json(roleView(req.targetRole));
});

router.get("/:roleId/users", requirePermission("roles:read"), loadRole, async (req, res) => {
  const details = [];
  const { page, limit } = parsePaging(req.query, details);
  if (details.length) return fail(res, 400, "INVALID_QUERY_PARAMETER", "Tham số truy vấn không hợp lệ.", details);
  const filter = { roles: req.targetRole._id, status: { $ne: "deleted" } };
  const [users, totalItems] = await Promise.all([
    User.find(filter).sort({ fullName: 1, _id: 1 }).skip((page - 1) * limit).limit(limit).populate("roles"),
    User.countDocuments(filter),
  ]);
  return res.json({ data: users.map(userView), meta: pageMeta(page, limit, totalItems) });
});

module.exports = router;

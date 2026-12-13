require("dotenv").config();
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const Permission = require("./models/Permission");
const Role = require("./models/Role");
const User = require("./models/User");

const PERMISSIONS = [
  ["users:read", "Xem danh sách và chi tiết người dùng"],
  ["users:create", "Tạo người dùng"],
  ["users:update", "Sửa thông tin, khóa/mở khóa người dùng"],
  ["users:delete", "Xóa người dùng"],
  ["roles:read", "Xem vai trò và quyền của vai trò"],
  ["roles:create", "Tạo vai trò"],
  ["roles:update", "Sửa vai trò, thay bộ quyền của vai trò"],
  ["roles:delete", "Xóa vai trò"],
  ["roles:assign", "Gán/gỡ vai trò cho người dùng"],
  ["permissions:read", "Xem danh mục quyền"],
].map(([code, description]) => ({
  code,
  resource: code.split(":")[0],
  action: code.split(":")[1],
  description,
}));

const ALL = PERMISSIONS.map((permission) => permission.code);
const ROLES = [
  { code: "super-admin", name: "Quản trị viên tối cao", isSystem: true, permissions: ALL },
  {
    code: "user-manager",
    name: "Quản lý người dùng",
    isSystem: true,
    permissions: ["users:read", "users:create", "users:update", "roles:read", "roles:assign", "permissions:read"],
  },
  {
    code: "auditor",
    name: "Kiểm toán viên",
    isSystem: true,
    permissions: ["users:read", "roles:read", "permissions:read"],
  },
  { code: "member", name: "Thành viên", isSystem: true, permissions: [] },
  {
    code: "tro-giang",
    name: "Trợ giảng",
    description: "Vai trò tùy chỉnh mẫu để minh họa việc tạo và gán Role.",
    isSystem: false,
    permissions: ["users:read", "roles:read"],
  },
];

function requiredEnv(name, fallback) {
  return String(process.env[name] || fallback || "").trim();
}

async function run() {
  if (!process.env.MONGODB_URI) throw new Error("Thiếu MONGODB_URI trong .env");

  const users = [
    {
      key: "super-admin",
      email: requiredEnv("SEED_ADMIN_EMAIL", "admin@example.com").toLowerCase(),
      fullName: requiredEnv("SEED_ADMIN_NAME", "Super Admin Demo"),
      password: requiredEnv("SEED_ADMIN_PASSWORD", "Admin@2026"),
      roleCodes: ["super-admin"],
    },
    {
      key: "user-manager",
      email: requiredEnv("SEED_MANAGER_EMAIL", "manager@example.com").toLowerCase(),
      fullName: requiredEnv("SEED_MANAGER_NAME", "User Manager Demo"),
      password: requiredEnv("SEED_MANAGER_PASSWORD", "Manager@2026"),
      roleCodes: ["user-manager"],
    },
    {
      key: "auditor",
      email: requiredEnv("SEED_AUDITOR_EMAIL", "auditor@example.com").toLowerCase(),
      fullName: requiredEnv("SEED_AUDITOR_NAME", "Auditor Demo"),
      password: requiredEnv("SEED_AUDITOR_PASSWORD", "Auditor@2026"),
      roleCodes: ["auditor"],
    },
    {
      key: "member",
      email: requiredEnv("SEED_MEMBER_EMAIL", "member@example.com").toLowerCase(),
      fullName: requiredEnv("SEED_MEMBER_NAME", "Member Demo"),
      password: requiredEnv("SEED_MEMBER_PASSWORD", "Member@2026"),
      // Gán thêm role tùy chỉnh để thỏa dữ liệu tối thiểu trong đề.
      roleCodes: ["member", "tro-giang"],
    },
  ];

  await mongoose.connect(process.env.MONGODB_URI);
  console.log("Connected to MongoDB for seeding.");
  console.warn("WARNING: seed.js sẽ XÓA dữ liệu hiện có trong Permission, Role, User của database được cấu hình.");

  await Promise.all([
    Permission.deleteMany({}),
    Role.deleteMany({}),
    User.deleteMany({}),
  ]);
  await Promise.all([Permission.init(), Role.init(), User.init()]);

  await Permission.insertMany(PERMISSIONS);
  const roleDocs = await Role.insertMany(ROLES);
  const roleByCode = Object.fromEntries(roleDocs.map((role) => [role.code, role]));

  const createdUsers = [];
  for (const item of users) {
    const missing = item.roleCodes.filter((code) => !roleByCode[code]);
    if (missing.length) throw new Error(`Thiếu Role seed: ${missing.join(", ")}`);
    const passwordHash = await bcrypt.hash(item.password, 10);
    const user = await User.create({
      email: item.email,
      fullName: item.fullName,
      phone: null,
      passwordHash,
      status: "active",
      roles: item.roleCodes.map((code) => roleByCode[code]._id),
    });
    createdUsers.push({ key: item.key, id: String(user._id), email: user.email, fullName: user.fullName });
  }

  console.log(`Seed complete: ${PERMISSIONS.length} permissions, ${roleDocs.length} roles, ${createdUsers.length} users.`);
  console.table(createdUsers);
  console.log("Role IDs:");
  console.table(roleDocs.map((role) => ({ code: role.code, id: String(role._id), isSystem: role.isSystem })));
  await mongoose.disconnect();
}

run().catch(async (error) => {
  console.error("Seed failed:", error.message);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});

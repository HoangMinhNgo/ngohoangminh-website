require("dotenv").config();
const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");
const { fail, detail } = require("./utils/http");

const app = express();
app.disable("x-powered-by");

const allowedOrigins = (process.env.CORS_ORIGINS || "")
  .split(",")
  .map((value) => value.trim().replace(/\/+$/, ""))
  .filter(Boolean);

app.use(cors({
  origin(origin, callback) {
    // Requests không có Origin (Postman/cURL/health checks) vẫn được xử lý.
    if (!origin || allowedOrigins.includes(origin.replace(/\/+$/, ""))) return callback(null, true);
    return callback(null, false);
  },
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Authorization", "Content-Type", "X-Request-ID"],
  exposedHeaders: ["Location"],
  maxAge: 600,
}));
app.use(express.json({ limit: "100kb" }));

app.get("/health", (req, res) => res.json({ status: "ok" }));
app.use("/api/v1", require("./routes/auth"));
app.use("/api/v1/users", require("./routes/users"));
app.use("/api/v1/roles", require("./routes/roles"));
app.use("/api/v1/permissions", require("./routes/permissions"));

app.use((req, res) => fail(res, 404, "ENDPOINT_NOT_FOUND", `Không có endpoint ${req.method} ${req.path}.`));

app.use((err, req, res, next) => {
  if (err.type === "entity.parse.failed") {
    return fail(res, 400, "MALFORMED_JSON", "Body không phải JSON hợp lệ.");
  }
  if (err.name === "ValidationError") {
    const details = Object.values(err.errors).map((error) =>
      detail(error.path, error.kind === "required" ? "REQUIRED" : "INVALID_VALUE", error.message)
    );
    return fail(res, 400, "VALIDATION_ERROR", "Dữ liệu đầu vào không hợp lệ.", details);
  }
  if (err.code === 11000) {
    const keys = Object.keys(err.keyPattern || {});
    if (keys.includes("email")) return fail(res, 409, "EMAIL_ALREADY_EXISTS", "Email đã được sử dụng.");
    if (keys.includes("code")) return fail(res, 409, "ROLE_CODE_EXISTS", "Mã vai trò đã tồn tại.");
    return fail(res, 409, "CONFLICT", "Dữ liệu bị trùng.");
  }
  console.error(err);
  return fail(res, 500, "INTERNAL_ERROR", "Đã có lỗi phía server. Vui lòng thử lại sau.");
});

const PORT = Number(process.env.PORT || 3001);

async function start() {
  if (!process.env.MONGODB_URI) throw new Error("Thiếu MONGODB_URI trong file .env");
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
    throw new Error("JWT_SECRET phải có ít nhất 32 ký tự.");
  }
  await mongoose.connect(process.env.MONGODB_URI);
  console.log("Connected to MongoDB");
  app.listen(PORT, () => console.log(`RBAC API running at http://localhost:${PORT}`));
}

start().catch((error) => {
  console.error("Startup failed:", error.message);
  process.exit(1);
});

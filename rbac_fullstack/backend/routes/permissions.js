const express = require("express");
const Permission = require("../models/Permission");
const { authenticate, requirePermission } = require("../middleware/auth");
const { fail, permissionView } = require("../utils/http");

const router = express.Router();
router.use(authenticate);

router.get("/", requirePermission("permissions:read"), async (req, res) => {
  const filter = {};
  if (req.query.resource) filter.resource = String(req.query.resource);
  const permissions = await Permission.find(filter).sort({ resource: 1, code: 1 });
  const data = permissions.map(permissionView);
  return res.json({ data, meta: { totalItems: data.length } });
});

module.exports = router;

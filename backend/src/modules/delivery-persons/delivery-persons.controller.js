// src/modules/delivery-persons/delivery-persons.controller.js
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const prisma = require('../../config/database');
const { logAudit } = require('../../utils/auditLogger');

const formatDeliveryUser = (u) => ({
  id: String(u._id || u.id),
  employeeId: u.employeeId || '',
  username: u.username || '',
  name: u.name || '',
  phone: u.phone || '',
  email: u.email || '',
  address: u.address || '',
  profilePhoto: u.profilePhoto || '',
  role: u.role,
  isActive: u.isActive !== false,
  lastLogin: u.lastLogin || null,
  createdAt: u.createdAt || null,
  updatedAt: u.updatedAt || null
});

const generateNextEmployeeId = async (UserModel) => {
  const existing = await UserModel.find({ employeeId: /^DEL-\d+$/i })
    .select('employeeId')
    .lean();
  let maxNum = 0;
  for (const row of existing) {
    const match = String(row.employeeId || '').match(/^DEL-(\d+)$/i);
    if (match) {
      const n = parseInt(match[1], 10);
      if (!isNaN(n) && n > maxNum) maxNum = n;
    }
  }
  return `DEL-${String(maxNum + 1).padStart(3, '0')}`;
};

exports.listDeliveryPersons = async (req, res, next) => {
  try {
    const { status = 'all', search = '' } = req.query;
    const UserModel = mongoose.model('User');

    const query = { role: 'DELIVERY_PERSON' };
    if (status === 'active') query.isActive = true;
    else if (status === 'inactive') query.isActive = false;

    if (search && String(search).trim()) {
      const q = new RegExp(String(search).trim(), 'i');
      query.$or = [
        { name: q },
        { employeeId: q },
        { username: q },
        { phone: q },
        { email: q }
      ];
    }

    const users = await UserModel.find(query)
      .select('-password -passwordReset -resetExpiry')
      .sort({ createdAt: -1 })
      .lean();

    const formatted = users.map(formatDeliveryUser);

    // Attach delivery summary counts gracefully if DispatchOrder model exists
    const DispatchOrder = mongoose.models.DispatchOrder;
    const statsByEmp = new Map();
    if (DispatchOrder && formatted.length > 0) {
      const empIds = formatted.map(u => new mongoose.Types.ObjectId(u.id));
      const agg = await DispatchOrder.aggregate([
        { $match: { assignedEmployeeId: { $in: empIds } } },
        {
          $group: {
            _id: { empId: '$assignedEmployeeId', status: '$status' },
            count: { $sum: 1 }
          }
        }
      ]).catch(() => []);
      for (const row of agg) {
        const eid = String(row._id.empId);
        if (!statsByEmp.has(eid)) {
          statsByEmp.set(eid, { assigned: 0, inProgress: 0, completed: 0 });
        }
        const entry = statsByEmp.get(eid);
        const st = String(row._id.status || '');
        if (st !== 'CANCELLED') entry.assigned += row.count;
        if (['DELIVERED', 'RECONCILED'].includes(st)) entry.completed += row.count;
        else if (['ASSIGNED', 'STOCK_ALLOCATED', 'STOCK_CONFIRMED', 'OUT_FOR_DELIVERY'].includes(st)) entry.inProgress += row.count;
      }
    }

    const enriched = formatted.map(u => ({
      ...u,
      stats: statsByEmp.get(u.id) || { assigned: 0, inProgress: 0, completed: 0 }
    }));

    res.json({ success: true, data: enriched });
  } catch (error) {
    next(error);
  }
};

exports.createDeliveryPerson = async (req, res, next) => {
  try {
    const UserModel = mongoose.model('User');
    const name = String(req.body.name || req.body.fullName || '').trim();
    const rawUsername = String(req.body.username || req.body.userId || '').trim().toLowerCase();
    const phone = String(req.body.phone || req.body.mobileNumber || '').trim();
    const rawEmail = String(req.body.email || '').trim().toLowerCase();
    const address = String(req.body.address || '').trim();
    const profilePhoto = String(req.body.profilePhoto || '').trim();
    const password = String(req.body.password || '');

    if (!name) return res.status(400).json({ success: false, message: 'Full Name is required' });
    if (!rawUsername || !/^[a-z0-9._-]{3,32}$/.test(rawUsername)) {
      return res.status(400).json({
        success: false,
        message: 'User ID must be 3-32 lowercase letters, numbers, dots, underscores, or hyphens'
      });
    }
    if (!phone) return res.status(400).json({ success: false, message: 'Mobile Number is required' });
    if (!password || password.length < 6) {
      return res.status(400).json({ success: false, message: 'Initial password must be at least 6 characters' });
    }

    const existingUsername = await UserModel.findOne({ username: rawUsername }).lean();
    if (existingUsername) {
      return res.status(400).json({ success: false, message: `User ID "${rawUsername}" is already taken` });
    }

    if (rawEmail) {
      const existingEmail = await UserModel.findOne({ email: rawEmail }).lean();
      if (existingEmail) {
        return res.status(400).json({ success: false, message: `Email "${rawEmail}" is already registered` });
      }
    }

    const employeeId = req.body.employeeId
      ? String(req.body.employeeId).trim().toUpperCase()
      : await generateNextEmployeeId(UserModel);

    const existingEmp = await UserModel.findOne({ employeeId }).lean();
    if (existingEmp) {
      return res.status(400).json({ success: false, message: `Employee ID "${employeeId}" already exists` });
    }

    const hashedPassword = await bcrypt.hash(password, 12);

    const created = await UserModel.create({
      employeeId,
      username: rawUsername,
      name,
      phone,
      email: rawEmail || undefined,
      address,
      profilePhoto,
      password: hashedPassword,
      role: 'DELIVERY_PERSON',
      staffRole: 'VIEWER',
      isActive: req.body.isActive !== false
    });

    await logAudit({
      userId: req.user.id,
      action: 'CREATE_DELIVERY_PERSON',
      entity: 'User',
      entityId: String(created._id),
      recordTitle: `${created.employeeId} - ${created.name}`,
      details: `Created Delivery Person account ${created.username} (${created.employeeId})`,
      newValues: { employeeId: created.employeeId, username: created.username, name: created.name, phone: created.phone },
      req
    });

    res.status(201).json({
      success: true,
      message: `Delivery Person ${created.name} (${created.employeeId}) created`,
      data: formatDeliveryUser(created)
    });
  } catch (error) {
    next(error);
  }
};

exports.updateDeliveryPerson = async (req, res, next) => {
  try {
    const { id } = req.params;
    const UserModel = mongoose.model('User');
    const existing = await UserModel.findOne({ _id: id, role: 'DELIVERY_PERSON' });
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Delivery Person not found' });
    }

    const updates = {};
    if (req.body.name !== undefined || req.body.fullName !== undefined) {
      const nextName = String(req.body.name ?? req.body.fullName).trim();
      if (!nextName) return res.status(400).json({ success: false, message: 'Full Name cannot be empty' });
      updates.name = nextName;
    }
    if (req.body.username !== undefined || req.body.userId !== undefined) {
      const nextUsername = String(req.body.username ?? req.body.userId).trim().toLowerCase();
      if (!/^[a-z0-9._-]{3,32}$/.test(nextUsername)) {
        return res.status(400).json({ success: false, message: 'Invalid User ID format' });
      }
      if (nextUsername !== existing.username) {
        const dup = await UserModel.findOne({ username: nextUsername, _id: { $ne: existing._id } }).lean();
        if (dup) return res.status(400).json({ success: false, message: `User ID "${nextUsername}" is already taken` });
      }
      updates.username = nextUsername;
    }
    if (req.body.phone !== undefined || req.body.mobileNumber !== undefined) {
      updates.phone = String(req.body.phone ?? req.body.mobileNumber).trim();
    }
    if (req.body.email !== undefined) {
      const nextEmail = String(req.body.email || '').trim().toLowerCase();
      if (nextEmail) {
        const dupEmail = await UserModel.findOne({ email: nextEmail, _id: { $ne: existing._id } }).lean();
        if (dupEmail) return res.status(400).json({ success: false, message: `Email "${nextEmail}" is already registered` });
        updates.email = nextEmail;
      } else {
        updates.$unset = { ...(updates.$unset || {}), email: 1 };
      }
    }
    if (req.body.address !== undefined) updates.address = String(req.body.address || '').trim();
    if (req.body.profilePhoto !== undefined) updates.profilePhoto = String(req.body.profilePhoto || '').trim();
    if (req.body.isActive !== undefined) updates.isActive = Boolean(req.body.isActive);

    const { $unset, ...$set } = updates;
    const mongoUpdate = {};
    if (Object.keys($set).length > 0) mongoUpdate.$set = $set;
    if ($unset) mongoUpdate.$unset = $unset;

    const updated = await UserModel.findByIdAndUpdate(existing._id, mongoUpdate, { new: true }).lean();

    await logAudit({
      userId: req.user.id,
      action: 'UPDATE_DELIVERY_PERSON',
      entity: 'User',
      entityId: String(existing._id),
      recordTitle: `${existing.employeeId} - ${updated.name}`,
      details: 'Updated delivery employee details',
      newValues: $set,
      req
    });

    res.json({
      success: true,
      message: 'Delivery Person updated successfully',
      data: formatDeliveryUser(updated)
    });
  } catch (error) {
    next(error);
  }
};

exports.toggleDeliveryPersonStatus = async (req, res, next) => {
  try {
    const { id } = req.params;
    const UserModel = mongoose.model('User');
    const existing = await UserModel.findOne({ _id: id, role: 'DELIVERY_PERSON' });
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Delivery Person not found' });
    }

    const nextActive = req.body.isActive !== undefined ? Boolean(req.body.isActive) : !existing.isActive;
    existing.isActive = nextActive;
    await existing.save();

    await logAudit({
      userId: req.user.id,
      action: nextActive ? 'ACTIVATE_DELIVERY_PERSON' : 'DEACTIVATE_DELIVERY_PERSON',
      entity: 'User',
      entityId: String(existing._id),
      recordTitle: `${existing.employeeId} - ${existing.name}`,
      details: `Account marked ${nextActive ? 'ACTIVE' : 'INACTIVE'}`,
      newValues: { isActive: nextActive },
      req
    });

    res.json({
      success: true,
      message: `Account ${nextActive ? 'activated' : 'deactivated'} successfully`,
      data: formatDeliveryUser(existing)
    });
  } catch (error) {
    next(error);
  }
};

exports.resetDeliveryPersonPassword = async (req, res, next) => {
  try {
    const { id } = req.params;
    const newPassword = String(req.body.newPassword || req.body.password || '');
    if (!newPassword || newPassword.length < 6) {
      return res.status(400).json({ success: false, message: 'New password must be at least 6 characters' });
    }

    const UserModel = mongoose.model('User');
    const existing = await UserModel.findOne({ _id: id, role: 'DELIVERY_PERSON' });
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Delivery Person not found' });
    }

    existing.password = await bcrypt.hash(newPassword, 12);
    await existing.save();

    await logAudit({
      userId: req.user.id,
      action: 'RESET_DELIVERY_PERSON_PASSWORD',
      entity: 'User',
      entityId: String(existing._id),
      recordTitle: `${existing.employeeId} - ${existing.name}`,
      details: 'Admin reset delivery employee password',
      req
    });

    res.json({ success: true, message: `Password reset for ${existing.name} (${existing.employeeId})` });
  } catch (error) {
    next(error);
  }
};

exports.getDeliveryPersonActivity = async (req, res, next) => {
  try {
    const { id } = req.params;
    const UserModel = mongoose.model('User');
    const user = await UserModel.findOne({ _id: id, role: 'DELIVERY_PERSON' })
      .select('-password -passwordReset -resetExpiry')
      .lean();
    if (!user) {
      return res.status(404).json({ success: false, message: 'Delivery Person not found' });
    }

    const DispatchOrder = mongoose.models.DispatchOrder;
    const EmployeeStockCustody = mongoose.models.EmployeeStockCustody;
    const ReturnModel = mongoose.models.Return;
    const AuditLog = mongoose.models.AuditLog;

    const [dispatches, custodyRows, returnsList, auditLogs] = await Promise.all([
      DispatchOrder
        ? DispatchOrder.find({ assignedEmployeeId: user._id }).sort({ scheduledDeliveryDate: -1, createdAt: -1 }).limit(100).lean().catch(() => [])
        : Promise.resolve([]),
      EmployeeStockCustody
        ? EmployeeStockCustody.find({ employeeId: user._id }).populate('productId', 'name sku unit').sort({ updatedAt: -1 }).limit(100).lean().catch(() => [])
        : Promise.resolve([]),
      ReturnModel
        ? ReturnModel.find({ employeeUserId: user._id }).sort({ createdAt: -1 }).limit(100).lean().catch(() => [])
        : Promise.resolve([]),
      AuditLog
        ? AuditLog.find({ $or: [{ userId: user._id }, { entityId: String(user._id) }] }).sort({ createdAt: -1 }).limit(30).lean().catch(() => [])
        : Promise.resolve([])
    ]);

    const assignedDeliveries = dispatches.filter(d => !['DELIVERED', 'RECONCILED', 'CANCELLED'].includes(d.status));
    const completedDeliveries = dispatches.filter(d => ['DELIVERED', 'RECONCILED'].includes(d.status));

    res.json({
      success: true,
      data: {
        employee: formatDeliveryUser(user),
        lastLogin: user.lastLogin || null,
        assignedDeliveries,
        completedDeliveries,
        stockTransactions: custodyRows,
        returnHistory: returnsList,
        auditLogs
      }
    });
  } catch (error) {
    next(error);
  }
};

// backend/src/modules/marketing/marketing.controller.js
const prisma = require('../../config/database');
const mongoose = require('mongoose');
const { logAudit } = require('../../utils/auditLogger');

const getIstTodayBounds = () => {
  const istOffsetMs = 5.5 * 60 * 60 * 1000;
  const nowIst = new Date(Date.now() + istOffsetMs);
  const y = nowIst.getUTCFullYear();
  const m = nowIst.getUTCMonth();
  const d = nowIst.getUTCDate();
  const startOfToday = new Date(Date.UTC(y, m, d, 0, 0, 0, 0) - istOffsetMs);
  const endOfToday = new Date(Date.UTC(y, m, d, 23, 59, 59, 999) - istOffsetMs);
  return { startOfToday, endOfToday };
};

/**
 * GET /api/marketing/events
 * List events with date/status/assignee filtering
 */
exports.getEvents = async (req, res, next) => {
  try {
    res.set('Cache-Control', 'no-store');
    const { 
      status, 
      eventType, 
      month, 
      year, 
      assignedTo, 
      search,
      today,
      view = 'ALL' // 'ALL' or 'MY_EVENTS'
    } = req.query;

    const MarketingEventModel = mongoose.model('MarketingEvent');
    const query = {};
    const andClauses = [];

    if (status && status !== 'ALL') {
      query.status = status;
    }
    if (eventType && eventType !== 'ALL') {
      query.eventType = eventType;
    }

    // Role-based filtering: Sales/Marketing reps see assigned events or events they created
    const isFieldRep = ['SALES', 'SALESPERSON', 'STAFF', 'MARKETING'].includes(String(req.user.role || '').toUpperCase());
    if (view === 'MY_EVENTS' || (isFieldRep && !['ADMIN', 'B2B_MANAGER'].includes(String(req.user.role || '').toUpperCase()))) {
      andClauses.push({
        $or: [
          { assignedUserIds: req.user.id },
          { createdBy: req.user.id }
        ]
      });
    } else if (assignedTo) {
      query.assignedUserIds = assignedTo;
    }

    // Today (IST) / Month / Year filtering (supports multi-day events overlapping target window)
    if (today === 'true') {
      const { startOfToday, endOfToday } = getIstTodayBounds();
      andClauses.push(
        { startDate: { $lte: endOfToday } },
        { $or: [{ endDate: { $gte: startOfToday } }, { endDate: null, startDate: { $gte: startOfToday } }] }
      );
    } else if (month !== undefined && year !== undefined && month !== '' && year !== '') {
      const m = parseInt(month, 10);
      const y = parseInt(year, 10);
      const startOfMonth = new Date(y, m, 1);
      const endOfMonth = new Date(y, m + 1, 0, 23, 59, 59, 999);
      andClauses.push(
        { startDate: { $lte: endOfMonth } },
        { $or: [{ endDate: { $gte: startOfMonth } }, { endDate: null, startDate: { $gte: startOfMonth } }] }
      );
    } else if (year) {
      const y = parseInt(year, 10);
      const startOfYear = new Date(y, 0, 1);
      const endOfYear = new Date(y, 11, 31, 23, 59, 59, 999);
      andClauses.push({ startDate: { $gte: startOfYear, $lte: endOfYear } });
    }

    if (search) {
      andClauses.push({
        $or: [
          { title: new RegExp(search, 'i') },
          { location: new RegExp(search, 'i') },
          { description: new RegExp(search, 'i') },
          { eventType: new RegExp(search, 'i') }
        ]
      });
    }

    if (andClauses.length > 0) {
      query.$and = andClauses;
    }

    const events = await MarketingEventModel.find(query)
      .populate('assignedUserIds', 'name email phone role')
      .populate('createdBy', 'name email role')
      .populate('completedBy', 'name email role')
      .sort({ startDate: 1 })
      .lean();

    // Merge Delivery Workflow Calendar Events cleanly
    const WorkflowCalendarEvent = mongoose.models.WorkflowCalendarEvent;
    let workflowEvents = [];
    if (WorkflowCalendarEvent && req.query.includeWorkflow !== 'false') {
      const wfQuery = {};
      const role = String(req.user.role || '').toUpperCase();
      if (role === 'DELIVERY_PERSON') {
        wfQuery.assignedEmployeeId = req.user.id;
      } else if (role === 'SALESPERSON') {
        wfQuery.$or = [{ salespersonId: req.user.id }, { assignedEmployeeId: req.user.id }];
      } else if (assignedTo) {
        wfQuery.assignedEmployeeId = assignedTo;
      }

      if (today === 'true') {
        const { startOfToday, endOfToday } = getIstTodayBounds();
        wfQuery.eventDate = { $gte: startOfToday, $lte: endOfToday };
      } else if (month !== undefined && year !== undefined && month !== '' && year !== '') {
        const m = parseInt(month, 10);
        const y = parseInt(year, 10);
        wfQuery.eventDate = { $gte: new Date(y, m, 1), $lte: new Date(y, m + 1, 0, 23, 59, 59, 999) };
      } else if (year) {
        const y = parseInt(year, 10);
        wfQuery.eventDate = { $gte: new Date(y, 0, 1), $lte: new Date(y, 11, 31, 23, 59, 59, 999) };
      }
      if (req.query.workflowStatus && req.query.workflowStatus !== 'ALL') {
        wfQuery.status = req.query.workflowStatus;
      }
      if (search) {
        wfQuery.$and = [...(wfQuery.$and || []), {
          $or: [
            { title: new RegExp(search, 'i') },
            { customerName: new RegExp(search, 'i') },
            { description: new RegExp(search, 'i') },
            { eventType: new RegExp(search, 'i') }
          ]
        }];
      }

      const rawWf = await WorkflowCalendarEvent.find(wfQuery)
        .populate('assignedEmployeeId', 'name employeeId username phone role')
        .populate('dispatchId', 'dispatchNo invoiceNo customerName status scheduledDeliveryDate')
        .sort({ eventDate: 1 })
        .limit(200)
        .lean()
        .catch(() => []);

      workflowEvents = rawWf.map(w => ({
        _id: w._id,
        id: String(w._id),
        title: w.title,
        eventType: w.eventType,
        startDate: w.eventDate,
        endDate: w.eventDate,
        location: w.customerName || w.dispatchId?.customerName || 'Logistics Dispatch',
        description: w.description || '',
        status: w.status || 'SCHEDULED',
        assignedUserIds: w.assignedEmployeeId ? [w.assignedEmployeeId] : [],
        isWorkflowEvent: true,
        dispatchId: w.dispatchId?._id ? String(w.dispatchId._id) : (w.dispatchId ? String(w.dispatchId) : null),
        dispatchNo: w.dispatchId?.dispatchNo || '',
        invoiceNo: w.dispatchId?.invoiceNo || '',
        customerName: w.customerName || w.dispatchId?.customerName || ''
      }));
    }

    // Merge Field Sales Follow-Ups & Store Revisit Dates cleanly so every scheduled store follow-up appears on calendars
    let followUpCalendarEvents = [];
    const roleUpper = String(req.user.role || '').toUpperCase();
    const staffRoleUpper = String(req.user.staffRole || '').toUpperCase();
    if (roleUpper !== 'DELIVERY_PERSON' && req.query.includeFollowUps !== 'false') {
      const FollowUpModel = mongoose.models.FollowUp;
      const StoreModel = mongoose.models.Store;
      let dateRange = null;
      if (today === 'true') {
        const { startOfToday, endOfToday } = getIstTodayBounds();
        dateRange = { $gte: startOfToday, $lte: endOfToday };
      } else if (month !== undefined && year !== undefined && month !== '' && year !== '') {
        const m = parseInt(month, 10);
        const y = parseInt(year, 10);
        dateRange = { $gte: new Date(y, m, 1), $lte: new Date(y, m + 1, 0, 23, 59, 59, 999) };
      } else if (year) {
        const y = parseInt(year, 10);
        dateRange = { $gte: new Date(y, 0, 1), $lte: new Date(y, 11, 31, 23, 59, 59, 999) };
      }

      const isAdminScope = ['ADMIN', 'B2B_MANAGER'].includes(roleUpper) || ['ADMIN', 'B2B_MANAGER', 'MARKETING_MANAGER'].includes(staffRoleUpper);
      const seenStoreDateKeys = new Set();

      if (FollowUpModel && (!eventType || eventType === 'ALL' || eventType === 'FOLLOWUP_REVISIT')) {
        const fuQuery = {};
        if (dateRange) fuQuery.dueDate = dateRange;
        if (!isAdminScope || view === 'MY_EVENTS') {
          fuQuery.salespersonId = req.user.id;
        } else if (assignedTo) {
          fuQuery.salespersonId = assignedTo;
        }
        const rawFollowUps = await FollowUpModel.find(fuQuery)
          .populate('storeId', 'name address city phone classification')
          .populate('salespersonId', 'name email phone role')
          .sort({ dueDate: 1 })
          .limit(300)
          .lean()
          .catch(() => []);

        for (const fu of rawFollowUps) {
          if (!fu.dueDate) continue;
          const storeObj = fu.storeId && typeof fu.storeId === 'object' ? fu.storeId : null;
          const storeIdStr = storeObj ? String(storeObj._id || storeObj.id) : (fu.storeId ? String(fu.storeId) : '');
          const dateKey = new Date(fu.dueDate).toISOString().split('T')[0];
          if (storeIdStr) seenStoreDateKeys.add(`${storeIdStr}_${dateKey}`);

          const calStatus = fu.status === 'COMPLETED' ? 'COMPLETED' : 'UPCOMING';
          if (status && status !== 'ALL' && calStatus !== status) continue;

          const storeName = storeObj?.name || 'Retail Store';
          const repObj = fu.salespersonId && typeof fu.salespersonId === 'object' ? fu.salespersonId : null;
          const evTitle = fu.title || `Follow-up: ${storeName}`;
          const evLoc = [storeName, storeObj?.city || storeObj?.address].filter(Boolean).join(' · ');
          const evDesc = [fu.reason ? `Purpose: ${fu.reason}` : '', fu.notes || '', fu.outcomeRemarks ? `Outcome: ${fu.outcomeRemarks}` : ''].filter(Boolean).join(' | ');

          if (search) {
            const qRe = new RegExp(search, 'i');
            if (!qRe.test(evTitle) && !qRe.test(evLoc) && !qRe.test(evDesc)) continue;
          }

          followUpCalendarEvents.push({
            _id: fu._id,
            id: `fu-${fu._id}`,
            title: evTitle,
            eventType: 'FOLLOWUP_REVISIT',
            startDate: fu.dueDate,
            endDate: fu.dueDate,
            location: evLoc || 'Field Visit Follow-Up',
            description: evDesc || 'Scheduled field sales follow-up task',
            status: calStatus,
            assignedUserIds: repObj ? [repObj] : [],
            isWorkflowEvent: true,
            isFollowUpEvent: true,
            storeId: storeIdStr || null,
            followUpId: String(fu._id),
            followUpStatus: fu.status,
            priority: fu.priority || 'MEDIUM'
          });
        }
      }

      if (StoreModel && (!eventType || eventType === 'ALL' || eventType === 'STORE_NEXT_VISIT')) {
        const stQuery = { isActive: { $ne: false }, revisitDate: dateRange || { $ne: null } };
        if (assignedTo && !isAdminScope) {
          stQuery.locationCapturedBy = assignedTo;
        }
        const revisitStores = await StoreModel.find(stQuery)
          .select('name ownerName phone city address revisitDate classification locationCapturedBy')
          .populate('locationCapturedBy', 'name email phone role')
          .sort({ revisitDate: 1 })
          .limit(300)
          .lean()
          .catch(() => []);

        for (const st of revisitStores) {
          if (!st.revisitDate) continue;
          const sid = String(st._id);
          const dateKey = new Date(st.revisitDate).toISOString().split('T')[0];
          if (seenStoreDateKeys.has(`${sid}_${dateKey}`)) continue;

          if (status && status !== 'ALL' && status !== 'UPCOMING') continue;

          const evTitle = `Store Next Visit: ${st.name}`;
          const evLoc = [st.city, st.address].filter(Boolean).join(' · ') || st.name;
          const evDesc = `Next revisit scheduled on store record${st.ownerName ? ` (Contact: ${st.ownerName})` : ''}${st.phone ? ` · Tel: ${st.phone}` : ''}`;

          if (search) {
            const qRe = new RegExp(search, 'i');
            if (!qRe.test(evTitle) && !qRe.test(evLoc) && !qRe.test(evDesc)) continue;
          }

          const repObj = st.locationCapturedBy && typeof st.locationCapturedBy === 'object' ? st.locationCapturedBy : null;
          followUpCalendarEvents.push({
            _id: `revisit-${sid}-${dateKey}`,
            id: `revisit-${sid}-${dateKey}`,
            title: evTitle,
            eventType: 'STORE_NEXT_VISIT',
            startDate: st.revisitDate,
            endDate: st.revisitDate,
            location: evLoc,
            description: evDesc,
            status: 'UPCOMING',
            assignedUserIds: repObj ? [repObj] : [],
            isWorkflowEvent: true,
            isFollowUpEvent: true,
            storeId: sid
          });
        }
      }
    }

    const baseMarketing = roleUpper === 'DELIVERY_PERSON' ? [] : events;
    const combined = [...baseMarketing, ...workflowEvents, ...followUpCalendarEvents].sort(
      (a, b) => new Date(a.startDate) - new Date(b.startDate)
    );

    res.json({
      success: true,
      data: combined
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/marketing/events
 * Create marketing event and notify assigned personnel
 */
exports.createEvent = async (req, res, next) => {
  try {
    const {
      title,
      eventType = 'Promotion',
      startDate,
      endDate,
      location,
      assignedUserIds = [],
      assignedTeam,
      description,
      status = 'UPCOMING'
    } = req.body;

    if (!title || !startDate || !location) {
      return res.status(400).json({
        success: false,
        message: 'Event title, start date, and location are required'
      });
    }

    const MarketingEventModel = mongoose.model('MarketingEvent');

    let validAssignees = Array.isArray(assignedUserIds)
      ? assignedUserIds.filter(id => mongoose.Types.ObjectId.isValid(id))
      : (assignedUserIds && mongoose.Types.ObjectId.isValid(assignedUserIds) ? [assignedUserIds] : []);

    // If a sales/marketing rep schedules an event without picking assignees, auto-assign to themselves
    const isFieldRep = ['SALES', 'SALESPERSON', 'STAFF', 'MARKETING'].includes(String(req.user?.role || '').toUpperCase());
    if (validAssignees.length === 0 && isFieldRep && mongoose.Types.ObjectId.isValid(req.user?.id)) {
      validAssignees = [req.user.id];
    }

    const parsedStart = new Date(startDate);
    let parsedEnd = endDate ? new Date(endDate) : new Date(parsedStart);
    if (!endDate) {
      parsedEnd.setHours(23, 59, 59, 999);
    }

    const event = await MarketingEventModel.create({
      title: title.trim(),
      eventType,
      startDate: parsedStart,
      endDate: parsedEnd,
      location: location.trim(),
      assignedUserIds: validAssignees,
      assignedTeam: assignedTeam ? assignedTeam.trim() : undefined,
      description: description ? description.trim() : '',
      status: status.toUpperCase(),
      createdBy: req.user.id,
      activityHistory: [{
        action: 'CREATED',
        performedBy: req.user.id,
        notes: `Event created by ${req.user.name || 'Admin'}`,
        timestamp: new Date()
      }]
    });

    // Notify assigned users
    if (validAssignees.length > 0) {
      for (const uid of validAssignees) {
        try {
          await prisma.notification.create({
            data: {
              userId: uid,
              type: 'MARKETING_EVENT_ASSIGNED',
              title: `New Marketing Event: ${title}`,
              message: `You have been assigned to "${title}" (${eventType}) scheduled on ${new Date(startDate).toLocaleDateString()} at ${location}.`,
              metadata: { eventId: event._id.toString() }
            }
          });
        } catch (notifErr) {
          console.error('Error creating assignment notification:', notifErr.message);
        }
      }
    }

    await logAudit({
      userId: req.user.id,
      action: 'CREATE',
      entity: 'MarketingEvent',
      entityId: event._id.toString(),
      recordTitle: title,
      details: `Created ${eventType} event scheduled for ${new Date(startDate).toLocaleDateString()}`,
      newValues: event.toObject(),
      req
    });

    const populated = await MarketingEventModel.findById(event._id)
      .populate('assignedUserIds', 'name email phone role')
      .populate('createdBy', 'name email role');

    res.status(201).json({
      success: true,
      message: 'Marketing event created successfully and notifications dispatched',
      data: populated
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/marketing/events/:id
 */
exports.getEventById = async (req, res, next) => {
  try {
    const { id } = req.params;
    const MarketingEventModel = mongoose.model('MarketingEvent');

    const event = await MarketingEventModel.findById(id)
      .populate('assignedUserIds', 'name email phone role')
      .populate('createdBy', 'name email role')
      .populate('completedBy', 'name email role')
      .populate('activityHistory.performedBy', 'name email role');

    if (!event) {
      return res.status(404).json({ success: false, message: 'Event not found' });
    }

    res.json({ success: true, data: event });
  } catch (error) {
    next(error);
  }
};

/**
 * PUT /api/marketing/events/:id
 * Update event details
 */
exports.updateEvent = async (req, res, next) => {
  try {
    const { id } = req.params;
    const MarketingEventModel = mongoose.model('MarketingEvent');

    const event = await MarketingEventModel.findById(id);
    if (!event) {
      return res.status(404).json({ success: false, message: 'Event not found' });
    }

    const oldValues = event.toObject();
    const {
      title,
      eventType,
      startDate,
      endDate,
      location,
      assignedUserIds,
      assignedTeam,
      description,
      status
    } = req.body;

    if (title) event.title = title.trim();
    if (eventType) event.eventType = eventType;
    if (startDate) event.startDate = new Date(startDate);
    if (endDate) event.endDate = new Date(endDate);
    if (location) event.location = location.trim();
    if (assignedTeam !== undefined) event.assignedTeam = assignedTeam;
    if (description !== undefined) event.description = description;
    if (status) event.status = status.toUpperCase();

    if (assignedUserIds) {
      const validAssignees = Array.isArray(assignedUserIds) 
        ? assignedUserIds.filter(uid => mongoose.Types.ObjectId.isValid(uid))
        : [assignedUserIds];
      event.assignedUserIds = validAssignees;
    }

    event.activityHistory.push({
      action: 'UPDATED',
      performedBy: req.user.id,
      notes: `Details updated by ${req.user.name || 'User'}`,
      timestamp: new Date()
    });

    await event.save();

    await logAudit({
      userId: req.user.id,
      action: 'UPDATE',
      entity: 'MarketingEvent',
      entityId: id,
      recordTitle: event.title,
      details: 'Updated marketing event details',
      oldValues,
      newValues: event.toObject(),
      req
    });

    const updated = await MarketingEventModel.findById(id)
      .populate('assignedUserIds', 'name email phone role')
      .populate('createdBy', 'name email role')
      .populate('completedBy', 'name email role');

    res.json({
      success: true,
      message: 'Event updated successfully',
      data: updated
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/marketing/events/:id/complete
 * Mark event completed, add completion notes & store event photos
 */
exports.completeEvent = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { completionNotes = '', photoUrls = [] } = req.body;
    const MarketingEventModel = mongoose.model('MarketingEvent');

    const event = await MarketingEventModel.findById(id);
    if (!event) {
      return res.status(404).json({ success: false, message: 'Event not found' });
    }

    const oldValues = event.toObject();

    // Check uploaded files if sent via multipart form data
    const uploadedPhotos = [];
    if (req.files && Array.isArray(req.files)) {
      req.files.forEach(f => {
        uploadedPhotos.push(`/uploads/${f.filename}`);
      });
    }

    // Combine photos from direct URLs or file uploads
    const allNewPhotos = [...uploadedPhotos];
    if (Array.isArray(photoUrls)) {
      allNewPhotos.push(...photoUrls.filter(Boolean));
    } else if (typeof photoUrls === 'string' && photoUrls.trim()) {
      allNewPhotos.push(photoUrls.trim());
    }

    event.status = 'COMPLETED';
    event.completionNotes = completionNotes.trim();
    event.completedAt = new Date();
    event.completedBy = req.user.id;
    if (allNewPhotos.length > 0) {
      event.photos = [...(event.photos || []), ...allNewPhotos];
    }

    event.activityHistory.push({
      action: 'COMPLETED',
      performedBy: req.user.id,
      notes: `Event completed by ${req.user.name}. Added ${allNewPhotos.length} photo(s).`,
      timestamp: new Date()
    });

    await event.save();

    // Notify admins
    try {
      const admins = await prisma.user.findMany({
        where: { role: 'ADMIN' },
        select: { id: true }
      });
      for (const adm of admins) {
        await prisma.notification.create({
          data: {
            userId: adm.id,
            type: 'MARKETING_EVENT_COMPLETED',
            title: `Event Completed: ${event.title}`,
            message: `${req.user.name || 'Marketing person'} has completed "${event.title}" and uploaded ${allNewPhotos.length} photo(s).`,
            metadata: { eventId: event._id.toString() }
          }
        });
      }
    } catch (e) {
      console.error('Failed to notify admins of event completion:', e.message);
    }

    await logAudit({
      userId: req.user.id,
      action: 'STATUS_CHANGE',
      entity: 'MarketingEvent',
      entityId: id,
      recordTitle: event.title,
      details: `Completed event with ${allNewPhotos.length} photo(s)`,
      oldValues,
      newValues: event.toObject(),
      req
    });

    const populated = await MarketingEventModel.findById(id)
      .populate('assignedUserIds', 'name email phone role')
      .populate('createdBy', 'name email role')
      .populate('completedBy', 'name email role');

    res.json({
      success: true,
      message: 'Event marked as completed with uploaded photos saved',
      data: populated
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/marketing/events/:id/photos
 * Upload additional photos to an existing event
 */
exports.uploadEventPhotos = async (req, res, next) => {
  try {
    const { id } = req.params;
    const MarketingEventModel = mongoose.model('MarketingEvent');

    const event = await MarketingEventModel.findById(id);
    if (!event) {
      return res.status(404).json({ success: false, message: 'Event not found' });
    }

    const uploadedPhotos = [];
    if (req.files && Array.isArray(req.files)) {
      req.files.forEach(f => {
        uploadedPhotos.push(`/uploads/${f.filename}`);
      });
    }

    if (req.body.photoUrls) {
      const urls = Array.isArray(req.body.photoUrls) ? req.body.photoUrls : [req.body.photoUrls];
      uploadedPhotos.push(...urls.filter(Boolean));
    }

    if (uploadedPhotos.length === 0) {
      return res.status(400).json({ success: false, message: 'No photos provided for upload' });
    }

    event.photos = [...(event.photos || []), ...uploadedPhotos];
    event.activityHistory.push({
      action: 'PHOTOS_UPLOADED',
      performedBy: req.user.id,
      notes: `${uploadedPhotos.length} photo(s) uploaded by ${req.user.name || 'User'}`,
      timestamp: new Date()
    });

    await event.save();

    res.json({
      success: true,
      message: `${uploadedPhotos.length} photo(s) added successfully`,
      data: event
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/marketing/staff
 * Get available marketing/sales personnel to assign
 */
exports.getMarketingStaff = async (req, res, next) => {
  try {
    const UserModel = mongoose.model('User');
    const staff = await UserModel.find({
      isActive: true,
      role: { $in: ['ADMIN', 'SALES', 'SALESPERSON', 'B2B_MANAGER', 'STAFF', 'MARKETING'] }
    })
      .select('name email phone role')
      .sort({ name: 1 })
      .lean();

    res.json({
      success: true,
      data: staff
    });
  } catch (error) {
    next(error);
  }
};

/**
 * DELETE /api/marketing/events/:id
 */
exports.deleteEvent = async (req, res, next) => {
  try {
    const { id } = req.params;
    const MarketingEventModel = mongoose.model('MarketingEvent');

    const event = await MarketingEventModel.findById(id);
    if (!event) {
      return res.status(404).json({ success: false, message: 'Event not found' });
    }

    const oldValues = event.toObject();
    await MarketingEventModel.findByIdAndDelete(id);

    await logAudit({
      userId: req.user.id,
      action: 'DELETE',
      entity: 'MarketingEvent',
      entityId: id,
      recordTitle: event.title,
      details: 'Deleted marketing event',
      oldValues,
      req
    });

    res.json({
      success: true,
      message: 'Marketing event deleted successfully'
    });
  } catch (error) {
    next(error);
  }
};

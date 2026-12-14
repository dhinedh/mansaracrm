// src/modules/rnd/rnd.controller.js
const mongoose = require('mongoose');

const normalizeName = (s = '') => String(s || '').trim().toLowerCase();

const getNextBomCode = async (Formulation) => {
  const year = new Date().getFullYear();
  const prefix = `BOM-${year}-`;
  const existing = await Formulation.find({ code: new RegExp(`^${prefix}\\d+$`) })
    .select('code')
    .lean();
  let maxNum = 0;
  for (const row of existing) {
    const m = String(row.code || '').match(/(\d+)$/);
    if (m) {
      const n = parseInt(m[1], 10);
      if (!Number.isNaN(n) && n > maxNum) maxNum = n;
    }
  }
  return `${prefix}${String(maxNum + 1).padStart(3, '0')}`;
};

const buildInventoryLookup = async () => {
  const RawMaterialItem = mongoose.models.RawMaterialItem;
  const CompanyInventory = mongoose.models.CompanyInventory;
  const Product = mongoose.models.Product;

  const [rawItems, invEntries, products] = await Promise.all([
    RawMaterialItem ? RawMaterialItem.find({}).lean().catch(() => []) : Promise.resolve([]),
    CompanyInventory ? CompanyInventory.find({ category: { $ne: 'WIP' } }).lean().catch(() => []) : Promise.resolve([]),
    Product ? Product.find({ isActive: { $ne: false } }).populate('category', 'name').populate('categoryId', 'name').lean().catch(() => []) : Promise.resolve([])
  ]);

  const rawById = new Map(rawItems.map(r => [String(r._id), r]));
  const rawByName = new Map(rawItems.map(r => [normalizeName(r.name), r]));
  const invByName = new Map();

  for (const inv of invEntries) {
    const key = normalizeName(inv.itemName);
    if (!key) continue;
    const prev = invByName.get(key) || { totalQty: 0, costSum: 0, costCount: 0, unit: inv.unit || 'kg', itemName: inv.itemName };
    const q = Number(inv.quantity) || 0;
    prev.totalQty += q;
    if (Number(inv.costPerUnit) > 0) {
      prev.costSum += Number(inv.costPerUnit);
      prev.costCount += 1;
    }
    invByName.set(key, prev);
  }

  const prodById = new Map(products.map(p => [String(p._id), p]));

  return { rawItems, invEntries, products, rawById, rawByName, invByName, prodById };
};

const enrichFormulation = (doc, lookup) => {
  const obj = doc.toObject ? doc.toObject() : { ...doc };
  const prod = obj.productId ? lookup.prodById.get(String(obj.productId)) : null;

  let ingredientCostPerKg = 0;
  const ingredients = (obj.ingredients || []).map((ing) => {
    const rawMatch = (ing.rawMaterialId && lookup.rawById.get(String(ing.rawMaterialId))) ||
      lookup.rawByName.get(normalizeName(ing.itemName)) || null;
    const invMatch = lookup.invByName.get(normalizeName(ing.itemName)) || null;

    const rawStock = rawMatch ? (Number(rawMatch.currentStock) || 0) : 0;
    const invStock = invMatch ? (Number(invMatch.totalQty) || 0) : 0;
    const availableStock = Number(Math.max(rawStock, invStock).toFixed(2));
    const stockUnit = invMatch?.unit || rawMatch?.unit || 'kg';

    const invAvgCost = invMatch && invMatch.costCount > 0 ? invMatch.costSum / invMatch.costCount : 0;
    const resolvedCostPerKg = Number(ing.costPerKg) > 0
      ? Number(ing.costPerKg)
      : Number((invAvgCost || rawMatch?.costPerUnit || rawMatch?.unitPrice || 0).toFixed(2));

    const pct = Number(ing.percentage) || 0;
    ingredientCostPerKg += (pct / 100) * resolvedCostPerKg;

    return {
      ...ing,
      rawMaterialId: ing.rawMaterialId || rawMatch?._id || null,
      availableStock,
      stockUnit,
      resolvedCostPerKg
    };
  });

  let packagingCostPerKg = 0;
  const packaging = (obj.packaging || []).map((pkg) => {
    const unitCost = Number(pkg.costPerUnit) || 0;
    const ratio = Number(pkg.ratioPerKg) || 0;
    packagingCostPerKg += ratio * unitCost;
    return { ...pkg, costPerUnit: unitCost, ratioPerKg: ratio };
  });

  const yieldPct = Math.max(1, Number(obj.expectedYieldPct) || 95);
  const rawCostPerKg = Number((ingredientCostPerKg + packagingCostPerKg).toFixed(2));
  const effectiveFinishedCostPerKg = Number((rawCostPerKg / (yieldPct / 100)).toFixed(2));

  return {
    ...obj,
    id: String(obj._id),
    productSku: prod?.sku || '',
    productMrp: prod?.mrp || prod?.price || null,
    ingredients,
    packaging,
    estimatedCostPerKg: rawCostPerKg,
    effectiveFinishedCostPerKg
  };
};

const seedStarterFormulationsIfEmpty = async (Formulation, lookup, userId) => {
  const count = await Formulation.countDocuments({});
  if (count > 0) return;

  const findProductByKeyword = (kw) =>
    lookup.products.find(p => normalizeName(p.name).includes(kw)) || null;
  const findRawByKeyword = (kw) =>
    lookup.rawItems.find(r => normalizeName(r.name).includes(kw)) ||
    lookup.invEntries.find(i => normalizeName(i.itemName).includes(kw)) || null;

  const ragiProd = findProductByKeyword('ragi') || lookup.products[0] || null;
  const podiProd = findProductByKeyword('pirandai') || findProductByKeyword('podi') || lookup.products[1] || null;
  const porridgeProd = findProductByKeyword('porridge') || findProductByKeyword('millet') || lookup.products[2] || null;

  const pickRawName = (kw, fallback) => {
    const m = findRawByKeyword(kw);
    return m ? (m.name || m.itemName) : fallback;
  };
  const pickRawId = (kw) => {
    const m = lookup.rawItems.find(r => normalizeName(r.name).includes(kw));
    return m ? m._id : undefined;
  };

  const ragiCategoryName = ragiProd?.category?.name || ragiProd?.categoryId?.name || 'Malt & Health Mix';
  const ragiPackMatch = String(ragiProd?.name || '').match(/(\d+)\s*g/i);
  const ragiPackGrams = ragiPackMatch ? parseInt(ragiPackMatch[1], 10) : 250;
  const ragiPouchRatio = ragiPackGrams > 0 ? Number((1000 / ragiPackGrams).toFixed(2)) : 4;

  const starters = [
    {
      code: 'BOM-2026-001',
      name: ragiProd ? `${ragiProd.name} Formulation` : 'Ragi Choco Malt Formulation v1.0',
      productId: ragiProd?._id,
      productName: ragiProd?.name || 'Ragi Choco Malt',
      category: ragiCategoryName,
      version: '1.0',
      status: 'APPROVED',
      fssaiStatus: 'CERTIFIED_PASS',
      approvedBy: 'Chief QC Manager',
      approvedAt: new Date(),
      shelfLifeDays: 180,
      targetBatchKg: 100,
      expectedYieldPct: 96,
      ingredients: [
        { rawMaterialId: pickRawId('ragi'), itemName: pickRawName('ragi', 'Sprouted Ragi Flour'), category: 'Grains & Millets', percentage: 52, costPerKg: 95 },
        { rawMaterialId: pickRawId('cocoa'), itemName: pickRawName('cocoa', 'Pure Cocoa Powder'), category: 'Spices & Flavor', percentage: 18, costPerKg: 420 },
        { rawMaterialId: pickRawId('jaggery'), itemName: pickRawName('jaggery', 'Organic Country Jaggery'), category: 'Sweetener', percentage: 25, costPerKg: 85 },
        { rawMaterialId: pickRawId('cardamom'), itemName: pickRawName('cardamom', 'Cardamom & Nuts Blend'), category: 'Spices & Flavor', percentage: 5, costPerKg: 680 }
      ],
      packaging: [
        { itemName: `${ragiPackGrams}g Stand-up Laminated Pouch`, unit: 'Pouches', ratioPerKg: ragiPouchRatio, costPerUnit: ragiPackGrams <= 100 ? 5.5 : 8.5 },
        { itemName: 'Master Corrugated Carton (24 packs)', unit: 'Cartons', ratioPerKg: Number((ragiPouchRatio / 24).toFixed(2)), costPerUnit: 32 }
      ],
      trialNotes: 'Roasting temperature 115°C for 18 mins. Moisture retained below 4.5% for 6-month shelf stability.',
      createdBy: userId
    },
    {
      code: 'BOM-2026-002',
      name: podiProd ? `${podiProd.name} Recipe` : 'Pirandai Rice Podi Mix Recipe v1.0',
      productId: podiProd?._id,
      productName: podiProd?.name || 'Pirandai Rice Podi Mix',
      category: podiProd?.categoryId?.name || 'Traditional Podi',
      version: '1.0',
      status: 'LAB_TESTING',
      fssaiStatus: 'LAB_TESTING',
      approvedBy: 'Pending QC Review',
      shelfLifeDays: 150,
      targetBatchKg: 50,
      expectedYieldPct: 93,
      ingredients: [
        { rawMaterialId: pickRawId('urad'), itemName: pickRawName('urad', 'Urad Dal'), category: 'Pulses', percentage: 42, costPerKg: 135 },
        { rawMaterialId: pickRawId('pirandai'), itemName: pickRawName('pirandai', 'Dried Pirandai Stem'), category: 'Herbs', percentage: 26, costPerKg: 240 },
        { rawMaterialId: pickRawId('chilli'), itemName: pickRawName('chilli', 'Red Chilli & Pepper'), category: 'Spices', percentage: 18, costPerKg: 260 },
        { rawMaterialId: pickRawId('salt'), itemName: pickRawName('salt', 'Rock Salt & Hing'), category: 'Additive', percentage: 14, costPerKg: 48 }
      ],
      packaging: [
        { itemName: '100g Barrier Food Pouch', unit: 'Pouches', ratioPerKg: 10, costPerUnit: 5.5 },
        { itemName: 'Retail Outer Box (30 packs)', unit: 'Boxes', ratioPerKg: 0.34, costPerUnit: 26 }
      ],
      trialNotes: 'Dry shade dehydration keeps herbal potency intact; coarse pulse-grinding profile under shelf-life trial.',
      createdBy: userId
    },
    {
      code: 'BOM-2026-003',
      name: porridgeProd ? `${porridgeProd.name} Blend` : 'Multi-Millet Porridge Mix Blend',
      productId: porridgeProd?._id,
      productName: porridgeProd?.name || 'Multi-Millet Porridge Mix',
      category: porridgeProd?.categoryId?.name || 'Porridge Mixes',
      version: '1.0',
      status: 'DRAFT',
      fssaiStatus: 'DRAFT',
      approvedBy: 'Unassigned',
      shelfLifeDays: 180,
      targetBatchKg: 80,
      expectedYieldPct: 95,
      ingredients: [
        { rawMaterialId: pickRawId('millet'), itemName: pickRawName('millet', 'Foxtail & Little Millet'), category: 'Grains & Millets', percentage: 60, costPerKg: 112 },
        { rawMaterialId: pickRawId('moong'), itemName: pickRawName('moong', 'Roasted Green Moong Dal'), category: 'Pulses', percentage: 25, costPerKg: 128 },
        { rawMaterialId: pickRawId('almond'), itemName: pickRawName('almond', 'Almond & Cashew Grits'), category: 'Nuts & Seeds', percentage: 10, costPerKg: 740 },
        { rawMaterialId: pickRawId('cumin'), itemName: pickRawName('cumin', 'Jeera & Dry Ginger'), category: 'Spices', percentage: 5, costPerKg: 310 }
      ],
      packaging: [
        { itemName: '200g Eco Foil Pouch', unit: 'Pouches', ratioPerKg: 5, costPerUnit: 7.2 },
        { itemName: 'Shipper Box (25 packs)', unit: 'Cartons', ratioPerKg: 0.2, costPerUnit: 28 }
      ],
      trialNotes: 'Initial pilot blend calibrated for smooth 4-minute cooking consistency without lumps.',
      createdBy: userId
    }
  ];

  await Formulation.insertMany(starters).catch(() => null);
};

exports.getFormulations = async (req, res, next) => {
  try {
    const Formulation = mongoose.model('Formulation');
    const { status, search, skipSeed } = req.query;
    const lookup = await buildInventoryLookup();

    if (skipSeed !== 'true') {
      await seedStarterFormulationsIfEmpty(Formulation, lookup, req.user?.id);
    }

    const query = {};
    if (status && status !== 'all') {
      query.status = status;
    }
    if (search && String(search).trim()) {
      const rx = new RegExp(String(search).trim(), 'i');
      query.$or = [{ name: rx }, { code: rx }, { productName: rx }, { category: rx }];
    }

    const docs = await Formulation.find(query).sort({ updatedAt: -1 }).lean();
    const data = docs.map(d => enrichFormulation(d, lookup));
    res.json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

exports.getFormulationById = async (req, res, next) => {
  try {
    const Formulation = mongoose.model('Formulation');
    const doc = await Formulation.findById(req.params.id).lean();
    if (!doc) return res.status(404).json({ success: false, message: 'Formulation not found' });
    const lookup = await buildInventoryLookup();
    res.json({ success: true, data: enrichFormulation(doc, lookup) });
  } catch (error) {
    next(error);
  }
};

exports.createFormulation = async (req, res, next) => {
  try {
    const Formulation = mongoose.model('Formulation');
    const {
      code,
      name,
      productId,
      productName,
      category,
      version,
      status,
      fssaiStatus,
      shelfLifeDays,
      targetBatchKg,
      expectedYieldPct,
      ingredients,
      packaging,
      trialNotes
    } = req.body;

    if (!name || !String(name).trim()) {
      return res.status(400).json({ success: false, message: 'Formulation name is required.' });
    }

    const parsedIngredients = (Array.isArray(ingredients) ? ingredients : [])
      .filter(i => i && String(i.itemName || i.name || '').trim())
      .map(i => ({
        rawMaterialId: i.rawMaterialId && mongoose.Types.ObjectId.isValid(String(i.rawMaterialId)) ? i.rawMaterialId : undefined,
        itemName: String(i.itemName || i.name).trim(),
        category: String(i.category || 'Raw Material').trim(),
        percentage: Math.max(0, Number(i.percentage) || 0),
        costPerKg: Math.max(0, Number(i.costPerKg) || 0),
        notes: String(i.notes || '').trim()
      }));

    if (parsedIngredients.length === 0) {
      return res.status(400).json({ success: false, message: 'At least one raw material ingredient is required.' });
    }

    const parsedPackaging = (Array.isArray(packaging) ? packaging : [])
      .filter(p => p && String(p.itemName || p.item || '').trim())
      .map(p => ({
        itemName: String(p.itemName || p.item).trim(),
        unit: String(p.unit || 'Pouches').trim(),
        ratioPerKg: Math.max(0, Number(p.ratioPerKg) || 0),
        costPerUnit: Math.max(0, Number(p.costPerUnit) || 0)
      }));

    let resolvedProductName = String(productName || '').trim();
    const validProductId = productId && mongoose.Types.ObjectId.isValid(String(productId)) ? productId : undefined;
    if (validProductId && !resolvedProductName && mongoose.models.Product) {
      const prod = await mongoose.models.Product.findById(validProductId).select('name').lean().catch(() => null);
      if (prod) resolvedProductName = prod.name;
    }

    const finalCode = code && String(code).trim()
      ? String(code).trim().toUpperCase()
      : await getNextBomCode(Formulation);

    const created = await Formulation.create({
      code: finalCode,
      name: String(name).trim(),
      productId: validProductId,
      productName: resolvedProductName,
      category: String(category || 'General').trim(),
      version: String(version || '1.0').trim(),
      status: ['DRAFT', 'LAB_TESTING', 'APPROVED', 'ARCHIVED'].includes(status) ? status : 'LAB_TESTING',
      fssaiStatus: ['DRAFT', 'LAB_TESTING', 'CERTIFIED_PASS', 'FAILED'].includes(fssaiStatus) ? fssaiStatus : 'LAB_TESTING',
      approvedBy: status === 'APPROVED' ? (req.user?.name || 'Admin') : 'Pending QC Review',
      approvedById: status === 'APPROVED' ? req.user?.id : undefined,
      approvedAt: status === 'APPROVED' ? new Date() : undefined,
      shelfLifeDays: Math.max(1, Number(shelfLifeDays) || 180),
      targetBatchKg: Math.max(1, Number(targetBatchKg) || 100),
      expectedYieldPct: Math.min(100, Math.max(1, Number(expectedYieldPct) || 95)),
      ingredients: parsedIngredients,
      packaging: parsedPackaging,
      trialNotes: String(trialNotes || '').trim(),
      createdBy: req.user?.id
    });

    const lookup = await buildInventoryLookup();
    res.status(201).json({
      success: true,
      message: `Formulation ${finalCode} saved.`,
      data: enrichFormulation(created, lookup)
    });
  } catch (error) {
    if (error?.code === 11000) {
      return res.status(409).json({ success: false, message: 'A formulation with this BOM code already exists.' });
    }
    next(error);
  }
};

exports.updateFormulation = async (req, res, next) => {
  try {
    const Formulation = mongoose.model('Formulation');
    const existing = await Formulation.findById(req.params.id);
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Formulation not found.' });
    }

    const {
      name,
      productId,
      productName,
      category,
      version,
      status,
      fssaiStatus,
      shelfLifeDays,
      targetBatchKg,
      expectedYieldPct,
      ingredients,
      packaging,
      trialNotes
    } = req.body;

    if (name !== undefined) existing.name = String(name).trim() || existing.name;
    if (productId !== undefined) {
      existing.productId = productId && mongoose.Types.ObjectId.isValid(String(productId)) ? productId : undefined;
    }
    if (productName !== undefined) existing.productName = String(productName).trim();
    if (category !== undefined) existing.category = String(category).trim();
    if (version !== undefined) existing.version = String(version).trim();
    if (status && ['DRAFT', 'LAB_TESTING', 'APPROVED', 'ARCHIVED'].includes(status)) {
      existing.status = status;
      if (status === 'APPROVED' && !existing.approvedAt) {
        existing.approvedBy = req.user?.name || 'Admin';
        existing.approvedById = req.user?.id;
        existing.approvedAt = new Date();
      }
    }
    if (fssaiStatus && ['DRAFT', 'LAB_TESTING', 'CERTIFIED_PASS', 'FAILED'].includes(fssaiStatus)) {
      existing.fssaiStatus = fssaiStatus;
    }
    if (shelfLifeDays !== undefined) existing.shelfLifeDays = Math.max(1, Number(shelfLifeDays) || 180);
    if (targetBatchKg !== undefined) existing.targetBatchKg = Math.max(1, Number(targetBatchKg) || 100);
    if (expectedYieldPct !== undefined) existing.expectedYieldPct = Math.min(100, Math.max(1, Number(expectedYieldPct) || 95));
    if (trialNotes !== undefined) existing.trialNotes = String(trialNotes).trim();

    if (Array.isArray(ingredients)) {
      existing.ingredients = ingredients
        .filter(i => i && String(i.itemName || i.name || '').trim())
        .map(i => ({
          rawMaterialId: i.rawMaterialId && mongoose.Types.ObjectId.isValid(String(i.rawMaterialId)) ? i.rawMaterialId : undefined,
          itemName: String(i.itemName || i.name).trim(),
          category: String(i.category || 'Raw Material').trim(),
          percentage: Math.max(0, Number(i.percentage) || 0),
          costPerKg: Math.max(0, Number(i.costPerKg) || 0),
          notes: String(i.notes || '').trim()
        }));
    }

    if (Array.isArray(packaging)) {
      existing.packaging = packaging
        .filter(p => p && String(p.itemName || p.item || '').trim())
        .map(p => ({
          itemName: String(p.itemName || p.item).trim(),
          unit: String(p.unit || 'Pouches').trim(),
          ratioPerKg: Math.max(0, Number(p.ratioPerKg) || 0),
          costPerUnit: Math.max(0, Number(p.costPerUnit) || 0)
        }));
    }

    await existing.save();
    const lookup = await buildInventoryLookup();
    res.json({ success: true, message: 'Formulation updated.', data: enrichFormulation(existing, lookup) });
  } catch (error) {
    next(error);
  }
};

exports.approveFormulation = async (req, res, next) => {
  try {
    const Formulation = mongoose.model('Formulation');
    const doc = await Formulation.findById(req.params.id);
    if (!doc) return res.status(404).json({ success: false, message: 'Formulation not found.' });

    doc.status = 'APPROVED';
    doc.fssaiStatus = 'CERTIFIED_PASS';
    doc.approvedBy = req.user?.name || 'Chief QC Manager';
    doc.approvedById = req.user?.id;
    doc.approvedAt = new Date();
    await doc.save();

    const lookup = await buildInventoryLookup();
    res.json({ success: true, message: `${doc.code} approved for commercial production.`, data: enrichFormulation(doc, lookup) });
  } catch (error) {
    next(error);
  }
};

exports.addTrialLog = async (req, res, next) => {
  try {
    const Formulation = mongoose.model('Formulation');
    const doc = await Formulation.findById(req.params.id);
    if (!doc) return res.status(404).json({ success: false, message: 'Formulation not found.' });

    const { batchKg, actualYieldKg, moisturePct, outcome, notes } = req.body;
    const bKg = Number(batchKg) || 0;
    const aKg = Number(actualYieldKg) || 0;
    if (bKg <= 0) {
      return res.status(400).json({ success: false, message: 'Batch input weight (kg) must be greater than 0.' });
    }

    doc.trialLogs.unshift({
      date: new Date(),
      batchKg: bKg,
      actualYieldKg: aKg,
      moisturePct: moisturePct !== '' && moisturePct !== undefined ? Number(moisturePct) : undefined,
      outcome: ['PASS', 'REWORK', 'HOLD'].includes(outcome) ? outcome : 'PASS',
      notes: String(notes || '').trim(),
      loggedBy: req.user?.name || 'R&D Lab'
    });

    if (aKg > 0 && bKg > 0) {
      doc.expectedYieldPct = Math.min(100, Math.max(1, Number(((aKg / bKg) * 100).toFixed(1))));
    }

    await doc.save();
    const lookup = await buildInventoryLookup();
    res.status(201).json({ success: true, message: 'Lab trial logged.', data: enrichFormulation(doc, lookup) });
  } catch (error) {
    next(error);
  }
};

exports.deleteFormulation = async (req, res, next) => {
  try {
    const Formulation = mongoose.model('Formulation');
    const doc = await Formulation.findByIdAndDelete(req.params.id);
    if (!doc) return res.status(404).json({ success: false, message: 'Formulation not found.' });
    res.json({ success: true, message: 'Formulation deleted.' });
  } catch (error) {
    next(error);
  }
};

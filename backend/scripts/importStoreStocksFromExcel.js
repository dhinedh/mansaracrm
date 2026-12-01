// backend/scripts/importStoreStocksFromExcel.js
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
const XLSX = require('xlsx');
const mongoose = require('mongoose');
require('../src/config/database');

const EXCEL_TO_DB_SKU = {
  'MD-RM-250': 'MF-RAGI-CHO-250',
  'MD-NM-250': 'MF-NUTR-MGM-250',
  'PM-CL-250': 'MF-URAD-CLA-250',
  'PM-SP-250': 'MF-URAD-SNP-250',
  'PM-MM-250': 'MF-URAD-MIL-250',
  'PM-DL-250': 'MF-URAD-PRE-250',
  'PM-BD-250': 'MF-BLAC-DEL-250',
  'IP-TR-100': 'MF-IDLY-TRA-100',
  'IP-MF-100': 'MF-IDLY-MIL-100',
  'RM-HP-100': 'MF-RICE-POD-100',
  'RM-MV-100': 'MF-RICE-MOR-100',
  'RM-PP-100': 'MF-RICE-PIR-100',
  'RM-KS-100': 'MF-RICE-COR-100',
  'RM-KA-100': 'MF-RICE-CUR-100',
  'PM-CL-100': 'MF-URAD-CLA-100',
  'PM-SP-100': 'MF-URAD-SNP-100',
  'PM-MM-100': 'MF-URAD-MIL-100',
  'PM-DL-100': 'MF-URAD-PRE-100',
  'PM-BD-100': 'MF-BLAC-DEL-100',
  'MW-BP-100': 'MF-MIL-WAF-100',
  'MD-RM-100': 'MF-RAGI-CHO-100',
  'MD-NM-100': 'MF-NUTR-MGM-100',
  'SAMPLES': 'MF-SMP-100',
  'RAW-KAV-1000': 'MF-MIL-KAV-1000',
  'RAE-KAV-500': 'MF-MIL-KAV-500',
  'RAW-MIL-THI-1000': 'MF-MIL-THI-1000',
  'RAW-MIL-SAM-1000': 'MF-MIL-SAM-1000',
  'RAW-MIL-VAR--1000': 'MF-MIL-VAR-1000',
  'RAW-MIL-KUT-1000': 'MF-MIL-KUT-1000'
};

function excelSerialToDate(serial) {
  if (!serial || isNaN(Number(serial))) return new Date();
  return new Date(Math.round((Number(serial) - 25569) * 86400 * 1000));
}

async function run() {
  const wb = XLSX.readFile(path.join(__dirname, '../../InvoiceHistory.xlsx'));

  const Store = mongoose.model('Store');
  const Product = mongoose.model('Product');
  const StoreStock = mongoose.model('StoreStock');

  const [stores, products] = await Promise.all([
    Store.find({}).lean(),
    Product.find({}).lean()
  ]);

  const storeByName = new Map();
  for (const s of stores) {
    storeByName.set(String(s.name || '').trim().toUpperCase(), s);
  }
  const productBySku = new Map();
  for (const p of products) {
    productBySku.set(String(p.sku || '').trim().toUpperCase(), p);
  }

  // Aggregate total qty per (storeId, productId) across both InvoiceHistoryStore & InvoiceHistoryB2B
  const stockAgg = new Map(); // key: `${storeId}::${productId}`
  const unmatchedCustomers = new Set();
  let invoiceRowsProcessed = 0;

  for (const sheetName of ['InvoiceHistoryStore', 'InvoiceHistoryB2B']) {
    const sheet = wb.Sheets[sheetName];
    if (!sheet) continue;
    const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });

    const skuCols = [];
    for (let c = 8; c < (rows[1] || []).length; c += 2) {
      const code = String(rows[1][c] || '').trim();
      if (code && EXCEL_TO_DB_SKU[code]) {
        skuCols.push({ col: c, excelSku: code, dbSku: EXCEL_TO_DB_SKU[code] });
      }
    }

    for (let r = 5; r < rows.length; r++) {
      const row = rows[r];
      if (!row || !row[2]) continue;
      const customerName = String(row[2]).trim().toUpperCase();
      const store = storeByName.get(customerName);
      if (!store) {
        unmatchedCustomers.add(String(row[2]).trim());
        continue;
      }

      invoiceRowsProcessed++;
      const invDate = excelSerialToDate(row[3]);

      for (const sc of skuCols) {
        const qty = Number(row[sc.col]) || 0;
        if (qty <= 0) continue;
        const product = productBySku.get(sc.dbSku);
        if (!product) continue;

        const key = `${store._id}::${product._id}`;
        if (!stockAgg.has(key)) {
          stockAgg.set(key, {
            storeId: store._id,
            storeName: store.name,
            productId: product._id,
            productName: product.name,
            totalQty: 0,
            lastDate: invDate
          });
        }
        const entry = stockAgg.get(key);
        entry.totalQty += qty;
        if (invDate > entry.lastDate) entry.lastDate = invDate;
      }
    }
  }

  let upserted = 0;
  const shopTotals = new Map();
  for (const entry of stockAgg.values()) {
    await StoreStock.findOneAndUpdate(
      { storeId: entry.storeId, productId: entry.productId },
      {
        $set: {
          currentStock: entry.totalQty,
          lastRestockedAt: entry.lastDate
        },
        $push: {
          history: {
            action: 'INITIAL',
            quantityChanged: entry.totalQty,
            previousStock: 0,
            newStock: entry.totalQty,
            notes: 'Imported from InvoiceHistory.xlsx (InvoiceHistoryStore)',
            date: new Date()
          }
        }
      },
      { upsert: true, new: true }
    );
    upserted++;
    shopTotals.set(entry.storeName, (shopTotals.get(entry.storeName) || 0) + entry.totalQty);
  }

  console.log('INVOICE_ROWS_PROCESSED:', invoiceRowsProcessed);
  console.log('STORESTOCK_RECORDS_UPSERTED:', upserted);
  console.log('SHOPS_UPDATED:', shopTotals.size);
  console.log('UNMATCHED_CUSTOMERS:', Array.from(unmatchedCustomers));
  console.log('SHOP_STOCK_SUMMARY:', JSON.stringify(Object.fromEntries(shopTotals)));
  return { invoiceRowsProcessed, upserted, shopsUpdated: shopTotals.size };
}

if (require.main === module) {
  setTimeout(() => run().then(() => process.exit(0)).catch(err => { console.error(err); process.exit(1); }), 1200);
}

module.exports = { run };

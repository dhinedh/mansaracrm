/**
 * Adjusts Retailer sequence & CMM VEGETABLE SHOP invoice:
 * 1. Removes Nil placeholder invoices 00091..00100 (so 90/91 can be added later and sequence doesn't jump to 101).
 * 2. Updates CMM VEGETABLE SHOP (MF/QN/25-26/0027) from MF/INV/RT/25-26/00101 -> MF/INV/RT/25-26/00092.
 * 3. Updates MF/QN/25-26/0027 invoiceNo -> MF/INV/RT/25-26/00092.
 * 4. Calibrates Retailer sequence: lastRetailerInvoiceNumber = 92, nextRetailerInvoiceNumber = 93 (MF/INV/RT/25-26/00093).
 */
const dns = require('dns');
dns.setServers(['8.8.8.8', '1.1.1.1']);

const mongoose = require('mongoose');

const LOCAL_URI = 'mongodb://127.0.0.1:27017/mansara_crm';
const PROD_URI = process.env.PROD_DB_URI;

const REMOVE_NIL_NUMS = [91, 92, 93, 94, 95, 96, 97, 98, 99, 100].map(
  n => `MF/INV/RT/25-26/${String(n).padStart(5, '0')}`
);

async function fixDb(uri, label, updateCmm) {
  console.log(`\n=== Processing ${label} ===`);
  const conn = await mongoose.createConnection(uri).asPromise();
  const db = conn.db;

  // 1. Delete Nil placeholders 00091..00100
  const delRes = await db.collection('invoices').deleteMany({
    invoiceNo: { $in: REMOVE_NIL_NUMS },
    customerName: 'Nil'
  });
  console.log(`Removed ${delRes.deletedCount} Nil placeholder invoices (00091..00100).`);

  // 2. Rename CMM VEGETABLE SHOP invoice to 00092
  if (updateCmm) {
    const cmmInv = await db.collection('invoices').findOne({
      $or: [
        { invoiceNo: 'MF/INV/RT/25-26/00101' },
        { quotationNo: 'MF/QN/25-26/0027' }
      ]
    });
    if (cmmInv) {
      await db.collection('invoices').updateOne(
        { _id: cmmInv._id },
        { $set: { invoiceNo: 'MF/INV/RT/25-26/00092', channel: 'RETAIL', updatedAt: new Date() } }
      );
      console.log(`✓ Updated ${cmmInv.invoiceNo} → MF/INV/RT/25-26/00092 (${cmmInv.customerName})`);
    }
    await db.collection('quotations').updateOne(
      { quotationNo: 'MF/QN/25-26/0027' },
      { $set: { invoiceNo: 'MF/INV/RT/25-26/00092', updatedAt: new Date() } }
    );
  }

  // 3. Calibrate sequence counters: last = 92, next = 93
  await db.collection('invoice_sequence').updateOne(
    { _id: 'singleton' },
    { $set: { lastRetailerInvoiceNumber: 92, updatedAt: new Date() } }
  );
  await db.collection('settings').updateMany(
    { key: 'invoice_settings' },
    { $set: { nextRetailerInvoiceNumber: 93, updatedAt: new Date() } }
  );

  // Verify highest RT number in DB
  const topRt = await db.collection('invoices')
    .find({ invoiceNo: /^MF\/INV\/RT\/25-26\/\d+$/ })
    .sort({ invoiceNo: -1 })
    .limit(5)
    .toArray();
  console.log('Top 5 RT invoices now:');
  topRt.forEach(i => console.log(`  ${i.invoiceNo} | ${i.customerName} | ₹${i.totalAmount}`));
  console.log('Next Retailer Invoice calibrated to: MF/INV/RT/25-26/00093 (#93)');

  await conn.close();
}

(async () => {
  await fixDb(LOCAL_URI, 'LOCAL DEV DB', false);
  if (PROD_URI) {
    await fixDb(PROD_URI, 'PRODUCTION ATLAS DB', true);
  }
  process.exit(0);
})().catch(err => {
  console.error('Error:', err);
  process.exit(1);
});

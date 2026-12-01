/**
 * Fixes CMM VEGETABLE SHOP invoice MF/INV/DL/25-26/00015 (from MF/QN/25-26/0027):
 * - Changes invoiceNo to MF/INV/RT/25-26/00101
 * - Sets channel = 'RETAIL', clears dealerId, links storeId to CMM VEGETABLE SHOP
 * - Updates MF/QN/25-26/0027 invoiceNo reference
 * - Recalibrates Dealer sequence back to 14 (next #15) and Retailer sequence to 101 (next #102)
 */
const dns = require('dns');
dns.setServers(['8.8.8.8', '1.1.1.1']);

const mongoose = require('mongoose');

const PROD_URI = process.env.PROD_DB_URI;
if (!PROD_URI) {
  console.error('PROD_DB_URI is required');
  process.exit(1);
}

(async () => {
  await mongoose.connect(PROD_URI);
  const db = mongoose.connection.db;

  const inv = await db.collection('invoices').findOne({
    $or: [
      { invoiceNo: 'MF/INV/DL/25-26/00015' },
      { quotationNo: 'MF/QN/25-26/0027' }
    ]
  });

  if (!inv) {
    console.log('No matching invoice found for MF/INV/DL/25-26/00015 or MF/QN/25-26/0027.');
  } else {
    const store = await db.collection('stores').findOne({ name: /CMM VEGETABLE SHOP/i });
    const targetNo = 'MF/INV/RT/25-26/00101';

    await db.collection('invoices').updateOne(
      { _id: inv._id },
      {
        $set: {
          invoiceNo: targetNo,
          channel: 'RETAIL',
          dealerId: null,
          storeId: store?._id || inv.storeId || null,
          updatedAt: new Date()
        }
      }
    );
    console.log(`✓ Updated invoice ${inv.invoiceNo} → ${targetNo} | channel: RETAIL | store: ${store?.name || inv.customerName}`);
  }

  const qRes = await db.collection('quotations').updateOne(
    { quotationNo: 'MF/QN/25-26/0027' },
    { $set: { invoiceNo: 'MF/INV/RT/25-26/00101', updatedAt: new Date() } }
  );
  if (qRes.matchedCount > 0) {
    console.log('✓ Updated quotation MF/QN/25-26/0027 invoiceNo → MF/INV/RT/25-26/00101');
  }

  // Recalibrate sequence counters
  await db.collection('invoice_sequence').updateOne(
    { _id: 'singleton' },
    {
      $set: {
        lastDealerInvoiceNumber: 14,
        lastRetailerInvoiceNumber: 101,
        lastNumber: 14,
        lastInvoiceNumber: 14,
        updatedAt: new Date()
      }
    }
  );
  await db.collection('settings').updateMany(
    { key: 'invoice_settings' },
    {
      $set: {
        nextDealerInvoiceNumber: 15,
        nextRetailerInvoiceNumber: 102,
        nextSequenceNumber: 15,
        updatedAt: new Date()
      }
    }
  );
  console.log('✓ Sequence counters recalibrated: Next Dealer = #15 (MF/INV/DL/25-26/00015), Next Retailer = #102 (MF/INV/RT/25-26/00102)');

  await mongoose.disconnect();
  process.exit(0);
})().catch(err => {
  console.error('Error:', err);
  process.exit(1);
});

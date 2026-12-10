// src/utils/pdfTemplate.js
const fs = require('fs');
const path = require('path');
const {
  mergeAppointmentTemplate,
  mergeClosureTemplate,
  interpolateTokens
} = require('./defaultAgreementTemplates');

/**
 * Converts number to Indian words (for "Amount in Words" field)
 */
function numberToWords(num) {
  if (!num || isNaN(num)) return 'ZERO';
  const ones = ['', 'ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX', 'SEVEN', 'EIGHT', 'NINE',
    'TEN', 'ELEVEN', 'TWELVE', 'THIRTEEN', 'FOURTEEN', 'FIFTEEN', 'SIXTEEN', 'SEVENTEEN', 'EIGHTEEN', 'NINETEEN'];
  const tens = ['', '', 'TWENTY', 'THIRTY', 'FORTY', 'FIFTY', 'SIXTY', 'SEVENTY', 'EIGHTY', 'NINETY'];
  const n = Math.round(num);
  if (n === 0) return 'ZERO';
  const convert = (n) => {
    if (n < 20) return ones[n];
    if (n < 100) return tens[Math.floor(n / 10)] + (n % 10 ? ' ' + ones[n % 10] : '');
    if (n < 1000) return ones[Math.floor(n / 100)] + ' HUNDRED' + (n % 100 ? ' AND ' + convert(n % 100) : '');
    if (n < 100000) return convert(Math.floor(n / 1000)) + ' THOUSAND' + (n % 1000 ? ' ' + convert(n % 1000) : '');
    if (n < 10000000) return convert(Math.floor(n / 100000)) + ' LAKH' + (n % 100000 ? ' ' + convert(n % 100000) : '');
    return convert(Math.floor(n / 10000000)) + ' CRORE' + (n % 10000000 ? ' ' + convert(n % 10000000) : '');
  };
  return convert(n) + ' ONLY';
}

/**
 * Builds the HTML for the exact Mansara Foods invoice format
 * Columns: S.No | HSN | Item | NET WT(G) | Rate(Rs.) | PAC | WT/CTN(Kg) | CTNS | TOT. QTY | TOTAL NT WT(Kg) | PRICE
 */
const buildInvoiceHtml = (company, invoice) => {
  // Read Mansara logo and authorised signature from disk fallback
  let diskLogoBase64 = '';
  let diskSignatureBase64 = '';
  try {
    const logoPath = path.join(__dirname, '../../public/logo.png');
    if (fs.existsSync(logoPath)) {
      diskLogoBase64 = fs.readFileSync(logoPath).toString('base64');
    }
    const sigPath = path.join(__dirname, '../../public/authorised-signature.png');
    if (fs.existsSync(sigPath)) {
      diskSignatureBase64 = fs.readFileSync(sigPath).toString('base64');
    }
  } catch (err) {
    console.error('Logo/Signature read error:', err);
  }

  const isRetail = !!invoice.store;

  // Determine billing entity: For B2B invoices (Mansara Foods -> Dealer), biller is ALWAYS Mansara Foods
  const billerName    = isRetail ? (invoice.dealer?.companyName || company.companyName || company.name || 'Mansara Foods Pvt. Ltd.') : (company.companyName || company.name || 'Mansara Foods Pvt. Ltd.');
  const billerAddress = isRetail ? (invoice.dealer?.address || company.address) : company.address;
  const billerCity    = isRetail ? (invoice.dealer?.city || company.city || '') : (company.city || '');
  const billerState   = isRetail ? (invoice.dealer?.state || company.state || 'Tamil Nadu') : (company.state || 'Tamil Nadu');
  const billerPin     = isRetail ? (invoice.dealer?.pincode || company.pincode || '600077') : (company.pincode || '600077');
  const billerGst     = isRetail ? (invoice.dealer?.gstNumber || company.gstNumber || company.gst || '33AAUCM3644B1ZJ') : (company.gstNumber || company.gst || '33AAUCM3644B1ZJ');
  const billerPhone   = isRetail ? (invoice.dealer?.phone || company.phone) : company.phone;

  // Clean address formatting without repeating state or city
  const addrParts = [];
  if (billerAddress) addrParts.push(billerAddress.trim().replace(/,\s*$/, ''));
  if (billerCity && !billerAddress?.includes(billerCity)) addrParts.push(billerCity.trim());
  if (billerState && !billerAddress?.includes(billerState)) {
    if (billerPin && !billerAddress?.includes(billerPin)) {
      addrParts.push(`${billerState.trim()} - ${billerPin.trim()}`);
    } else {
      addrParts.push(billerState.trim());
    }
  } else if (billerPin && !billerAddress?.includes(billerPin)) {
    addrParts.push(billerPin.trim());
  }
  const formattedBillerAddress = addrParts.join(', ') + (addrParts.length ? '. India.' : '');

  const cleanStr = (val) => (!val || val === 'undefined' || val === 'null' ? '' : String(val).trim());
  const formatAddrWithParts = (addr, city, state, pin) => {
    const base = cleanStr(addr);
    const extras = [city, state, pin]
      .map(cleanStr)
      .filter(p => p && !base.toLowerCase().includes(p.toLowerCase()));
    return [base, ...extras].filter(Boolean).join(', ');
  };

  const shipToName    = cleanStr(isRetail ? (invoice.store?.name || invoice.customerName) : (invoice.dealer?.companyName || invoice.customerName || invoice.store?.name)) || 'Valued Trade Partner';
  const shipToAddr    = cleanStr(isRetail ? (invoice.store?.address || invoice.customerAddress) : (invoice.dealer?.address || invoice.customerAddress || invoice.store?.address));
  const shipToCity    = cleanStr(isRetail ? (invoice.store?.city || invoice.customerCity) : (invoice.dealer?.city || invoice.customerCity || invoice.store?.city));
  const shipToState   = cleanStr(isRetail ? (invoice.store?.state || invoice.customerState) : (invoice.dealer?.state || invoice.customerState || invoice.store?.state));
  const shipToPin     = cleanStr(isRetail ? (invoice.store?.pincode || invoice.customerPincode) : (invoice.dealer?.pincode || invoice.customerPincode || invoice.store?.pincode));
  const billToAddrRaw = cleanStr(isRetail ? (invoice.customerGstAddress || invoice.store?.gstAddress || invoice.store?.address || invoice.customerAddress) : (invoice.customerGstAddress || invoice.dealer?.address || invoice.customerAddress || invoice.store?.gstAddress || invoice.store?.address));
  const billToCity    = cleanStr(isRetail ? (invoice.store?.gstCity || invoice.store?.city || invoice.customerCity) : (invoice.dealer?.city || invoice.customerCity || invoice.store?.gstCity || invoice.store?.city));
  const billToState   = cleanStr(isRetail ? (invoice.store?.gstState || invoice.store?.state || invoice.customerState) : (invoice.dealer?.state || invoice.customerState || invoice.store?.gstState || invoice.store?.state));
  const billToPin     = cleanStr(isRetail ? (invoice.store?.gstPincode || invoice.store?.pincode || invoice.customerPincode) : (invoice.dealer?.pincode || invoice.customerPincode || invoice.store?.gstPincode || invoice.store?.pincode));
  const formattedBillTo = formatAddrWithParts(billToAddrRaw, billToCity, billToState, billToPin);
  const formattedShipTo = formatAddrWithParts(shipToAddr, shipToCity, shipToState, shipToPin);
  const shipToGst     = cleanStr(invoice.customerGst || (isRetail ? (invoice.store?.gstNumber || invoice.store?.gstNo || invoice.store?.gstin) : (invoice.dealer?.gstNumber || invoice.dealer?.gstNo || invoice.dealer?.gstin || invoice.store?.gstNumber)));
  const shipToPhone   = cleanStr(isRetail ? (invoice.store?.phone || invoice.customerPhone) : (invoice.dealer?.phone || invoice.customerPhone || invoice.store?.phone));

  // Logo rendering logic (dealer logo > saved company logo > disk logo > text name)
  let logoHtml = '';
  const activeLogo = isRetail ? (invoice.dealer?.logoBase64 || company.logoBase64 || company.logoUrl) : (company.logoBase64 || company.logoUrl);
  if (activeLogo) {
    const src = activeLogo.startsWith('data:') || activeLogo.startsWith('http')
      ? activeLogo
      : `data:image/png;base64,${activeLogo}`;
    logoHtml = `<img src="${src}" style="max-height:65px;max-width:180px;object-fit:contain;" alt="${billerName}" />`;
  } else if (diskLogoBase64) {
    logoHtml = `<img src="data:image/png;base64,${diskLogoBase64}" style="max-height:65px;max-width:180px;object-fit:contain;" alt="${billerName}" />`;
  } else {
    logoHtml = `<div style="font-size:20px;font-weight:900;color:#D6295A;letter-spacing:0.5px;">${billerName}</div>`;
  }

  // Invoice dates
  const rawDate = invoice.invoiceDate || invoice.createdAt;
  const invDate = new Date(rawDate).toLocaleDateString('en-IN', { day:'2-digit', month:'short', year:'2-digit' });
  const dueDate = invoice.dueDate
    ? new Date(invoice.dueDate).toLocaleDateString('en-IN', { day:'2-digit', month:'short', year:'2-digit' })
    : new Date(new Date(rawDate).setDate(new Date(rawDate).getDate() + 15))
        .toLocaleDateString('en-IN', { day:'2-digit', month:'short', year:'2-digit' });

  // Build rows — Mansara format: S.No | HSN | Item | NET WT(G) | Rate(Rs.) | PAC | WT/CTN(Kg) | CTNS | TOT.QTY | TOTAL NT WT(Kg) | PRICE
  const itemsRows = invoice.items.map((item, idx) => {
    const productName = item.product?.name || 'Product';
    const hsn         = item.product?.hsnCode || '1904';
    
    // Parse weight safely from string/number
    const parseWeightG = (wt) => {
      if (!wt) return 250;
      if (typeof wt === 'number') return wt;
      const str = String(wt).toLowerCase().replace(/\s+/g, '');
      const num = parseFloat(str);
      if (isNaN(num)) return 250;
      if (str.includes('kg') || str.includes('kilogram')) {
        return num * 1000;
      }
      return num;
    };
    
    const netWtG      = parseWeightG(item.product?.netWeightG || item.product?.weight);
    const mrp         = parseFloat(item.product?.mrp || item.unitPrice || item.product?.price || 0);
    const marginPct   = parseFloat(item.marginPct) || 0;
    const gstPct      = parseFloat(item.gstPercent || item.product?.gstPercent || 5);
    const totQty      = parseInt(item.quantity) || 0;

    let marginAmount, finalSellingPrice, rate, lineTotal, rateExcludeTax, unitGst;
    marginAmount = mrp * (marginPct / 100);
    const priceAfterMargin = Math.max(0, mrp - marginAmount);
    const isWithGst = invoice.isGstEnabled !== false;
    const isRateExclude = invoice.rateMode === 'EXCLUDE_TAX';
    if (isRateExclude) {
      rateExcludeTax = priceAfterMargin;
      unitGst = isWithGst && gstPct > 0 ? (rateExcludeTax * (gstPct / 100)) : 0;
      finalSellingPrice = rateExcludeTax + unitGst;
      rate = rateExcludeTax;
      lineTotal = rateExcludeTax * totQty;
    } else {
      finalSellingPrice = priceAfterMargin;
      rateExcludeTax = isWithGst && gstPct > 0 ? (finalSellingPrice / (1 + gstPct / 100)) : finalSellingPrice;
      unitGst = Math.max(0, finalSellingPrice - rateExcludeTax);
      rate = rateExcludeTax;
      lineTotal = rateExcludeTax * totQty;
    }
    const pac         = item.pac || item.product?.cartonSize || 24;       // pieces per carton
    const wtPerCtn    = item.product?.wtPerCartonKg || ((netWtG * pac) / 1000).toFixed(2);
    const ctns        = parseFloat((totQty / pac).toFixed(2));
    const totalNtWtKg = (totQty * netWtG / 1000).toFixed(2);

    return `
      <tr>
        <td style="text-align:center;">${idx + 1}</td>
        <td style="text-align:center;">${hsn}</td>
        <td style="text-align:left;padding-left:6px;">
          ${productName}
          ${isWithGst && unitGst > 0 ? `<br><span style="font-size:7.5px;color:#666;">(₹${finalSellingPrice.toFixed(2)} incl. tax)</span>` : ''}
        </td>
        <td style="text-align:center;">${netWtG}</td>
        <td style="text-align:right;">${rate.toFixed(2)}</td>
        <td style="text-align:center;">${pac}</td>
        <td style="text-align:center;">${wtPerCtn}</td>
        <td style="text-align:center;">${ctns}</td>
        <td style="text-align:center;">${totQty}</td>
        <td style="text-align:center;">${totalNtWtKg}</td>
        <td style="text-align:right;font-weight:600;">${lineTotal.toFixed(2)}</td>
      </tr>`;
  }).join('');

  // Empty rows for spacing (like the actual template)
  const emptyRows = Array(Math.max(0, 8 - invoice.items.length)).fill(0).map(() =>
    `<tr><td colspan="11" style="height:24px;">&nbsp;</td></tr>`).join('');

  const subtotal    = parseFloat(invoice.subtotal) || 0;
  const cgst        = parseFloat(invoice.cgst) || parseFloat(invoice.totalGst) / 2 || 0;
  const sgst        = parseFloat(invoice.sgst) || parseFloat(invoice.totalGst) / 2 || 0;
  const shipping    = parseFloat(invoice.shippingCharges) || 0;
  const discount    = parseFloat(invoice.totalDiscount) || 0;
  const originalTotal = subtotal + cgst + sgst + shipping;
  const effectiveGstPct = invoice.gstRate !== undefined ? Number(invoice.gstRate) : (subtotal > 0 && (cgst + sgst) > 0 ? Math.round(((cgst + sgst) / subtotal) * 100) : 5);
  const grandTotal  = invoice.totalAmount !== undefined && invoice.totalAmount !== null ? parseFloat(invoice.totalAmount) : (originalTotal - discount);
  const grandRounded = Math.round(grandTotal);

  const rawBd = isRetail ? (invoice.dealer?.bankDetails || company.bankDetails || {}) : (company.bankDetails || invoice.dealer?.bankDetails || {});
  const bd = (rawBd.bankName && rawBd.accountNo) ? rawBd : {
    bankName: rawBd.bankName || 'HDFC Bank Ltd.',
    accountNo: rawBd.accountNo || '50200117036854',
    ifscCode: rawBd.ifscCode || 'HDFC0001947',
    branch: rawBd.branch || 'Iyyapanthangal Branch',
    accountType: rawBd.accountType || 'Current',
    upiId: rawBd.upiId || 'vyapar.175693710434@hdfcbank'
  };

  // Terms
  const sanitizeTerms = (val) => String(val || '')
    .split('\n')
    .map(l => l.trim().replace(/^\d+\.\s*/, ''))
    .filter(l => l && !/^\[Action:/i.test(l) && !/^Approval Reason:/i.test(l))
    .join('\n');

  const rawTerms = isRetail
    ? (sanitizeTerms(invoice.dealer?.invoiceTerms) || sanitizeTerms(company.invoiceTerms))
    : (sanitizeTerms(company.invoiceTerms) || sanitizeTerms(invoice.dealer?.invoiceTerms));

  const terms = rawTerms
    ? rawTerms.split('\n').filter(Boolean).map((t, i) => `${i + 1}. ${t}`).join('<br>')
    : `1. Payment within 15 days.<br>2. Interest @ 2% per month on delay.<br>3. Claims if any must be reported at delivery.`;

  const placeOfSupply = company.placeOfSupply || 'Tamil Nadu (33)';
  const signatoryTitle = company.signatoryTitle || 'Authorised Signatory';
  const signatoryName = company.signatoryName || billerName;

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>Invoice ${invoice.invoiceNo}</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    font-family: Arial, Helvetica, sans-serif;
    font-size: 11px;
    color: #1a1a1a;
    background: #fff;
    padding: 20px 24px;
  }
  .outer { max-width: 820px; margin: auto; border: 1.5px solid #ccc; }
  .header-row { display: flex; align-items: stretch; border-bottom: 1.5px solid #ccc; }
  .logo-cell { width: 220px; padding: 10px 14px; border-right: 1.5px solid #ccc; display: flex; flex-direction: column; justify-content: center; }
  .company-cell { flex: 1; padding: 10px 14px; border-right: 1.5px solid #ccc; }
  .inv-meta-cell { width: 220px; padding: 10px 14px; text-align: right; }
  .company-name { font-size: 16px; font-weight: 900; color: #D6295A; text-transform: uppercase; margin-bottom: 3px; }
  .company-addr { font-size: 9.5px; color: #333; line-height: 1.5; }
  .gst-row { font-size: 10px; font-weight: 700; color: #1a1a1a; margin-top: 4px; }
  .inv-title { font-size: 12px; font-weight: 700; color: #333; border-bottom: 1px solid #ccc; padding-bottom: 3px; margin-bottom: 6px; }
  .meta-line { font-size: 10px; color: #333; display: flex; justify-content: space-between; margin-bottom: 2px; }
  .meta-line strong { color: #1a1a1a; }

  .dates-row { display: flex; border-bottom: 1.5px solid #ccc; }
  .date-cell { flex: 1; padding: 5px 14px; display: flex; align-items: center; gap: 8px; font-size: 10px; }
  .date-cell:not(:last-child) { border-right: 1px solid #ccc; }
  .date-label { font-weight: 700; }

  .bill-ship-row { display: flex; border-bottom: 1.5px solid #ccc; }
  .bill-cell { flex: 1; padding: 8px 14px; border-right: 1.5px solid #ccc; }
  .ship-cell { flex: 1; padding: 8px 14px; }
  .section-hdr { font-size: 9px; font-weight: 900; text-transform: uppercase; background: #D6295A; color: #fff; padding: 3px 8px; margin-bottom: 6px; letter-spacing: 0.5px; }
  .bill-name { font-size: 12px; font-weight: 700; margin-bottom: 3px; }
  .bill-addr { font-size: 9.5px; color: #333; line-height: 1.5; }
  .gstin-line { font-size: 9.5px; font-weight: 700; margin-top: 3px; }

  .items-table { width: 100%; border-collapse: collapse; border-bottom: 1.5px solid #ccc; }
  .items-table th {
    background: #D6295A; color: #fff; font-size: 9px; font-weight: 700;
    text-transform: uppercase; padding: 6px 5px; text-align: center;
    border-right: 1px solid rgba(255,255,255,0.3);
    letter-spacing: 0.3px;
  }
  .items-table th:last-child { border-right: none; }
  .items-table td { padding: 5px 5px; border-bottom: 1px solid #eee; font-size: 10px; }
  .items-table tr:nth-child(even) { background: #fafafa; }

  .footer-row { display: flex; border-bottom: 1.5px solid #ccc; }
  .words-cell { flex: 1; padding: 8px 14px; border-right: 1.5px solid #ccc; }
  .words-label { font-size: 9px; font-weight: 900; text-transform: uppercase; color: #1a1a1a; margin-bottom: 4px; }
  .words-text { font-size: 10px; font-weight: 600; color: #1a1a1a; text-transform: uppercase; }

  .totals-table { width: 100%; border-collapse: collapse; }
  .totals-table td { padding: 3px 10px; font-size: 10px; }
  .totals-table .t-label { text-align: right; color: #333; }
  .totals-table .t-value { text-align: right; font-weight: 600; width: 80px; border-left: 1px solid #eee; }
  .totals-table .grand-row td { background: #D6295A; color: #fff; font-weight: 700; font-size: 11px; padding: 5px 10px; }

  .payment-sig-row { display: flex; border-bottom: 1.5px solid #ccc; }
  .payment-cell { flex: 1; padding: 8px 14px; border-right: 1.5px solid #ccc; }
  .sig-cell { width: 280px; padding: 8px 14px; text-align: right; }
  .pay-label { font-size: 9px; font-weight: 900; text-transform: uppercase; border-bottom: 1px solid #ccc; padding-bottom: 3px; margin-bottom: 5px; }
  .bank-table td { font-size: 9.5px; padding: 1.5px 0; }
  .bank-table td:first-child { font-weight: 700; padding-right: 8px; width: 80px; }
  .terms-cell { padding: 8px 14px; }
  .terms-label { font-size: 9px; font-weight: 900; text-decoration: underline; margin-bottom: 3px; }
  .terms-text { font-size: 9.5px; color: #333; line-height: 1.6; }
  .sig-label { font-size: 9px; font-weight: 700; margin-bottom: 30px; }
  .sig-name { font-size: 12px; font-style: italic; color: #D6295A; margin-bottom: 2px; }
  .sig-line { font-size: 9px; font-weight: 700; text-decoration: underline; }
  .footer-strip { padding: 6px 14px; text-align: center; font-size: 9px; color: #555; background: #f9f9f9; }
</style>
</head>
<body>
<div class="outer">

  <!-- ── Header ───────────────────────────────────────────────────────── -->
  <div class="header-row">
    <div class="logo-cell">
      ${logoHtml}
    </div>
    <div class="company-cell">
      <div class="company-name">${billerName}</div>
      <div class="company-addr">
        ${formattedBillerAddress}<br>
        Phone : ${billerPhone}<br>
        <span class="gst-row">GST No. ${billerGst}</span>
      </div>
    </div>
    <div class="inv-meta-cell">
      <div class="inv-title">${invoice.invoiceType === 'ADVANCE' ? 'ADVANCE INVOICE' : 'TAX INVOICE'}</div>
      <div class="meta-line"><span>Invoice #</span><strong>${invoice.invoiceNo}</strong></div>
      <div class="meta-line"><span>Invoice Date :</span><strong>${invDate}</strong></div>
      <div class="meta-line"><span>Due Date :</span><strong>${dueDate}</strong></div>
      <div style="margin-top:6px;font-size:10px;display:flex;justify-content:space-between;">
        <span>Place of Supply :</span><strong>${placeOfSupply}</strong>
      </div>
    </div>
  </div>

  <!-- ── Bill To / Ship To ─────────────────────────────────────────────── -->
  <div class="bill-ship-row">
    <div class="bill-cell">
      <div class="section-hdr">Bill To</div>
      <div class="bill-name">${shipToName}</div>
      <div class="bill-addr">
        ${formattedBillTo}<br>
        ${shipToPhone ? 'PH. ' + shipToPhone : ''}
      </div>
      ${shipToGst && shipToGst !== 'N/A' ? `<div class="gstin-line">GSTIN: ${shipToGst}</div>` : ''}
    </div>
    <div class="ship-cell">
      <div class="section-hdr">Ship To</div>
      <div class="bill-name">${shipToName}</div>
      <div class="bill-addr">
        ${formattedShipTo}<br>
        ${shipToPhone ? 'PH. ' + shipToPhone : ''}
      </div>
    </div>
  </div>

  <!-- ── Items Table ───────────────────────────────────────────────────── -->
  <table class="items-table">
    <thead>
      <tr>
        <th style="width:4%;">S.No</th>
        <th style="width:6%;">HSN</th>
        <th style="width:30%;text-align:left;padding-left:6px;">Item</th>
        <th style="width:7%;">NET WT (G)</th>
        <th style="width:8%;">Rate (Rs.)<br><span style="font-size:7px;opacity:0.9;">(${invoice.rateMode === 'EXCLUDE_TAX' ? 'EXCL. TAX' : 'INCL. TAX'})</span></th>
        <th style="width:5%;">PAC</th>
        <th style="width:8%;">WT/ CTN (Kg)</th>
        <th style="width:6%;">CTNS</th>
        <th style="width:7%;">TOT. QTY</th>
        <th style="width:9%;">TOTAL NT WT (Kg)</th>
        <th style="width:10%;">PRICE</th>
      </tr>
    </thead>
    <tbody>
      ${itemsRows}
      ${emptyRows}
    </tbody>
  </table>

  <!-- ── Bottom Summary & Details (Left: Words, Mode of Payment, Terms | Right: Totals, Account Details, Signature) ──── -->
  <div class="bottom-container" style="display:flex;border-bottom:1.5px solid #ccc;">
    <!-- Left Column: Total in Words, Mode of Payment, Terms & Conditions -->
    <div style="flex:1;border-right:1.5px solid #ccc;display:flex;flex-direction:column;">
      <div style="flex:1;padding:10px 14px;border-bottom:1px solid #ccc;display:flex;flex-direction:column;justify-content:center;">
        <div style="font-size:9px;font-weight:900;text-transform:uppercase;color:#1a1a1a;margin-bottom:4px;letter-spacing:0.3px;">TOTAL AMOUNT IN WORDS:</div>
        <div style="font-size:10px;font-weight:700;color:#1a1a1a;text-transform:uppercase;line-height:1.4;">${numberToWords(grandRounded)}</div>
      </div>
      <div style="flex:1;padding:10px 14px;border-bottom:1px solid #ccc;display:flex;flex-direction:column;justify-content:center;">
        <div style="font-size:9px;font-weight:900;text-transform:uppercase;margin-bottom:4px;color:#1a1a1a;">MODE OF PAYMENT (DETAILS):</div>
        <div style="font-size:9.5px;color:#444;font-style:italic;">Cheque / Demand Draft / NEFT / RTGS / Online Transfer / UPI</div>
      </div>
      <div style="flex:1;padding:10px 14px;display:flex;flex-direction:column;justify-content:center;">
        <div style="font-size:9px;font-weight:900;text-decoration:underline;margin-bottom:4px;color:#1a1a1a;">Terms &amp; Conditions:</div>
        <div style="font-size:9.5px;color:#333;line-height:1.5;">${terms}</div>
      </div>
    </div>

    <!-- Right Column: Totals Table, Account Details, Signature -->
    <div style="width:280px;display:flex;flex-direction:column;">
      <table class="totals-table">
        <tr><td class="t-label">Sub Total<br><span style="font-size:8px;color:#777;">(Without Tax)</span></td><td class="t-value">${subtotal.toFixed(2)}</td></tr>
        ${invoice.isGstEnabled !== false ? `
        <tr><td class="t-label">CGST (${(effectiveGstPct / 2).toFixed(1).replace(/\.0$/, '')}%)</td><td class="t-value">${cgst.toFixed(2)}</td></tr>
        <tr><td class="t-label">SGST (${(effectiveGstPct / 2).toFixed(1).replace(/\.0$/, '')}%)</td><td class="t-value">${sgst.toFixed(2)}</td></tr>
        ` : `<tr><td class="t-label">GST</td><td class="t-value">0.00</td></tr>`}
        ${shipping > 0 ? `<tr><td class="t-label">Shipping</td><td class="t-value">${shipping.toFixed(2)}</td></tr>` : ''}
        <tr><td class="t-label">Original Amount</td><td class="t-value">${originalTotal.toFixed(2)}</td></tr>
        ${discount > 0 ? `<tr><td class="t-label" style="color:#d97706;">Discount</td><td class="t-value" style="color:#d97706;">- ${discount.toFixed(2)}</td></tr>` : ''}
        <tr class="grand-row"><td class="t-label" style="color:#fff;">Amount To be Paid</td><td class="t-value" style="color:#fff;border-left:1px solid rgba(255,255,255,0.3);">${grandRounded}</td></tr>
      </table>

      <!-- Under Amount To be Paid: Account Details -->
      <div style="padding:7px 12px;border-bottom:1px solid #ccc;background:#fafafa;">
        <div style="font-weight:700;font-size:9.5px;text-decoration:underline;margin-bottom:3px;color:#1a1a1a;">Account Details</div>
        <table class="bank-table" style="width:100%;">
          ${billerName ? `<tr><td colspan="2" style="font-weight:700;padding-bottom:2px;font-size:9.5px;color:#D6295A;">${billerName}</td></tr>` : ''}
          ${bd.accountNo ? `<tr><td style="font-weight:700;font-size:9px;color:#555;width:68px;">A/C No.</td><td style="font-weight:700;font-size:9.5px;color:#1a1a1a;">${bd.accountNo}</td></tr>` : ''}
          ${bd.ifscCode  ? `<tr><td style="font-weight:700;font-size:9px;color:#555;">IFSC Code :</td><td style="font-weight:700;font-size:9.5px;color:#1a1a1a;">${bd.ifscCode}</td></tr>` : ''}
          ${bd.bankName  ? `<tr><td style="font-weight:700;font-size:9px;color:#555;">Bank :</td><td style="font-size:9px;color:#1a1a1a;">${bd.bankName}${bd.branch ? ', ' + bd.branch : ''}</td></tr>` : ''}
          ${bd.accountType ? `<tr><td style="font-weight:700;font-size:9px;color:#555;">Type :</td><td style="font-size:9px;color:#1a1a1a;">${bd.accountType}</td></tr>` : ''}
          ${bd.upiId ? `<tr><td style="font-weight:700;font-size:9px;color:#555;">UPI ID:</td><td style="font-size:9px;color:#1a1a1a;">${bd.upiId}</td></tr>` : ''}
        </table>
      </div>

      <!-- Under Account Details: Signature -->
      <div style="padding:8px 14px 10px 14px;text-align:right;margin-top:auto;">
        ${diskSignatureBase64 ? `
          <img src="data:image/png;base64,${diskSignatureBase64}" style="max-height:66px;max-width:210px;object-fit:contain;display:inline-block;mix-blend-mode:multiply;" alt="For ${billerName} - Authorised Signatory" />
        ` : `
          <div style="font-size:10px;font-weight:700;font-style:italic;color:#D6295A;">For ${billerName}.</div>
          <div style="font-size:10px;font-style:italic;color:#333;margin-top:20px;margin-bottom:2px;">${signatoryName}</div>
          <div style="font-size:9px;color:#555;">${signatoryTitle}</div>
          <div style="font-size:9px;font-weight:700;text-decoration:underline;margin-top:2px;">Authorized signature</div>
        `}
      </div>
    </div>
  </div>

  <!-- ── Footer Strip ──────────────────────────────────────────────────── -->
  <div class="footer-strip">
    Regd. Office &amp; Operations : ${formattedBillerAddress}. Ph: ${billerPhone}. |
    CIN- U10790TN2026PTC188398 | Email: contact@mansarafoods.com | Website: www.mansarafoods.com
  </div>
</div>
</body>
</html>`;
};


/**
 * Builds a simple retail/store invoice for dealer-to-store billing.
 * Columns: S.No | Item | Net Wt (G) | Qty | Rate (Rs.) | Amount
 * No carton/CTN columns — clean & simple for dealer store bills.
 */
const buildSimpleRetailInvoiceHtml = (company, invoice) => {
  let logoBase64 = '';
  try {
    const logoPath = path.join(__dirname, '../../public/logo.png');
    if (fs.existsSync(logoPath)) {
      logoBase64 = fs.readFileSync(logoPath).toString('base64');
    }
  } catch (err) {
    console.error('Logo read error:', err);
  }

  // Biller is always the dealer for retail store invoices
  const dealer = invoice.dealer || {};
  const store  = invoice.store  || {};

  let logoHtml = '';
  if (dealer.logoBase64) {
    const src = dealer.logoBase64.startsWith('data:') ? dealer.logoBase64 : `data:image/png;base64,${dealer.logoBase64}`;
    logoHtml = `<img src="${src}" style="height:55px;width:auto;object-fit:contain;" alt="${dealer.companyName}" />`;
  } else if (logoBase64) {
    logoHtml = `<img src="data:image/png;base64,${logoBase64}" style="height:55px;width:auto;object-fit:contain;" alt="Mansara Foods" />`;
  } else {
    logoHtml = `<div style="font-size:20px;font-weight:900;color:#D6295A;">${dealer.companyName || company.name}</div>`;
  }

  const billerName  = dealer.companyName  || company.companyName || company.name || 'Mansara Foods Pvt. Ltd.';
  const billerAddr  = dealer.address      || company.address;
  const billerPhone = dealer.phone        || company.phone;
  const billerGst   = dealer.gstNumber    || company.gstNumber || company.gst || '33AAUCM3644B1ZJ';

  const cleanStr    = (val) => (!val || val === 'undefined' || val === 'null' ? '' : String(val).trim());
  const shipToName  = store.name    || invoice.customerName || 'Valued Customer';
  const billToAddr  = cleanStr(invoice.customerGstAddress || store.gstAddress || store.address || invoice.customerAddress);
  const shipToAddr  = cleanStr(store.address || invoice.customerAddress);
  const shipToPhone = store.phone   || invoice.customerPhone || '';
  const shipToGst   = cleanStr(invoice.customerGst || store.gstNumber || store.gstNo || store.gstin);

  const rawDate = invoice.invoiceDate || invoice.createdAt;
  const invDate = new Date(rawDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: '2-digit' });
  const dueDate = invoice.dueDate
    ? new Date(invoice.dueDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: '2-digit' })
    : new Date(new Date(rawDate).setDate(new Date(rawDate).getDate() + 15))
        .toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: '2-digit' });

  // Build rows: S.No | Item (SKU) | Net Wt (G) | Qty | Rate | Amount
  const parseWeightG = (wt) => {
    if (!wt) return '';
    if (typeof wt === 'number') return wt;
    const str = String(wt).toLowerCase().replace(/\s+/g, '');
    const num = parseFloat(str);
    if (isNaN(num)) return '';
    if (str.includes('kg')) return Math.round(num * 1000);
    return num;
  };

  const itemsRows = invoice.items.map((item, idx) => {
    const productName = item.product?.name || 'Product';
    const sku         = item.product?.sku   || '';
    const netWtG      = parseWeightG(item.product?.netWeightG || item.product?.weight) || '';
    const mrp         = parseFloat(item.product?.mrp || item.unitPrice || item.product?.price || 0);
    const marginPct   = parseFloat(item.marginPct) || 0;
    const gstPct      = parseFloat(item.gstPercent || item.product?.gstPercent || 5);
    const totQty      = parseInt(item.quantity) || 0;

    let marginAmount, finalSellingPrice, rate, lineTotal, rateExcludeTax, unitGst;
    marginAmount = mrp * (marginPct / 100);
    const priceAfterMargin = Math.max(0, mrp - marginAmount);
    const isWithGst = invoice.isGstEnabled !== false;
    const isRateExclude = invoice.rateMode === 'EXCLUDE_TAX';
    if (isRateExclude) {
      rateExcludeTax = priceAfterMargin;
      unitGst = isWithGst && gstPct > 0 ? (rateExcludeTax * (gstPct / 100)) : 0;
      finalSellingPrice = rateExcludeTax + unitGst;
      rate = rateExcludeTax;
      lineTotal = rateExcludeTax * totQty;
    } else {
      finalSellingPrice = priceAfterMargin;
      rateExcludeTax = isWithGst && gstPct > 0 ? (finalSellingPrice / (1 + gstPct / 100)) : finalSellingPrice;
      unitGst = Math.max(0, finalSellingPrice - rateExcludeTax);
      rate = rateExcludeTax;
      lineTotal = rateExcludeTax * totQty;
    }
    const totalWtKg   = netWtG ? (totQty * netWtG / 1000).toFixed(2) : '';

    return `
      <tr>
        <td style="text-align:center;">${idx + 1}</td>
        <td style="text-align:left;padding-left:6px;">
          <div style="font-weight:700;">${productName}</div>
          ${isWithGst && unitGst > 0 ? `<div style="font-size:8.5px;color:#666;">(₹${finalSellingPrice.toFixed(2)} incl. tax)</div>` : ''}
          ${sku ? `<div style="font-size:8.5px;color:#888;">SKU: ${sku}</div>` : ''}
        </td>
        <td style="text-align:center;">${netWtG || '—'}</td>
        <td style="text-align:center;font-weight:600;">${totQty} ${item.product?.unit || 'PCS'}</td>
        ${totalWtKg ? `<td style="text-align:center;">${totalWtKg} Kg</td>` : '<td style="text-align:center;">—</td>'}
        <td style="text-align:right;">₹${rate.toFixed(2)}</td>
        <td style="text-align:right;font-weight:700;">₹${lineTotal.toFixed(2)}</td>
      </tr>`;
  }).join('');

  const emptyRows = Array(Math.max(0, 6 - invoice.items.length)).fill(0).map(() =>
    `<tr><td colspan="7" style="height:22px;">&nbsp;</td></tr>`).join('');

  const subtotal   = parseFloat(invoice.subtotal)    || 0;
  const cgst       = parseFloat(invoice.cgst)        || parseFloat(invoice.totalGst) / 2 || 0;
  const sgst       = parseFloat(invoice.sgst)        || parseFloat(invoice.totalGst) / 2 || 0;
  const shipping   = parseFloat(invoice.shippingCharges) || 0;
  const discount   = parseFloat(invoice.totalDiscount) || 0;
  const originalTotal = subtotal + cgst + sgst + shipping;
  const effectiveGstPct = invoice.gstRate !== undefined ? Number(invoice.gstRate) : (subtotal > 0 && (cgst + sgst) > 0 ? Math.round(((cgst + sgst) / subtotal) * 100) : 5);
  const grandTotal = invoice.totalAmount !== undefined && invoice.totalAmount !== null ? parseFloat(invoice.totalAmount) : (originalTotal - discount);
  const grandRounded = Math.round(grandTotal);

  const rawDealerBd = dealer.bankDetails || {};
  const bd = (rawDealerBd.bankName && rawDealerBd.accountNo) ? rawDealerBd : {
    bankName: rawDealerBd.bankName || 'HDFC Bank Ltd.',
    accountNo: rawDealerBd.accountNo || '50200117036854',
    ifscCode: rawDealerBd.ifscCode || 'HDFC0001947',
    branch: rawDealerBd.branch || 'Iyyapanthangal Branch',
    accountType: rawDealerBd.accountType || 'Current',
    upiId: rawDealerBd.upiId || 'vyapar.175693710434@hdfcbank'
  };
  const cleanDealerTerms = String(dealer.invoiceTerms || '')
    .split('\n')
    .map(l => l.trim().replace(/^\d+\.\s*/, ''))
    .filter(l => l && !/^\[Action:/i.test(l) && !/^Approval Reason:/i.test(l));
  const terms = cleanDealerTerms.length > 0
    ? cleanDealerTerms.map((t, i) => `${i + 1}. ${t}`).join('<br>')
    : `1. Payment within 15 days.<br>2. Interest @ 2% per month on delay.<br>3. Claims must be reported at delivery.`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>Invoice ${invoice.invoiceNo}</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: Arial, Helvetica, sans-serif; font-size: 11px; color: #1a1a1a; background: #fff; padding: 20px 24px; }
  .outer { max-width: 780px; margin: auto; border: 1.5px solid #ccc; }
  .header-row { display: flex; align-items: stretch; border-bottom: 1.5px solid #ccc; }
  .logo-cell { width: 200px; padding: 10px 14px; border-right: 1.5px solid #ccc; display: flex; flex-direction: column; justify-content: center; }
  .company-cell { flex: 1; padding: 10px 14px; border-right: 1.5px solid #ccc; }
  .inv-meta-cell { width: 200px; padding: 10px 14px; text-align: right; }
  .company-name { font-size: 14px; font-weight: 900; color: #D6295A; text-transform: uppercase; margin-bottom: 3px; }
  .company-addr { font-size: 9.5px; color: #333; line-height: 1.5; }
  .gst-row { font-size: 10px; font-weight: 700; color: #1a1a1a; margin-top: 4px; }
  .inv-title { font-size: 12px; font-weight: 700; color: #333; border-bottom: 1px solid #ccc; padding-bottom: 3px; margin-bottom: 6px; }
  .meta-line { font-size: 10px; color: #333; display: flex; justify-content: space-between; margin-bottom: 2px; }
  .meta-line strong { color: #1a1a1a; }
  .bill-ship-row { display: flex; border-bottom: 1.5px solid #ccc; }
  .bill-cell { flex: 1; padding: 8px 14px; border-right: 1.5px solid #ccc; }
  .ship-cell { flex: 1; padding: 8px 14px; }
  .section-hdr { font-size: 9px; font-weight: 900; text-transform: uppercase; background: #D6295A; color: #fff; padding: 3px 8px; margin-bottom: 6px; letter-spacing: 0.5px; }
  .bill-name { font-size: 12px; font-weight: 700; margin-bottom: 3px; }
  .bill-addr { font-size: 9.5px; color: #333; line-height: 1.5; }
  .gstin-line { font-size: 9.5px; font-weight: 700; margin-top: 3px; }
  .items-table { width: 100%; border-collapse: collapse; border-bottom: 1.5px solid #ccc; }
  .items-table th { background: #D6295A; color: #fff; font-size: 9px; font-weight: 700; text-transform: uppercase; padding: 6px 5px; text-align: center; border-right: 1px solid rgba(255,255,255,0.3); letter-spacing: 0.3px; }
  .items-table th:last-child { border-right: none; }
  .items-table td { padding: 5px 5px; border-bottom: 1px solid #eee; font-size: 10px; }
  .items-table tr:nth-child(even) { background: #fafafa; }
  .footer-row { display: flex; border-bottom: 1.5px solid #ccc; }
  .words-cell { flex: 1; padding: 8px 14px; border-right: 1.5px solid #ccc; }
  .words-label { font-size: 9px; font-weight: 900; text-transform: uppercase; margin-bottom: 4px; }
  .words-text { font-size: 10px; font-weight: 600; text-transform: uppercase; }
  .totals-table { width: 100%; border-collapse: collapse; }
  .totals-table td { padding: 3px 10px; font-size: 10px; }
  .totals-table .t-label { text-align: right; color: #333; }
  .totals-table .t-value { text-align: right; font-weight: 600; width: 80px; border-left: 1px solid #eee; }
  .totals-table .grand-row td { background: #D6295A; color: #fff; font-weight: 700; font-size: 11px; padding: 5px 10px; }
  .payment-sig-row { display: flex; border-bottom: 1.5px solid #ccc; }
  .payment-cell { flex: 1; padding: 8px 14px; border-right: 1.5px solid #ccc; }
  .pay-label { font-size: 9px; font-weight: 900; text-transform: uppercase; border-bottom: 1px solid #ccc; padding-bottom: 3px; margin-bottom: 5px; }
  .bank-table td { font-size: 9.5px; padding: 1.5px 0; }
  .bank-table td:first-child { font-weight: 700; padding-right: 8px; width: 80px; }
  .footer-strip { padding: 6px 14px; text-align: center; font-size: 9px; color: #555; background: #f9f9f9; }
</style>
</head>
<body>
<div class="outer">

  <!-- Header -->
  <div class="header-row">
    <div class="logo-cell">${logoHtml}</div>
    <div class="company-cell">
      <div class="company-name">${billerName}</div>
      <div class="company-addr">
        ${billerAddr}<br>
        Phone: ${billerPhone}<br>
        <span class="gst-row">GST No. ${billerGst}</span>
      </div>
    </div>
    <div class="inv-meta-cell">
      <div class="inv-title">TAX INVOICE</div>
      <div class="meta-line"><span>Invoice #</span><strong>${invoice.invoiceNo}</strong></div>
      <div class="meta-line"><span>Date :</span><strong>${invDate}</strong></div>
      <div class="meta-line"><span>Due Date :</span><strong>${dueDate}</strong></div>
      ${invoice.isCredit ? '<div style="margin-top:5px;font-size:9px;font-weight:700;color:#B45309;background:#FEF3C7;padding:2px 6px;border-radius:4px;display:inline-block;">CREDIT BILL</div>' : ''}
    </div>
  </div>

  <!-- Bill To / Ship To -->
  <div class="bill-ship-row">
    <div class="bill-cell">
      <div class="section-hdr">Bill To</div>
      <div class="bill-name">${shipToName}</div>
      <div class="bill-addr">${billToAddr}${shipToPhone ? '<br>PH. ' + shipToPhone : ''}</div>
      ${shipToGst && shipToGst !== 'N/A' ? `<div class="gstin-line">GSTIN: ${shipToGst}</div>` : ''}
    </div>
    <div class="ship-cell">
      <div class="section-hdr">Ship To</div>
      <div class="bill-name">${shipToName}</div>
      <div class="bill-addr">${shipToAddr}${shipToPhone ? '<br>PH. ' + shipToPhone : ''}</div>
    </div>
  </div>

  <!-- Items Table: Simplified -->
  <table class="items-table">
    <thead>
      <tr>
        <th style="width:5%;">S.No</th>
        <th style="width:32%;text-align:left;padding-left:6px;">Item</th>
        <th style="width:9%;">NET WT (G)</th>
        <th style="width:11%;">QTY</th>
        <th style="width:11%;">TOTAL WT (Kg)</th>
        <th style="width:12%;">Rate (Rs.)</th>
        <th style="width:12%;">Amount</th>
      </tr>
    </thead>
    <tbody>
      ${itemsRows}
      ${emptyRows}
    </tbody>
  </table>

  <!-- ── Bottom Summary & Details (Left: Words, Mode of Payment, Terms | Right: Totals, Account Details, Signature) ──── -->
  <div class="bottom-container" style="display:flex;border-bottom:1.5px solid #ccc;">
    <!-- Left Column: Total in Words, Mode of Payment, Terms & Conditions -->
    <div style="flex:1;border-right:1.5px solid #ccc;display:flex;flex-direction:column;">
      <div style="flex:1;padding:10px 14px;border-bottom:1px solid #ccc;display:flex;flex-direction:column;justify-content:center;">
        <div style="font-size:9px;font-weight:900;text-transform:uppercase;color:#1a1a1a;margin-bottom:4px;letter-spacing:0.3px;">TOTAL AMOUNT IN WORDS:</div>
        <div style="font-size:10px;font-weight:700;color:#1a1a1a;text-transform:uppercase;line-height:1.4;">${numberToWords(grandRounded)}</div>
      </div>
      <div style="flex:1;padding:10px 14px;border-bottom:1px solid #ccc;display:flex;flex-direction:column;justify-content:center;">
        <div style="font-size:9px;font-weight:900;text-transform:uppercase;margin-bottom:4px;color:#1a1a1a;">MODE OF PAYMENT (DETAILS):</div>
        <div style="font-size:9.5px;color:#444;font-style:italic;">Cheque / Demand Draft / NEFT / RTGS / Online Transfer / UPI</div>
      </div>
      <div style="flex:1;padding:10px 14px;display:flex;flex-direction:column;justify-content:center;">
        <div style="font-size:9px;font-weight:900;text-decoration:underline;margin-bottom:4px;color:#1a1a1a;">Terms &amp; Conditions:</div>
        <div style="font-size:9.5px;color:#333;line-height:1.5;">${terms}</div>
      </div>
    </div>

    <!-- Right Column: Totals Table, Account Details, Signature -->
    <div style="width:260px;display:flex;flex-direction:column;">
      <table class="totals-table">
        <tr><td class="t-label">Sub Total<br><span style="font-size:8px;color:#777;">(Without Tax)</span></td><td class="t-value">${subtotal.toFixed(2)}</td></tr>
        ${invoice.isGstEnabled !== false ? `
        <tr><td class="t-label">CGST (${(effectiveGstPct / 2).toFixed(1).replace(/\.0$/, '')}%)</td><td class="t-value">${cgst.toFixed(2)}</td></tr>
        <tr><td class="t-label">SGST (${(effectiveGstPct / 2).toFixed(1).replace(/\.0$/, '')}%)</td><td class="t-value">${sgst.toFixed(2)}</td></tr>
        ` : `<tr><td class="t-label">GST</td><td class="t-value">0.00</td></tr>`}
        ${shipping > 0 ? `<tr><td class="t-label">Shipping</td><td class="t-value">${shipping.toFixed(0)}</td></tr>` : ''}
        <tr><td class="t-label">Original Amount</td><td class="t-value">${originalTotal.toFixed(2)}</td></tr>
        ${discount > 0 ? `<tr><td class="t-label" style="color:#d97706;">Discount</td><td class="t-value" style="color:#d97706;">- ${discount.toFixed(2)}</td></tr>` : ''}
        <tr class="grand-row"><td class="t-label" style="color:#fff;">Amount To Be Paid</td><td class="t-value" style="color:#fff;border-left:1px solid rgba(255,255,255,0.3);">${grandRounded}</td></tr>
      </table>

      <!-- Under Amount To be Paid: Account Details -->
      <div style="padding:7px 12px;border-bottom:1px solid #ccc;background:#fafafa;">
        <div style="font-weight:700;font-size:9.5px;text-decoration:underline;margin-bottom:3px;color:#1a1a1a;">Account Details</div>
        <table class="bank-table" style="width:100%;">
          ${billerName ? `<tr><td colspan="2" style="font-weight:700;padding-bottom:2px;font-size:9.5px;color:#D6295A;">${billerName}</td></tr>` : ''}
          ${bd.accountNo ? `<tr><td style="font-weight:700;font-size:9px;color:#555;width:68px;">A/C No.</td><td style="font-weight:700;font-size:9.5px;color:#1a1a1a;">${bd.accountNo}</td></tr>` : ''}
          ${bd.ifscCode  ? `<tr><td style="font-weight:700;font-size:9px;color:#555;">IFSC :</td><td style="font-weight:700;font-size:9.5px;color:#1a1a1a;">${bd.ifscCode}</td></tr>` : ''}
          ${bd.bankName  ? `<tr><td style="font-weight:700;font-size:9px;color:#555;">Bank :</td><td style="font-size:9px;color:#1a1a1a;">${bd.bankName}${bd.branch ? ', ' + bd.branch : ''}</td></tr>` : ''}
          ${bd.upiId     ? `<tr><td style="font-weight:700;font-size:9px;color:#555;">UPI ID:</td><td style="font-size:9px;color:#1a1a1a;">${bd.upiId}</td></tr>` : ''}
        </table>
      </div>

      <!-- Under Account Details: Signature -->
      <div style="padding:8px 14px 10px 14px;text-align:right;margin-top:auto;">
        ${(() => {
          try {
            const sigPath = path.join(__dirname, '../../public/authorised-signature.png');
            if (fs.existsSync(sigPath)) {
              const sigB64 = fs.readFileSync(sigPath).toString('base64');
              return `<img src="data:image/png;base64,${sigB64}" style="max-height:62px;max-width:195px;object-fit:contain;display:inline-block;mix-blend-mode:multiply;" alt="For ${billerName} - Authorised Signatory" />`;
            }
          } catch (_) {}
          return `
            <div style="font-size:10px;font-weight:700;font-style:italic;color:#D6295A;">For ${billerName}.</div>
            <div style="font-size:10px;font-style:italic;color:#333;margin-top:20px;margin-bottom:2px;">Authorised Signatory</div>
            <div style="font-size:9px;font-weight:700;text-decoration:underline;">Authorised Signature</div>
          `;
        })()}
      </div>
    </div>
  </div>

  <!-- Footer Strip -->
  <div class="footer-strip">
    Powered by Mansara Foods CRM &nbsp;|&nbsp; contact@mansarafoods.com &nbsp;|&nbsp; www.mansarafoods.com
  </div>
</div>
</body>
</html>`;
};

function getOrdinalSuffix(day) {
  if (day > 3 && day < 21) return 'th';
  switch (day % 10) {
    case 1: return 'st';
    case 2: return 'nd';
    case 3: return 'rd';
    default: return 'th';
  }
}

/**
 * Builds the Dealer Appointment Agreement HTML
 * Matches the Mansara Foods agreement format with customizable template clauses and terms
 */
const buildAgreementHtml = (company, dealer, customTemplate = null) => {
  const template = mergeAppointmentTemplate(customTemplate || {});

  let logoBase64 = '';
  try {
    const logoPath = path.join(__dirname, '../../public/logo.png');
    if (fs.existsSync(logoPath)) {
      logoBase64 = fs.readFileSync(logoPath).toString('base64');
    }
  } catch (e) {}

  const logoHtml = logoBase64
    ? `<img src="data:image/png;base64,${logoBase64}" style="height:70px;width:auto;object-fit:contain;" alt="Mansara Foods" />`
    : `<div style="font-size:22px;font-weight:900;color:#D6295A;">MANSARA</div>`;

  const today = new Date();
  const day   = today.getDate();
  const month = today.toLocaleString('en-IN', { month: 'long' }).toUpperCase();
  const year  = today.getFullYear();

  // Agreement number: MFD/DAA/YEAR/XXX
  const agreeNo = dealer.agreementNumber || `MFD/DAA/${year}/${String(dealer.agreeSeq || 1).padStart(3, '0')}`;

  const zones = Array.isArray(dealer.zones) ? dealer.zones.join(', ') : (dealer.zones || 'Chennai');
  const dealerCity = dealer.city || 'Chennai';
  const companyNameStr = (dealer?.companyName || 'B2B Partner').toString();
  const dealerAddrStr  = [dealer?.address, dealerCity, dealer?.state].filter(Boolean).join(', ') || 'Address Not Specified';
  const dealerContactPerson = (dealer.user?.name || dealer.contactName || 'AUTHORIZED SIGNATORY').toString();

  const tokens = {
    DAY: day,
    DAY_ORDINAL: `${day}${getOrdinalSuffix(day)}`,
    MONTH: month,
    YEAR: year,
    AGREEMENT_NO: agreeNo,
    DEALER_COMPANY_NAME: companyNameStr.toUpperCase(),
    DEALER_ADDRESS: dealerAddrStr.toUpperCase(),
    DEALER_CONTACT_NAME: dealerContactPerson.toUpperCase(),
    TERRITORY: zones,
    ZONES: zones,
    DEALER_CITY: dealerCity,
    DEALER_STATE: dealer?.state || 'Tamil Nadu',
    DEALER_PHONE: dealer.phone || '—',
    DEALER_EMAIL: dealer.user?.email || '—',
    DEALER_GST: dealer.gstNumber || '—',
    SECURITY_DEPOSIT: (dealer.initialDeposit || 0).toLocaleString('en-IN'),
    COMPANY_NAME: company.name || company.companyName || 'Mansara Foods Pvt. Ltd.',
    COMPANY_ADDRESS: company.address || 'B4, No.13, Balaji Nagar 1st street extn, Noombal, Chennai – 600077',
    COMPANY_PHONE: company.phone || '+91-88388 87064',
    COMPANY_GST: company.gstNumber || '33AAUCM3644B1ZJ'
  };

  const renderedRecitals = (template.recitals || [])
    .map(r => `<p>${interpolateTokens(r, tokens)}</p>`)
    .join('\n  ');

  const renderedWitnesseth = template.witnesseth
    ? `<h3>Now This Agreement Witnesseth as Follows:</h3>\n  ` +
      template.witnesseth.split('\n\n').map(p => `<p>${interpolateTokens(p, tokens)}</p>`).join('\n  ')
    : '';

  const renderedClauses = (template.clauses || []).map((c, idx) => {
    const num = c.num !== undefined ? c.num : idx + 1;
    const titleHtml = c.title ? `<strong>${interpolateTokens(c.title, tokens)}:</strong> ` : '';
    return `<div class="clause"><span class="clause-num">${num}.</span> ${titleHtml}${interpolateTokens(c.text, tokens)}</div>`;
  }).join('\n  ');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>${interpolateTokens(template.title, tokens)} - ${companyNameStr}</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    font-family: Arial, Helvetica, sans-serif;
    font-size: 11.5px;
    color: #1a1a1a;
    background: #fff;
    padding: 30px 40px;
    line-height: 1.7;
  }
  .outer { max-width: 800px; margin: auto; }
  .header { display: flex; align-items: center; gap: 20px; border-bottom: 3px solid #D6295A; padding-bottom: 14px; margin-bottom: 18px; }
  .company-hdr { flex: 1; }
  .company-title { font-size: 26px; font-weight: 900; color: #D6295A; text-transform: uppercase; letter-spacing: 1px; }
  .company-sub { font-size: 10px; color: #555; margin-top: 3px; }
  .agree-title { text-align: center; font-size: 14px; font-weight: 900; text-decoration: underline; text-transform: uppercase; margin-bottom: 4px; letter-spacing: 0.5px; }
  .agree-subtitle { text-align: center; font-size: 11px; font-weight: 700; text-transform: uppercase; margin-bottom: 16px; color: #555; }
  p { margin-bottom: 10px; text-align: justify; }
  .field { font-weight: 700; text-decoration: underline; }
  .bold { font-weight: 700; }
  .center { text-align: center; }
  h3 { font-size: 12px; font-weight: 900; margin: 18px 0 8px; text-transform: uppercase; text-decoration: underline; }
  table.details { width: 100%; border-collapse: collapse; margin: 12px 0 18px; }
  table.details th, table.details td { border: 1px solid #999; padding: 6px 10px; font-size: 11px; }
  table.details th { background: #f0f0f0; font-weight: 700; width: 45%; }
  .clause { margin-bottom: 8px; }
  .clause-num { font-weight: 700; }
  .sig-section { display: flex; justify-content: space-between; margin-top: 50px; gap: 30px; }
  .sig-block { flex: 1; }
  .sig-party { font-size: 10px; font-weight: 700; text-transform: uppercase; margin-bottom: 40px; }
  .sig-line { border-top: 1.5px solid #1a1a1a; padding-top: 5px; font-size: 10px; font-weight: 700; }
  .footer-strip { margin-top: 30px; border-top: 2px solid #D6295A; padding-top: 8px; text-align: center; font-size: 9px; color: #555; }
  .watermark-container { position: fixed; top: 50%; left: 50%; transform: translate(-50%, -50%); display: flex; align-items: center; justify-content: center; pointer-events: none; z-index: 0; }
  .watermark-logo { width: 340px; max-width: 70%; height: auto; opacity: 0.08; object-fit: contain; }
</style>
</head>
<body>
<div class="watermark-container">
  ${logoBase64 ? `<img src="data:image/png;base64,${logoBase64}" class="watermark-logo" alt="Mansara Foods Watermark" />` : `<div style="font-size:70px;font-weight:900;color:rgba(214,41,90,0.05);transform:rotate(-30deg);white-space:nowrap;">MANSARA FOODS</div>`}
</div>
<div class="outer">

  <!-- Header -->
  <div class="header">
    <div>${logoHtml}</div>
    <div class="company-hdr">
      <div class="company-title">${company.name || company.companyName || 'Mansara Foods Pvt Ltd'}</div>
      <div class="company-sub">${company.address || 'B4, No.13, Balaji Nagar 1st street extn, Noombal, Chennai – 600077'}, Tamil Nadu</div>
      <div class="company-sub">Ph: ${company.phone || '+91-88388 87064'} | GST: ${company.gstNumber || '33AAUCM3644B1ZJ'}</div>
    </div>
  </div>

  <!-- Title -->
  <div class="agree-title">${interpolateTokens(template.title, tokens)}</div>
  ${template.subtitle ? `<div class="agree-subtitle">${interpolateTokens(template.subtitle, tokens)}</div>` : ''}

  <p><strong>Agreement No.:</strong> <span class="field">${agreeNo}</span></p>
  <p><strong>Date:</strong> <span class="field"> ${day} / ${month} / ${year} </span></p>
  <br>
  <p>${interpolateTokens(template.preamble, tokens)}</p>
  <p><strong>BETWEEN</strong></p>
  <p>${interpolateTokens(template.companyDescription, tokens)}</p>
  <p><strong>AND</strong></p>
  <p>${interpolateTokens(template.dealerDescription, tokens)}</p>

  ${renderedRecitals}

  ${renderedWitnesseth}

  <h3>Dealer Details</h3>
  <table class="details">
    <tr><th>Particulars</th><th>Details</th></tr>
    <tr><td>Dealer Name</td><td>${dealer.companyName}</td></tr>
    <tr><td>Nature of Business</td><td>${dealer.dealerType === 'DISTRIBUTOR' ? 'Distributorship' : 'Proprietorship'}</td></tr>
    <tr><td>Proprietor / Authorized Person</td><td>${dealer.user?.name || dealer.contactName || '—'}</td></tr>
    <tr><td>GST No</td><td>${dealer.gstNumber || '—'}</td></tr>
    <tr><td>UDYAM Registration No.</td><td>${dealer.udyamNo || '—'}</td></tr>
    <tr><td>Assigned Territory / Zone</td><td>${zones}</td></tr>
    <tr><td>Dealer Category</td><td>${dealer.dealerCategory || 'STARTER'}</td></tr>
    <tr><td>Contact Phone</td><td>${dealer.phone || '—'}</td></tr>
  </table>

  <h3>Terms &amp; Conditions</h3>
  ${renderedClauses}

  <!-- Signatures -->
  <div class="sig-section">
    <div class="sig-block">
      <div class="sig-party">${interpolateTokens(template.signatoryDealerParty, tokens)}</div>
      <div class="sig-line">${interpolateTokens(template.signatoryDealerTitle, tokens)}</div>
      <div style="font-size:9px;color:#555;margin-top:3px;">Name: ${(dealer.user?.name || dealer.contactName || '_________________')} &nbsp; Date: _________________</div>
    </div>
    <div class="sig-block" style="text-align:right;">
      <div class="sig-party">${interpolateTokens(template.signatoryCompanyParty, tokens)}</div>
      <div class="sig-line">${interpolateTokens(template.signatoryCompanyTitle, tokens)}</div>
      <div style="font-size:9px;color:#555;margin-top:3px;">Date: ${day}/${month}/${year}</div>
    </div>
  </div>

  <!-- Footer -->
  <div class="footer-strip">
    ${interpolateTokens(template.footerText || 'Mansara Foods Private Limited • Confidential Dealer Legal Deed', tokens)}
  </div>
</div>
</body>
</html>`;
};

/**
 * Builds the Dealer Relationship Closure & Termination Agreement HTML
 * Matches the Mansara Foods formal agreement layout with mutual release and no-dues clauses
 */
const buildClosureAgreementHtml = (company, dealer, customTemplate = null) => {
  const template = mergeClosureTemplate(customTemplate || {});

  let logoBase64 = '';
  try {
    const logoPath = path.join(__dirname, '../../public/logo.png');
    if (fs.existsSync(logoPath)) {
      logoBase64 = fs.readFileSync(logoPath).toString('base64');
    }
  } catch (e) {}

  const logoHtml = logoBase64
    ? `<img src="data:image/png;base64,${logoBase64}" style="height:70px;width:auto;object-fit:contain;" alt="Mansara Foods" />`
    : `<div style="font-size:22px;font-weight:900;color:#D6295A;">MANSARA</div>`;

  const closureDate = dealer.closedAt ? new Date(dealer.closedAt) : new Date();
  const day   = closureDate.getDate();
  const month = closureDate.toLocaleString('en-IN', { month: 'long' }).toUpperCase();
  const year  = closureDate.getFullYear();

  const originalYear = dealer.approvedAt ? new Date(dealer.approvedAt).getFullYear() : (dealer.createdAt ? new Date(dealer.createdAt).getFullYear() : year);
  const origAgreeNo = dealer.agreementNumber || `MFD/DAA/${originalYear}/${String(dealer.agreeSeq || 1).padStart(3, '0')}`;
  const closeAgreeNo = dealer.closureAgreementNumber || `MFD/DCA/${year}/${String(dealer.closureAgreeSeq || 1).padStart(3, '0')}`;

  const zones = Array.isArray(dealer.zones) ? dealer.zones.join(', ') : (dealer.zones || 'Chennai');
  const dealerCity = dealer.city || 'Chennai';
  const companyNameStr = (dealer?.companyName || 'B2B Partner').toString();
  const dealerAddrStr  = [dealer?.address, dealerCity, dealer?.state].filter(Boolean).join(', ') || 'Address Not Specified';
  const closureReason  = dealer.closureReason || 'Mutual Agreement of both Parties';
  const closureNotes   = dealer.closureNotes || 'Accounts reconciled with zero outstanding dues. Security deposit settled.';
  const depositStr     = (dealer.initialDeposit || 0).toLocaleString('en-IN');
  const settlementStatus = dealer.closureSettlementStatus || 'SETTLED & RECONCILED';
  const dealerContactPerson = (dealer.user?.name || dealer.contactName || 'AUTHORIZED SIGNATORY').toString();

  const tokens = {
    DAY: day,
    DAY_ORDINAL: `${day}${getOrdinalSuffix(day)}`,
    MONTH: month,
    YEAR: year,
    ORIGINAL_AGREEMENT_NO: origAgreeNo,
    CLOSURE_AGREEMENT_NO: closeAgreeNo,
    CLOSURE_DATE: `${day} ${month} ${year}`,
    CLOSURE_REASON: closureReason,
    CLOSURE_NOTES: closureNotes,
    SETTLEMENT_STATUS: settlementStatus,
    DEALER_COMPANY_NAME: companyNameStr.toUpperCase(),
    DEALER_ADDRESS: dealerAddrStr.toUpperCase(),
    DEALER_CONTACT_NAME: dealerContactPerson.toUpperCase(),
    TERRITORY: zones,
    ZONES: zones,
    DEALER_CITY: dealerCity,
    DEALER_STATE: dealer?.state || 'Tamil Nadu',
    DEALER_PHONE: dealer.phone || '—',
    DEALER_EMAIL: dealer.user?.email || '—',
    DEALER_GST: dealer.gstNumber || '—',
    SECURITY_DEPOSIT: depositStr,
    COMPANY_NAME: company.name || company.companyName || 'Mansara Foods Pvt. Ltd.',
    COMPANY_ADDRESS: company.address || 'B4, No.13, Balaji Nagar 1st street extn, Noombal, Chennai – 600077',
    COMPANY_PHONE: company.phone || '+91-88388 87064',
    COMPANY_GST: company.gstNumber || '33AAUCM3644B1ZJ'
  };

  const renderedRecitals = (template.recitals || [])
    .map(r => `<p>${interpolateTokens(r, tokens)}</p>`)
    .join('\n  ');

  const renderedClauses = (template.clauses || []).map((c, idx) => {
    const num = c.num !== undefined ? c.num : idx + 1;
    const titleHtml = c.title ? `<span class="clause-num">${num}. ${interpolateTokens(c.title, tokens)}:</span> ` : `<span class="clause-num">${num}.</span> `;
    return `<div class="clause">${titleHtml}${interpolateTokens(c.text, tokens)}</div>`;
  }).join('\n  ');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>${interpolateTokens(template.title, tokens)} - ${companyNameStr}</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    font-family: Arial, Helvetica, sans-serif;
    font-size: 11.5px;
    color: #1a1a1a;
    background: #fff;
    padding: 30px 40px;
    line-height: 1.7;
  }
  .outer { max-width: 800px; margin: auto; }
  .header { display: flex; align-items: center; gap: 20px; border-bottom: 3px solid #D6295A; padding-bottom: 14px; margin-bottom: 18px; }
  .company-hdr { flex: 1; }
  .company-title { font-size: 26px; font-weight: 900; color: #D6295A; text-transform: uppercase; letter-spacing: 1px; }
  .company-sub { font-size: 10px; color: #555; margin-top: 3px; }
  .agree-title { text-align: center; font-size: 14px; font-weight: 900; text-decoration: underline; text-transform: uppercase; margin-bottom: 4px; letter-spacing: 0.5px; color: #991b1b; }
  .agree-subtitle { text-align: center; font-size: 11px; font-weight: 700; text-transform: uppercase; margin-bottom: 16px; color: #555; }
  p { margin-bottom: 10px; text-align: justify; }
  .field { font-weight: 700; text-decoration: underline; }
  .bold { font-weight: 700; }
  .center { text-align: center; }
  h3 { font-size: 12px; font-weight: 900; margin: 18px 0 8px; text-transform: uppercase; text-decoration: underline; }
  table.details { width: 100%; border-collapse: collapse; margin: 12px 0 18px; }
  table.details th, table.details td { border: 1px solid #999; padding: 6px 10px; font-size: 11px; }
  table.details th { background: #fbebee; font-weight: 700; width: 45%; color: #881337; }
  .clause { margin-bottom: 8px; }
  .clause-num { font-weight: 700; }
  .highlight-box { background: #fff1f2; border: 1.5px solid #fecdd3; border-radius: 6px; padding: 10px 14px; margin: 12px 0 16px; }
  .sig-section { display: flex; justify-content: space-between; margin-top: 45px; gap: 30px; }
  .sig-block { flex: 1; }
  .sig-party { font-size: 10px; font-weight: 700; text-transform: uppercase; margin-bottom: 40px; }
  .sig-line { border-top: 1.5px solid #1a1a1a; padding-top: 5px; font-size: 10px; font-weight: 700; }
  .footer-strip { margin-top: 30px; border-top: 2px solid #D6295A; padding-top: 8px; text-align: center; font-size: 9px; color: #555; }
  .watermark-container { position: fixed; top: 50%; left: 50%; transform: translate(-50%, -50%); display: flex; align-items: center; justify-content: center; pointer-events: none; z-index: 0; }
  .watermark-logo { width: 340px; max-width: 70%; height: auto; opacity: 0.08; object-fit: contain; }
</style>
</head>
<body>
<div class="watermark-container">
  ${logoBase64 ? `<img src="data:image/png;base64,${logoBase64}" class="watermark-logo" alt="Mansara Foods Watermark" />` : `<div style="font-size:65px;font-weight:900;color:rgba(214,41,90,0.04);transform:rotate(-30deg);white-space:nowrap;">MANSARA CLOSURE</div>`}
</div>
<div class="outer">

  <!-- Header -->
  <div class="header">
    <div>${logoHtml}</div>
    <div class="company-hdr">
      <div class="company-title">${company.name || company.companyName || 'Mansara Foods Pvt Ltd'}</div>
      <div class="company-sub">${company.address || 'B4, No.13, Balaji Nagar 1st street extn, Noombal, Chennai – 600077'}, Tamil Nadu</div>
      <div class="company-sub">Ph: ${company.phone || '+91-88388 87064'} | GST: ${company.gstNumber || '33AAUCM3644B1ZJ'}</div>
    </div>
  </div>

  <!-- Title -->
  <div class="agree-title">${interpolateTokens(template.title, tokens)}</div>
  ${template.subtitle ? `<div class="agree-subtitle">${interpolateTokens(template.subtitle, tokens)}</div>` : ''}

  <p><strong>Closure Agreement Ref:</strong> <span class="field">${closeAgreeNo}</span> &nbsp;&nbsp;|&nbsp;&nbsp; <strong>Original Agreement Ref:</strong> <span class="field">${origAgreeNo}</span></p>
  <p><strong>Effective Date of Closure:</strong> <span class="field"> ${day} / ${month} / ${year} </span></p>
  <br>
  <p>${interpolateTokens(template.preamble, tokens)}</p>
  <p><strong>BETWEEN</strong></p>
  <p>${interpolateTokens(template.companyDescription, tokens)}</p>
  <p><strong>AND</strong></p>
  <p>${interpolateTokens(template.dealerDescription, tokens)}</p>

  <p><strong>WHEREAS:</strong></p>
  ${renderedRecitals}

  <div class="highlight-box">
    <strong>Closure Summary:</strong> ${interpolateTokens(template.summaryBox || 'Dealership relationship stands officially closed with effect from {{CLOSURE_DATE}}.', tokens)}
  </div>

  <h3>Dealership Details at Closure</h3>
  <table class="details">
    <tr><th>Particulars</th><th>Details</th></tr>
    <tr><td>Dealer / Firm Name</td><td>${dealer.companyName}</td></tr>
    <tr><td>Authorized Person / Proprietor</td><td>${dealer.user?.name || dealer.contactName || '—'}</td></tr>
    <tr><td>Dealership Type &amp; Tier</td><td>${dealer.dealerType} (${dealer.dealerCategory || 'STARTER'})</td></tr>
    <tr><td>GST Identification No.</td><td>${dealer.gstNumber || '—'}</td></tr>
    <tr><td>Contact Phone / Email</td><td>${dealer.phone || '—'} / ${dealer.user?.email || '—'}</td></tr>
    <tr><td>Assigned Territory / Zones</td><td>${zones}</td></tr>
    <tr><td>Relationship Closure Date</td><td>${day} / ${month} / ${year}</td></tr>
    <tr><td>Reason for Closure</td><td>${closureReason}</td></tr>
    <tr><td>Security Deposit (₹)</td><td>₹${depositStr} (${settlementStatus})</td></tr>
    <tr><td>Ledger &amp; Settlement Notes</td><td>${closureNotes}</td></tr>
  </table>

  <h3>Terms &amp; Conditions of Dealership Closure</h3>
  ${renderedClauses}

  <!-- Signatures -->
  <div class="sig-section">
    <div class="sig-block">
      <div class="sig-party">${interpolateTokens(template.signatoryDealerParty, tokens)}</div>
      <div class="sig-line">${interpolateTokens(template.signatoryDealerTitle, tokens)}</div>
      <div style="font-size:9px;color:#555;margin-top:3px;">Name: ${(dealer.user?.name || dealer.contactName || '_________________')} &nbsp; Date: ${day}/${month}/${year}</div>
    </div>
    <div class="sig-block" style="text-align:right;">
      <div class="sig-party">${interpolateTokens(template.signatoryCompanyParty, tokens)}</div>
      <div class="sig-line">${interpolateTokens(template.signatoryCompanyTitle, tokens)}</div>
      <div style="font-size:9px;color:#555;margin-top:3px;">Date: ${day}/${month}/${year}</div>
    </div>
  </div>

  <!-- Footer -->
  <div class="footer-strip">
    ${interpolateTokens(template.footerText || 'Mansara Foods Private Limited • Dealership Termination & Mutual Settlement Deed', tokens)}
  </div>
</div>
</body>
</html>`;
};

module.exports = { buildInvoiceHtml, buildSimpleRetailInvoiceHtml, buildAgreementHtml, buildClosureAgreementHtml };

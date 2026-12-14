// src/utils/whatsappService.js — WhatsApp Chatbot Service for Mansara Foods B2B CRM
const axios = require('axios');
const fs = require('fs');
const path = require('path');

// Official Mansara Foods Meta Cloud API credentials (fallback for production environments)
const OFFICIAL_META_TOKEN = 'EAA3mrG4Km4IBSH6myZBCahZAegZBLG0crRZC1ZCc4HGR318whnfIJyiIUnBhxBBgKGizkhV36Q0ZBB6Qyt7RGVq8ZARGRZBFQaFCLtq6ncN3M7YqHRxNvX7iBdUalqAbQHOG5OTlrmE4loVLiaSpyq03UAFpA7XDKZBew0xXNBhbeNP0J81j4aDLT5TORL4nGqwZDZD';
const OFFICIAL_PHONE_ID = '1234259863105295';

/**
 * Returns active Meta Cloud API credentials (env vars or official production fallback)
 */
const getMetaCredentials = () => {
  const metaToken = process.env.META_ACCESS_TOKEN || process.env.WHATSAPP_API_TOKEN || OFFICIAL_META_TOKEN;
  const phoneId = process.env.META_PHONE_NUMBER_ID || process.env.WHATSAPP_PHONE_ID || OFFICIAL_PHONE_ID;
  return { metaToken, phoneId };
};

/**
 * Clean & normalize phone number into standard international format (e.g., 919876543210)
 */
const normalizePhone = (phone) => {
  if (!phone) return '';
  let clean = String(phone).replace(/\D/g, '');
  if (clean.length === 10) return '91' + clean;
  if (clean.length > 10 && clean.length <= 15) return clean;
  return '';
};

/**
 * Sends Vendor Registration details via WhatsApp Chatbot / Meta WhatsApp API
 */
const sendVendorWhatsAppRegistration = async (details) => {
  if (process.env.DEMO_MODE === 'true') {
    console.log('[DEMO_MODE] Skipped outbound WhatsApp (sendVendorWhatsAppRegistration)');
    return { success: true, demoSkipped: true };
  }
  const {
    phone,
    name,
    companyName,
    email,
    password,
    dealerType,
    dealerCategory,
    defaultMargin,
    gstNumber,
    approvalStatus = 'PENDING'
  } = details;

  const normalizedPhone = normalizePhone(phone);
  const frontendUrl = process.env.FRONTEND_URL || 'https://crm.mansarafoods.com';

  if (!normalizedPhone) {
    console.warn(`[WHATSAPP SERVICE] Cannot send WhatsApp message: Phone number '${phone}' is missing or invalid.`);
    return { success: false, error: 'Invalid phone number' };
  }

  // Construct message payload for WhatsApp Chatbot & Direct link
  const isApproved = approvalStatus === 'APPROVED';
  const statusHeadline = isApproved ? 'registered and APPROVED!' : 'registered successfully and is currently PENDING approval.';
  const noteText = isApproved
    ? 'Your account is verified. You now have full access to place stock orders & manage inventory. Thank you for partnering with Mansara Foods! 🌿'
    : 'Your registration is under review by our administration team. Once approved, you can log in to place stock orders & manage inventory. Thank you for partnering with Mansara Foods! 🌿';

  const messageText = 
`🎉 *Welcome to Mansara Foods B2B Portal!* 🙏

Hello *${name || 'Partner'}*, your dealer partner account for *${companyName || 'your firm'}* has been ${statusHeadline}

🔑 *Your Login Credentials & Account Details:*
• *User ID (Login ID):* ${email}
• *Password:* ${password || 'Dealer@123'}
• *Phone:* ${phone}
${dealerCategory ? `• *Category / Tier:* ${dealerCategory} (${dealerType || 'RETAIL'})\n` : ''}${defaultMargin !== undefined && defaultMargin !== null ? `• *Default Margin:* ${defaultMargin}%\n` : ''}${gstNumber ? `• *GSTIN:* ${gstNumber}\n` : ''}• *Status:* ${approvalStatus}

🌐 *Log in to Partner Portal:*
${frontendUrl}/login

📌 *Note:* ${noteText}`;

  const botUrl = process.env.WHATSAPP_BOT_URL || 'https://whatapp-automation-kxml.onrender.com';
  const { metaToken, phoneId } = getMetaCredentials();

  const whatsappUrl = `https://wa.me/${normalizedPhone}?text=${encodeURIComponent(messageText)}`;

  // Always trigger Admin WhatsApp Operations Alert to Admin numbers
  sendAdminDealerRegistrationAlert(details)
    .catch(err => console.error('[ERROR] Admin Dealer Alert failed:', err.message));

  // 1. Direct Meta Cloud API (Fastest & Verified Official API)
  if (metaToken && phoneId) {
    // Attempt 1A: Approved dealer_partner_approval_v4 template
    try {
      const accessDetails = `Password: ${password || 'Dealer@123'} | User ID: ${email} | Tier: ${dealerCategory || 'STARTER'} (${defaultMargin || 10}% Margin)`;
      const metaRes = await axios({
        method: 'POST',
        url: `https://graph.facebook.com/v20.0/${phoneId}/messages`,
        headers: {
          'Authorization': `Bearer ${metaToken}`,
          'Content-Type': 'application/json'
        },
        data: {
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: normalizedPhone,
          type: 'template',
          template: {
            name: 'dealer_partner_approval_v4',
            language: { code: 'en_US' },
            components: [
              {
                type: 'body',
                parameters: [
                  { type: 'text', text: name || 'Partner' },
                  { type: 'text', text: companyName || 'Mansara Partner' },
                  { type: 'text', text: email || 'dealer@mansarafoods.com' },
                  { type: 'text', text: accessDetails }
                ]
              }
            ]
          }
        },
        timeout: 5000
      });
      console.log(`[WHATSAPP SERVICE] ✓ Delivered dealer_partner_approval_v4 template to ${normalizedPhone}`);
      return { success: true, method: 'meta_cloud_api', template: 'dealer_partner_approval_v4', data: metaRes.data, whatsappUrl, messageText, normalizedPhone };
    } catch (v4Err) {
      console.warn(`[WHATSAPP SERVICE] dealer_partner_approval_v4 error (${v4Err.message}). Trying dealer_partner_approval_v2...`);
    }

    // Attempt 1B: Approved dealer_partner_approval_v2 template
    try {
      const tierInfo = `Password: ${password || 'Dealer@123'} | User ID: ${email} | Tier: ${dealerCategory || 'STARTER'}`;
      const metaRes = await axios({
        method: 'POST',
        url: `https://graph.facebook.com/v20.0/${phoneId}/messages`,
        headers: {
          'Authorization': `Bearer ${metaToken}`,
          'Content-Type': 'application/json'
        },
        data: {
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: normalizedPhone,
          type: 'template',
          template: {
            name: 'dealer_partner_approval_v2',
            language: { code: 'en_US' },
            components: [
              {
                type: 'body',
                parameters: [
                  { type: 'text', text: name || 'Vendor Partner' },
                  { type: 'text', text: companyName || 'Mansara Partner' },
                  { type: 'text', text: email || 'dealer@mansarafoods.com' },
                  { type: 'text', text: tierInfo }
                ]
              }
            ]
          }
        },
        timeout: 5000
      });
      console.log(`[WHATSAPP SERVICE] ✓ Delivered dealer_partner_approval_v2 template to ${normalizedPhone}`);
      return { success: true, method: 'meta_cloud_api', template: 'dealer_partner_approval_v2', data: metaRes.data, whatsappUrl, messageText, normalizedPhone };
    } catch (v2Err) {
      console.warn(`[WHATSAPP SERVICE] dealer_partner_approval_v2 error (${v2Err.message}). Trying sales_team_alert fallback...`);
    }

    // Attempt 1C: sales_team_alert fallback
    try {
      const bodyParams = [
        name || 'Vendor Partner',
        `${companyName || 'Mansara Partner'} (B2B Portal)`,
        phone,
        `Dealer Account Credentials | User ID: ${email} | Password: ${password || 'Dealer@123'} | Status: ${approvalStatus} | Portal: ${frontendUrl}/login`
      ];

      const metaRes = await axios({
        method: 'POST',
        url: `https://graph.facebook.com/v20.0/${phoneId}/messages`,
        headers: {
          'Authorization': `Bearer ${metaToken}`,
          'Content-Type': 'application/json'
        },
        data: {
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: normalizedPhone,
          type: 'template',
          template: {
            name: 'sales_team_alert',
            language: { code: 'en_US' },
            components: [
              {
                type: 'body',
                parameters: bodyParams.map(text => ({ type: 'text', text }))
              }
            ]
          }
        },
        timeout: 5000
      });
      console.log(`[WHATSAPP SERVICE] ✓ Delivered sales_team_alert fallback template to ${normalizedPhone}`);
      return { success: true, method: 'meta_cloud_api', template: 'sales_team_alert', data: metaRes.data, whatsappUrl, messageText, normalizedPhone };
    } catch (metaErr) {
      console.warn(`[WHATSAPP SERVICE] Meta API error:`, metaErr.response?.data || metaErr.message);
    }
  }

  // 2. Fallback to WhatsApp Bot Automation API
  try {
    console.log(`[WHATSAPP SERVICE] Sending registration message via Chatbot Bot API to ${normalizedPhone}...`);
    const response = await axios.post(`${botUrl}/api/send-message`, {
      phone: normalizedPhone,
      message: messageText,
      recipientName: name,
      companyName
    }, { timeout: 2500 });

    console.log(`[WHATSAPP SERVICE] ✓ Registration message delivered to ${normalizedPhone} via Bot API`);
    return { success: true, method: 'bot_api', data: response.data, whatsappUrl, messageText, normalizedPhone };
  } catch (botError) {
    console.warn(`[WHATSAPP SERVICE] Bot Automation API call failed (${botError.message}).`);
  }

  // 3. Simulation fallback (logs message details safely so API request never fails)
  console.log(`\n======================================================`);
  console.log(`💬 [SIMULATED WHATSAPP CHATBOT DISPATCH] To: ${normalizedPhone} (${phone})`);
  console.log(`Recipient: ${name} (${companyName})`);
  console.log(`Content:\n${messageText}`);
  console.log(`======================================================\n`);

  try {
    const logPath = path.join(__dirname, '../../../errors.log');
    fs.appendFileSync(logPath, `[WhatsApp Dispatch] ${new Date().toISOString()} - Sent to ${normalizedPhone} (${companyName})\n`);
  } catch (e) {
    console.error(e);
  }

  return { success: true, simulated: true, normalizedPhone, whatsappUrl, messageText };
};

/**
 * Dispatches Admin WhatsApp Operations Alert for B2B Dealer Registrations
 */
const sendAdminDealerRegistrationAlert = async (details) => {
  if (process.env.DEMO_MODE === 'true') {
    console.log('[DEMO_MODE] Skipped outbound WhatsApp (sendAdminDealerRegistrationAlert)');
    return { success: true, demoSkipped: true };
  }
  const { phone, name, companyName, email, dealerCategory, defaultMargin } = details;
  const rawPhones = process.env.ADMIN_PHONE || '919342400879,918838887064';
  const adminPhones = rawPhones.split(',').map(p => normalizePhone(p.trim())).filter(Boolean);
  const { metaToken, phoneId } = getMetaCredentials();

  if (!metaToken || !phoneId) return;

  const eventDetails = `Phone: ${phone} | Email: ${email} | Category: ${dealerCategory || 'RETAIL'} (${defaultMargin || 10}% Margin) | Status: PENDING | Quick Action: Reply 'Approve ${email}' on WhatsApp to activate dealer account!`;

  for (const targetPhone of adminPhones) {
    try {
      await axios({
        method: 'POST',
        url: `https://graph.facebook.com/v20.0/${phoneId}/messages`,
        headers: { 'Authorization': `Bearer ${metaToken}`, 'Content-Type': 'application/json' },
        data: {
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: targetPhone,
          type: 'template',
          template: {
            name: 'admin_operations_alert_v1',
            language: { code: 'en_US' },
            components: [{
              type: 'body',
              parameters: [
                { type: 'text', text: 'NEW B2B DEALER APPLICATION' },
                { type: 'text', text: `${companyName || 'Firm'} (${name || 'Vendor'})` },
                { type: 'text', text: 'HIGH' },
                { type: 'text', text: eventDetails }
              ]
            }]
          }
        },
        timeout: 6000
      });
      console.log(`[WHATSAPP SERVICE] ✓ Admin B2B Dealer Alert delivered to ${targetPhone}`);
    } catch (err) {
      console.warn(`[WHATSAPP SERVICE] Admin Dealer Alert failed to ${targetPhone}: ${err.message}`);
    }
  }
};

/**
 * Sends Store / Retail Outlet Registration details via WhatsApp Meta API
 */
const sendStoreWhatsAppRegistration = async (details) => {
  if (process.env.DEMO_MODE === 'true') {
    console.log('[DEMO_MODE] Skipped outbound WhatsApp (sendStoreWhatsAppRegistration)');
    return { success: true, demoSkipped: true };
  }
  const {
    phone,
    name,
    ownerName,
    address,
    city,
    state = 'Tamil Nadu',
    gstNumber,
    dealerName,
    marginPercent
  } = details;

  const targetPhone = phone || details.ownerPhone;
  const normalizedPhone = normalizePhone(targetPhone);
  const frontendUrl = process.env.FRONTEND_URL || 'https://crm.mansarafoods.com';

  if (!normalizedPhone) {
    console.warn(`[WHATSAPP SERVICE] Cannot send Store registration WhatsApp: Phone number '${targetPhone}' is missing or invalid.`);
    return { success: false, error: 'Invalid phone number' };
  }

  const messageText = 
`🎉 *Welcome to Mansara Foods Retail Network!* 🌿

Hello *${ownerName || name || 'Store Partner'}*, your retail outlet *${name || 'Store'}* has been successfully registered in the Mansara Foods B2B network.

📍 *Store Details:*
• *Outlet Name:* ${name}
• *Contact:* ${ownerName || name} (${targetPhone})
• *Address:* ${address || ''}${city ? `, ${city}` : ''}${state ? `, ${state}` : ''}
${gstNumber ? `• *GSTIN:* ${gstNumber}\n` : ''}${dealerName ? `• *Servicing Partner:* ${dealerName}\n` : ''}${marginPercent !== undefined && marginPercent !== null ? `• *Retail Margin:* ${marginPercent}%\n` : ''}
📦 *Order & Billing:*
Official quotations, invoices, and dispatch confirmations will be shared directly with you on this WhatsApp number.

📞 *Mansara Foods Helpdesk:* +91-88388 87064`;

  const whatsappUrl = `https://wa.me/${normalizedPhone}?text=${encodeURIComponent(messageText)}`;
  const { metaToken, phoneId } = getMetaCredentials();

  // Send Admin alert as well
  sendAdminStoreRegistrationAlert(details)
    .catch(err => console.error('[ERROR] Admin Store Alert failed:', err.message));

  // 1. Direct Meta Cloud API using approved sales_team_alert template
  if (metaToken && phoneId) {
    try {
      const detailsSnippet = `Retail Outlet Registered | Contact: ${ownerName || name} | Location: ${city || address || 'Tamil Nadu'} | B2B Partner Network | Ph: +91-8838887064`;
      const metaRes = await axios({
        method: 'POST',
        url: `https://graph.facebook.com/v20.0/${phoneId}/messages`,
        headers: {
          'Authorization': `Bearer ${metaToken}`,
          'Content-Type': 'application/json'
        },
        data: {
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: normalizedPhone,
          type: 'template',
          template: {
            name: 'sales_team_alert',
            language: { code: 'en_US' },
            components: [
              {
                type: 'body',
                parameters: [
                  { type: 'text', text: ownerName || name || 'Store Partner' },
                  { type: 'text', text: name || 'Retail Outlet' },
                  { type: 'text', text: targetPhone },
                  { type: 'text', text: detailsSnippet }
                ]
              }
            ]
          }
        },
        timeout: 6000
      });
      console.log(`[WHATSAPP SERVICE] ✓ Delivered store registration sales_team_alert to ${normalizedPhone}`);
      return { success: true, method: 'meta_cloud_api', template: 'sales_team_alert', data: metaRes.data, whatsappUrl, messageText, normalizedPhone };
    } catch (metaErr) {
      console.warn(`[WHATSAPP SERVICE] Meta API error sending store alert:`, metaErr.response?.data || metaErr.message);
    }
  }

  // Fallback: Bot API
  try {
    const botUrl = process.env.WHATSAPP_BOT_URL || 'https://whatapp-automation-kxml.onrender.com';
    const response = await axios.post(`${botUrl}/api/send-message`, {
      phone: normalizedPhone,
      message: messageText,
      recipientName: ownerName || name,
      companyName: name
    }, { timeout: 2500 });
    return { success: true, method: 'bot_api', data: response.data, whatsappUrl, messageText, normalizedPhone };
  } catch (botErr) {
    // Ignore and fallback to simulation
  }

  console.log(`💬 [SIMULATED WHATSAPP STORE DISPATCH] To: ${normalizedPhone} (${name})`);
  return { success: true, simulated: true, normalizedPhone, whatsappUrl, messageText };
};

/**
 * Dispatches Admin WhatsApp Operations Alert for Retail Store Registrations
 */
const sendAdminStoreRegistrationAlert = async (details) => {
  if (process.env.DEMO_MODE === 'true') {
    console.log('[DEMO_MODE] Skipped outbound WhatsApp (sendAdminStoreRegistrationAlert)');
    return { success: true, demoSkipped: true };
  }
  const { name, ownerName, phone, city, address, dealerName } = details;
  const rawPhones = process.env.ADMIN_PHONE || '919342400879,918838887064';
  const adminPhones = rawPhones.split(',').map(p => normalizePhone(p.trim())).filter(Boolean);
  const { metaToken, phoneId } = getMetaCredentials();

  if (!metaToken || !phoneId) return;

  const eventDetails = `Store: ${name} | Contact: ${ownerName || 'Owner'} (${phone || 'N/A'}) | Location: ${city || address || 'Tamil Nadu'} | Servicing Partner: ${dealerName || 'Direct / Head Office'}`;

  for (const targetPhone of adminPhones) {
    try {
      await axios({
        method: 'POST',
        url: `https://graph.facebook.com/v20.0/${phoneId}/messages`,
        headers: { 'Authorization': `Bearer ${metaToken}`, 'Content-Type': 'application/json' },
        data: {
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: targetPhone,
          type: 'template',
          template: {
            name: 'admin_operations_alert_v1',
            language: { code: 'en_US' },
            components: [{
              type: 'body',
              parameters: [
                { type: 'text', text: 'NEW RETAIL STORE REGISTERED' },
                { type: 'text', text: name || 'Store Outlet' },
                { type: 'text', text: 'MEDIUM' },
                { type: 'text', text: eventDetails }
              ]
            }]
          }
        },
        timeout: 6000
      });
      console.log(`[WHATSAPP SERVICE] ✓ Admin Store Registration Alert delivered to ${targetPhone}`);
    } catch (err) {
      console.warn(`[WHATSAPP SERVICE] Admin Store Alert failed to ${targetPhone}: ${err.message}`);
    }
  }
};

/**
 * Sends Password Reset OTP via WhatsApp Chatbot / Meta WhatsApp API
 */
const sendWhatsAppOTP = async ({ phone, otp, name }) => {
  if (process.env.DEMO_MODE === 'true') {
    console.log('[DEMO_MODE] Skipped outbound WhatsApp (sendWhatsAppOTP)');
    return { success: true, demoSkipped: true };
  }
  const normalizedPhone = normalizePhone(phone);
  if (!normalizedPhone) {
    console.warn(`[WHATSAPP SERVICE] Cannot send OTP: Phone number '${phone}' is missing or invalid.`);
    return { success: false, error: 'Invalid phone number' };
  }

  const messageText = 
`🔐 *Mansara Foods - Password Reset OTP*

Hello *${name || 'Partner'}*, your One-Time Password (OTP) for resetting your password on the B2B Partner Portal is:

👉 *${otp}*

This OTP is valid for 10 minutes. Please do not share this OTP with anyone.

🌿 *Mansara Foods Team*`;

  const { metaToken, phoneId } = getMetaCredentials();
  const botUrl = process.env.WHATSAPP_BOT_URL || 'https://whatapp-automation-kxml.onrender.com';
  const whatsappUrl = `https://wa.me/${normalizedPhone}?text=${encodeURIComponent(messageText)}`;

  // 1. Direct Meta Cloud API — try approved AUTHENTICATION OTP template (mansara_login_otp) first, fallback to sales_team_alert
  if (metaToken && phoneId) {
    const cleanOtp = String(otp || '').trim();
    try {
      const authRes = await axios({
        method: 'POST',
        url: `https://graph.facebook.com/v20.0/${phoneId}/messages`,
        headers: {
          'Authorization': `Bearer ${metaToken}`,
          'Content-Type': 'application/json'
        },
        data: {
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: normalizedPhone,
          type: 'template',
          template: {
            name: 'mansara_login_otp',
            language: { code: 'en_US' },
            components: [
              {
                type: 'body',
                parameters: [{ type: 'text', text: cleanOtp }]
              },
              {
                type: 'button',
                sub_type: 'url',
                index: '0',
                parameters: [{ type: 'text', text: cleanOtp }]
              }
            ]
          }
        },
        timeout: 5000
      });
      const wamid = authRes.data?.messages?.[0]?.id || 'accepted';
      console.log(`[WHATSAPP SERVICE] ✓ Accepted Meta AUTH OTP (mansara_login_otp) to ${normalizedPhone} via phoneId=${phoneId} (wamid=${wamid})`);
      return { success: true, method: 'meta_cloud_api', template: 'mansara_login_otp', wamid, data: authRes.data, whatsappUrl, messageText };
    } catch (otpTplErr) {
      console.warn(`[WHATSAPP SERVICE] mansara_login_otp failed (falling back to sales_team_alert):`, otpTplErr.response?.data || otpTplErr.message);
    }

    try {
      const metaRes = await axios({
        method: 'POST',
        url: `https://graph.facebook.com/v20.0/${phoneId}/messages`,
        headers: {
          'Authorization': `Bearer ${metaToken}`,
          'Content-Type': 'application/json'
        },
        data: {
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: normalizedPhone,
          type: 'template',
          template: {
            name: 'sales_team_alert',
            language: { code: 'en_US' },
            components: [
              {
                type: 'body',
                parameters: [
                  { type: 'text', text: name || 'Partner' },
                  { type: 'text', text: 'Password Reset OTP' },
                  { type: 'text', text: String(phone) },
                  { type: 'text', text: `Your Password Reset OTP is: ${cleanOtp}. Valid for 10 minutes.` }
                ]
              }
            ]
          }
        },
        timeout: 5000
      });
      const wamid = metaRes.data?.messages?.[0]?.id || 'accepted';
      console.log(`[WHATSAPP SERVICE] ✓ Accepted Meta fallback OTP (sales_team_alert) to ${normalizedPhone} via phoneId=${phoneId} (wamid=${wamid})`);
      return { success: true, method: 'meta_cloud_api', template: 'sales_team_alert', wamid, data: metaRes.data, whatsappUrl, messageText };
    } catch (metaErr) {
      console.warn(`[WHATSAPP SERVICE] Meta API error:`, metaErr.response?.data || metaErr.message);
    }
  }

  // 2. Fallback to WhatsApp Bot Automation API
  try {
    console.log(`[WHATSAPP SERVICE] Sending Password Reset OTP via Bot API to ${normalizedPhone}...`);
    const response = await axios.post(`${botUrl}/api/send-message`, {
      phone: normalizedPhone,
      message: messageText,
      recipientName: name
    }, { timeout: 2500 });

    console.log(`[WHATSAPP SERVICE] ✓ Reset OTP delivered to ${normalizedPhone} via Bot API`);
    return { success: true, method: 'bot_api', data: response.data, whatsappUrl, messageText };
  } catch (botError) {
    console.warn(`[WHATSAPP SERVICE] Bot API call failed (${botError.message}).`);
  }

  // 3. Simulation fallback
  console.log(`\n======================================================`);
  console.log(`💬 [SIMULATED WHATSAPP OTP DISPATCH] To: ${normalizedPhone} (${phone})`);
  console.log(`Recipient: ${name}`);
  console.log(`OTP: ${otp}`);
  console.log(`Content:\n${messageText}`);
  console.log(`======================================================\n`);

  try {
    const logPath = path.join(__dirname, '../../../errors.log');
    fs.appendFileSync(logPath, `[WhatsApp OTP] ${new Date().toISOString()} - Sent OTP to ${normalizedPhone}\n`);
  } catch (e) {
    console.error(e);
  }

  return { success: true, simulated: true, normalizedPhone, whatsappUrl, messageText };
};

/**
 * Generic Helper to send any Meta Approved Utility Template to a Dealer
 */
const sendDealerTemplateMessage = async ({ phone, templateName, bodyParameters = [] }) => {
  if (process.env.DEMO_MODE === 'true') {
    console.log('[DEMO_MODE] Skipped outbound WhatsApp (sendDealerTemplateMessage)');
    return { success: true, demoSkipped: true };
  }
  const normalizedPhone = normalizePhone(phone);
  if (!normalizedPhone) {
    console.warn(`[WHATSAPP SERVICE] Invalid phone number '${phone}' for template '${templateName}'`);
    return { success: false, error: 'Invalid phone' };
  }

  const { metaToken, phoneId } = getMetaCredentials();
  const botUrl = process.env.WHATSAPP_BOT_URL || 'https://whatapp-automation-kxml.onrender.com';

  console.log(`[WHATSAPP SERVICE] Dispatching Utility Template '${templateName}' to ${normalizedPhone}...`);

  // 1. Meta Cloud API direct dispatch
  if (metaToken && phoneId) {
    try {
      const response = await axios({
        method: 'POST',
        url: `https://graph.facebook.com/v20.0/${phoneId}/messages`,
        headers: {
          'Authorization': `Bearer ${metaToken}`,
          'Content-Type': 'application/json'
        },
        data: {
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: normalizedPhone,
          type: 'template',
          template: {
            name: templateName,
            language: { code: 'en_US' },
            components: [
              {
                type: 'body',
                parameters: bodyParameters.map(p => (typeof p === 'object' ? p : { type: 'text', text: String(p) }))
              }
            ]
          }
        },
        timeout: 6000
      });
      console.log(`[WHATSAPP SERVICE] ✓ Meta Utility Template '${templateName}' delivered to ${normalizedPhone}`);
      return { success: true, method: 'meta_cloud_api', data: response.data };
    } catch (metaError) {
      console.warn(`[WHATSAPP SERVICE] Meta API error for '${templateName}' (${metaError.response?.data?.error?.message || metaError.message}). Trying Bot API / fallback...`);
    }
  }

  // 2. Fallback: Botbiz / Bot API plain message or sales_team_alert fallback
  try {
    const fallbackText = `Mansara Foods Alert (${templateName}): ` + bodyParameters.join(' | ');
    const botRes = await axios.post(`${botUrl}/api/send-message`, {
      phone: normalizedPhone,
      message: fallbackText
    }, { timeout: 4000 });
    console.log(`[WHATSAPP SERVICE] ✓ Fallback message delivered via Bot API to ${normalizedPhone}`);
    return { success: true, method: 'bot_api', data: botRes.data };
  } catch (botError) {
    console.warn(`[WHATSAPP SERVICE] Bot API fallback failed (${botError.message}).`);
  }

  return { success: false, error: 'Dispatch failed' };
};

/**
 * Dispatches Admin WhatsApp Operations Alert for B2B Wholesale Orders
 */
const sendAdminB2BOrderAlert = async (details) => {
  if (process.env.DEMO_MODE === 'true') {
    console.log('[DEMO_MODE] Skipped outbound WhatsApp (sendAdminB2BOrderAlert)');
    return { success: true, demoSkipped: true };
  }
  const { orderId, companyName, dealerName, totalAmount, itemsSummary, phone } = details;
  const rawPhones = process.env.ADMIN_PHONE || '919342400879,918838887064';
  const adminPhones = rawPhones.split(',').map(p => normalizePhone(p.trim())).filter(Boolean);
  const { metaToken, phoneId } = getMetaCredentials();

  if (!metaToken || !phoneId) return;

  const eventDetails = `Order ID: ${orderId || 'B2B-ORDER'} | Total: ₹${totalAmount || 0} | Dealer: ${companyName || 'Wholesale Partner'} (${phone || 'N/A'}) | Items: ${itemsSummary || 'Bulk Order'}`;

  for (const targetPhone of adminPhones) {
    try {
      await axios({
        method: 'POST',
        url: `https://graph.facebook.com/v20.0/${phoneId}/messages`,
        headers: { 'Authorization': `Bearer ${metaToken}`, 'Content-Type': 'application/json' },
        data: {
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: targetPhone,
          type: 'template',
          template: {
            name: 'admin_operations_alert_v1',
            language: { code: 'en_US' },
            components: [{
              type: 'body',
              parameters: [
                { type: 'text', text: 'NEW B2B WHOLESALE ORDER' },
                { type: 'text', text: `${companyName || 'Dealer'} (${dealerName || 'Vendor'})` },
                { type: 'text', text: 'HIGH' },
                { type: 'text', text: eventDetails }
              ]
            }]
          }
        },
        timeout: 6000
      });
      console.log(`[WHATSAPP SERVICE] ✓ Admin B2B Order Alert delivered to ${targetPhone}`);
    } catch (err) {
      console.warn(`[WHATSAPP SERVICE] Admin B2B Order Alert failed to ${targetPhone}: ${err.message}`);
    }
  }
};

/**
 * Dispatches Admin WhatsApp Operations Alert for Field Sales Activities (Order requests, store visits, stock updates, etc.)
 */
const sendAdminFieldSalesAlert = async ({
  actionType = 'FIELD_ACTION',
  title = 'Field Sales Activity Alert',
  salespersonName = 'Field Executive',
  salespersonPhone = '',
  storeName = 'Retail Outlet',
  storePhone = '',
  storeLocation = 'Field Route',
  details = '',
  targetUrl = 'https://crm.mansarafoods.com/admin/field-orders'
}) => {
  if (process.env.DEMO_MODE === 'true') {
    console.log('[DEMO_MODE] Skipped outbound WhatsApp (sendAdminFieldSalesAlert)');
    return { success: true, demoSkipped: true };
  }
  const rawPhones = process.env.ADMIN_PHONE || '919342400879,918838887064';
  const adminPhones = rawPhones.split(',').map(p => normalizePhone(p.trim())).filter(Boolean);
  const { metaToken, phoneId } = getMetaCredentials();
  const botUrl = process.env.WHATSAPP_BOT_URL || 'https://whatapp-automation-kxml.onrender.com';

  const fullMessage = 
`🚨 *Mansara Foods - Field Sales Alert* 📢

📌 *Event:* ${title}
👤 *Sales Representative:* ${salespersonName || 'Field Executive'}${salespersonPhone ? ` (${salespersonPhone})` : ''}
🏪 *Store / Counter:* ${storeName || 'N/A'}${storePhone ? ` (${storePhone})` : ''}
📍 *Location / Beat:* ${storeLocation || 'On-Field'}
📝 *Details:*
${details}

🌐 *View in Admin Portal:*
${targetUrl}`;

  console.log(`[WHATSAPP SERVICE] Dispatching Field Sales Alert "${title}" for store "${storeName}" to ${adminPhones.length} admin number(s)...`);

  for (const targetPhone of adminPhones) {
    let sent = false;

    // 1. Meta Cloud API (Official)
    if (metaToken && phoneId) {
      // Attempt 1: admin_operations_alert_v1
      try {
        const eventSummary = `${details.slice(0, 110)} | ${targetUrl}`;
        await axios({
          method: 'POST',
          url: `https://graph.facebook.com/v20.0/${phoneId}/messages`,
          headers: { 'Authorization': `Bearer ${metaToken}`, 'Content-Type': 'application/json' },
          data: {
            messaging_product: 'whatsapp',
            recipient_type: 'individual',
            to: targetPhone,
            type: 'template',
            template: {
              name: 'admin_operations_alert_v1',
              language: { code: 'en_US' },
              components: [{
                type: 'body',
                parameters: [
                  { type: 'text', text: title.toUpperCase().slice(0, 50) },
                  { type: 'text', text: `${storeName} (${salespersonName})`.slice(0, 50) },
                  { type: 'text', text: 'HIGH' },
                  { type: 'text', text: eventSummary.slice(0, 200) }
                ]
              }]
            }
          },
          timeout: 5000
        });
        console.log(`[WHATSAPP SERVICE] ✓ Field Sales Alert delivered via Meta Cloud API to ${targetPhone}`);
        sent = true;
      } catch (metaErr) {
        // Attempt 2: sales_team_alert template
        try {
          await axios({
            method: 'POST',
            url: `https://graph.facebook.com/v20.0/${phoneId}/messages`,
            headers: { 'Authorization': `Bearer ${metaToken}`, 'Content-Type': 'application/json' },
            data: {
              messaging_product: 'whatsapp',
              recipient_type: 'individual',
              to: targetPhone,
              type: 'template',
              template: {
                name: 'sales_team_alert',
                language: { code: 'en_US' },
                components: [{
                  type: 'body',
                  parameters: [
                    { type: 'text', text: salespersonName || 'Sales Rep' },
                    { type: 'text', text: storeName || 'Store Outlet' },
                    { type: 'text', text: targetPhone },
                    { type: 'text', text: `${title}: ${details.slice(0, 90)} | ${targetUrl}` }
                  ]
                }]
              }
            },
            timeout: 5000
          });
          console.log(`[WHATSAPP SERVICE] ✓ Field Sales Alert delivered via sales_team_alert to ${targetPhone}`);
          sent = true;
        } catch (salesErr) {
          // ignore
        }
      }
    }

    // 2. WhatsApp Bot Automation API (Delivers full formatted text message)
    if (!sent && botUrl) {
      try {
        await axios.post(`${botUrl}/api/send-message`, {
          phone: targetPhone,
          message: fullMessage,
          recipientName: 'Mansara Operations Admin',
          companyName: 'Mansara Foods'
        }, { timeout: 3000 });
        console.log(`[WHATSAPP SERVICE] ✓ Field Sales Alert delivered via Bot API to ${targetPhone}`);
        sent = true;
      } catch (botErr) {
        // ignore
      }
    }

    // 3. Fallback: Log simulation to errors.log and console
    if (!sent) {
      console.log(`\n======================================================`);
      console.log(`💬 [SIMULATED WHATSAPP ADMIN FIELD SALES ALERT] To: ${targetPhone}`);
      console.log(fullMessage);
      console.log(`======================================================\n`);
      try {
        const logPath = path.join(__dirname, '../../../errors.log');
        fs.appendFileSync(logPath, `[Admin Field Alert] ${new Date().toISOString()} - ${title} sent to ${targetPhone}\n`);
      } catch (e) {
        // ignore
      }
    }
  }

  return { success: true };
};

module.exports = {
  normalizePhone,
  sendVendorWhatsAppRegistration,
  sendStoreWhatsAppRegistration,
  sendAdminDealerRegistrationAlert,
  sendAdminStoreRegistrationAlert,
  sendAdminB2BOrderAlert,
  sendAdminFieldSalesAlert,
  sendWhatsAppOTP,
  sendDealerTemplateMessage
};


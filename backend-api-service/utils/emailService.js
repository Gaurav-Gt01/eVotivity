const nodemailer = require('nodemailer');

function buildTransporter(sender) {
  if (sender && sender.email && sender.appPassword) {
    return {
      transporter: nodemailer.createTransport({
        host: sender.host || process.env.SMTP_HOST || 'smtp.gmail.com',
        port: parseInt(sender.port || process.env.SMTP_PORT || '587', 10),
        secure: parseInt(sender.port || process.env.SMTP_PORT || '587', 10) === 465,
        auth: {
          user: sender.email,
          pass: String(sender.appPassword).replace(/\s+/g, '')
        },
        tls: { rejectUnauthorized: false }
      }),
      authUser: sender.email
    };
  }

  if (process.env.SMTP_USER && process.env.SMTP_PASS) {
    return {
      transporter: nodemailer.createTransport({
        host: process.env.SMTP_HOST || 'smtp.gmail.com',
        port: parseInt(process.env.SMTP_PORT || '587', 10),
        secure: parseInt(process.env.SMTP_PORT || '587', 10) === 465,
        auth: {
          user: process.env.SMTP_USER,
          pass: String(process.env.SMTP_PASS).replace(/\s+/g, '')
        },
        tls: { rejectUnauthorized: false }
      }),
      authUser: process.env.SMTP_USER
    };
  }

  return null;
}

exports.verifySmtpConfig = async (sender) => {
  const built = buildTransporter(sender);
  if (!built) {
    throw new Error('SMTP email and app password are required.');
  }
  await built.transporter.verify();
  return true;
};

exports.sendOtpEmail = async (toEmail, otpCode, subjectPrefix = 'EvoTivity Identity Verification', options = {}) => {
  const { sender = null, strict = false, electionTitle = '' } = options;
  console.log(`📩 [EMAIL SERVICE] Dispatching OTP ${otpCode} to ${toEmail}`);

  const built = buildTransporter(sender);
  if (!built) {
    const msg = sender?.email
      ? `Email sending is not configured for election admin (${sender.email}). Please ask the admin to configure their SMTP / Gmail App Password in the Admin Portal (or set SMTP_USER/SMTP_PASS in .env).`
      : 'SMTP credentials are not configured. Please configure the admin SMTP / Gmail App Password in the Admin Portal (or set SMTP_USER/SMTP_PASS in .env).';
    if (strict) {
      throw new Error(msg);
    }
    console.log(`💡 [DEV MODE] ${msg} Code ${otpCode} generated and saved to DB.`);
    return { delivered: false, reason: msg };
  }

  const fromName = sender?.name ? `${sender.name} (EvoTivity)` : 'EvoTivity Security';
  const fromAddress = `"${fromName}" <${built.authUser}>`;
  const replyTo = sender?.email && sender.email !== built.authUser ? sender.email : undefined;

  try {
    await built.transporter.sendMail({
      from: fromAddress,
      replyTo,
      to: toEmail,
      subject: `${subjectPrefix}: ${otpCode}`,
      html: `
        <div style="font-family: Arial, sans-serif; padding: 24px; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 8px; max-width: 500px; margin: 0 auto;">
          <h2 style="color: #4f46e5; margin-bottom: 12px;">EvoTivity Voter Verification Code</h2>
          ${electionTitle ? `<p style="color: #334155; font-size: 14px; margin-bottom: 8px;"><strong>Election:</strong> ${electionTitle}</p>` : ''}
          ${sender?.email ? `<p style="color: #64748b; font-size: 13px; margin-bottom: 12px;">Issued by Election Admin: <strong>${sender.email}</strong></p>` : ''}
          <p style="color: #475569; font-size: 15px;">Use the 6-digit one-time passcode below to verify your voter identity:</p>
          <div style="font-size: 32px; font-weight: 800; letter-spacing: 6px; color: #0f172a; padding: 16px; background: #f8fafc; border: 1px dashed #cbd5e1; text-align: center; border-radius: 6px; margin: 20px 0;">
            ${otpCode}
          </div>
          <p style="color: #64748b; font-size: 13px;">This code will expire in 10 minutes. If you did not request this, please ignore this email.</p>
        </div>
      `
    });
    console.log(`✅ [EMAIL DELIVERED] Sent from ${built.authUser} to ${toEmail}`);
    return { delivered: true, from: built.authUser };
  } catch (err) {
    console.error(`❌ [EMAIL ERROR] Failed sending from ${built.authUser} to ${toEmail}:`, err.message);
    if (strict) {
      throw new Error(`Failed to send OTP email from ${built.authUser}: ${err.message}`);
    }
    return { delivered: false, reason: err.message };
  }
};

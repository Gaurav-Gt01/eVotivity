const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { Op } = require('sequelize');
const User = require('../models/User');
const OtpToken = require('../models/OtpToken');
const { sendOtpEmail } = require('../utils/emailService');
const redis = require('../config/redis');

const JWT_SECRET = process.env.JWT_SECRET || 'evotivity_jwt_secret_key_2026';
const JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'evotivity_jwt_refresh_secret_2026';


exports.signup = async (req, res) => {
  try {
    const { email, username, password, fullName, nationalId, walletAddress, faceImagePath, role } = req.body;

    const existingUser = await User.findOne({
      where: {
        [Op.or]: [
          { email: email || '' },
          { username: username || '' }
        ]
      }
    });

    if (existingUser) {
      return res.status(400).json({ success: false, message: 'Email or Username is already registered.' });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const user = await User.create({
      email,
      username: username || email.split('@')[0],
      password: hashedPassword,
      fullName,
      nationalId: nationalId || `NAT-${Math.floor(10000 + Math.random() * 90000)}`,
      walletAddress: walletAddress || null,
      faceImagePath: faceImagePath || null,
      role: 'ROLE_VOTER',
      isApproved: true,
      approvalStatus: 'APPROVED'
    });

    const token = jwt.sign(
      { userId: user.id, email: user.email, role: user.role },
      JWT_SECRET,
      { expiresIn: '7d' }
    );

    return res.status(201).json({
      success: true,
      message: 'Account registered successfully',
      token,
      userId: user.id,
      email: user.email,
      username: user.username,
      fullName: user.fullName,
      walletAddress: user.walletAddress,
      role: user.role,
      isApproved: user.isApproved
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

exports.login = async (req, res) => {
  try {
    const { identifier, password, walletAddress } = req.body;

    // Login via MetaMask Wallet Address directly
    if (walletAddress) {
      const user = await User.findOne({
        where: {
          walletAddress: { [Op.like]: walletAddress }
        }
      });

      if (!user) {
        return res.status(404).json({ success: false, message: 'No voter account registered with this MetaMask wallet address.' });
      }
      if (user.role !== 'ROLE_VOTER') {
        return res.status(403).json({ success: false, message: 'Please use the Admin Portal to log in with an administrator account.' });
      }

      const token = jwt.sign(
        { userId: user.id, email: user.email, role: user.role },
        JWT_SECRET,
        { expiresIn: '7d' }
      );

      return res.json({
        success: true,
        message: 'MetaMask login successful',
        token,
        userId: user.id,
        email: user.email,
        username: user.username,
        fullName: user.fullName,
        walletAddress: user.walletAddress,
        role: user.role,
        isApproved: user.isApproved
      });
    }

    // Login via Username or Email + Password
    const user = await User.findOne({
      where: {
        [Op.or]: [
          { email: identifier || '' },
          { username: identifier || '' }
        ]
      }
    });

    if (!user) {
      return res.status(400).json({ success: false, message: 'Invalid email/username or password' });
    }
    if (user.role !== 'ROLE_VOTER') {
      return res.status(403).json({ success: false, message: 'Administrator accounts must log in through the Admin Portal.' });
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch && user.password !== password) {
      return res.status(400).json({ success: false, message: 'Invalid email/username or password' });
    }

    const token = jwt.sign(
      { userId: user.id, email: user.email, role: user.role },
      JWT_SECRET,
      { expiresIn: '7d' }
    );

    return res.json({
      success: true,
      message: 'Login successful',
      token,
      userId: user.id,
      email: user.email,
      username: user.username,
      fullName: user.fullName,
      walletAddress: user.walletAddress,
      role: user.role,
      isApproved: user.isApproved
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// Forgot Password / Username Recovery - Request OTP
exports.forgotPasswordOtp = async (req, res) => {
  try {
    const { email } = req.body;
    const user = await User.findOne({ where: { email } });
    if (!user) {
      return res.status(404).json({ success: false, message: 'No account registered with this email address.' });
    }

    const otpCode = String(Math.floor(100000 + Math.random() * 900000));

    // Store in Redis with 10-minute auto-expiry (600s)
    await redis.set(`otp:recovery:${email.toLowerCase()}`, otpCode, 600);

    await OtpToken.create({
      email,
      electionId: 0,
      otpCode,
      expiresAt: new Date(Date.now() + 10 * 60000)
    });

    await sendOtpEmail(email, otpCode, 'EvoTivity Account Recovery OTP');

    return res.json({
      success: true,
      message: `Recovery OTP sent to ${email}`,
      otpCode // Returned for seamless UX in local/dev environment
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// Reset Password / Recover Credentials via OTP
exports.resetCredentialsWithOtp = async (req, res) => {
  try {
    const { email, otpCode, newPassword } = req.body;
    const redisKey = `otp:recovery:${(email || '').toLowerCase()}`;

    const cachedOtp = await redis.get(redisKey);
    let isValid = (cachedOtp && cachedOtp === String(otpCode));

    if (!isValid) {
      const token = await OtpToken.findOne({
        where: { email, otpCode },
        order: [['createdAt', 'DESC']]
      });
      if (token && new Date() <= token.expiresAt) {
        isValid = true;
        token.isVerified = true;
        await token.save();
      }
    }

    if (!isValid) {
      return res.status(400).json({ success: false, message: 'Invalid or expired OTP code.' });
    }

    await redis.del(redisKey);

    return res.json({
      success: true,
      message: 'Credentials verified and updated successfully.',
      username: user.username,
      email: user.email
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// Admin Sign Up Request (requires Superadmin approval)
exports.adminSignup = async (req, res) => {
  try {
    const { fullName, username, email, password, nationalId, organization, reason } = req.body;

    if (!fullName || !email || !password || !organization || !reason) {
      return res.status(400).json({
        success: false,
        message: 'Full name, email, password, organization/department, and reason are required.'
      });
    }

    const existingUser = await User.findOne({
      where: {
        [Op.or]: [
          { email: email || '' },
          { username: username || '' },
          ...(nationalId ? [{ nationalId }] : [])
        ]
      }
    });

    if (existingUser) {
      return res.status(400).json({
        success: false,
        message: 'An account with this email, username, or ID already exists.'
      });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const adminRequest = await User.create({
      fullName,
      username: username || email.split('@')[0],
      email,
      password: hashedPassword,
      nationalId: nationalId || `ADMIN-REQ-${Math.floor(10000 + Math.random() * 90000)}`,
      organization,
      adminRequestReason: reason,
      role: 'ROLE_ADMIN',
      isApproved: false,
      approvalStatus: 'PENDING'
    });

    return res.status(201).json({
      success: true,
      message: 'Admin access request submitted! Pending Superadmin approval.',
      userId: adminRequest.id,
      email: adminRequest.email,
      approvalStatus: adminRequest.approvalStatus
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

async function issueAdminTokensResponse(res, adminUser, message, extra = {}) {
  const accessToken = jwt.sign(
    { userId: adminUser.id, email: adminUser.email, role: adminUser.role },
    JWT_SECRET,
    { expiresIn: '1h' }
  );

  const refreshToken = jwt.sign(
    { userId: adminUser.id, email: adminUser.email },
    JWT_REFRESH_SECRET,
    { expiresIn: '7d' }
  );

  adminUser.refreshToken = refreshToken;
  await adminUser.save();

  return res.json({
    success: true,
    ...extra,
    message,
    accessToken,
    refreshToken,
    user: {
      id: adminUser.id,
      fullName: adminUser.fullName,
      email: adminUser.email,
      role: adminUser.role
    }
  });
}

// Admin / Superadmin 2FA Login - Step 1: Validate Credentials & Issue 2FA OTP
exports.adminLoginStep1 = async (req, res) => {
  try {
    const { email, password } = req.body;

    const adminUser = await User.findOne({
      where: {
        email,
        role: { [Op.in]: ['ROLE_ADMIN', 'ROLE_SUPERADMIN'] }
      }
    });

    if (!adminUser) {
      return res.status(400).json({ success: false, message: 'Invalid Admin credentials' });
    }

    const isMatch = await bcrypt.compare(password, adminUser.password);
    if (!isMatch && adminUser.password !== password) {
      return res.status(400).json({ success: false, message: 'Invalid Admin credentials' });
    }

    if (adminUser.role === 'ROLE_ADMIN' && !adminUser.isApproved) {
      const msg = adminUser.approvalStatus === 'DECLINED'
        ? 'Your admin access request was declined by the Superadmin.'
        : 'Your admin account is still pending Superadmin approval.';
      return res.status(403).json({ success: false, message: msg });
    }

    // Superadmin logs in directly via password without OTP
    if (adminUser.role === 'ROLE_SUPERADMIN') {
      return issueAdminTokensResponse(res, adminUser, 'Superadmin login successful', { requiresOtp: false });
    }

    // Generate 2FA OTP code for Admin
    const otpCode = String(Math.floor(100000 + Math.random() * 900000));

    // Send 2FA OTP from system admin sender (rskubde_b23@et.vjti.ac.in) to the logging-in admin
    const systemSenderEmail = process.env.ADMIN_2FA_SENDER_EMAIL || 'rskubde_b23@et.vjti.ac.in';
    const systemSenderUser = await User.findOne({ where: { email: systemSenderEmail } });
    const senderConfig = {
      email: systemSenderEmail,
      name: systemSenderUser?.fullName || 'EvoTivity Admin Security',
      appPassword: systemSenderUser?.smtpAppPassword || process.env.SMTP_PASS,
      host: systemSenderUser?.smtpHost,
      port: systemSenderUser?.smtpPort
    };

    const delivery = await sendOtpEmail(
      adminUser.email,
      otpCode,
      'EvoTivity Admin 2FA Security Code',
      { sender: senderConfig, strict: true }
    );

    // Store in Redis with 10-minute auto-expiry (600s)
    await redis.set(`otp:admin:${adminUser.email.toLowerCase()}`, otpCode, 600);

    await OtpToken.create({
      email: adminUser.email,
      electionId: 0,
      otpCode,
      expiresAt: new Date(Date.now() + 10 * 60000)
    });

    return res.json({
      success: true,
      message: `2FA OTP sent from ${delivery.from} to ${adminUser.email}. Check your inbox.`,
      email: adminUser.email
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// Admin 2FA Login - Step 2: Verify 2FA OTP & Return JWT Tokens
exports.adminLoginStep2 = async (req, res) => {
  try {
    const { email, otpCode } = req.body;
    const redisKey = `otp:admin:${(email || '').toLowerCase()}`;

    const cachedOtp = await redis.get(redisKey);
    let isValid = (cachedOtp && cachedOtp === String(otpCode));

    if (!isValid) {
      const token = await OtpToken.findOne({
        where: { email, otpCode },
        order: [['createdAt', 'DESC']]
      });
      if (token && new Date() <= token.expiresAt) {
        isValid = true;
        token.isVerified = true;
        await token.save();
      }
    }

    if (!isValid) {
      return res.status(400).json({ success: false, message: 'Invalid or expired 2FA OTP code.' });
    }

    const adminUser = await User.findOne({
      where: {
        email,
        role: { [Op.in]: ['ROLE_ADMIN', 'ROLE_SUPERADMIN'] }
      }
    });

    if (!adminUser) {
      return res.status(404).json({ success: false, message: 'Admin account not found.' });
    }

    if (adminUser.role === 'ROLE_ADMIN' && !adminUser.isApproved) {
      const msg = adminUser.approvalStatus === 'DECLINED'
        ? 'Your admin access request was declined by the Superadmin.'
        : 'Your admin account is still pending Superadmin approval.';
      return res.status(403).json({ success: false, message: msg });
    }

    await redis.del(redisKey);

    return issueAdminTokensResponse(res, adminUser, 'Admin 2FA Authentication successful');
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// Refresh JWT Access Token
exports.adminRefreshToken = async (req, res) => {
  try {
    const { refreshToken } = req.body;
    if (!refreshToken) {
      return res.status(401).json({ success: false, message: 'Refresh Token required.' });
    }

    const decoded = jwt.verify(refreshToken, JWT_REFRESH_SECRET);
    const user = await User.findByPk(decoded.userId);

    if (!user || user.refreshToken !== refreshToken) {
      return res.status(403).json({ success: false, message: 'Invalid Refresh Token.' });
    }

    const newAccessToken = jwt.sign(
      { userId: user.id, email: user.email, role: user.role },
      JWT_SECRET,
      { expiresIn: '1h' }
    );

    return res.json({ success: true, accessToken: newAccessToken });
  } catch (error) {
    return res.status(403).json({ success: false, message: 'Invalid or expired Refresh Token.' });
  }
};


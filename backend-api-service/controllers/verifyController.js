const redis = require('../config/redis');
const User = require('../models/User');
const OtpToken = require('../models/OtpToken');
const http = require('http');

exports.verifyFace = async (req, res) => {
  try {
    const { userId, email, electionId, liveImageBase64 } = req.body;
    let user;

    if (userId) {
      user = await User.findByPk(userId);
    } else if (email) {
      user = await User.findOne({ where: { email } });
    }

    if (!user) {
      return res.status(404).json({ verified: false, message: 'Voter account not found' });
    }

    if (!liveImageBase64) {
      return res.status(400).json({ verified: false, confidence: 0, message: 'Live face capture is required.' });
    }

    let registeredFace = user.faceImagePath;
    if (!registeredFace) {
      return res.status(400).json({
        verified: false,
        confidence: 0,
        message: 'No registered face image found for this voter account. Please register with a face scan first.'
      });
    }

    // Call Python DeepFace Service (Port 5002)
    const faceServiceUrl = process.env.FACE_AI_SERVICE_URL || 'http://127.0.0.1:5002';
    
    try {
      const response = await fetch(`${faceServiceUrl}/verify-face`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(15000),
        body: JSON.stringify({
          registeredImage: registeredFace,
          liveImage: liveImageBase64
        })
      });

      const data = await response.json();
      if (!response.ok) {
        return res.status(response.status).json({
          verified: false,
          confidence: 0,
          message: data?.message || 'Face AI service returned an error.'
        });
      }

      return res.json({
        ...data,
        verified: data?.verified === true
      });
    } catch (apiErr) {
      console.error('❌ Python Face AI Service unavailable:', apiErr.message);
      return res.status(503).json({
        verified: false,
        confidence: 0,
        message: 'Face AI service is unavailable. Please ensure the face verification service is running.'
      });
    }
  } catch (error) {
    return res.status(500).json({ verified: false, message: error.message });
  }
};


const { Op } = require('sequelize');
const { sendOtpEmail } = require('../utils/emailService');
const Election = require('../models/Election');

exports.sendOtp = async (req, res) => {
  try {
    const { email, electionId } = req.query;
    const targetEmail = (email || '').trim();
    if (!targetEmail || !targetEmail.includes('@')) {
      return res.status(400).json({ success: false, message: 'A valid voter email address is required.' });
    }

    let election = null;
    let creatorAdmin = null;
    if (electionId) {
      election = await Election.findByPk(electionId);
      if (election?.createdByAdminId) {
        creatorAdmin = await User.findByPk(election.createdByAdminId);
      } else if (election?.createdByEmail) {
        creatorAdmin = await User.findOne({ where: { email: election.createdByEmail } });
      }
    }

    // Fallback for older elections created before createdByAdminId was tracked
    if (!creatorAdmin) {
      creatorAdmin = await User.findOne({
        where: {
          role: { [Op.in]: ['ROLE_ADMIN', 'ROLE_SUPERADMIN'] },
          isApproved: true
        },
        order: [['smtpAppPassword', 'DESC'], ['id', 'ASC']]
      });
    }

    const senderConfig = creatorAdmin ? {
      email: creatorAdmin.email,
      name: creatorAdmin.fullName,
      appPassword: creatorAdmin.smtpAppPassword,
      host: creatorAdmin.smtpHost,
      port: creatorAdmin.smtpPort
    } : null;

    const otpCode = String(Math.floor(100000 + Math.random() * 900000));

    // Send real email first so failed SMTP never leaves fake success
    const delivery = await sendOtpEmail(
      targetEmail,
      otpCode,
      `EvoTivity Voter OTP${election?.title ? ` - ${election.title}` : ''}`,
      {
        sender: senderConfig,
        strict: true,
        electionTitle: election?.title || ''
      }
    );

    // Fast Redis In-Memory Storage (10-minute auto-expiry)
    await redis.set(`otp:voter:${targetEmail.toLowerCase()}:${electionId || 0}`, otpCode, 600);

    // Database record for persistent audit
    await OtpToken.create({
      email: targetEmail,
      electionId: electionId || 0,
      otpCode,
      expiresAt: new Date(Date.now() + 10 * 60000)
    });

    return res.json({
      success: true,
      fromEmail: delivery.from,
      message: `OTP Code sent from ${delivery.from} to ${targetEmail}`
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};


exports.verifyOtp = async (req, res) => {
  try {
    const { email, electionId, otpCode } = req.body;
    const redisKey = `otp:voter:${(email || '').toLowerCase()}:${electionId || 0}`;

    // 1. Check Redis cache first
    const cachedOtp = await redis.get(redisKey);
    let isValid = (cachedOtp && cachedOtp === String(otpCode));

    // 2. Fallback check in Database if Redis had cold miss
    if (!isValid) {
      const token = await OtpToken.findOne({
        where: { email, electionId, otpCode },
        order: [['createdAt', 'DESC']]
      });

      if (token && new Date() < token.expiresAt) {
        isValid = true;
        token.isVerified = true;
        await token.save();
      }
    }

    if (isValid) {
      // Invalidate Redis OTP upon successful verification
      await redis.del(redisKey);
      return res.json({ verified: true, message: 'Email OTP verified successfully (Redis validated)' });
    }

    return res.status(400).json({ verified: false, message: 'Invalid or expired OTP code' });
  } catch (error) {
    return res.status(500).json({ verified: false, message: error.message });
  }
};

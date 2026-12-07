const { Op } = require('sequelize');
const jwt = require('jsonwebtoken');
const Election = require('../models/Election');
const Candidate = require('../models/Candidate');
const User = require('../models/User');
const VoterRegistration = require('../models/VoterRegistration');
const VoteRecord = require('../models/VoteRecord');
const OtpToken = require('../models/OtpToken');
const { computeElectionPhase } = require('../utils/phaseUtils');
const { verifySmtpConfig } = require('../utils/emailService');

const JWT_SECRET = process.env.JWT_SECRET || 'evotivity_jwt_secret_key_2026';

exports.createElection = async (req, res) => {
  try {
    const { title, description, startDate, endDate, contractAddress, createdByAdminId, createdByEmail } = req.body;
    const initialStartDate = startDate ? new Date(startDate) : new Date();
    const initialEndDate = endDate ? new Date(endDate) : new Date(Date.now() + 7 * 86400000);
    const initialPhase = computeElectionPhase(initialStartDate, initialEndDate, 'REGISTRATION');

    let adminId = createdByAdminId || null;
    let adminEmail = createdByEmail || null;
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      try {
        const decoded = jwt.verify(authHeader.split(' ')[1], JWT_SECRET);
        if (decoded && ['ROLE_ADMIN', 'ROLE_SUPERADMIN'].includes(decoded.role)) {
          adminId = decoded.userId;
          adminEmail = decoded.email;
        }
      } catch (e) { }
    }

    const election = await Election.create({
      title,
      description,
      startDate: initialStartDate,
      endDate: initialEndDate,
      phase: initialPhase,
      contractAddress: contractAddress || '0x71C7656EC7ab88b098defB751B7401B5f6d8976F',
      createdByAdminId: adminId,
      createdByEmail: adminEmail
    });
    return res.status(201).json(election);
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
};

exports.setElectionPhase = async (req, res) => {
  try {
    const { id } = req.params;
    const { phase } = req.query;

    const election = await Election.findByPk(id);
    if (!election) return res.status(404).json({ error: 'Election not found' });

    election.phase = phase.toUpperCase();
    await election.save();
    return res.json(election);
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
};

exports.updateElectionSchedule = async (req, res) => {
  try {
    const { id } = req.params;
    const { startDate, endDate } = req.body;
    const election = await Election.findByPk(id);
    if (!election) return res.status(404).json({ error: 'Election not found' });

    if (startDate) election.startDate = new Date(startDate);
    if (endDate) election.endDate = new Date(endDate);
    election.phase = computeElectionPhase(election.startDate, election.endDate, election.phase);
    await election.save();

    return res.json(election);
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
};

exports.addCandidate = async (req, res) => {
  try {
    const { electionId, name, party, symbolUrl, bio } = req.body;
    const existing = await Candidate.findAll({ where: { electionId } });

    const candidate = await Candidate.create({
      electionId,
      candidateIdOnChain: existing.length,
      name,
      party,
      symbolUrl: symbolUrl || '/images/default-avatar.png',
      bio
    });
    return res.status(201).json(candidate);
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
};

exports.approveVoter = async (req, res) => {
  try {
    const { electionId, userId, registrationId, walletAddress, approved } = req.body;

    let reg = registrationId
      ? await VoterRegistration.findByPk(registrationId)
      : await VoterRegistration.findOne({ where: { electionId, userId } });

    const nextStatus = approved ? 'APPROVED' : 'DECLINED';
    if (!reg) {
      reg = await VoterRegistration.create({
        electionId,
        userId,
        walletAddress,
        isApproved: Boolean(approved),
        status: nextStatus
      });
    } else {
      reg.isApproved = Boolean(approved);
      reg.status = nextStatus;
      if (walletAddress) reg.walletAddress = walletAddress;
      await reg.save();
    }

    return res.json({ success: true, registration: reg });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
};

exports.getAllVoters = async (req, res) => {
  try {
    const voters = await User.findAll({
      where: { role: 'ROLE_VOTER' },
      attributes: { exclude: ['password', 'refreshToken', 'smtpAppPassword'] }
    });
    return res.json(voters);
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
};

exports.getPendingRequests = async (req, res) => {
  try {
    const pendingRegs = await VoterRegistration.findAll({
      where: {
        isApproved: false,
        status: { [Op.ne]: 'DECLINED' }
      },
      order: [['createdAt', 'DESC']]
    });

    const pendingVoters = [];
    for (const reg of pendingRegs) {
      const voter = await User.findByPk(reg.userId, {
        attributes: { exclude: ['password', 'refreshToken', 'smtpAppPassword', 'faceImagePath'] }
      });
      const election = await Election.findByPk(reg.electionId);
      if (voter && election) {
        pendingVoters.push({
          registrationId: reg.id,
          id: voter.id,
          userId: voter.id,
          electionId: election.id,
          electionTitle: election.title,
          fullName: voter.fullName,
          username: voter.username,
          email: voter.email,
          nationalId: voter.nationalId,
          walletAddress: reg.walletAddress || voter.walletAddress,
          requestedAt: reg.createdAt
        });
      }
    }

    const pendingCandidates = await Candidate.findAll({ where: { isApproved: false } });
    return res.json({ pendingVoters, pendingCandidates });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
};

exports.getDatabaseOverview = async (req, res) => {
  try {
    const [allUsers, elections, candidates, registrations, voteRecords] = await Promise.all([
      User.findAll({
        attributes: { exclude: ['password', 'refreshToken', 'smtpAppPassword'] },
        order: [['id', 'ASC']]
      }),
      Election.findAll({ order: [['id', 'DESC']] }),
      Candidate.findAll({ order: [['id', 'ASC']] }),
      VoterRegistration.findAll({ order: [['id', 'DESC']] }),
      VoteRecord.findAll({ order: [['id', 'DESC']] })
    ]);

    const userMap = new Map(allUsers.map((u) => [u.id, u]));
    const electionMap = new Map(elections.map((e) => [e.id, e]));
    const candidateMap = new Map(candidates.map((c) => [c.id, c]));

    const sanitizeUser = (u) => ({
      id: u.id,
      fullName: u.fullName,
      username: u.username,
      email: u.email,
      nationalId: u.nationalId,
      walletAddress: u.walletAddress,
      role: u.role,
      organization: u.organization,
      adminRequestReason: u.adminRequestReason,
      approvalStatus: u.approvalStatus,
      isApproved: u.isApproved,
      hasFaceRegistered: Boolean(u.faceImagePath),
      createdAt: u.createdAt
    });

    const voters = allUsers.filter((u) => u.role === 'ROLE_VOTER').map(sanitizeUser);
    const admins = allUsers.filter((u) => u.role === 'ROLE_ADMIN' || u.role === 'ROLE_SUPERADMIN').map(sanitizeUser);

    const enrichedCandidates = candidates.map((c) => ({
      ...c.toJSON(),
      electionTitle: electionMap.get(c.electionId)?.title || `Election #${c.electionId}`
    }));

    const voterRegistrations = registrations.map((r) => {
      const voter = userMap.get(r.userId);
      const election = electionMap.get(r.electionId);
      return {
        ...r.toJSON(),
        voterName: voter?.fullName || `User #${r.userId}`,
        voterEmail: voter?.email || 'N/A',
        electionTitle: election?.title || `Election #${r.electionId}`
      };
    });

    const enrichedVoteRecords = voteRecords.map((v) => ({
      ...v.toJSON(),
      electionTitle: electionMap.get(v.electionId)?.title || `Election #${v.electionId}`,
      candidateName: candidateMap.get(v.candidateId)?.name || `Candidate #${v.candidateId}`
    }));

    return res.json({
      success: true,
      voters,
      admins,
      candidates: enrichedCandidates,
      elections,
      voterRegistrations,
      voteRecords: enrichedVoteRecords
    });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
};

exports.approveCandidate = async (req, res) => {
  try {
    const { candidateId, approved } = req.body;
    const candidate = await Candidate.findByPk(candidateId);
    if (!candidate) return res.status(404).json({ error: 'Candidate not found' });

    candidate.isApproved = approved;
    await candidate.save();
    return res.json(candidate);
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
};

exports.deleteElection = async (req, res) => {
  try {
    const { id } = req.params;
    const election = await Election.findByPk(id);
    if (!election) return res.status(404).json({ error: 'Election not found' });

    // Clean up all associated child records to prevent foreign key orphan records
    await Candidate.destroy({ where: { electionId: id } });
    await VoterRegistration.destroy({ where: { electionId: id } });
    await VoteRecord.destroy({ where: { electionId: id } });
    await election.destroy();

    return res.json({ success: true, message: `Election #${id} and associated records successfully deleted.` });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
};

exports.deleteUser = async (req, res) => {
  try {
    const { id } = req.params;
    const targetUser = await User.findByPk(id);
    if (!targetUser) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    if (targetUser.role === 'ROLE_SUPERADMIN' || targetUser.id === req.user?.userId) {
      return res.status(400).json({ success: false, message: 'Cannot delete the Superadmin account.' });
    }

    if (!['ROLE_ADMIN', 'ROLE_VOTER'].includes(targetUser.role)) {
      return res.status(400).json({ success: false, message: 'Invalid user role for deletion.' });
    }

    await VoterRegistration.destroy({ where: { userId: targetUser.id } });
    await OtpToken.destroy({ where: { email: targetUser.email } });
    await Election.update({ createdByAdminId: null }, { where: { createdByAdminId: targetUser.id } });
    await targetUser.destroy();

    return res.json({
      success: true,
      message: `${targetUser.role === 'ROLE_ADMIN' ? 'Admin' : 'Voter'} "${targetUser.fullName}" deleted successfully.`
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

exports.getPendingAdminRequests = async (req, res) => {
  try {
    const adminRequests = await User.findAll({
      where: { role: 'ROLE_ADMIN', isApproved: false, approvalStatus: 'PENDING' },
      attributes: { exclude: ['password', 'refreshToken', 'smtpAppPassword'] },
      order: [['createdAt', 'DESC']]
    });
    return res.json({ pendingAdmins: adminRequests });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
};

exports.getAdminEmailConfig = async (req, res) => {
  try {
    const admin = await User.findByPk(req.user.userId);
    if (!admin) return res.status(404).json({ success: false, message: 'Admin not found.' });
    return res.json({
      success: true,
      email: admin.email,
      smtpHost: admin.smtpHost || 'smtp.gmail.com',
      smtpPort: admin.smtpPort || 587,
      configured: Boolean(admin.smtpAppPassword)
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

exports.saveAdminEmailConfig = async (req, res) => {
  try {
    const { smtpAppPassword, smtpHost, smtpPort } = req.body;
    const admin = await User.findByPk(req.user.userId);
    if (!admin) return res.status(404).json({ success: false, message: 'Admin not found.' });

    if (!smtpAppPassword) {
      return res.status(400).json({ success: false, message: 'SMTP App Password is required.' });
    }

    const host = smtpHost || 'smtp.gmail.com';
    const port = parseInt(smtpPort || '587', 10);

    await verifySmtpConfig({
      email: admin.email,
      appPassword: smtpAppPassword,
      host,
      port
    });

    admin.smtpAppPassword = String(smtpAppPassword).replace(/\s+/g, '');
    admin.smtpHost = host;
    admin.smtpPort = port;
    await admin.save();

    return res.json({
      success: true,
      message: `SMTP verified and saved for ${admin.email}. Voter OTP emails for your elections will now be sent from ${admin.email}.`,
      email: admin.email,
      configured: true
    });
  } catch (error) {
    return res.status(400).json({
      success: false,
      message: `SMTP verification failed: ${error.message}`
    });
  }
};

exports.reviewAdminRequest = async (req, res) => {
  try {
    const { userId, approved } = req.body;
    const applicant = await User.findOne({ where: { id: userId, role: 'ROLE_ADMIN' } });
    if (!applicant) {
      return res.status(404).json({ success: false, message: 'Admin applicant not found.' });
    }

    applicant.isApproved = Boolean(approved);
    applicant.approvalStatus = approved ? 'APPROVED' : 'DECLINED';
    await applicant.save();

    return res.json({
      success: true,
      message: approved ? 'Admin access request approved.' : 'Admin access request declined.',
      applicant: {
        id: applicant.id,
        fullName: applicant.fullName,
        email: applicant.email,
        approvalStatus: applicant.approvalStatus,
        isApproved: applicant.isApproved
      }
    });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
};


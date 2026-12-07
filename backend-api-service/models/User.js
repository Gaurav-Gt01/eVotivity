const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/db');

const User = sequelize.define('User', {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true
  },
  username: {
    type: DataTypes.STRING,
    unique: true
  },
  email: {
    type: DataTypes.STRING,
    allowNull: false,
    unique: true
  },
  password: {
    type: DataTypes.STRING,
    allowNull: false
  },
  fullName: {
    type: DataTypes.STRING,
    allowNull: false
  },
  nationalId: {
    type: DataTypes.STRING,
    unique: true
  },
  walletAddress: {
    type: DataTypes.STRING
  },
  role: {
    type: DataTypes.ENUM('ROLE_VOTER', 'ROLE_ADMIN', 'ROLE_SUPERADMIN'),
    defaultValue: 'ROLE_VOTER'
  },
  organization: {
    type: DataTypes.STRING
  },
  adminRequestReason: {
    type: DataTypes.TEXT
  },
  approvalStatus: {
    type: DataTypes.STRING,
    defaultValue: 'APPROVED'
  },
  faceImagePath: {
    type: DataTypes.TEXT
  },
  isApproved: {
    type: DataTypes.BOOLEAN,
    defaultValue: false
  },
  refreshToken: {
    type: DataTypes.TEXT
  },
  smtpAppPassword: {
    type: DataTypes.STRING
  },
  smtpHost: {
    type: DataTypes.STRING
  },
  smtpPort: {
    type: DataTypes.INTEGER
  }
});

module.exports = User;


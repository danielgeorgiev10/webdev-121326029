const express = require('express');
const cookieParser = require('cookie-parser');
const path = require('path');
const authRoutes = require('./routes/auth');
const meetingRoutes = require('./routes/meetings');
const groupRoutes = require('./routes/groups');
const assistantRoutes = require('./routes/assistant');
const healthRoutes = require('./routes/health');
const { requireAuth } = require('./middleware/auth');

const app = express();

app.use(express.json());
app.use(cookieParser());

app.get('/meetings.html', requireAuth, (req, res) => {
  res.sendFile(path.join(__dirname, '../public/meetings.html'));
});

app.get('/groups.html', requireAuth, (req, res) => {
  res.sendFile(path.join(__dirname, '../public/groups.html'));
});

app.get('/my-groups.html', requireAuth, (req, res) => {
  res.sendFile(path.join(__dirname, '../public/my-groups.html'));
});

app.get('/group-details.html', requireAuth, (req, res) => {
  res.sendFile(path.join(__dirname, '../public/group-details.html'));
});

app.get('/invitations.html', requireAuth, (req, res) => {
  res.sendFile(path.join(__dirname, '../public/invitations.html'));
});

app.get('/assistant.html', requireAuth, (req, res) => {
  res.sendFile(path.join(__dirname, '../public/assistant.html'));
});

app.use(express.static(path.join(__dirname, '../public')));

app.use('/health', healthRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/meetings', meetingRoutes);
app.use('/api/groups', groupRoutes);
app.use('/api/assistant', assistantRoutes);

module.exports = app;

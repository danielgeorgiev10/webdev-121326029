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

app.get('/', (req, res) => {
  res.redirect('/login.html');
});

app.use('/health', healthRoutes);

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

app.get('/account.html', requireAuth, (req, res) => {
  res.sendFile(path.join(__dirname, '../public/account.html'));
});

app.get('/assistant.html', requireAuth, (req, res) => {
  res.sendFile(path.join(__dirname, '../public/assistant.html'));
});

app.use(express.static(path.join(__dirname, '../public')));

app.use('/api/auth', authRoutes);
app.use('/api/meetings', meetingRoutes);
app.use('/api/groups', groupRoutes);
app.use('/api/assistant', assistantRoutes);

app.use((req, res) => {
  res.status(404).json({ error: 'Not found' });
});

app.use((error, req, res, next) => {
  console.error(error);

  if (res.headersSent) {
    return next(error);
  }

  const isInvalidJson = error.type === 'entity.parse.failed' && error.status === 400;
  const status = isInvalidJson ? 400 : 500;
  const message = isInvalidJson
    ? 'The request could not be read.'
    : 'An unexpected error occurred.';

  return res.status(status).json({ error: message });
});

module.exports = app;

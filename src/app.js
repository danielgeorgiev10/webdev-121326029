const express = require('express');
const cookieParser = require('cookie-parser');
const path = require('path');
const authRoutes = require('./routes/auth');
const meetingRoutes = require('./routes/meetings');
const groupRoutes = require('./routes/groups');
const { requireAuth } = require('./middleware/auth');

const app = express();

app.use(express.json());
app.use(cookieParser());

app.get('/meetings.html', requireAuth, (req, res) => {
  res.sendFile(path.join(__dirname, '../public/meetings.html'));
});

app.use(express.static(path.join(__dirname, '../public')));

app.use('/api/auth', authRoutes);
app.use('/api/meetings', meetingRoutes);
app.use('/api/groups', groupRoutes);

module.exports = app;

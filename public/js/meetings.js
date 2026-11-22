document.addEventListener('DOMContentLoaded', async () => {
  const container = document.getElementById('meetingsContainer');
  const logoutBtn = document.getElementById('logoutBtn');

  async function loadMeetings() {
    try {
      const response = await fetch('/api/meetings/upcoming');
      
      if (response.status === 401) {
        window.location.href = '/login.html';
        return;
      }

      if (!response.ok) {
        throw new Error('Failed to load upcoming meetings');
      }

      const meetings = await response.json();
      renderMeetings(meetings);
    } catch (err) {
      container.innerHTML = `
        <div class="empty-state">
          <h3>Error loading meetings</h3>
          <p>${err.message}</p>
        </div>
      `;
    }
  }

  function renderMeetings(meetings) {
    if (!meetings || meetings.length === 0) {
      container.innerHTML = `
        <div class="empty-state">
          <h3>No upcoming meetings</h3>
          <p>You have no scheduled meetings in your study groups right now.</p>
        </div>
      `;
      return;
    }

    container.innerHTML = meetings.map(meeting => {
      const meetingDate = new Date(meeting.meeting_at);
      const formattedDate = meetingDate.toLocaleDateString(undefined, {
        weekday: 'long',
        year: 'numeric',
        month: 'short',
        day: 'numeric'
      });
      const formattedTime = meetingDate.toLocaleTimeString(undefined, {
        hour: '2-digit',
        minute: '2-digit'
      });

      return `
        <div class="meeting-card">
          <div>
            <div class="meeting-group">${escapeHtml(meeting.group_name)}</div>
            <div class="meeting-time">${formattedDate} at ${formattedTime}</div>
          </div>
          <div class="meeting-location">
            <span>📍</span>
            <span>${escapeHtml(meeting.location)}</span>
          </div>
        </div>
      `;
    }).join('');
  }

  function escapeHtml(str) {
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  logoutBtn.addEventListener('click', async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
      window.location.href = '/login.html';
    } catch (err) {
      console.error('Logout failed', err);
      window.location.href = '/login.html';
    }
  });

  loadMeetings();
});

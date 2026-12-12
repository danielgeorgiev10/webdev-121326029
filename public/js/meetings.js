document.addEventListener('DOMContentLoaded', async () => {
  const container = document.getElementById('meetingsContainer');
  const logoutBtn = document.getElementById('logoutBtn');
  const createMeetingForm = document.getElementById('createMeetingForm');
  const groupSelect = document.getElementById('groupSelect');
  const meetingAtInput = document.getElementById('meetingAtInput');
  const locationInput = document.getElementById('locationInput');
  const submitMeetingBtn = document.getElementById('submitMeetingBtn');
  const formAlert = document.getElementById('formAlert');
  const formSuccess = document.getElementById('formSuccess');

  // Tracks whether the user owns at least one group and groups loaded successfully
  let hasOwnedGroups = false;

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
          <p>${escapeHtml(err.message || 'An error occurred while loading meetings.')}</p>
        </div>
      `;
    }
  }

  async function loadOwnedGroups() {
    try {
      const response = await fetch('/api/groups/owned');

      if (response.status === 401) {
        window.location.href = '/login.html';
        return;
      }

      if (!response.ok) {
        throw new Error('Failed to load your study groups');
      }

      let groups;
      try {
        groups = await response.json();
      } catch (parseErr) {
        throw new Error('Unexpected response while loading study groups');
      }

      if (!Array.isArray(groups)) {
        throw new Error('Invalid study groups data received');
      }

      renderOwnedGroups(groups);
    } catch (err) {
      hasOwnedGroups = false;
      groupSelect.innerHTML = `<option value="">Error loading groups</option>`;
      groupSelect.disabled = true;
      submitMeetingBtn.disabled = true;
      submitMeetingBtn.style.opacity = '0.5';
      showAlert(err.message || 'Error loading study groups');
    }
  }

  function renderOwnedGroups(groups) {
    if (!Array.isArray(groups) || groups.length === 0) {
      hasOwnedGroups = false;
      groupSelect.innerHTML = `<option value="">You must own a study group to schedule meetings</option>`;
      groupSelect.disabled = true;
      submitMeetingBtn.disabled = true;
      submitMeetingBtn.style.opacity = '0.5';
      return;
    }

    hasOwnedGroups = true;
    groupSelect.innerHTML = `
      <option value="">Select a study group...</option>
      ${groups.map(group => `<option value="${escapeHtml(group.id)}">${escapeHtml(group.name)}</option>`).join('')}
    `;
    groupSelect.disabled = false;
    submitMeetingBtn.disabled = false;
    submitMeetingBtn.style.opacity = '1';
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

  function showAlert(message) {
    formAlert.textContent = message;
    formAlert.style.display = 'block';
    formSuccess.style.display = 'none';
  }

  function showSuccess(message) {
    formSuccess.textContent = message;
    formSuccess.style.display = 'block';
    formAlert.style.display = 'none';
  }

  function clearAlerts() {
    formAlert.style.display = 'none';
    formSuccess.style.display = 'none';
  }

  createMeetingForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearAlerts();

    const groupId = groupSelect.value;
    const meetingAtVal = meetingAtInput.value;
    const locationVal = locationInput.value.trim();

    if (!groupId) {
      showAlert('Please select a study group.');
      return;
    }

    if (!meetingAtVal) {
      showAlert('Please select a date and time.');
      return;
    }

    const parsedDate = new Date(meetingAtVal);
    if (isNaN(parsedDate.getTime())) {
      showAlert('Please enter a valid date and time.');
      return;
    }

    const meetingAtIso = parsedDate.toISOString();

    if (!locationVal) {
      showAlert('Please enter a physical location.');
      return;
    }

    submitMeetingBtn.disabled = true;
    submitMeetingBtn.textContent = 'Scheduling...';

    try {
      const response = await fetch('/api/meetings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          group_id: groupId,
          meeting_at: meetingAtIso,
          location: locationVal
        })
      });

      if (response.status === 401) {
        window.location.href = '/login.html';
        return;
      }

      let data;
      try {
        data = await response.json();
      } catch (parseErr) {
        throw new Error('Unexpected response from server');
      }

      if (!response.ok) {
        throw new Error(data.error || 'Failed to schedule meeting');
      }

      showSuccess('Meeting scheduled successfully!');
      createMeetingForm.reset();
      await loadOwnedGroups();
      await loadMeetings();

    } catch (err) {
      showAlert(err.message || 'Network error occurred. Please try again.');
    } finally {
      submitMeetingBtn.textContent = 'Schedule Meeting';
      submitMeetingBtn.disabled = !hasOwnedGroups;
      submitMeetingBtn.style.opacity = hasOwnedGroups ? '1' : '0.5';
    }
  });

  function escapeHtml(str) {
    return String(str ?? '')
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

  loadOwnedGroups();
  loadMeetings();
});

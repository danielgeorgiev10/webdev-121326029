document.addEventListener('DOMContentLoaded', async () => {
  const groupId = new URLSearchParams(window.location.search).get('id');
  const detailsContainer = document.getElementById('groupDetails');
  const inviteSection = document.getElementById('inviteSection');
  const inviteForm = document.getElementById('inviteForm');
  const inviteAlert = document.getElementById('inviteAlert');
  const inviteSuccess = document.getElementById('inviteSuccess');
  const inviteButton = document.getElementById('inviteBtn');
  const createMeetingSection = document.getElementById('createMeetingSection');
  const createMeetingForm = document.getElementById('createMeetingForm');
  const meetingAtInput = document.getElementById('meetingAtInput');
  const meetingLocationInput = document.getElementById('meetingLocationInput');
  const createMeetingButton = document.getElementById('createMeetingBtn');
  const meetingAlert = document.getElementById('meetingAlert');
  const meetingSuccess = document.getElementById('meetingSuccess');
  const groupMeetingsContainer = document.getElementById('groupMeetingsContainer');

  function escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function showInviteMessage(element, message) {
    inviteAlert.style.display = 'none';
    inviteSuccess.style.display = 'none';
    element.textContent = message;
    element.style.display = 'block';
  }

  function showMeetingMessage(element, message) {
    meetingAlert.style.display = 'none';
    meetingSuccess.style.display = 'none';
    element.textContent = message;
    element.style.display = 'block';
  }

  async function loadGroupMeetings() {
    groupMeetingsContainer.innerHTML = '<div class="loading">Loading this group\'s meetings...</div>';

    try {
      const response = await fetch('/api/meetings/upcoming');
      if (response.status === 401) {
        window.location.href = '/login.html';
        return;
      }
      if (!response.ok) {
        throw new Error('Could not load upcoming meetings.');
      }

      const meetings = await response.json();
      const groupMeetings = meetings.filter((meeting) => meeting.group_id === groupId);
      if (groupMeetings.length === 0) {
        groupMeetingsContainer.innerHTML = `
          <div class="empty-state">
            <h3>No upcoming meetings</h3>
            <p>This group has no upcoming study meetings scheduled.</p>
          </div>
        `;
        return;
      }

      groupMeetingsContainer.innerHTML = groupMeetings.map((meeting) => {
        const date = new Date(meeting.meeting_at);
        const formattedDate = date.toLocaleDateString(undefined, {
          weekday: 'long',
          year: 'numeric',
          month: 'short',
          day: 'numeric'
        });
        const formattedTime = date.toLocaleTimeString(undefined, {
          hour: '2-digit',
          minute: '2-digit'
        });
        return `
          <article class="meeting-card">
            <div>
              <div class="meeting-group">${escapeHtml(meeting.group_name)}</div>
              <div class="meeting-time">${escapeHtml(formattedDate)} at ${escapeHtml(formattedTime)}</div>
            </div>
            <div class="meeting-location">${escapeHtml(meeting.location)}</div>
          </article>
        `;
      }).join('');
    } catch (error) {
      groupMeetingsContainer.innerHTML = `
        <div class="empty-state">
          <h3>Could not load meetings</h3>
          <p>${escapeHtml(error.message)}</p>
        </div>
      `;
    }
  }

  if (!groupId) {
    detailsContainer.innerHTML = `
      <div class="empty-state">
        <h3>Group not specified</h3>
        <p>Choose a group from the groups page.</p>
      </div>
    `;
    return;
  }

  try {
    const response = await fetch(`/api/groups/${encodeURIComponent(groupId)}`);
    if (response.status === 401) {
      window.location.href = '/login.html';
      return;
    }
    if (!response.ok) {
      throw new Error('Could not load this group.');
    }

    const group = await response.json();
    detailsContainer.innerHTML = `
      <div class="page-header">
        <span class="group-course">${escapeHtml(group.course_id)}</span>
        <h1>${escapeHtml(group.name)}</h1>
        <p>${escapeHtml(group.description)}</p>
      </div>
      <section class="content-card">
        <div class="group-meta">
          <span>${group.member_count}/${group.max_capacity} members</span>
          <span>${group.available_capacity} places available</span>
        </div>
      </section>
    `;

    if (group.is_owner) {
      inviteSection.classList.remove('hidden');
      createMeetingSection.classList.remove('hidden');
    }
    await loadGroupMeetings();
  } catch (error) {
    detailsContainer.innerHTML = `
      <div class="empty-state">
        <h3>Could not load group details</h3>
        <p>${escapeHtml(error.message)}</p>
      </div>
    `;
  }

  inviteForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    inviteAlert.style.display = 'none';
    inviteSuccess.style.display = 'none';
    inviteButton.disabled = true;

    try {
      const response = await fetch(`/api/groups/${encodeURIComponent(groupId)}/invitations`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: document.getElementById('inviteEmail').value.trim() })
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Could not send the invitation.');
      }
      inviteForm.reset();
      showInviteMessage(inviteSuccess, 'Invitation sent.');
    } catch (error) {
      showInviteMessage(inviteAlert, error.message);
    } finally {
      inviteButton.disabled = false;
    }
  });

  createMeetingForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    meetingAlert.style.display = 'none';
    meetingSuccess.style.display = 'none';
    createMeetingButton.disabled = true;

    try {
      const meetingAt = new Date(meetingAtInput.value);
      if (!meetingAtInput.value || Number.isNaN(meetingAt.getTime())) {
        throw new Error('Enter a valid meeting date and time.');
      }

      const response = await fetch('/api/meetings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          group_id: groupId,
          meeting_at: meetingAt.toISOString(),
          location: meetingLocationInput.value.trim()
        })
      });
      if (response.status === 401) {
        window.location.href = '/login.html';
        return;
      }

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Could not schedule the meeting.');
      }

      createMeetingForm.reset();
      showMeetingMessage(meetingSuccess, 'Meeting scheduled successfully.');
      await loadGroupMeetings();
    } catch (error) {
      showMeetingMessage(meetingAlert, error.message);
    } finally {
      createMeetingButton.disabled = false;
    }
  });

  document.getElementById('logoutBtn').addEventListener('click', async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    window.location.href = '/login.html';
  });
});

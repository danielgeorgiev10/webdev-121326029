document.addEventListener('DOMContentLoaded', async () => {
  const groupId = new URLSearchParams(window.location.search).get('id');
  const detailsContainer = document.getElementById('groupDetails');
  const inviteSection = document.getElementById('inviteSection');
  const inviteForm = document.getElementById('inviteForm');
  const inviteAlert = document.getElementById('inviteAlert');
  const inviteSuccess = document.getElementById('inviteSuccess');
  const inviteButton = document.getElementById('inviteBtn');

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
    }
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

  document.getElementById('logoutBtn').addEventListener('click', async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    window.location.href = '/login.html';
  });
});

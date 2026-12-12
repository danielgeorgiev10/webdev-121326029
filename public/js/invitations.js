document.addEventListener('DOMContentLoaded', async () => {
  const container = document.getElementById('invitationsContainer');

  function escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  async function loadInvitations() {
    const response = await fetch('/api/groups/invitations');
    if (response.status === 401) {
      window.location.href = '/login.html';
      return;
    }
    if (!response.ok) {
      throw new Error('Could not load invitations.');
    }

    const invitations = await response.json();
    if (invitations.length === 0) {
      container.innerHTML = `
        <div class="empty-state">
          <h3>No pending invitations</h3>
          <p>Invitations from group owners will appear here.</p>
        </div>
      `;
      return;
    }

    container.innerHTML = invitations.map((invitation) => `
      <article class="group-card">
        <span class="group-course">${escapeHtml(invitation.course_code)} · ${escapeHtml(invitation.course_name)}</span>
        <h3>${escapeHtml(invitation.group_name)}</h3>
        <p>${escapeHtml(invitation.description)}</p>
        <div class="card-actions">
          <button class="btn-primary invitation-action" data-action="accept" data-group-id="${escapeHtml(invitation.group_id)}">Accept</button>
          <button class="btn-secondary invitation-action" data-action="decline" data-group-id="${escapeHtml(invitation.group_id)}">Decline</button>
        </div>
      </article>
    `).join('');

    container.querySelectorAll('.invitation-action').forEach((button) => {
      button.addEventListener('click', async () => {
        button.disabled = true;
        try {
          const response = await fetch(
            `/api/groups/${encodeURIComponent(button.dataset.groupId)}/invitations/${button.dataset.action}`,
            { method: 'POST' }
          );
          const data = await response.json();
          if (!response.ok) {
            throw new Error(data.error || 'The invitation action failed.');
          }
          await loadInvitations();
        } catch (error) {
          window.alert(error.message);
          button.disabled = false;
        }
      });
    });
  }

  try {
    await loadInvitations();
  } catch (error) {
    container.innerHTML = `
      <div class="empty-state">
        <h3>Could not load invitations</h3>
        <p>${escapeHtml(error.message)}</p>
      </div>
    `;
  }

  document.getElementById('logoutBtn').addEventListener('click', async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    window.location.href = '/login.html';
  });
});

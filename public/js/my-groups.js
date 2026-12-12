document.addEventListener('DOMContentLoaded', async () => {
  const container = document.getElementById('myGroupsContainer');

  function escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  try {
    const response = await fetch('/api/groups/my');
    if (response.status === 401) {
      window.location.href = '/login.html';
      return;
    }
    if (!response.ok) {
      throw new Error('Could not load your groups.');
    }

    const groups = await response.json();
    if (groups.length === 0) {
      container.innerHTML = `
        <div class="empty-state">
          <h3>You have not joined any groups</h3>
          <p>Browse open groups to find a study group.</p>
          <a class="btn-secondary" href="/groups.html">Browse groups</a>
        </div>
      `;
      return;
    }

    container.innerHTML = groups.map((group) => `
      <article class="group-card">
        <span class="group-course">${escapeHtml(group.course_code)} · ${escapeHtml(group.course_name)}</span>
        <h3>${escapeHtml(group.name)}</h3>
        <p>${escapeHtml(group.description)}</p>
        <div class="group-meta">
          <span>${group.is_owner ? 'Owner' : 'Member'}</span>
          <span>${group.max_capacity} maximum members</span>
        </div>
        <a class="btn-secondary" href="/group-details.html?id=${encodeURIComponent(group.id)}">View details</a>
      </article>
    `).join('');
  } catch (error) {
    container.innerHTML = `
      <div class="empty-state">
        <h3>Could not load your groups</h3>
        <p>${escapeHtml(error.message)}</p>
      </div>
    `;
  }

  document.getElementById('logoutBtn').addEventListener('click', async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    window.location.href = '/login.html';
  });
});

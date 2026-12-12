document.addEventListener('DOMContentLoaded', () => {
  const createForm = document.getElementById('createGroupForm');
  const createAlert = document.getElementById('createAlert');
  const createButton = document.getElementById('createGroupBtn');
  const searchForm = document.getElementById('searchForm');
  const groupsContainer = document.getElementById('groupsContainer');

  function escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function showError(message) {
    createAlert.textContent = message;
    createAlert.style.display = 'block';
  }

  function clearError() {
    createAlert.textContent = '';
    createAlert.style.display = 'none';
  }

  async function requestJson(url, options = {}) {
    const response = await fetch(url, options);
    if (response.status === 401) {
      window.location.href = '/login.html';
      return null;
    }

    let data;
    try {
      data = await response.json();
    } catch {
      throw new Error('The server returned an unexpected response.');
    }

    if (!response.ok) {
      throw new Error(data.error || 'The request failed.');
    }
    return data;
  }

  function renderGroups(groups) {
    if (groups.length === 0) {
      groupsContainer.innerHTML = `
        <div class="empty-state">
          <h3>No open groups found</h3>
          <p>Try another course or group name, or create a new group.</p>
        </div>
      `;
      return;
    }

    groupsContainer.innerHTML = groups.map((group) => `
      <article class="group-card">
        <div>
          <span class="group-course">${escapeHtml(group.course_code)} · ${escapeHtml(group.course_name)}</span>
          <h3>${escapeHtml(group.name)}</h3>
          <p>${escapeHtml(group.description)}</p>
        </div>
        <div class="group-meta">
          <span>${group.member_count}/${group.max_capacity} members</span>
          <span>${group.available_capacity} places available</span>
        </div>
        <div class="card-actions">
          <a class="btn-secondary" href="/group-details.html?id=${encodeURIComponent(group.id)}">View details</a>
          <button class="btn-primary join-btn" data-group-id="${escapeHtml(group.id)}">Join group</button>
        </div>
      </article>
    `).join('');

    groupsContainer.querySelectorAll('.join-btn').forEach((button) => {
      button.addEventListener('click', async () => {
        button.disabled = true;
        try {
          await requestJson(`/api/groups/${encodeURIComponent(button.dataset.groupId)}/join`, {
            method: 'POST'
          });
          await loadGroups();
        } catch (error) {
          window.alert(error.message);
          button.disabled = false;
        }
      });
    });
  }

  async function loadGroups() {
    const params = new URLSearchParams(new FormData(searchForm));
    groupsContainer.innerHTML = '<div class="loading">Loading open groups...</div>';

    try {
      const groups = await requestJson(`/api/groups/open?${params.toString()}`);
      renderGroups(groups);
    } catch (error) {
      groupsContainer.innerHTML = `
        <div class="empty-state">
          <h3>Could not load groups</h3>
          <p>${escapeHtml(error.message)}</p>
        </div>
      `;
    }
  }

  createForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    clearError();
    createButton.disabled = true;
    createButton.textContent = 'Creating...';

    const formData = new FormData(createForm);
    const payload = {
      name: formData.get('name'),
      description: formData.get('description'),
      course_id: formData.get('course_id'),
      max_capacity: Number(formData.get('max_capacity'))
    };

    try {
      const group = await requestJson('/api/groups', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      window.location.href = `/group-details.html?id=${encodeURIComponent(group.id)}`;
    } catch (error) {
      showError(error.message);
      createButton.disabled = false;
      createButton.textContent = 'Create group';
    }
  });

  searchForm.addEventListener('submit', (event) => {
    event.preventDefault();
    loadGroups();
  });

  document.getElementById('logoutBtn').addEventListener('click', async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    window.location.href = '/login.html';
  });

  loadGroups();
});

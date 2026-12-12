document.addEventListener('DOMContentLoaded', () => {
  const form = document.getElementById('assistantForm');
  const questionInput = document.getElementById('questionInput');
  const askButton = document.getElementById('askButton');
  const status = document.getElementById('assistantStatus');
  const errorBox = document.getElementById('assistantError');
  const answerBox = document.getElementById('assistantAnswer');

  function escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function renderItems(items) {
    if (items.length === 0) {
      return '<p>No matching groups or upcoming meetings were found in your available data.</p>';
    }

    return `<div class="groups-grid">${items.map((item) => {
      if (item.type === 'meeting') {
        const date = new Date(item.meeting_at);
        const when = Number.isNaN(date.getTime())
          ? 'Date unavailable'
          : `${date.toLocaleDateString()} at ${date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
        return `
          <article class="group-card">
            <span class="group-course">Upcoming meeting</span>
            <h3>${escapeHtml(item.group_name)}</h3>
            <p>${escapeHtml(when)}</p>
            <p>${escapeHtml(item.location)}</p>
          </article>
        `;
      }

      const capacity = item.member_count === null || item.max_capacity === null
        ? ''
        : `<p>${item.member_count}/${item.max_capacity} members${item.available_capacity === null ? '' : ` · ${item.available_capacity} places available`}</p>`;
      return `
        <article class="group-card">
          <span class="group-course">${escapeHtml(item.course_code)} · ${escapeHtml(item.course_name)}</span>
          <h3>${escapeHtml(item.name)}</h3>
          <p>${escapeHtml(item.description)}</p>
          ${capacity}
        </article>
      `;
    }).join('')}</div>`;
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    errorBox.textContent = '';
    errorBox.style.display = 'none';
    answerBox.classList.add('hidden');
    status.textContent = 'Checking your groups and meetings...';
    askButton.disabled = true;
    askButton.textContent = 'Thinking...';

    try {
      const response = await fetch('/api/assistant/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: questionInput.value.trim() })
      });

      let data;
      try {
        data = await response.json();
      } catch {
        throw new Error('The server returned an unexpected response.');
      }

      if (response.status === 401) {
        window.location.href = '/login.html';
        return;
      }
      if (!response.ok) {
        throw new Error(data.error || 'The Study Assistant could not answer right now.');
      }

      answerBox.innerHTML = `
        <h2>Answer</h2>
        <p class="assistant-summary">${escapeHtml(data.answer)}</p>
        ${renderItems(data.items || [])}
      `;
      answerBox.classList.remove('hidden');
      status.textContent = 'Answer ready. Listed details are confirmed by the application data.';
    } catch (error) {
      errorBox.textContent = error.message || 'The Study Assistant is unavailable. Use the Groups and Upcoming Meetings pages.';
      errorBox.style.display = 'block';
      status.textContent = '';
    } finally {
      askButton.disabled = false;
      askButton.textContent = 'Ask the assistant';
    }
  });

  document.getElementById('logoutBtn').addEventListener('click', async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    window.location.href = '/login.html';
  });
});

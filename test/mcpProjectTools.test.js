const test = require('node:test');
const assert = require('node:assert/strict');
const { projectTools, createProjectToolHandlers } = require('../mcp-server/projectTools');

function createHarness({ session = { user_id: 'signed-in-user' } } = {}) {
  const calls = [];
  const authService = {
    authorize: async (token) => {
      calls.push(['authorize', token]);
      return session;
    }
  };
  const groupService = {
    searchOpenGroups: async (...args) => {
      calls.push(['searchOpenGroups', ...args]);
      return [{ id: 'group-1' }];
    },
    getMyGroups: async (...args) => {
      calls.push(['getMyGroups', ...args]);
      return [{ id: 'group-2' }];
    }
  };
  const meetingService = {
    getUpcomingMeetings: async (...args) => {
      calls.push(['getUpcomingMeetings', ...args]);
      return [{ id: 'meeting-1' }];
    }
  };

  return {
    calls,
    handlers: createProjectToolHandlers({
      authService,
      groupService,
      meetingService,
      token: 'test-session-token'
    })
  };
}

test('project MCP tools match the three tools specified for StudyGroups', () => {
  assert.deepStrictEqual(
    projectTools.map((tool) => tool.name),
    ['search_open_groups', 'list_my_groups', 'list_upcoming_meetings']
  );
  assert.ok(projectTools.every((tool) => tool.description.length >= 20));
});

test('search_open_groups authorizes the caller and delegates filters to groupService', async () => {
  const { calls, handlers } = createHarness();
  const result = await handlers.search_open_groups({ course: 'Algorithms' });

  assert.deepStrictEqual(result, [{ id: 'group-1' }]);
  assert.deepStrictEqual(calls, [
    ['authorize', 'test-session-token'],
    ['searchOpenGroups', { course: 'Algorithms', name: '' }]
  ]);
});

test('search_open_groups requires at least one non-empty search field', async () => {
  const { calls, handlers } = createHarness();
  await assert.rejects(handlers.search_open_groups({ course: ' ', name: '' }), /at least one/i);
  assert.deepStrictEqual(calls, []);
});

test('search_open_groups rejects non-string search fields before authorization', async () => {
  const { calls, handlers } = createHarness();
  await assert.rejects(
    handlers.search_open_groups({ course: 42, name: '' }),
    /course and name must be strings/i
  );
  assert.deepStrictEqual(calls, []);
});

test('list_my_groups authorizes the caller and delegates to groupService', async () => {
  const { calls, handlers } = createHarness();
  const result = await handlers.list_my_groups();

  assert.deepStrictEqual(result, [{ id: 'group-2' }]);
  assert.deepStrictEqual(calls, [
    ['authorize', 'test-session-token'],
    ['getMyGroups', 'signed-in-user']
  ]);
});

test('list_upcoming_meetings authorizes the caller and delegates to meetingService', async () => {
  const { calls, handlers } = createHarness();
  const result = await handlers.list_upcoming_meetings();

  assert.deepStrictEqual(result, [{ id: 'meeting-1' }]);
  assert.deepStrictEqual(calls, [
    ['authorize', 'test-session-token'],
    ['getUpcomingMeetings', 'signed-in-user']
  ]);
});

test('project tools reject a missing or expired MCP session', async () => {
  const { handlers } = createHarness({ session: null });
  await assert.rejects(handlers.list_my_groups(), /authentication required/i);
});

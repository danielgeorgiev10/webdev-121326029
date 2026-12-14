const projectTools = [
  {
    name: 'search_open_groups',
    description:
      'Search open study groups by course name or code and/or group name. Use this when a signed-in student asks to find available groups; at least one search value is required.',
    inputSchema: {
      type: 'object',
      properties: {
        course: {
          type: 'string',
          description: 'Optional course name or course code to match'
        },
        name: {
          type: 'string',
          description: 'Optional group name to match'
        }
      }
    }
  },
  {
    name: 'list_my_groups',
    description:
      'List the study groups where the authenticated student is an active member. Use this when they ask about their own groups or memberships.',
    inputSchema: {
      type: 'object',
      properties: {}
    }
  },
  {
    name: 'list_upcoming_meetings',
    description:
      'List upcoming meetings from groups the authenticated student belongs to, including the group name, date, time, and physical location.',
    inputSchema: {
      type: 'object',
      properties: {}
    }
  }
];

function createProjectToolHandlers({ authService, groupService, meetingService, token }) {
  async function getUser() {
    const user = await authService.authorize(token);
    if (!user) {
      throw new Error('Authentication required: configure MCP_TOKEN with a valid signed-in session.');
    }
    return user;
  }

  return {
    search_open_groups: async ({ course, name } = {}) => {
      if (
        (course !== undefined && typeof course !== 'string')
        || (name !== undefined && typeof name !== 'string')
      ) {
        throw new Error('Course and name must be strings.');
      }

      if ((!course || course.trim() === '') && (!name || name.trim() === '')) {
        throw new Error('Provide at least one of course or name.');
      }

      await getUser();
      return groupService.searchOpenGroups({ course: course || '', name: name || '' });
    },
    list_my_groups: async () => {
      const user = await getUser();
      return groupService.getMyGroups(user.user_id);
    },
    list_upcoming_meetings: async () => {
      const user = await getUser();
      return meetingService.getUpcomingMeetings(user.user_id);
    }
  };
}

module.exports = {
  projectTools,
  createProjectToolHandlers
};

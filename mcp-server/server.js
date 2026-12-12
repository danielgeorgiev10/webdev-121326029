const readline = require('node:readline');
const fs = require('node:fs');
const path = require('node:path');
const authService = require('../src/services/authService');
const groupService = require('../src/services/groupService');
const meetingService = require('../src/services/meetingService');
const { projectTools, createProjectToolHandlers } = require('./projectTools');

const rl = readline.createInterface({
  input: process.stdin,
  terminal: false
});

const lectureTools = [
  {
    name: 'find_lecture',
    description:
      'Use this tool whenever the user asks about a specific lecture, including its title, topics, content, or what is covered. The user must provide a lecture number from 1 to 12. Returns the lecture title and topics.',
    inputSchema: {
      type: 'object',
      properties: {
        number: {
          type: 'integer',
          description: 'Lecture number, 1 to 12'
        }
      },
      required: ['number']
    }
  },
  {
    name: 'list_lectures',
    description:
      'List the number and title of every course lecture. Use it when asked what the course covers.',
    inputSchema: {
      type: 'object',
      properties: {}
    }
  }
];

const tools = [...lectureTools, ...projectTools];
const projectToolHandlers = createProjectToolHandlers({
  authService,
  groupService,
  meetingService,
  token: process.env.MCP_TOKEN
});

function send(response) {
  process.stdout.write(`${JSON.stringify(response)}\n`);
}

function jsonRpcError(id, code, message) {
  return {
    jsonrpc: '2.0',
    id,
    error: { code, message }
  };
}

function readLectures() {
  const lecturesPath = path.join(__dirname, 'lectures.json');
  return JSON.parse(fs.readFileSync(lecturesPath, 'utf8'));
}

function lectureResult(toolName, args) {
  const lectures = readLectures();

  if (toolName === 'find_lecture') {
    const lecture = lectures.find((item) => item.number === args.number);
    if (!lecture) {
      return {
        text: `Lecture ${args.number} was not found. Please try another lecture number.`,
        isError: true
      };
    }

    const topics = Array.isArray(lecture.topics)
      ? lecture.topics.join(', ')
      : lecture.topics;
    return {
      text: `Lecture ${lecture.number}: ${lecture.title}. Topics: ${topics}`,
      isError: false
    };
  }

  return {
    text: lectures
      .map((lecture) => `Lecture ${lecture.number}: ${lecture.title}`)
      .join('\n'),
    isError: false
  };
}

async function handleToolCall(message) {
  const { name, arguments: args = {} } = message.params || {};
  if (!tools.some((tool) => tool.name === name)) {
    send(jsonRpcError(message.id, -32602, `Unknown tool: ${name}`));
    return;
  }

  try {
    let result;
    let isError = false;

    if (name === 'find_lecture' || name === 'list_lectures') {
      ({ text: result, isError } = lectureResult(name, args));
    } else {
      const data = await projectToolHandlers[name](args);
      result = JSON.stringify(data, null, 2);
    }

    send({
      jsonrpc: '2.0',
      id: message.id,
      result: {
        content: [{ type: 'text', text: result }],
        isError
      }
    });
  } catch (error) {
    send({
      jsonrpc: '2.0',
      id: message.id,
      result: {
        content: [{ type: 'text', text: error.message || 'Tool request failed.' }],
        isError: true
      }
    });
  }
}

async function handleMessage(message) {
  if (message.method === 'initialize') {
    send({
      jsonrpc: '2.0',
      id: message.id,
      result: {
        protocolVersion: message.params.protocolVersion,
        capabilities: { tools: {} },
        serverInfo: { name: 'studygroups', version: '1.0.0' }
      }
    });
  } else if (message.method === 'tools/list') {
    send({
      jsonrpc: '2.0',
      id: message.id,
      result: { tools }
    });
  } else if (message.method === 'tools/call') {
    await handleToolCall(message);
  } else if (message.id !== undefined) {
    send(jsonRpcError(message.id, -32601, `Unknown method: ${message.method}`));
  }
}

let requestQueue = Promise.resolve();
rl.on('line', (line) => {
  requestQueue = requestQueue.then(async () => {
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      send(jsonRpcError(null, -32700, 'Invalid JSON'));
      return;
    }

    await handleMessage(message);
  }).catch((error) => {
    console.error(`MCP request failed: ${error.message}`);
  });
});

import { cli, ServerOptions } from '@livekit/agents';
import { extname } from 'node:path';
import { fileURLToPath } from 'node:url';

// Job processes import agent.ts directly; this file only starts the worker.
const self = fileURLToPath(import.meta.url);
const agentFile = fileURLToPath(new URL(`./agent${extname(self)}`, import.meta.url));

cli.runApp(
  new ServerOptions({
    agent: agentFile,
    // Explicit dispatch: the API's room token asks for this agent by name.
    agentName: process.env.LIVEKIT_AGENT_NAME ?? 'voxa-coach',
  }),
);

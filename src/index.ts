#!/usr/bin/env node
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createContext } from './context.js';
import { createServer } from './server.js';

const server = createServer(createContext());
await server.connect(new StdioServerTransport());

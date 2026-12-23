import type { IncomingMessage, ServerResponse } from 'node:http';
import { handleProxyRequest } from '../lib/proxyCore.js';

export const config = {
  maxDuration: 10,
};

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  await handleProxyRequest(req, res);
}

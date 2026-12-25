import { handleAutomationRetry, methodNotAllowed } from './_lib/handlers.js';

export function POST(request: Request): Promise<Response> {
  return handleAutomationRetry(request);
}

export function GET(): Response {
  return methodNotAllowed('POST');
}

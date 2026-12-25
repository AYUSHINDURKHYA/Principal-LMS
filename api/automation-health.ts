import { handleAutomationHealth, methodNotAllowed } from './_lib/handlers.js';

export function GET(request: Request): Promise<Response> {
  return handleAutomationHealth(request);
}

export function POST(): Response {
  return methodNotAllowed('GET');
}

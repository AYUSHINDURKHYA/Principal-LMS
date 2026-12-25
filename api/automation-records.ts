import { handleAutomationRecords, methodNotAllowed } from './_lib/handlers.js';

export function GET(request: Request): Promise<Response> {
  return handleAutomationRecords(request);
}

export function POST(): Response {
  return methodNotAllowed('GET');
}

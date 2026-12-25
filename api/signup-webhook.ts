import { handleSignupWebhook, methodNotAllowed } from './_lib/handlers.js';

export function POST(request: Request): Promise<Response> {
  return handleSignupWebhook(request);
}

export function GET(): Response {
  return methodNotAllowed('POST');
}

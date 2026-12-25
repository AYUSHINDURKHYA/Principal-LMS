import { handleSignupProfileStatus, methodNotAllowed } from './_lib/handlers.js';

export function GET(request: Request): Promise<Response> {
  return handleSignupProfileStatus(request);
}

export function POST(): Response {
  return methodNotAllowed('GET');
}

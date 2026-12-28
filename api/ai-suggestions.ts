import { handleAiSuggestions, methodNotAllowed } from './_lib/handlers.js';

export function POST(request: Request): Promise<Response> {
  return handleAiSuggestions(request);
}

export function GET(): Response {
  return methodNotAllowed('POST');
}

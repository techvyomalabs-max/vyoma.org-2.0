import { handleChatbotRequest } from '../../../lib/chatbotProxy.js';

const STAGING_ORIGIN = 'https://new.vyoma.org';
const PREVIEW_CHAT = 'https://cross-platform-chatbot.ai.vyoma.org/staging-chat/v1/chat';

// Keep the shared proxy's validation, timeouts and response filtering. Rebuild
// the outbound headers so even a configured production token stays off preview.
function sendToPreview(_url, { body, signal }) {
  return fetch(PREVIEW_CHAT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: STAGING_ORIGIN },
    body,
    signal,
    redirect: 'error',
    cache: 'no-store',
  });
}

export async function POST(request) {
  if (request.headers.get('host') === 'new.vyoma.org' && request.headers.get('origin') === STAGING_ORIGIN) {
    return handleChatbotRequest(request, { fetchImpl: sendToPreview });
  }
  return handleChatbotRequest(request);
}

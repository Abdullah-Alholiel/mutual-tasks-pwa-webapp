// ============================================================================
// Shared helper: magic-link delivery via send-email (D-102 refactor)
// ============================================================================
// Deno-free by design so it runs directly under vitest (same pattern as
// email-delivery.ts). Both request-login paths (email and D-102 handle)
// and request-signup deliver the link through send-email; a failed send
// must FAIL the request — never answer success without an email (lane L1).
//
// The caller passes the SERVICE client; send-email is invoked in the
// service context (its only authorized caller once D-105 lands).
// ============================================================================

import { mapEmailDelivery } from './email-delivery.ts';

export interface MagicLinkDeliveryRequest {
  type: 'signin' | 'signup';
  to: string;
  magicLink: string;
  userName: string | null;
}

/**
 * Invoke send-email and map the result. Throws only on unexpected
 * programming errors — delivery failures come back as { ok: false }.
 */
export async function deliverMagicLink(
  supabaseClient: { functions: { invoke: (name: string, opts: { body: unknown }) => Promise<{ data: unknown; error: unknown }> } },
  req: MagicLinkDeliveryRequest,
) {
  let delivery;
  try {
    const { data: emailData, error: emailError } = await supabaseClient.functions.invoke('send-email', {
      body: {
        type: req.type,
        to: req.to,
        magicLink: req.magicLink,
        userName: req.userName ?? undefined,
      },
    });
    delivery = mapEmailDelivery(emailData, emailError);
  } catch (emailErr: unknown) {
    console.error('Exception while sending email:', {
      error: emailErr,
      message: emailErr instanceof Error ? emailErr.message : String(emailErr),
      stack: emailErr instanceof Error ? emailErr.stack : undefined,
    });
    delivery = mapEmailDelivery(undefined, emailErr);
  }
  return delivery;
}

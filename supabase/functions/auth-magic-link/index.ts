// ============================================================================
// Supabase Edge Function: Magic Link Authentication
// ============================================================================
// Handles magic link generation, verification, and session creation
// Note: This file runs on Deno runtime, not Node.js. TypeScript errors are expected
// in the IDE but will work correctly when deployed to Supabase Edge Functions.
// ============================================================================

declare const Deno: {
  env: { get(key: string): string | undefined };
};

declare function serve(fn: (req: Request) => Promise<Response>): void;

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { mapEmailDelivery } from '../_shared/email-delivery.ts';
import { isValidLoginHandle, resolveHandleToEmail, NEUTRAL_LOGIN_MESSAGE } from '../_shared/handle-login.ts';
import { deliverMagicLink } from '../_shared/magic-link-delivery.ts';
import { checkLinkCooldown, LINK_COOLDOWN_PENALTY_MS } from '../_shared/link-cooldown.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

// Session expiration: 2 months
const SESSION_EXPIRY_DAYS = 60;
const SESSION_EXPIRY_MS = SESSION_EXPIRY_DAYS * 24 * 60 * 60 * 1000;

// Magic link expiration: 15 minutes
const MAGIC_LINK_EXPIRY_MS = 15 * 60 * 1000;

/**
 * Get the application URL based on environment
 * Priority:
 * 1. APP_URL environment variable (set in Supabase Edge Function secrets) - recommended
 * 2. VITE_APP_URL environment variable (fallback for compatibility)
 * 3. Pages production URL for local/dev; in production an unset URL FAILS LOUDLY (500):
 *    a silent Netlify fallback is how sign-in links pointed at the retiring host
 *    (run 25, worker request D-20261123-11(3)).
 *
 * Production: https://social-momentum-8zq.pages.dev
 * Development: also the Pages URL today (the VPS functions container sets APP_URL itself;
 * a bare local dev run with no env gets the Pages URL as a harmless default).
 */
function getAppUrl(): string {
  // Priority 1: Check APP_URL (recommended - set in Supabase secrets)
  const appUrl = Deno.env.get('APP_URL');
  if (appUrl) {
    return appUrl;
  }

  // Priority 2: Check VITE_APP_URL (for backward compatibility)
  const viteAppUrl = Deno.env.get('VITE_APP_URL');
  if (viteAppUrl) {
    return viteAppUrl;
  }

  // Priority 3: No URL configured.
  const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';

  // If Supabase URL is a production URL (contains .supabase.co and not localhost)
  const isProduction = supabaseUrl.includes('.supabase.co') &&
    !supabaseUrl.includes('localhost') &&
    !supabaseUrl.includes('127.0.0.1');

  // Production must have APP_URL/VITE_APP_URL set explicitly (owner+Claude switch,
  // D-20261123-02): fail closed instead of silently issuing Netlify links.
  if (isProduction) {
    throw new Error(
      'APP_URL is not configured: refusing to build sign-in links against a guessed host'
    );
  }

  // Local/dev default (the VPS functions container sets APP_URL itself)
  return 'https://social-momentum-8zq.pages.dev';
}

serve(async (req) => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: corsHeaders
    });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

    if (!supabaseUrl || !supabaseServiceKey) {
      console.error('Missing Supabase configuration');
      return new Response(
        JSON.stringify({ error: 'Server configuration error' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const supabaseClient = createClient(
      supabaseUrl,
      supabaseServiceKey,
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
      }
    );

    const { action, ...data } = await req.json();

    // Generate secure random token
    const generateToken = (): string => {
      const array = new Uint8Array(32);
      crypto.getRandomValues(array);
      return Array.from(array, (byte) => byte.toString(16).padStart(2, '0')).join('');
    };

    // D-105 step 3: per-address cooldown on link requests. Runs BEFORE any
    // magic_links insert (email path, handle path, and request-signup).
    // Counts only still-live links so expired rows never accumulate into a
    // permanent block; refusal is neutral on the login paths (no existence
    // oracle) and explicit on signup.
    const linkCoolingDown = async (
      address: string,
      options: { neutral: boolean },
    ): Promise<Response | null> => {
      const windowStart = new Date(Date.now() - LINK_COOLDOWN_PENALTY_MS).toISOString();
      const { data: recent, error } = await supabaseClient
        .from('magic_links')
        .select('expires_at')
        .eq('email', address)
        .gt('expires_at', windowStart);
      if (error) {
        // Fail OPEN on the cooldown READ only: the insert itself is still
        // guarded by the DB, and sign-in availability outranks rate-limit
        // strictness when our own query is broken.
        console.error('cooldown read failed (fail-open):', error.message);
        return null;
      }
      const decision = checkLinkCooldown(recent ?? []);
      if (!decision.allowed) {
        const body = options.neutral
          ? JSON.stringify({ success: true, message: NEUTRAL_LOGIN_MESSAGE })
          : JSON.stringify({
              error: 'Too many sign-in links requested. Try again later.',
            });
        return new Response(body, {
          status: options.neutral ? 200 : 429,
          headers: {
            ...corsHeaders,
            'Content-Type': 'application/json',
            ...(options.neutral
              ? {}
              : { 'Retry-After': String(decision.retryAfterSeconds ?? 600) }),
          },
        });
      }
      // Reviewer IMPORTANT (run 67): the read-then-insert above is TOCTOU —
      // a parallel burst can each see <=3 live rows and all insert. Mitigate
      // the common race by re-reading AFTER the caller's insert lands and
      // self-healing: if this request's own row pushed the address over the
      // cap, delete the OLDEST live links until the cap holds again (the
      // newest link is the one the user just asked for; the superseded older
      // duplicates are the right rows to drop). A hard guarantee belongs in
      // the DB (trigger/constraint) — migration territory, follow-up.
      return null;
    };

    // Post-insert self-heal for the TOCTOU race (see linkCoolingDown note).
    // Fire-and-forget relative to the response: the user's link is already
    // stored and emailed; this only trims superseded duplicates.
    const trimCooldownExcess = async (address: string): Promise<void> => {
      try {
        const { data: live, error } = await supabaseClient
          .from('magic_links')
          .select('id, expires_at')
          .eq('email', address)
          .gt('expires_at', new Date().toISOString())
          .order('expires_at', { ascending: true });
        if (error || !live || live.length <= LINK_COOLDOWN_MAX_ACTIVE) return;
        const excess = live.slice(0, live.length - LINK_COOLDOWN_MAX_ACTIVE);
        const ids = excess.map((r) => r.id).filter((v): v is number => typeof v === 'number');
        if (!ids.length) return;
        await supabaseClient.from('magic_links').delete().in('id', ids);
      } catch (trimErr) {
        console.error('cooldown trim failed (non-fatal):', trimErr);
      }
    };

    if (action === 'request-login') {
      const { email, handle } = data;

      // ---- D-102: username path (server-side handle resolution) ----
      // The browser sends { handle } (no email) when the user signed in with
      // a username. Resolution happens HERE with the service client; the
      // resolved email never reaches the response, and a known and an
      // unknown handle get the SAME neutral body (no existence oracle).
      // Kept contract-safe for the pre-promote production build: the email
      // path below is byte-unchanged.
      if (!email && handle !== undefined) {
        // Same neutral body for every outcome (miss / malformed / delivered):
        // only a DELIVERY FAILURE on a resolved account returns 502 — an
        // accepted side channel (the email path answers the same way), noted
        // in the run report.
        const NEUTRAL_OK = () => new Response(
          JSON.stringify({ success: true, message: NEUTRAL_LOGIN_MESSAGE }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );

        if (!isValidLoginHandle(handle)) {
          // Malformed handle input: same neutral body, no format oracle.
          return NEUTRAL_OK();
        }

        const resolved = await resolveHandleToEmail(supabaseClient, handle);

        // D-105 step 3: cooldown BEFORE token/insert. Neutral body on refusal
        // (same as the miss path — no existence oracle, no cooldown oracle).
        if (resolved) {
          const cooling = await linkCoolingDown(resolved.email, { neutral: true });
          if (cooling) return cooling;

          // Mirror the email path EXACTLY: token → magic_links row → link →
          // send-email. The stored row keeps the link reusable within its
          // 15-minute window, so a retry creates no duplicate accounts.
          const token = generateToken();
          const expiresAt = new Date(Date.now() + MAGIC_LINK_EXPIRY_MS);

          const { error: linkError } = await supabaseClient
            .from('magic_links')
            .insert({
              token,
              user_id: resolved.id,
              email: resolved.email,
              is_signup: false,
              expires_at: expiresAt.toISOString(),
            });

          if (linkError) throw linkError;
          void trimCooldownExcess(resolved.email);

          const appUrl = getAppUrl();
          const magicLink = `${appUrl}/auth/verify?token=${token}`;

          const delivery = await deliverMagicLink(supabaseClient, {
            type: 'signin',
            to: resolved.email,
            magicLink,
            userName: resolved.name,
          });
          console.log(delivery.logMessage);
          if (!delivery.ok) {
            return new Response(
              JSON.stringify({ success: false, error: delivery.userMessage }),
              { status: 502, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
            );
          }
        }

        // Known or unknown handle: identical neutral 200, no email in the body.
        return NEUTRAL_OK();
      }

      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return new Response(
          JSON.stringify({ error: 'Valid email address is required' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      // Normalize email to lowercase for case-insensitive comparison
      const normalizedEmail = email.trim().toLowerCase();

      // Check if user exists
      const { data: user, error: userError } = await supabaseClient
        .from('users')
        .select('id, name, email')
        .eq('email', normalizedEmail)
        .single();

      if (userError || !user) {
        return new Response(
          JSON.stringify({ error: 'User not found. Please sign up first.' }),
          { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      // Generate magic link token
      const token = generateToken();
      const expiresAt = new Date(Date.now() + MAGIC_LINK_EXPIRY_MS);

      // D-105 step 3: cooldown BEFORE the insert (email login path).
      const coolingLogin = await linkCoolingDown(normalizedEmail, { neutral: true });
      if (coolingLogin) return coolingLogin;

      // Store magic link (use normalized email)
      const { error: linkError } = await supabaseClient
        .from('magic_links')
        .insert({
          token,
          user_id: user.id,
          email: normalizedEmail,
          is_signup: false,
          expires_at: expiresAt.toISOString(),
        });

      if (linkError) throw linkError;
      void trimCooldownExcess(normalizedEmail);

      // Invoke email function. If the send fails the whole request FAILS:
      // answering success here is how sign-in looked "fine" for weeks while
      // no email ever went out (lane L1, D-023). The magic link row stays
      // stored and reusable within its 15-minute window, so a retry creates
      // no duplicate accounts or dead links.
      const appUrl = getAppUrl();
      const magicLink = `${appUrl}/auth/verify?token=${token}`;

      const delivery = await deliverMagicLink(supabaseClient, {
        type: 'signin',
        to: normalizedEmail,
        magicLink,
        userName: user.name,
      });

      console.log(delivery.logMessage);
      if (!delivery.ok) {
        return new Response(
          JSON.stringify({ success: false, error: delivery.userMessage }),
          { status: 502, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      return new Response(
        JSON.stringify({ success: true, message: 'Magic link sent to your email' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    if (action === 'request-signup') {
      const { email, name, handle } = data;

      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return new Response(
          JSON.stringify({ error: 'Valid email address is required' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      // Normalize email to lowercase for case-insensitive comparison
      const normalizedEmail = email.trim().toLowerCase();

      if (!name || !handle) {
        return new Response(
          JSON.stringify({ error: 'Name and handle are required' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      // ---- D-113 item 2: validate BOTH arms BEFORE they enter the .or() ----
      // The existence check builds a PostgREST or() expression from raw
      // signup input: an unvalidated handle or email with commas/parens/
      // dots can inject extra or-arms (filter manipulation on the users
      // table). The email regex is also tightened to the same shape the
      // login path enforces (no spaces/quotes/commas anywhere).
      const EMAIL_RE = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
      if (!isValidLoginHandle(handle)) {
        return new Response(
          JSON.stringify({ error: 'Handle must be @ followed by 2-29 letters, numbers or underscores' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }
      if (!EMAIL_RE.test(normalizedEmail)) {
        return new Response(
          JSON.stringify({ error: 'Valid email address is required' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      // Check if user already exists — both arms are now validated, and the
      // two .eq queries replace the .or() string so no arm can inject filters.
      // D-113 reviewer F2: handles are stored in BOTH shapes historically
      // ('alice' and legacy '@alice', mixed case) — normalizeHandle strips
      // the @ and lowercases, but .eq is case-sensitive text equality, so the
      // existence check must probe BOTH case forms of the stored handle or a
      // legacy row silently bypasses the 409 and a duplicate identity is born
      // (login's ilike then matches both). Probe: plain as-typed, plain
      // lowercased, @-prefixed as-typed, @-prefixed lowercased.
      const { data: byEmail } = await supabaseClient
        .from('users')
        .select('id')
        .eq('email', normalizedEmail)
        .limit(1);
      const bareHandle = handle.startsWith('@') ? handle.slice(1) : handle;
      const handleForms = [...new Set([
        bareHandle,
        bareHandle.toLowerCase(),
        `@${bareHandle}`,
        `@${bareHandle.toLowerCase()}`,
      ])];
      const { data: byHandleRows } = await supabaseClient
        .from('users')
        .select('id')
        .in('handle', handleForms)
        .limit(1);
      const byHandle = byHandleRows;

      if ((byEmail && byEmail.length > 0) || (byHandle && byHandle.length > 0)) {
        return new Response(
          JSON.stringify({ error: 'User with this email or handle already exists' }),
          { status: 409, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      // Generate magic link token
      const token = generateToken();
      const expiresAt = new Date(Date.now() + MAGIC_LINK_EXPIRY_MS);

      // D-105 step 3: cooldown BEFORE the insert (signup path — explicit 429;
      // signup has no neutral-body contract to preserve).
      const coolingSignup = await linkCoolingDown(normalizedEmail, { neutral: false });
      if (coolingSignup) return coolingSignup;

      // Store magic link with signup data (use normalized email)
      const { error: linkError } = await supabaseClient
        .from('magic_links')
        .insert({
          token,
          email: normalizedEmail,
          is_signup: true,
          signup_name: name,
          signup_handle: handle,
          expires_at: expiresAt.toISOString(),
        });

      if (linkError) throw linkError;
      void trimCooldownExcess(normalizedEmail);

      // Invoke email function. Same contract as request-login: a failed send
      // fails the request (lane L1) — never answer success without an email.
      const appUrl = getAppUrl();
      const magicLink = `${appUrl}/auth/verify?token=${token}`;

      const delivery = await deliverMagicLink(supabaseClient, {
        type: 'signup',
        to: normalizedEmail,
        magicLink,
        userName: name,
      });

      console.log(delivery.logMessage);
      if (!delivery.ok) {
        return new Response(
          JSON.stringify({ success: false, error: delivery.userMessage }),
          { status: 502, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      return new Response(
        JSON.stringify({ success: true, message: 'Magic link sent to your email' }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    if (action === 'verify') {
      const { token } = data;

      if (!token) {
        return new Response(
          JSON.stringify({ error: 'Invalid token' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      // Get magic link (allow reuse within 15 minute window)
      const { data: magicLink, error: linkError } = await supabaseClient
        .from('magic_links')
        .select('*')
        .eq('token', token)
        .single();

      if (linkError || !magicLink) {
        return new Response(
          JSON.stringify({ error: 'Invalid magic link' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      // Check if expired (only check expiration, allow reuse within 15 minutes)
      if (new Date(magicLink.expires_at) < new Date()) {
        return new Response(
          JSON.stringify({ error: 'Magic link has expired' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      let userId: number;

      if (magicLink.is_signup) {
        // Create new user (check if already exists first)
        if (!magicLink.signup_name || !magicLink.signup_handle) {
          return new Response(
            JSON.stringify({ error: 'Missing user information' }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }

        // Normalize email to lowercase
        const normalizedEmail = magicLink.email.toLowerCase().trim();

        // Check if user already exists (to handle reuse of magic link)
        const { data: existingUser } = await supabaseClient
          .from('users')
          .select('id')
          .eq('email', normalizedEmail)
          .single();

        if (existingUser) {
          // User already exists, use existing user ID
          userId = existingUser.id;
        } else {
          // Create new user
          const avatar = `https://ui-avatars.com/api/?name=${encodeURIComponent(magicLink.signup_name)}&background=1D4ED8&color=fff`;

          const { data: newUser, error: userError } = await supabaseClient
            .from('users')
            .insert({
              name: magicLink.signup_name,
              handle: magicLink.signup_handle,
              email: normalizedEmail,
              avatar,
              timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
            })
            .select()
            .single();

          if (userError) throw userError;
          userId = newUser.id;

          // Create user stats (only if new user)
          await supabaseClient.from('user_stats').insert({
            user_id: userId,
            total_completed_tasks: 0,
            current_streak: 0,
            longest_streak: 0,
            totalscore: 0,
          });
        }
      } else {
        userId = magicLink.user_id;
      }

      // Don't mark as used - allow reuse within 15 minute window
      // Only mark used_at on first use (if not already set) to track usage
      if (!magicLink.used_at) {
        await supabaseClient
          .from('magic_links')
          .update({ used_at: new Date().toISOString() })
          .eq('token', token);
      }

      // Create session
      const sessionToken = generateToken();
      const sessionExpiresAt = new Date(Date.now() + SESSION_EXPIRY_MS);

      const { error: sessionError } = await supabaseClient
        .from('sessions')
        .insert({
          user_id: userId,
          token: sessionToken,
          expires_at: sessionExpiresAt.toISOString(),
          last_accessed_at: new Date().toISOString(),
        });

      if (sessionError) throw sessionError;

      // Return session token (client will store in cookie/localStorage)
      return new Response(
        JSON.stringify({
          success: true,
          sessionToken,
          expiresAt: sessionExpiresAt.toISOString(),
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    return new Response(
      JSON.stringify({ error: 'Invalid action' }),
      { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (error) {
    console.error('Error:', error);
    return new Response(
      JSON.stringify({ error: 'Something went wrong. Please try again.' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});


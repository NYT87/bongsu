// Passkeys (sign-in to the PWA and the dashboard, a fresh assertion for every approval), with @simplewebauthn/server.
// Each belongs to a user (passkeys.user_id): the one a registration's options are made for.
// The verify functions are injectable so tests can stand in for a real authenticator.
import { CryptoError, decryptSecret, encryptSecret } from "@bongsu/core/crypto";
import type { Env } from "@bongsu/core/env";
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from "@simplewebauthn/server";

export interface Verifiers {
  registration: typeof verifyRegistrationResponse;
  authentication: typeof verifyAuthenticationResponse;
}
export const realVerifiers: Verifiers = {
  registration: verifyRegistrationResponse,
  authentication: verifyAuthenticationResponse,
};

const CHALLENGE_TTL_S = 300;
const fromB64url = (s: string) =>
  Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const toB64url = (b: Uint8Array) =>
  btoa(String.fromCharCode(...b))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

interface PasskeyRow {
  id: string;
  public_key: string;
  counter: number;
  transports: string | null;
  user_id: string;
}

/** What the ceremonies need: the database, and the secret a challenge is sealed with. */
type ChallengeEnv = Pick<Env, "DB" | "MEDIA_SIGNING_KEY">;
/** Its own key, not the media links' (MEDIA_SIGNING_KEY is the secret every instance has). A short one would let
 *  anyone seal a challenge with any bound data (a user id to add a passkey to), so it is refused. */
function sealKey(env: ChallengeEnv): string {
  if ((env.MEDIA_SIGNING_KEY ?? "").length < 16)
    throw new CryptoError("MEDIA_SIGNING_KEY is not set (or shorter than 16 characters): passkeys need it");
  return `challenge:${env.MEDIA_SIGNING_KEY}`;
}

interface Sealed {
  challenge: string;
  purpose: string;
  data: unknown;
  expiresAt: number;
}

/** The challenge id is the challenge itself, sealed (AES-GCM): asking for options writes nothing, so strangers can't
 *  fill the database, and the bound data (a user id) stays unreadable to the client. */
async function sealChallenge(env: ChallengeEnv, challenge: string, purpose: string, data: unknown, nowS: number) {
  const s: Sealed = { challenge, purpose, data: data ?? null, expiresAt: nowS + CHALLENGE_TTL_S };
  return encryptSecret(sealKey(env), JSON.stringify(s));
}

/** Opens a challenge id: null when it isn't ours, is for another purpose or has expired. Reads nothing. */
async function openChallenge(env: ChallengeEnv, id: string, purpose: string, nowS: number): Promise<Sealed | null> {
  let s: Sealed;
  try {
    s = JSON.parse(await decryptSecret(sealKey(env), id)) as Sealed;
  } catch {
    return null;
  }
  return s.purpose === purpose && s.expiresAt >= nowS ? s : null;
}

/** Marks a challenge answered, once a passkey has verified it: false when it already was (a replay, or a race with
 *  another answer). Only a real passkey's answer gets this far, so only it writes. */
async function useChallenge(env: ChallengeEnv, s: Sealed, nowS: number): Promise<boolean> {
  await env.DB.prepare("DELETE FROM challenges WHERE expires_at < ?1").bind(nowS).run();
  const r = await env.DB.prepare(
    "INSERT INTO challenges (id, challenge, purpose, data, expires_at) VALUES (?1, ?1, ?2, NULL, ?3) ON CONFLICT (id) DO NOTHING RETURNING id",
  )
    .bind(s.challenge, s.purpose, s.expiresAt)
    .first();
  return !!r;
}

/** Who a new passkey is for. */
export interface PasskeyUser {
  id: string;
  name?: string | null;
  email?: string | null;
}

export async function registrationOptions(
  env: ChallengeEnv,
  rpID: string,
  nowS: number,
  data: unknown,
  user: PasskeyUser,
) {
  const existing = await env.DB.prepare("SELECT id, transports FROM passkeys WHERE user_id = ?1")
    .bind(user.id)
    .all<{ id: string; transports: string | null }>();
  const options = await generateRegistrationOptions({
    rpName: "Bongsu",
    rpID,
    userName: user.email ?? user.id,
    userDisplayName: user.name ?? user.email ?? user.id,
    attestationType: "none",
    userID: Uint8Array.from(new TextEncoder().encode(`bongsu-${user.id}`)),
    excludeCredentials: existing.results.map((r) => ({
      id: r.id,
      transports: r.transports ? JSON.parse(r.transports) : undefined,
    })),
    // discoverable: signing in without an email (the app, an invite) lists no passkeys and finds it on the device
    authenticatorSelection: { residentKey: "required", userVerification: "required" },
  });
  return { options, challengeId: await sealChallenge(env, options.challenge, "setup", data, nowS) };
}

/** Verifies a new passkey; `claim(data)` runs first with the challenge's bound data (e.g. to use up the setup code)
 *  and can veto. The passkey is the user's the challenge names (its data's userId), else `userId`'s; with neither,
 *  nothing is saved. */
export async function verifyRegistration(
  env: ChallengeEnv,
  v: Verifiers,
  rpID: string,
  origin: string,
  challengeId: string,
  response: unknown,
  name: string,
  nowS: number,
  claim: (data: unknown) => Promise<boolean> = async () => true,
  userId?: string,
): Promise<boolean> {
  const ch = await openChallenge(env, challengeId, "setup", nowS);
  if (!ch) return false;
  const r = await v.registration({
    response: response as never,
    expectedChallenge: ch.challenge,
    expectedOrigin: origin,
    expectedRPID: rpID,
    requireUserVerification: true,
  });
  if (!r.verified || !(await useChallenge(env, ch, nowS)) || !(await claim(ch.data))) return false;
  const c = r.registrationInfo.credential;
  // a setup code made in the dashboard names its user in the challenge's data
  const owner = (ch.data as { userId?: string } | null)?.userId ?? userId;
  if (!owner) return false;
  await env.DB.prepare(
    "INSERT INTO passkeys (id, public_key, counter, transports, name, created_at, user_id) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
  )
    .bind(
      c.id,
      toB64url(c.publicKey),
      c.counter,
      c.transports ? JSON.stringify(c.transports) : null,
      name.slice(0, 60),
      nowS,
      owner,
    )
    .run();
  return true;
}

export async function authenticationOptions(
  env: ChallengeEnv,
  rpID: string,
  purpose: "login" | "approve",
  data: unknown,
  nowS: number,
  userId?: string,
) {
  // a user's own passkeys (the dashboard signs in by email, an action is confirmed by its user); with no user (the
  // app's sign-in, an invite) none are listed: the device offers its own discoverable passkeys, and a stranger learns
  // nothing about who has one here
  const keys = userId
    ? (
        await env.DB.prepare("SELECT id, transports FROM passkeys WHERE user_id = ?1")
          .bind(userId)
          .all<{ id: string; transports: string | null }>()
      ).results
    : [];
  const options = await generateAuthenticationOptions({
    rpID,
    userVerification: "required",
    allowCredentials: keys.map((r) => ({
      id: r.id,
      transports: r.transports ? JSON.parse(r.transports) : undefined,
    })),
  });
  return { options, challengeId: await sealChallenge(env, options.challenge, purpose, data, nowS) };
}

/** Verifies an assertion against a stored passkey; returns the challenge's bound data, or null. `userId`, when given,
 *  is whose passkey it must be: a signed-in user's action (approve, resume, a release move) can only be confirmed with
 *  their own passkey, not another member's registered on the same device. */
export async function verifyAuthentication(
  env: ChallengeEnv,
  v: Verifiers,
  rpID: string,
  origin: string,
  challengeId: string,
  purpose: "login" | "approve",
  response: { id?: string },
  nowS: number,
  userId?: string,
): Promise<{ data: unknown; userId: string } | null> {
  const ch = await openChallenge(env, challengeId, purpose, nowS);
  if (!ch || !response?.id) return null;
  const key = await env.DB.prepare("SELECT id, public_key, counter, transports, user_id FROM passkeys WHERE id = ?1")
    .bind(response.id)
    .first<PasskeyRow>();
  if (!key || (userId !== undefined && key.user_id !== userId)) return null;
  const r = await v.authentication({
    response: response as never,
    expectedChallenge: ch.challenge,
    expectedOrigin: origin,
    expectedRPID: rpID,
    requireUserVerification: true,
    credential: {
      id: key.id,
      publicKey: fromB64url(key.public_key),
      counter: key.counter,
      transports: key.transports ? JSON.parse(key.transports) : undefined,
    },
  });
  if (!r.verified || !(await useChallenge(env, ch, nowS))) return null;
  await env.DB.prepare("UPDATE passkeys SET counter = ?1, last_used_at = ?2 WHERE id = ?3")
    .bind(r.authenticationInfo.newCounter, nowS, key.id)
    .run();
  return { data: ch.data, userId: key.user_id };
}

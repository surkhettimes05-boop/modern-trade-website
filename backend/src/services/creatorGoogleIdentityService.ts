import { getPool } from "../database/connection.js";
import type { VerifiedFirebaseGoogleIdentity } from "./firebaseIdentityService.js";

export class CreatorGoogleAccessError extends Error {
  constructor(message: string, readonly statusCode: 403 | 409) {
    super(message);
  }
}

export async function findOrLinkCreatorGoogleIdentity(
  identity: VerifiedFirebaseGoogleIdentity,
): Promise<string> {
  if (!identity.emailVerified || !identity.email) {
    throw new CreatorGoogleAccessError("A verified Google email is required.", 403);
  }
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
      `firebase-google-creator:${identity.subject}`,
    ]);
    const linked = await client.query(
      `SELECT i.creator_id, c.status FROM creator_external_identities i
         JOIN creators c ON c.id = i.creator_id
        WHERE i.provider = 'FIREBASE_GOOGLE' AND i.provider_subject = $1
        FOR UPDATE OF i`,
      [identity.subject],
    );
    let creatorId: string;
    if (linked.rowCount) {
      if (linked.rows[0].status !== "ACTIVE") {
        throw new CreatorGoogleAccessError("This creator profile is not active.", 403);
      }
      creatorId = String(linked.rows[0].creator_id);
      await client.query(
        "UPDATE creator_external_identities SET last_login_at = NOW() WHERE creator_id = $1",
        [creatorId],
      );
    } else {
      const matches = await client.query(
        `SELECT id FROM creators
          WHERE LOWER(contact_email) = $1 AND status = 'ACTIVE'
          ORDER BY id LIMIT 2 FOR UPDATE`,
        [identity.email],
      );
      if (matches.rowCount !== 1) {
        throw new CreatorGoogleAccessError(
          "No unique active creator profile is registered for this Google email.",
          403,
        );
      }
      creatorId = String(matches.rows[0].id);
      const inserted = await client.query(
        `INSERT INTO creator_external_identities
           (creator_id, provider, provider_subject, verified_email)
         VALUES ($1, 'FIREBASE_GOOGLE', $2, $3)
         ON CONFLICT DO NOTHING RETURNING creator_id`,
        [creatorId, identity.subject, identity.email],
      );
      if (!inserted.rowCount) {
        throw new CreatorGoogleAccessError(
          "This creator profile is already linked to another Google account.",
          409,
        );
      }
    }
    await client.query("COMMIT");
    return creatorId;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

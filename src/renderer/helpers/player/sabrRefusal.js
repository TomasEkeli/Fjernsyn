/**
 * How many times to retry a segment that the server answered with a
 * NextRequestPolicy and no media, while attestation is pending.
 * Retrying sends a byte identical request, so a high number achieves nothing
 * except hammering the server.
 */
const ATTESTATION_RETRY_LIMIT = 3

/**
 * Whether a SABR answer is the server refusing to serve this session, and in
 * which words. The words go into the recovery log, so each refusal says what
 * it actually was rather than that one happened.
 *
 * The refusals, from the server's most explicit to its least:
 *
 * - A rejected token (stream protection status 3). The server has judged this
 *   token, and sending it again cannot change the verdict.
 * - An HTTP 403 with an empty body, no UMP parts at all. This is how a session
 *   YouTube decided at issuance not to serve answers its first request
 *   (thoughts/2026-12-05-serving-lottery.md), and how a session whose URL is
 *   bound to a previous network address answers after the address changed.
 * - A pending attestation (status 2) that has spent its retry budget. Pending
 *   arrives with a retry directive, so it is not a refusal until those
 *   retries are spent.
 *
 * All three are cured by the same renewal: fresh credentials are a new
 * session, a new streaming URL and a new draw from the serving lottery. An
 * answer that delivered media is never a refusal, whatever else it says.
 *
 * @param {object} outcome
 * @param {boolean} outcome.receivedMediaPart whether any UMP media part arrived
 * @param {number} outcome.chunkCount how many media chunks were kept
 * @param {boolean} outcome.invalidPoToken whether a stream protection part said status 3
 * @param {number} outcome.protectionStatus the latest stream protection status
 * @param {number} outcome.retriesDueToPolicy how many NextRequestPolicy retries this request has spent
 * @param {number | undefined} outcome.httpStatus the HTTP status, if a response arrived at all
 * @returns {string | null} the refusal in words, or null when the answer is not one
 */
export function refusalOf({ receivedMediaPart, chunkCount, invalidPoToken, protectionStatus, retriesDueToPolicy, httpStatus }) {
  if (receivedMediaPart) { return null }

  if (invalidPoToken) { return 'PO token not trusted' }

  if (httpStatus === 403 && chunkCount === 0) { return 'refused outright (HTTP 403, empty body)' }

  if (protectionStatus >= 2 && retriesDueToPolicy >= ATTESTATION_RETRY_LIMIT) {
    return 'attestation pending and its retries spent'
  }

  return null
}

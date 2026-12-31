// The Integration page's envelope send: create a draft, then send it through the draft route. The service refuses
// an envelope that is created and sent in one call (409 immediate_send_not_permitted) and refuses a send while any
// signer's authority is not validated (409). Those answers are explained here as what they mean for the reader.

export type SendFailure = { status?: number; message: string; body?: unknown };

const bodyError = (body: unknown): string => {
  const e = (body as { error?: unknown } | null | undefined)?.error;
  return typeof e === "string" ? e : "";
};

/** True when the service refused because a signer's signing authority is not validated (or was rejected). */
export function isSignerAuthorityRefusal(f: SendFailure): boolean {
  return f.status === 409 && /signer|authority/i.test(`${bodyError(f.body)} ${f.message}`);
}

/**
 * What to tell the reader when the draft exists but its send was refused. The draft stays PENDING and unsent, so
 * the message says where it is and what is still needed, and carries the service's own words after it.
 */
export function explainDraftSendRefusal(envelopeId: string, f: SendFailure): string {
  const said = (f.message || bodyError(f.body)).trim();
  if (isSignerAuthorityRefusal(f)) {
    return `Draft envelope ${envelopeId} was created but NOT sent: signing authority is not validated for every signer, including the primary signer. Add each signer to the envelope, have someone other than the person who added them validate their authority, then send it from the envelope's page. Service message: ${said}`;
  }
  if (f.status === 409) {
    return `Draft envelope ${envelopeId} was created but NOT sent: the service refused the send. ${said}`;
  }
  return `Draft envelope ${envelopeId} was created but NOT sent. ${said}`.trim();
}

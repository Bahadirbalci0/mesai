// Text helpers for the Ajanlar panel.

/** Plain text of a definition's description: example blocks and markup out, one paragraph. */
export function cleanDescription(d: string): string {
  return d
    .replace(/<example>[\s\S]*?<\/example>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\\n/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

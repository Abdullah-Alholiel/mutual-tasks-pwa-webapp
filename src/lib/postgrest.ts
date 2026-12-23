/**
 * PostgREST filter-parameter sanitizer (D-139, run 83).
 *
 * User-supplied query text reaches PostgREST `or=` filter strings by template
 * interpolation (`.or(\`handle.ilike.%${q}%,...\`)`). PostgREST's or-string
 * grammar uses `, ( ) " % _ .` as delimiters, so an unsanitized payload like
 * `x%,email.ilike.a%` silently ADDS a condition to the filter — a caller could
 * probe the email column of OTHER users through the shared search endpoint
 * even after D-138 removed email from the SELECT list (KC-25/F4).
 *
 * Strip every or-string metacharacter before interpolation. What remains is a
 * plain literal that can only ever participate in the intended ilike pattern.
 * The callers must ALWAYS wrap the result in %...% themselves — never trust
 * user text to supply delimiters.
 */
const OR_META = /[,()"\\%_.]/g;

/** True if any PostgREST or-string metacharacter is present. */
export function hasOrMeta(text: string): boolean {
  return /[,()"\\%_.]/.test(text);
}

/**
 * Strip `, ( ) " \ % _ .` (and control chars) from user-supplied search text.
 * Returns a literal safe to interpolate into a PostgREST or-string pattern.
 */
export function sanitizeOrLiteral(text: string): string {
  return text
    .replace(/[\x00-\x1f\x7f]/g, '')
    .replace(OR_META, '');
}

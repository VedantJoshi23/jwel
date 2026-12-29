/**
 * Serialises structured data for a `<script type="application/ld+json">`.
 *
 * `JSON.stringify` does not escape `<`, and a browser ends a script element at
 * the first closing tag it finds, whatever the JSON around it says. Writing
 * `<` as its JSON escape keeps the text inside the script element, and search
 * engines parse it back to the same character.
 */
export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}

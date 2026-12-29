import { describe, expect, it } from 'vitest';
import { serializeJsonLd } from './json-ld';

describe('serializeJsonLd', () => {
  it('never emits a raw "<", so the text cannot end the script element', () => {
    const out = serializeJsonLd({ description: 'a </script><b>x</b> <!-- y' });
    expect(out).not.toContain('<');
  });

  it('parses back to exactly the original data', () => {
    const data = { name: 'Ring < 5g & "fine"', nested: { text: '</script>' }, list: ['<', 1, null] };
    expect(JSON.parse(serializeJsonLd(data))).toEqual(data);
  });

  it('leaves ordinary text unchanged', () => {
    expect(serializeJsonLd({ name: 'Diamond Halo Ring' })).toBe('{"name":"Diamond Halo Ring"}');
  });
});

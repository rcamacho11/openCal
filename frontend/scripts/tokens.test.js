import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FOUNDATIONS, TOKENS_CSS, buildTokensCss, readFoundations } from './tokens.js';

const foundations = readFoundations(readFileSync(FOUNDATIONS, 'utf8'));
const css = readFileSync(TOKENS_CSS, 'utf8');

describe('tokens.css', () => {
  it('matches the Figma colors in foundations.js (run npm run tokens if not)', () => {
    expect(css).toBe(buildTokensCss(foundations));
  });

  it('has every theme and person color in light and dark', () => {
    const count = foundations.tokens.length + foundations.people.length * 2;
    const [light, dark] = css.split('[data-theme="dark"]');
    expect(light.match(/^ {2}--/gm)).toHaveLength(count);
    expect(dark.match(/^ {2}--/gm)).toHaveLength(count);
  });

  it('uses kebab case names from the Figma variables', () => {
    expect(css).toContain('--theme-surface: #FFFFFF;');
    expect(css).toContain('--theme-on-accent: #0E1116;');
    expect(css).toContain('--person-blue-tint: #E2EBFC;');
  });
});

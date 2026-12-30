// Compile with: tsc --noEmit --strict --exactOptionalPropertyTypes --module NodeNext test/inline-manifest.mts
import { checkLayout, loadConfig, type LayoutConfig } from '@takashiag/structure-lint';

const metadataOnly = { metadata: { src: { summary: 'Source' } } } satisfies LayoutConfig;
checkLayout({ manifest: {} });
loadConfig({ manifest: metadataOnly });
checkLayout({ manifest: { rules: null } });
checkLayout({ manifest: { rules: undefined } });
checkLayout({ manifest: { rules: ['src/'] } });
// @ts-expect-error Rule lists only contain strings.
checkLayout({ manifest: { rules: [5] } });

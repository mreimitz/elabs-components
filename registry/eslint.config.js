import { reactConfig } from "@elabs-ai/components-eslint-config/react";

// Copy-own blocks carry example copy the consumer replaces; only library text must be localizable.
export default [...reactConfig, { rules: { "conventions/i18n-strings": "off" } }];

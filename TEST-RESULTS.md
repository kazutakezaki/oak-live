# Verification scope

The public edition's checks can be reproduced with `npm test` on Node.js 22.16
or newer. The suite exercises both the current stateless app and the legacy
session implementation, including configured Access JWT verification using
synthetic test keys and no real account credentials.

These tests do not establish a hosted deployment, ChatGPT registration, iPhone
behavior, PiP, or automatic observation of other tools. The static preview is
fictional sample data. Hosting and client-specific integration require separate
validation by the operator.

Historical results from the private prototype are intentionally not presented
as verification of a public hosted service.

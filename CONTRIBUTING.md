# Contributing

OAK LIVE is an early-stage MCP app maintained by
[@kazutakezaki](https://github.com/kazutakezaki). Issues and focused pull requests
are welcome. There is no guaranteed support response time.

1. Describe the observed problem and expected behavior. Use fictional examples
   and remove credentials, private URLs, and personal data.
2. Make a focused change in a branch. Keep the stateless app and legacy session
   implementation clearly separated.
3. Run `npm test` on Node.js 22.16 or newer. For behavior or authorization changes,
   include tests of observable outcomes and relevant failure cases.
4. Use `npm run dev:review` when changing the UI. Keep the widget and
   `connection-check/public/index.html` synchronized; the test suite checks this.
5. Explain the reason, resulting behavior, validation, and remaining limitations
   in your pull request.

Reports must distinguish agent self-report, the monitor's internal checks, and
fictional demo data. Do not imply the app observes all tools, verifies external
task completion, or exposes an assistant's private reasoning.

Contributions are provided under the repository's MIT license. Preserve
third-party notices and identify the source of new assets.

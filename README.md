# OAK LIVE

An experimental, self-hosted MCP app that shows an assistant's reported work
stages, results, blockers, and concise decision summaries in a compact widget.
The interface currently uses Japanese. Maintained by
[@kazutakezaki](https://github.com/kazutakezaki). Licensed under MIT.

OAK LIVE distinguishes **agent self-report**, **the monitor's internal checks**,
and **fictional demo data**. It does not automatically observe other tools,
verify that an external task finished, or expose an assistant's private reasoning.

## Try it locally

Requires Node.js **22.16 or newer**. The stateless app and tests use only built-in
Node modules; no package install or AI API key is needed for these commands.

```sh
git clone https://github.com/kazutakezaki/oak-live.git
cd oak-live
npm test
npm run dev:review
```

Open `http://127.0.0.1:8788/` to see the fictional UI preview. A local MCP client
can connect to `http://127.0.0.1:8788/mcp` using Streamable HTTP and exercise the
actual stateless app. The adapter binds only to loopback and has no account
login; keep it local. UI rendering depends on the client's MCP Apps support.

## Current stateless app

The current implementation is in `connection-check/`. It returns snapshots and
does not persist report history or require a database.

| Tool | Purpose |
| --- | --- |
| `open_monitor` | Open an empty monitor |
| `report_progress` | Show a compact snapshot of stages and status |
| `report_review` | Show actual actions, results, blockers, checks, and concise decision summaries |
| `check_connection` | Check the monitor's own UI resource and internal processing |

The widget supports light and dark themes, reduced motion, compact screens, and
an expandable mascot. Its preview uses sample data. Text is rendered without
`innerHTML`; inputs are bounded, validated, and reject several common forms of
sensitive information. This filtering is a guardrail, not a complete data-loss
prevention system: send only non-sensitive summaries.

## Host your own instance

See [the deployment guide](connection-check/DEPLOYMENT.md). The Vercel entry
point requires a valid signed Cloudflare Access JWT for the configured owner.
Set your own issuer, application audience, and owner email digest in the server
environment, using [the example names](connection-check/.env.example).
**Missing or invalid configuration rejects MCP access.** No public shared MCP
service, private deployment configuration, or live user data is provided here.

Your gateway and client must support the chosen authentication method. The code
does not implement an OAuth authorization server. A host's availability, client
registration, iPhone behavior, and real external tool integrations must be tested
in your own deployment; passing unit tests does not establish those outcomes.

## Repository layout

| Path | Purpose |
| --- | --- |
| `connection-check/` | Current stateless MCP server, widget, protected Vercel handlers, and tests |
| `scripts/review-local.mjs` | Loopback adapter for the stateless app |
| `src/`, `public/`, `scripts/local.mjs` | Legacy experimental session monitor |
| `test/` | Legacy session, isolation, expiry, and transport tests |

The legacy session implementation can be tried with `npm run dev` on
`http://127.0.0.1:8787/`. It uses random session keys with expiry but has **no
account authentication layer**. Its `wrangler.toml` is an experimental Cloudflare
Worker configuration; do not deploy it directly on the public internet without
appropriate access control. `wrangler` is an optional development dependency for
that separate implementation and is not required by the stateless app.

## Status and contributions

This is an early-stage public source release of a previously developed personal
prototype. It has no established community adoption metrics or support SLA.
The public edition starts with a clean source snapshot so private deployment
history and owner-specific configuration are not redistributed.

Issues and focused pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md).
Tests cover MCP discovery and resources, reports and input validation, session
isolation, transport limits, and the configured authentication boundary.

## Acknowledgments

The stage visualization, virtual-office concept, and MCP UI patterns were
informed by [Agent Flow](https://github.com/patoles/agent-flow),
[Agent Mission Control](https://github.com/glglak/agent-mission-control), and
[OpenAI Apps SDK examples](https://github.com/openai/openai-apps-sdk-examples).
The implementation here was developed independently; those projects' source
code and assets are not bundled. Third-party tools retain their own licenses.

## 日本語

AIが実際に着手・完了した工程、結果、失敗や保留の理由を、小さなモニターに
表示する自作MCPアプリです。表示はAIによる報告であり、他のツールの自動監視や
外部作業の完了保証ではありません。プレビューは架空のサンプルです。

`npm test` で検証し、`npm run dev:review` で現在のステートレス版をローカル実行
できます。公開用コードには個人用の認証設定・会話・記憶データを含めず、自分の
環境を設定して利用します。認証設定がない場合、配備用MCPはアクセスを拒否します。

## License

[MIT](LICENSE), copyright 2026 kazutakezaki. Retain the copyright and license
notice when redistributing the original code or substantial portions of it.

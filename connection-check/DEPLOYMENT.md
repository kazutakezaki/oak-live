# Deploy your own protected instance

This directory contains the stateless MCP app. It has no runtime npm dependencies
and does not call an AI API. Use your own hosting account and Access application.
No maintainer-hosted endpoint or credentials are supplied with this project.

## Vercel and Cloudflare Access

1. Run `npm test` from the repository root using Node.js 22.16 or newer.
2. Create your own Vercel project with `connection-check` as the root directory.
   The included `vercel.json` runs the tests and maps `/mcp` and `/health` to their
   handlers. Select a supported Node.js runtime of version 22 or newer.
3. Put the MCP entry point behind your own Cloudflare Access application. Configure
   the gateway to preserve the signed `Cf-Access-Jwt-Assertion` header. Restrict
   the Access policy to the intended owner. The MCP client must support the
   authentication used by your gateway; this repository does not implement an
   OAuth authorization server or supply a universal ChatGPT login flow.
4. In the **server environment**, set all three values from
   [`.env.example`](.env.example):

   | Variable | Value |
   | --- | --- |
   | `OAK_ACCESS_ISSUER` | Your Access team origin, such as `https://your-team.cloudflareaccess.com`, without a trailing slash |
   | `OAK_ACCESS_AUDIENCE` | The audience identifier for your own Access application |
   | `OAK_OWNER_EMAIL_SHA256` | The lowercase hexadecimal SHA-256 digest of the intended owner's lowercase email address |

   Keep your actual configuration out of commits. An email hash is not a password
   and must not be treated as one. Authorization depends on the JWT signature
   and validated claims. To compute a digest locally using a fictional example:

   ```sh
   OAK_OWNER_EMAIL='owner@example.com' node --input-type=module -e 'import {createHash} from "node:crypto"; console.log(createHash("sha256").update(process.env.OAK_OWNER_EMAIL.toLowerCase()).digest("hex"))'
   ```

5. Verify that `/health` returns the version and that anonymous `/mcp` requests
   to the direct Vercel hostname return `401`. The Access gateway may reject
   anonymous requests or redirect to its login flow; it must never return a
   successful MCP response without authentication. An unconfigured installation
   also rejects every MCP request.
6. Through the authenticated gateway, verify MCP initialization, `tools/list`,
   `resources/read`, and a report with fictional data before connecting a client.

The gate validates RS256 signatures using the configured Access issuer's public
keys, issuer, application audience, expiry, optional not-before time, subject,
and owner email digest. Forging the email header alone grants no access. Key
fetch failures deny access. The stateless service does not store report history,
but your host and client have their own logging and retention settings.

## Local development

From the repository root:

```sh
npm test
npm run dev:review
```

Open `http://127.0.0.1:8788/` for the fictional preview. Connect a local MCP client
to `http://127.0.0.1:8788/mcp` to exercise the actual stateless handler. This local
adapter bypasses the deployment gate and binds only to loopback. Do not expose
it through a public tunnel or change the bind address for shared use.

The legacy Cloudflare Worker under `src/` is a separate experimental session
implementation. It has no account authentication layer and is not a substitute
for the protected stateless deployment above.

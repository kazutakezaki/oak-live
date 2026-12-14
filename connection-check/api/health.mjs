import { URI, VERSION } from '../server.mjs';

export default {
  fetch() {
    return Response.json(
      { ok: true, version: VERSION, uiResource: URI, mode: 'stateless-review' },
      { headers: { 'cache-control': 'no-store' } }
    );
  }
};

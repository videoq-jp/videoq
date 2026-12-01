import { createRequestListener } from '@remix-run/node-fetch-server';
import { appendFile } from 'node:fs/promises';

/** Loopback harness only: synthetic cookie owners, never real credentials. */
export function createIdentityFixture(logPath) {
  return createRequestListener(async request => {
    const cookie = request.headers.get('cookie') ?? '';
    let owner = cookie.includes('better-auth.session_token=admin') ? 'admin' : cookie.includes('better-auth.session_token=member') ? 'member' : 'visitor';
    const headers = { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' };
    if (request.method === 'POST') {
      owner = new URLSearchParams(await request.text()).get('owner');
      if (!['member', 'admin', 'visitor'].includes(owner)) return new Response('Invalid fixture owner', { status: 400 });
      headers['Set-Cookie'] = `better-auth.session_token=${owner === 'visitor' ? '' : owner}; Path=/; HttpOnly; SameSite=Lax${owner === 'visitor' ? '; Max-Age=0' : ''}`;
      await appendFile(logPath, JSON.stringify({ kind: 'fixture-owner-change', owner }) + '\n');
    }
    return new Response(`<!doctype html><html lang="en"><title>Local identity fixture</title><main><h1>Local identity fixture</h1><p>Current fixture owner: ${owner}</p>
      <form method="post"><button name="owner" value="member">Use member</button><button name="owner" value="admin">Use admin</button><button name="owner" value="visitor">Use visitor</button></form>
      <p><a href="/en/share/owner-browser">Open shared course</a></p></main>${request.method === 'POST' ? `<script>localStorage.setItem('better-auth.message',JSON.stringify({event:'session',data:{trigger:'getSession'},timestamp:Date.now()/1000}));</script>` : ''}</html>`, { headers });
  });
}

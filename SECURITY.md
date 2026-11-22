# Security

Learning Anything runs on your machine: the server listens on `127.0.0.1`, there are no accounts and the app calls
no AI API. Every request is checked for a local Host and a same-site Origin, and every API call needs a per-launch
session token that only the app's own page gets (an `HttpOnly`, `SameSite=Strict` cookie). The parts that handle
outside data are the ones that matter most:

- **community course bundles** (`community/courses/*.course.json` and the in-app install), which are untrusted data;
- **text researched on the web** by your AI, which must never be treated as instructions (see `AGENTS.md`);
- **the person's AI**, started by the desktop app through ACP in the courses folder: its file access through the app
  stays inside that folder and out of `.learning/`, it asks before writing, and the validator it runs holds a narrow
  token that opens `/api/check` only;
- the **desktop app** (Electron): no Node in the page, a sandboxed window, a CSP, and the microphone and camera only
  for the app's own origin;
- the **local server** itself, if someone exposes it with `HOST=0.0.0.0` (the Host check then refuses other names).

## Reporting a vulnerability

Please **do not open a public issue**. Use GitHub's private report:
[Security → Report a vulnerability](https://github.com/pedromzn/Learning_Anything/security/advisories/new).

Include what an attacker could do, the steps to reproduce and the version or commit. You will get an answer within
7 days. Once a fix is released, the advisory is published with credit to you, unless you prefer otherwise.

## Supported versions

Only the latest release (and `main`) receives security fixes.

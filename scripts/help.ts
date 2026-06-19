const c = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  cyan: '\x1b[36m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  magenta: '\x1b[35m',
  blue: '\x1b[34m',
  red: '\x1b[31m',
};

const banner = `
${c.cyan}    ╔══════════════════════════════════════════════════════════════╗
    ║${c.reset}                                                              ${c.cyan}║
    ║${c.reset}   ${c.bold}${c.magenta}███╗   ██╗███████╗██╗   ██╗███████╗██████╗ ${c.reset}                ${c.cyan}║
    ║${c.reset}   ${c.bold}${c.magenta}████╗  ██║██╔════╝██║   ██║██╔════╝██╔══██╗${c.reset}                ${c.cyan}║
    ║${c.reset}   ${c.bold}${c.magenta}██╔██╗ ██║█████╗  ██║   ██║█████╗  ██████╔╝${c.reset}                ${c.cyan}║
    ║${c.reset}   ${c.bold}${c.magenta}██║╚██╗██║██╔══╝  ╚██╗ ██╔╝██╔══╝  ██╔══██╗${c.reset}                ${c.cyan}║
    ║${c.reset}   ${c.bold}${c.magenta}██║ ╚████║███████╗ ╚████╔╝ ███████╗██║  ██║${c.reset}                ${c.cyan}║
    ║${c.reset}   ${c.bold}${c.magenta}╚═╝  ╚═══╝╚══════╝  ╚═══╝  ╚══════╝╚═╝  ╚═╝${c.reset}                ${c.cyan}║
    ║${c.reset}                                                              ${c.cyan}║
    ║${c.reset}        ${c.bold}DROP${c.reset}  ${c.dim}·${c.reset}  ${c.yellow}E-Commerce Order Router${c.reset}  ${c.dim}·${c.reset}  ${c.green}Zero Data Loss${c.reset}       ${c.cyan}║
    ║${c.reset}                                                              ${c.cyan}║
    ╚══════════════════════════════════════════════════════════════╝${c.reset}
`;

const mascot = `
${c.dim}         .---.         ${c.reset}
${c.dim}        /     \\        ${c.reset}  ${c.cyan}Hey! I'm ${c.bold}Drop${c.reset}${c.cyan} — your order never falls.${c.reset}
${c.dim}       |  o o  |       ${c.reset}  ${c.dim}Warehouse down? We catch, queue, retry.${c.reset}
${c.dim}        \\  ~  /        ${c.reset}
${c.dim}    ___/${c.green}███${c.dim}\\___       ${c.reset}  ${c.green}█${c.reset} = saved order   ${c.red}✗${c.reset} = lost forever (not here)
${c.dim}   /${c.green}█████████${c.dim}\\      ${c.reset}
${c.dim}  |${c.green}███████████${c.dim}|     ${c.reset}
${c.dim}   \\___________/       ${c.reset}
`;

function section(title: string) {
  console.log(`\n${c.bold}${c.yellow}▸ ${title}${c.reset}`);
  console.log(`${c.dim}${'─'.repeat(56)}${c.reset}`);
}

function cmd(command: string, description: string, note?: string) {
  console.log(`  ${c.green}${command.padEnd(28)}${c.reset} ${description}`);
  if (note) {
    console.log(`  ${' '.repeat(28)} ${c.dim}${note}${c.reset}`);
  }
}

function step(n: number, text: string) {
  console.log(`  ${c.cyan}${n}.${c.reset} ${text}`);
}

console.log(banner);
console.log(mascot);

section('What this does');
console.log(`
  Stripe / Shopify payment  →  Postgres + inventory  →  Warehouse API
                                    ↓ warehouse 503?
                              Dead-letter queue  →  auto-retry every hour
`);

section('Zero-config demo (no Stripe/Shopify setup)');
step(1, `${c.bold}npm run dev:warehouse${c.reset}   ${c.dim}Terminal 1 — mock warehouse :4001${c.reset}`);
step(2, `${c.bold}npm run dev:worker${c.reset}      ${c.dim}Terminal 2 — Temporal worker${c.reset}`);
step(3, `${c.bold}npm run test:scenarios${c.reset}  ${c.dim}Terminal 3 — run the full proof${c.reset}`);
console.log(`\n  ${c.dim}Five scenarios: happy path, DLQ enqueue, retry recovery, idempotency, Shopify.${c.reset}`);

section('All commands');
cmd('npm run help', 'Show this screen (you\'re here!)');
cmd('npm install', 'Install dependencies (first time)');
cmd('npm run db:migrate', 'Apply Postgres migrations');
cmd('npm run dev:warehouse', 'Mock warehouse API + maintenance toggle');
cmd('npm run dev:worker', 'Temporal worker (required for workflows)');
cmd('npm run dev:api', 'Webhook API on :3000 (needs webhook secrets)');
cmd('npm run test:scenarios', 'E2E demo — no webhook config needed');
cmd('npm run build', 'Compile TypeScript to dist/');
cmd('npm run start:api', 'Production API (after build)');
cmd('npm run start:worker', 'Production worker (after build)');

section('Infrastructure');
cmd('docker compose up -d', 'Postgres :5432 + Temporal :7233 (UI :8233)');
console.log(`  ${c.dim}Local Mac Postgres? Set DATABASE_URL=postgresql://localhost/orders in .env${c.reset}`);

section('Warehouse playground (while dev:warehouse runs)');
cmd('curl -X POST localhost:4001/maintenance -d \'{"enabled":true}\'', 'Break the warehouse (503)');
cmd('curl -X POST localhost:4001/maintenance -d \'{"enabled":false}\'', 'Fix the warehouse');
cmd('curl localhost:4001/shipments', 'List successful shipments');

section('Stuck?');
console.log(`  ${c.red}role "orders" does not exist${c.reset}     → ${c.dim}.env: DATABASE_URL=postgresql://localhost/orders${c.reset}`);
console.log(`  ${c.red}Workflow timed out${c.reset}            → ${c.dim}Is npm run dev:worker running?${c.reset}`);
console.log(`  ${c.red}Connection refused :7233${c.reset}      → ${c.dim}docker compose up -d${c.reset}`);
console.log(`  ${c.red}EADDRINUSE :4001${c.reset}              → ${c.dim}Warehouse already running — that's OK${c.reset}`);

console.log(`
${c.dim}────────────────────────────────────────────────────────${c.reset}
  ${c.cyan}Docs:${c.reset} README.md  ${c.dim}·${c.reset}  ${c.cyan}Repo:${c.reset} github.com/ngk1004/Never-drop-E-commerce-router
  ${c.magenta}Run ${c.bold}npm run help${c.reset}${c.magenta} anytime. Orders don't drop. Neither should you.${c.reset}
`);

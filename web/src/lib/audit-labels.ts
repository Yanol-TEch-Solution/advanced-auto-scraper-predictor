const PAGES: Record<string, string> = {
  "/": "Permits",
  "/login": "Sign in",
  "/medicines": "Medicines",
  "/medical-devices": "Medical Devices",
  "/globe": "Globe",
  "/tradeflow": "Trade Flow",
  "/analytics/overview": "Overview & Rankings",
  "/analytics/geography": "Geography & Flows",
  "/analytics/trends": "Hierarchy & Trends",
  "/analytics/pricing": "Pricing & Distributions",
  "/admin/users": "Users",
  "/admin/audit": "Audit Log",
};

/** "/permits/12" → "Permit 12". Unknown paths are shown as they are. */
export function pageName(path: string): string {
  if (PAGES[path]) return PAGES[path];
  const permit = path.match(/^\/permits\/(\d+)$/);
  if (permit) return `Permit ${permit[1]}`;
  const entity = path.match(/^\/entities\/(\w+?)s?\/(\d+)$/);
  if (entity) return `${entity[1][0].toUpperCase()}${entity[1].slice(1)} ${entity[2]}`;
  return path;
}

/** "list_permits" → "List permits" */
export function actionLabel(action: string): string {
  const words = action.replace(/_/g, " ");
  return words[0].toUpperCase() + words.slice(1);
}

/** Says where an address belongs. A computer that opens the site on itself has no other address. */
export function addressKind(ip: string): string {
  if (ip === process.env.DOCKER_GATEWAY_IP) return "Real address hidden by Docker Desktop";
  if (ip === "::1" || ip.startsWith("127.")) return "The server's own computer";
  if (/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|f[cd][0-9a-f]{2}:|fe80:)/i.test(ip)) return "Local network";
  return "Internet";
}

/** The parts of a user agent that a person recognizes, for example "Chrome 143 on Windows". */
export function browserName(userAgent: string | null): string {
  if (!userAgent) return "—";
  const browsers: [string, RegExp][] = [
    ["Automated Chrome", /HeadlessChrome\/(\d+)/],
    ["Edge", /Edg\w*\/(\d+)/],
    ["Opera", /OPR\/(\d+)/],
    ["Firefox", /Firefox\/(\d+)/],
    ["Chrome", /Chrome\/(\d+)/],
    ["Safari", /Version\/(\d+).*Safari/],
  ];
  const systems: [string, RegExp][] = [
    ["Android", /Android/],
    ["iPhone", /iPhone/],
    ["iPad", /iPad/],
    ["Windows", /Windows/],
    ["macOS", /Mac OS X/],
    ["Linux", /Linux/],
  ];
  const browser = browsers.map(([name, pattern]) => [name, userAgent.match(pattern)?.[1]]).find(([, version]) => version);
  const system = systems.find(([, pattern]) => pattern.test(userAgent))?.[0];
  if (!browser) return userAgent.slice(0, 40);
  return `${browser.join(" ")}${system ? ` on ${system}` : ""}`;
}

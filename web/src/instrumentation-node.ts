import { subscribe } from "node:diagnostics_channel";
import type { IncomingMessage } from "node:http";

/**
 * Next.js keeps an x-forwarded-for header sent by the browser, so a visitor could write any address
 * into the audit log. This replaces it with the address of the real connection.
 * Set TRUST_PROXY_HEADERS=true when a reverse proxy such as nginx stands in front and sets the header.
 */
if (process.env.TRUST_PROXY_HEADERS !== "true") {
  subscribe("http.server.request.start", (message) => {
    const { request } = message as { request: IncomingMessage };
    const address = request.socket.remoteAddress;
    if (address) request.headers["x-forwarded-for"] = address;
    else delete request.headers["x-forwarded-for"];
  });
}

export const ACCESS_COOKIE = "access_token";
export const REFRESH_COOKIE = "refresh_token";

export interface SessionCookie {
  name: string;
  value: string;
  options: {
    path: string;
    httpOnly: true;
    sameSite: "lax";
    secure: boolean;
    maxAge?: number;
  };
}

/** Reads the cookies FastAPI sets, so they can be passed on to the browser. */
export function parseSetCookies(headers: Headers): SessionCookie[] {
  return headers.getSetCookie().map((header) => {
    const [pair, ...attributes] = header.split(";").map((part) => part.trim());
    const separator = pair.indexOf("=");
    const maxAge = attributes.find((a) => /^max-age=/i.test(a))?.split("=")[1];
    return {
      name: pair.slice(0, separator),
      value: pair.slice(separator + 1).replace(/^"(.*)"$/, "$1"),
      options: {
        path: "/",
        httpOnly: true,
        sameSite: "lax",
        secure: attributes.some((a) => a.toLowerCase() === "secure"),
        ...(maxAge !== undefined && { maxAge: Number(maxAge) }),
      },
    };
  });
}

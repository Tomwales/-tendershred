import { HeadContent, Outlet, Scripts, createRootRoute } from "@tanstack/react-router";
import type { ReactNode } from "react";

import "@fontsource-variable/inter";
import "@fontsource/jetbrains-mono/400.css";
import "@fontsource/jetbrains-mono/500.css";
import "@fontsource/jetbrains-mono/600.css";
import appCss from "~/styles/app.css?url";

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { name: "color-scheme", content: "light" },
      { name: "theme-color", content: "#FFFFFF" },
      {
        name: "business-profile-verification",
        content: "MefvLrZksUntnPYiZI49I7IjAXrseMivkswcBC7ztK8",
      },
      { title: "TenderShred: turn tender text into a compliance matrix" },
      {
        name: "description",
        content:
          "Paste raw tender or RFP text and get a scored, filterable compliance matrix: verbatim quotes, category, mandatory or desirable, word limit and deadline. No sign-up.",
      },
    ],
    // Ad review refuses a site with no favicon, so every site starts with one.
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "icon", type: "image/svg+xml", href: "/favicon.svg" },
      // PNG kept as a fallback for anything that ignores SVG icons.
      { rel: "icon", type: "image/png", href: "/favicon.png" },
    ],
  }),
  notFoundComponent: () => <div>Page not found</div>,
  component: RootComponent,
});

function RootComponent() {
  return (
    <RootDocument>
      <Outlet />
    </RootDocument>
  );
}

function RootDocument({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

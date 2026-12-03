import type { MetadataRoute } from "next";

/**
 * Lets the dashboard be added to a phone's home screen and open full screen
 * like a native app. Colours mirror --background (light) in globals.css;
 * the manifest format cannot read CSS variables.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Resend Mail",
    short_name: "Mail",
    description: "Inbox and sending dashboard powered by the Resend API.",
    start_url: "/inbox",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#f7f6f3",
    theme_color: "#f7f6f3",
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
      { src: "/apple-icon", sizes: "180x180", type: "image/png" },
    ],
  };
}

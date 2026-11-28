import { execFileSync } from "node:child_process";
import type { Scheme } from "./frames";

const read = (command: string, args: ReadonlyArray<string>): string =>
  execFileSync(command, args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
    timeout: 2000,
  });

export const systemColorScheme = (): Scheme => {
  try {
    switch (process.platform) {
      case "darwin":
        return read("defaults", ["read", "-g", "AppleInterfaceStyle"]).trim() === "Dark"
          ? "dark"
          : "light";
      case "win32":
        return /AppsUseLightTheme\s+REG_DWORD\s+0x0\b/.test(
          read("reg", [
            "query",
            String.raw`HKCU\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize`,
            "/v",
            "AppsUseLightTheme",
          ]),
        )
          ? "dark"
          : "light";
      default:
        return read("gsettings", ["get", "org.gnome.desktop.interface", "color-scheme"]).includes(
          "dark",
        )
          ? "dark"
          : "light";
    }
  } catch {
    return "light";
  }
};

import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "io.github.klap3k.txttotns",
  appName: "TXT to TNS Converter",
  webDir: "dist",
  android: {
    allowMixedContent: false
  }
};

export default config;

// @ts-nocheck -- web harness for Playwright shots; bundled by vite, not part of the app build.
import { createRef } from "react";
import { createRoot } from "react-dom/client";
import { View } from "react-native";

import { FieldCheckMode, type FieldCheckHandle } from "@/components/FieldCheckMode";
import type { PlantView } from "@/data/types";

// URL: ?fs=1.5&online=0&moved=1&name=...
const q = new URLSearchParams(location.search);
const fs = Number(q.get("fs") || "1");
(window as unknown as { __QA_FS: number; __QA_SCALE_STYLE: boolean }).__QA_FS = fs;
(window as unknown as { __QA_SCALE_STYLE: boolean }).__QA_SCALE_STYLE = true;
(window as unknown as { __online: boolean }).__online = q.get("online") !== "0";
const name = q.get("name") || "Tecoma Orange Jubilee";
const plants = [{
  id: "tecoma-orange-jubilee", commonName: name, locations: [
    { id: "tecoma-orange-jubilee-1", latitude: 31.89368, longitude: -110.94342, status: "approved" },
    { id: "tecoma-orange-jubilee-2", latitude: 31.893887, longitude: -110.942415, status: "approved" },
  ],
}] as unknown as PlantView[];
const ref = createRef<FieldCheckHandle>();
(window as unknown as { __fc: typeof ref }).__fc = ref;
const previewAdd = q.get("flow") === "add"
  ? { privateYard: q.get("yard") === "1", ownerOk: q.get("owner") === "1", tooFar: q.get("far") === "1" }
  : undefined;

function App() {
  return (
    <View style={{ height: "100vh" as never, width: "100%", backgroundColor: "#E7D3B0" }}>
      <FieldCheckMode
        ref={ref}
        {...({
          plants, userId: "u1", accessToken: "token", fontScale: fs, safeTop: 0, mapCenter: null, mapGesture: false, previewAdd,
          onCenter() {}, refreshAccessToken: () => Promise.resolve("token"), onClose() {}, onRefreshCatalog() {}, checkerName: "Eric",
        } as never)}
      />
    </View>
  );
}
createRoot(document.getElementById("root")!).render(<App />);

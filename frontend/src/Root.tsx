import { useEffect, useState } from "react";
import App from "./App";
import { PortraitGate } from "./components/PortraitGate";
import { AppUpdateBanner } from "./components/AppUpdateBanner";
import { LandingPage } from "./screens/LandingPage";
import { detectRoute, type AppRoute } from "./lib/routes";

export function Root() {
  const [route, setRoute] = useState<AppRoute>(() => detectRoute());

  useEffect(() => {
    const onPop = () => setRoute(detectRoute());
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  if (route === "landing") {
    return (
      <>
        <LandingPage />
        <AppUpdateBanner />
      </>
    );
  }

  return (
    <>
      <PortraitGate>
        <App />
      </PortraitGate>
      <AppUpdateBanner />
    </>
  );
}

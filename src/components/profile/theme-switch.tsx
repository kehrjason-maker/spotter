"use client";

import { useEffect, useState } from "react";
import { Segmented } from "@/components/ui/choice";

type Theme = "system" | "dark" | "light";

export function ThemeSwitch() {
  const [theme, setTheme] = useState<Theme>("system");
  useEffect(() => {
    const t = localStorage.getItem("spotter-theme");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Wert aus localStorage nach Mount übernehmen
    if (t === "dark" || t === "light") setTheme(t);
  }, []);
  const apply = (t: Theme) => {
    setTheme(t);
    if (t === "system") localStorage.removeItem("spotter-theme");
    else localStorage.setItem("spotter-theme", t);
    document.documentElement.dataset.theme = t;
  };
  return (
    <Segmented
      name="Farbschema"
      options={[
        { value: "system", label: "System" },
        { value: "dark", label: "Dunkel" },
        { value: "light", label: "Hell" },
      ]}
      value={theme}
      onChange={apply}
    />
  );
}

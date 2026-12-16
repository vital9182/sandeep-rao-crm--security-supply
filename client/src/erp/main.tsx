import { startPhoneTables } from "./phoneTables";
import { createRoot } from "react-dom/client";
import { QueryClientProvider } from "@tanstack/react-query";
import { ThemeProvider } from "next-themes";
import { queryClient } from "@/lib/queryClient";
import { Toaster } from "@/components/ui/toaster";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import App from "./App";
import "@/index.css";
import "./print.css";
import { startTranslator } from "./lang";

createRoot(document.getElementById("root")!).render(
  <ThemeProvider attribute="class" defaultTheme="light">
    <QueryClientProvider client={queryClient}>
      <ErrorBoundary>
        <Toaster />
        <App />
      </ErrorBoundary>
    </QueryClientProvider>
  </ThemeProvider>,
);
if (window.self !== window.top) document.documentElement.classList.add("in-phone"); // hides desktop scrollbars in the phone frame
startPhoneTables();
startTranslator();

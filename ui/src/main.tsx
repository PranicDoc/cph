import React from "react";
import ReactDOM from "react-dom/client";
import {
  MutationCache,
  QueryCache,
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query";
import App, { router } from "./App.jsx";
import { createApiErrorHandler } from "./lib/apiErrorHandler";
import { initI18n } from "./i18n";
import "./i18n/fonts";
import "./index.css";

const onApiError = createApiErrorHandler((path) => router.navigate(path));

const queryClient = new QueryClient({
  queryCache: new QueryCache({ onError: onApiError }),
  mutationCache: new MutationCache({ onError: onApiError }),
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
      retry: false,
      staleTime: 1000 * 60 * 5,
    },
  },
});

// Load the saved language before the first paint, so nobody sees English flash first.
// Render even if a language file fails to load: English is bundled and fills the gaps.
void initI18n()
  .catch(() => undefined)
  .then(() => {
    ReactDOM.createRoot(document.getElementById("root")).render(
      <React.StrictMode>
        <QueryClientProvider client={queryClient}>
          <App />
        </QueryClientProvider>
      </React.StrictMode>
    );
  });

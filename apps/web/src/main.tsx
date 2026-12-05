import { StrictMode, lazy, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { WagmiProvider } from "wagmi";
import { wagmiConfig } from "./lib/wagmi";
import { ToastProvider } from "./lib/toast";
import { Layout } from "./components/Layout";
import Home from "./pages/Home";
import "./styles.css";

const Scholarships = lazy(() => import("./pages/Scholarships"));
const Scholarship = lazy(() => import("./pages/Scholarship"));
const Student = lazy(() => import("./pages/Student"));
const VerifierDesk = lazy(() => import("./pages/VerifierDesk"));
const LedgerPage = lazy(() => import("./pages/LedgerPage"));
const About = lazy(() => import("./pages/About"));
const NotFound = lazy(() => import("./pages/NotFound"));

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 3000, refetchOnWindowFocus: true, retry: 1 } },
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <WagmiProvider config={wagmiConfig}>
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <BrowserRouter>
            <Suspense fallback={<div className="wrap" style={{ padding: "80px 0" }}><div className="skeleton" style={{ height: 300 }} /></div>}>
              <Routes>
                <Route element={<Layout />}>
                  <Route index element={<Home />} />
                  <Route path="scholarships" element={<Scholarships />} />
                  <Route path="s/:id" element={<Scholarship />} />
                  <Route path="student" element={<Student />} />
                  <Route path="verify" element={<VerifierDesk />} />
                  <Route path="ledger" element={<LedgerPage />} />
                  <Route path="about" element={<About />} />
                  <Route path="*" element={<NotFound />} />
                </Route>
              </Routes>
            </Suspense>
          </BrowserRouter>
        </ToastProvider>
      </QueryClientProvider>
    </WagmiProvider>
  </StrictMode>,
);

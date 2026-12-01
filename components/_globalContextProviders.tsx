import { ReactNode } from "react";
import { Helmet } from "react-helmet";
import "../helpers/installPrompt";
import "../helpers/friendlyFormErrors";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ThemeModeProvider } from "../helpers/themeMode";
import { TooltipProvider } from "./Tooltip";
import { SonnerToaster } from "./SonnerToaster";
import { ScrollToHashElement } from "./ScrollToHashElement";
import { AuthProvider } from "../helpers/useAuth";
import { useAuth } from "../helpers/useAuth";
import { FlootRealtimeProvider } from "./FlootRealtimeProvider";
import { ChatInbox } from "./ChatInbox";
import { BottomNav } from "./BottomNav";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60 * 1000, // 1 minute “fresh” window
    },
  },
});

// Opens the realtime connection only while someone is logged in, and hosts the
// always-on listener for chat messages and notifications.
const RealtimeShell = ({ children }: { children: ReactNode }) => {
  const { authState } = useAuth();
  return (
    <FlootRealtimeProvider enabled={authState.type === "authenticated"}>
      <ChatInbox />
      {children}
      <BottomNav />
    </FlootRealtimeProvider>
  );
};

export const GlobalContextProviders = ({
  children,
}: {
  children: ReactNode;
}) => {
  return (
    <QueryClientProvider client={queryClient}>
      <Helmet>
        <link rel="manifest" href="/manifest.json" />
        <meta name="theme-color" content="#1d5bf0" />
      </Helmet>
      <AuthProvider>
        <ThemeModeProvider>
          <ScrollToHashElement />
          <TooltipProvider>
            <RealtimeShell>{children}</RealtimeShell>
            <SonnerToaster />
          </TooltipProvider>
        </ThemeModeProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
};

import React, { useEffect } from "react";
import { BrowserRouter, Routes, Route, Outlet } from "react-router-dom";
import { GlobalContextProviders } from "./components/globalContextProviders";
import Page_0 from "./pages/help.tsx";
import PageLayout_0 from "./pages/help.pageLayout.tsx";
import Page_1 from "./pages/admin.tsx";
import PageLayout_1 from "./pages/admin.pageLayout.tsx";
import Page_2 from "./pages/login.tsx";
import PageLayout_2 from "./pages/login.pageLayout.tsx";
import Page_3 from "./pages/setup.tsx";
import PageLayout_3 from "./pages/setup.pageLayout.tsx";
import Page_4 from "./pages/u.$id.tsx";
import PageLayout_4 from "./pages/u.$id.pageLayout.tsx";
import Page_5 from "./pages/index.tsx";
import PageLayout_5 from "./pages/index.pageLayout.tsx";
import Page_6 from "./pages/profile.tsx";
import PageLayout_6 from "./pages/profile.pageLayout.tsx";
import Page_7 from "./pages/support.tsx";
import PageLayout_7 from "./pages/support.pageLayout.tsx";
import Page_8 from "./pages/messages.tsx";
import PageLayout_8 from "./pages/messages.pageLayout.tsx";
import Page_9 from "./pages/register.tsx";
import PageLayout_9 from "./pages/register.pageLayout.tsx";
import Page_10 from "./pages/dashboard.tsx";
import PageLayout_10 from "./pages/dashboard.pageLayout.tsx";
import Page_11 from "./pages/legal.$slug.tsx";
import PageLayout_11 from "./pages/legal.$slug.pageLayout.tsx";
import Page_12 from "./pages/claim.$token.tsx";
import PageLayout_12 from "./pages/claim.$token.pageLayout.tsx";
import Page_13 from "./pages/notifications.tsx";
import PageLayout_13 from "./pages/notifications.pageLayout.tsx";
import Page_14 from "./pages/payment.return.tsx";
import PageLayout_14 from "./pages/payment.return.pageLayout.tsx";
import Page_15 from "./pages/certificate.$code.tsx";
import PageLayout_15 from "./pages/certificate.$code.pageLayout.tsx";
import Page_16 from "./pages/quiz.tsx";
import PageLayout_16 from "./pages/quiz.pageLayout.tsx";
import Page_17 from "./pages/support-desk.tsx";
import PageLayout_17 from "./pages/support-desk.pageLayout.tsx";
import Page_18 from "./pages/tutor.$id.tsx";
import PageLayout_18 from "./pages/tutor.$id.pageLayout.tsx";
import Page_19 from "./pages/forgot-password.tsx";
import PageLayout_19 from "./pages/forgot-password.pageLayout.tsx";
import Page_20 from "./pages/reset-password.tsx";
import PageLayout_20 from "./pages/reset-password.pageLayout.tsx";
import Page_21 from "./pages/app.tsx";
import PageLayout_21 from "./pages/app.pageLayout.tsx";
import Page_22 from "./pages/invite.tsx";
import PageLayout_22 from "./pages/invite.pageLayout.tsx";
import Page_23 from "./pages/appointment.$code.tsx";
import PageLayout_23 from "./pages/appointment.$code.pageLayout.tsx";
import Page_24 from "./pages/news.tsx";
import PageLayout_24 from "./pages/news.pageLayout.tsx";
import Page_25 from "./pages/finance.tsx";
import PageLayout_25 from "./pages/finance.pageLayout.tsx";
import Page_26 from "./pages/join-group.tsx";
import PageLayout_26 from "./pages/join-group.pageLayout.tsx";
import Page_27 from "./pages/holiday.tsx";
import PageLayout_27 from "./pages/holiday.pageLayout.tsx";
import Page_28 from "./pages/holiday.done.tsx";
import PageLayout_28 from "./pages/holiday.done.pageLayout.tsx";

// --- IMPORT YOUR NEW PAGE HERE ---
import ManualDraftPage from "./pages/manual-draft";

if (window.requestIdleCallback) {
  window.requestIdleCallback = (cb) => {
    setTimeout(cb, 1);
  };
}

import "./base.css";

const fileNameToRoute = new Map([
  ["./pages/help.tsx", "/help"],
  ["./pages/admin.tsx", "/admin"],
  ["./pages/login.tsx", "/login"],
  ["./pages/setup.tsx", "/setup"],
  ["./pages/u.$id.tsx", "/u/:id"],
  ["./pages/index.tsx", "/"],
  ["./pages/profile.tsx", "/profile"],
  ["./pages/support.tsx", "/support"],
  ["./pages/messages.tsx", "/messages"],
  ["./pages/register.tsx", "/register"],
  ["./pages/dashboard.tsx", "/dashboard"],
  ["./pages/legal.$slug.tsx", "/legal/:slug"],
  ["./pages/claim.$token.tsx", "/claim/:token"],
  ["./pages/notifications.tsx", "/notifications"],
  ["./pages/payment.return.tsx", "/payment/return"],
  ["./pages/certificate.$code.tsx", "/certificate/:code"],
  ["./pages/quiz.tsx", "/quiz"],
  ["./pages/support-desk.tsx", "/support-desk"],
  ["./pages/tutor.$id.tsx", "/tutor/:id"],
  ["./pages/forgot-password.tsx", "/forgot-password"],
  ["./pages/reset-password.tsx", "/reset-password"],
  ["./pages/app.tsx", "/app"],
  ["./pages/invite.tsx", "/invite"],
  ["./pages/appointment.$code.tsx", "/appointment/:code"],
  ["./pages/news.tsx", "/news"],
  ["./pages/finance.tsx", "/finance"],
  ["./pages/join-group.tsx", "/join-group"],
  ["./pages/holiday.tsx", "/holiday"],
  ["./pages/holiday.done.tsx", "/holiday/done"],
  ["./pages/manual-draft.tsx", "/manual-draft"], // <-- Correct URL path added here
]);

const fileNameToComponent = new Map([
  ["./pages/help.tsx", Page_0],
  ["./pages/admin.tsx", Page_1],
  ["./pages/login.tsx", Page_2],
  ["./pages/setup.tsx", Page_3],
  ["./pages/u.$id.tsx", Page_4],
  ["./pages/index.tsx", Page_5],
  ["./pages/profile.tsx", Page_6],
  ["./pages/support.tsx", Page_7],
  ["./pages/messages.tsx", Page_8],
  ["./pages/register.tsx", Page_9],
  ["./pages/dashboard.tsx", Page_10],
  ["./pages/legal.$slug.tsx", Page_11],
  ["./pages/claim.$token.tsx", Page_12],
  ["./pages/notifications.tsx", Page_13],
  ["./pages/payment.return.tsx", Page_14],
  ["./pages/certificate.$code.tsx", Page_15],
  ["./pages/quiz.tsx", Page_16],
  ["./pages/support-desk.tsx", Page_17],
  ["./pages/tutor.$id.tsx", Page_18],
  ["./pages/forgot-password.tsx", Page_19],
  ["./pages/reset-password.tsx", Page_20],
  ["./pages/app.tsx", Page_21],
  ["./pages/invite.tsx", Page_22],
  ["./pages/appointment.$code.tsx", Page_23],
  ["./pages/news.tsx", Page_24],
  ["./pages/finance.tsx", Page_25],
  ["./pages/join-group.tsx", Page_26],
  ["./pages/holiday.tsx", Page_27],
  ["./pages/holiday.done.tsx", Page_28],
  ["./pages/manual-draft.tsx", ManualDraftPage], // <-- Component added here
]);

// Tells floootNativeHead (nativeHeadTags.ts) that a page's own render is on screen.
function PageMounted() {
  useEffect(() => {
    (window as any).__flootHeadPageMounted?.();
  }, []);
  return null;
}

function makePageRoute(filename: string) {
  const Component = fileNameToComponent.get(filename);
  return (
    <>
      <Component />
      <PageMounted />
    </>
  );
}

function toElement({
  trie,
  fileNameToRoute,
  makePageRoute,
}: {
  trie: LayoutTrie;
  fileNameToRoute: Map<string, string>;
  makePageRoute: (filename: string) => React.ReactNode;
}) {
  return [
    ...trie.topLevel.map((filename) => (
      <Route
        key={fileNameToRoute.get(filename)}
        path={fileNameToRoute.get(filename)}
        element={makePageRoute(filename)}
      />
    )),
    ...Array.from(trie.entries()).map(([Component, child], index) => (
      <Route
        key={index}
        element={
          <Component>
            <Outlet />
          </Component>
        }
      >
        {toElement({ trie: child, fileNameToRoute, makePageRoute })}
      </Route>
    )),
  ];
}

type LayoutTreeNode = Map<
  React.ComponentType<{ children: React.ReactNode }>,
  LayoutTrie
>;

type LayoutTrie = { topLevel: string[]; trie: LayoutTreeNode };

function buildLayoutTrie(layouts: { [fileName: string]: React.ComponentType<{ children: React.ReactNode }>[] }): LayoutTrie {
  const result: LayoutTrie = { topLevel: [], trie: new Map() };
  Object.entries(layouts).forEach(([fileName, components]) => {
    let cur: LayoutTrie = result;
    for (const component of components) {
      if (!cur.trie.has(component)) {
        cur.trie.set(component, {
          topLevel: [],
          trie: new Map(),
        });
      }
      cur = cur.trie.get(component)!;
    }
    cur.topLevel.push(fileName);
  });
  return result;
}

function NotFound() {
  return (
    <div>
      <h1>Not Found</h1>
      <p>The page you are looking for does not exist.</p>
      <p>Go back to the <a href="/" style={{ color: "blue" }}>home page</a>.</p>
    </div>
  );
}

import { useLocation, useNavigationType } from "react-router-dom";

export function ScrollManager() {
  const { pathname, search, hash } = useLocation();
  const navType = useNavigationType(); // "POP" | "PUSH" | "REPLACE" | "POP"

  useEffect(() => {
    // Back/forward: keep browser-like behavior
    if (navType === "POP") return;

    // Hash links: let the browser scroll to the anchor
    if (hash) return;

    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  }, [pathname, search, hash, navType]);

  return null;
}

export function App() {
  return (
    <BrowserRouter future={{ v7_startTransition: false, v7_relativeSplatPath: false }}>
      <ScrollManager />
      <GlobalContextProviders>
        <Routes>
          {toElement({
            trie: buildLayoutTrie({
              "./pages/help.tsx": [PageLayout_0],
              "./pages/admin.tsx": [PageLayout_1],
              "./pages/login.tsx": [PageLayout_2],
              "./pages/setup.tsx": [PageLayout_3],
              "./pages/u.$id.tsx": [PageLayout_4],
              "./pages/index.tsx": [PageLayout_5],
              "./pages/profile.tsx": [PageLayout_6],
              "./pages/support.tsx": [PageLayout_7],
              "./pages/messages.tsx": [PageLayout_8],
              "./pages/register.tsx": [PageLayout_9],
              "./pages/dashboard.tsx": [PageLayout_10],
              "./pages/legal.$slug.tsx": [PageLayout_11],
              "./pages/claim.$token.tsx": [PageLayout_12],
              "./pages/notifications.tsx": [PageLayout_13],
              "./pages/payment.return.tsx": [PageLayout_14],
              "./pages/certificate.$code.tsx": [PageLayout_15],
              "./pages/quiz.tsx": [PageLayout_16],
              "./pages/support-desk.tsx": [PageLayout_17],
              "./pages/tutor.$id.tsx": [PageLayout_18],
              "./pages/forgot-password.tsx": [PageLayout_19],
              "./pages/reset-password.tsx": [PageLayout_20],
              "./pages/app.tsx": [PageLayout_21],
              "./pages/invite.tsx": [PageLayout_22],
              "./pages/appointment.$code.tsx": [PageLayout_23],
              "./pages/news.tsx": [PageLayout_24],
              "./pages/finance.tsx": [PageLayout_25],
              "./pages/join-group.tsx": [PageLayout_26],
              "./pages/holiday.tsx": [PageLayout_27],
              "./pages/holiday.done.tsx": [PageLayout_28],
            }),
            fileNameToRoute,
            makePageRoute,
          })}
          <Route path="*" element={<NotFound />} />
        </Routes>
      </GlobalContextProviders>
    </BrowserRouter>
  );
}

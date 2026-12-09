"use client";

import { createContext, useContext } from "react";

/** True when the site is running with demo credits (DEMO_CREDITS=true). Set once by AppShell. */
export const DemoContext = createContext(false);
export const useDemo = () => useContext(DemoContext);

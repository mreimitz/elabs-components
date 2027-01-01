"use client";

import { createContext } from "react";

/** Region set names the `ChartConfigProvider` double was given, for the `AutoChart` double. */
export const RegisteredGeoNamesContext = createContext<readonly string[]>([]);

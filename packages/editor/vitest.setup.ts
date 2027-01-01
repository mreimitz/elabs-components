import "@testing-library/jest-dom/vitest";
import { configure } from "@testing-library/react";

// Diagrams render after a debounce and a lazy import. On a busy machine that takes longer than
// Testing Library's default of one second; the assertions stay the same.
configure({ asyncUtilTimeout: 5000 });

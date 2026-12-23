import { beforeEach } from "vitest";
import { memoryStore, setBudgetStore } from "@/lib/providers/request-budget";

// Unit tests must never open the developer's real database.
beforeEach(() => setBudgetStore(memoryStore()));

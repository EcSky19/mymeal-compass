import { route } from "@/lib/api";
import { features } from "@/lib/env";
import { libraryEntries } from "@/lib/services/suggestions";

export const GET = route(async () => ({ styles: libraryEntries(), ai: features.ai() }));

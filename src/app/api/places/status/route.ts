import { route } from "@/lib/api";
import { nearbyStatus } from "@/lib/services/nearby";

export const GET = route(async () => nearbyStatus());

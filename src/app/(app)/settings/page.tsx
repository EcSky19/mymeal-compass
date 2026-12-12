import type { Metadata } from "next";
import { SettingsView } from "@/components/settings/settings-view";

export const metadata: Metadata = { title: "Settings" };

export default function SettingsPage() {
  return <SettingsView />;
}

// Rendered client-side from /api data; no server data to validate for instant navigation.
export const instant = false;

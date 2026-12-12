import { GroceryView } from "@/components/grocery/grocery-view";

export const metadata = { title: "Grocery list" };

export default function GroceryPage() {
  return <GroceryView />;
}

// Rendered client-side from /api data; no server data to validate for instant navigation.
export const instant = false;
